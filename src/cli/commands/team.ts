/**
 * `rulebook team enable|disable|whoami|status` and the team step of
 * `rulebook update` (docs/guides/team-mode.md). "Team" means people sharing a
 * repo, not Claude Code Agent Teams.
 *
 * Each command returns its exit code instead of exiting, and takes injectable
 * side effects (project root, git, identity, prompts) so tests need neither a
 * terminal nor the machine's git.
 */

import chalk from 'chalk';
import { existsSync, readFileSync } from 'fs';
import { dirname, join, relative, resolve, sep } from 'path';
import {
    resolveIdentity,
    setIdentity,
    validateHandle,
    RULEBOOK_USER_ENV,
    type IdentityDeps,
} from '../../core/tasks/identity.js';
import { TaskManager } from '../../core/tasks/task-manager.js';
import {
    TEAM_MIN_VERSION,
    TeamMigrationError,
    applyTeamDisable,
    applyTeamMigration,
    compareVersions,
    createGitRunner,
    listFlatTasks,
    listNestedTasks,
    parseAssignments,
    planTeamDisable,
    planTeamMigration,
    readTeamConfig,
    writeTeamConfig,
    type GitRunner,
    type MigrationPlan,
} from '../../core/tasks/team-migration.js';
import { getInstalledRulebookVersion } from '../../core/claude/claude-mcp.js';

/** Side effects of the team commands, injectable for tests. */
export interface TeamCommandDeps {
    /** Project root; skips the `--project` / workspace resolution. */
    projectRoot?: string;
    /** git runner; `null` = not a git repository; undefined = the real git. */
    git?: GitRunner | null;
    identity?: IdentityDeps;
    /** Defaults to `process.stdin.isTTY`. */
    isTTY?: boolean;
    /** Ask the developer for a handle (TTY only). */
    askHandle?: (suggested: string | null) => Promise<string>;
    /** Ask a yes/no question (TTY only). */
    confirm?: (message: string) => Promise<boolean>;
    /** Defaults to the installed rulebook version. */
    runningVersion?: string;
}

interface ProjectContext {
    projectRoot: string;
    rulebookDir: string;
    label?: string;
}

const CANCELLED = 'Cancelled; nothing was changed.';

async function defaultAskHandle(suggested: string | null): Promise<string> {
    const inquirer = (await import('inquirer')).default;
    const { handle } = await inquirer.prompt<{ handle: string }>([
        {
            type: 'input',
            name: 'handle',
            message: 'Your handle in this repo (lowercase, e.g. jane-doe)',
            ...(suggested ? { default: suggested } : {}),
            validate: (v: string) => {
                const check = validateHandle(v.trim());
                return check.valid ? true : (check.error ?? 'Invalid handle');
            },
        },
    ]);
    return handle.trim();
}

async function defaultConfirm(message: string): Promise<boolean> {
    const inquirer = (await import('inquirer')).default;
    const { ok } = await inquirer.prompt<{ ok: boolean }>([
        { type: 'confirm', name: 'ok', message, default: false },
    ]);
    return ok === true;
}

/** `rulebookDir` from `.rulebook/rulebook.json`, read without the side effects of ConfigManager. */
export function readRulebookDir(projectRoot: string): string {
    try {
        const config: unknown = JSON.parse(
            readFileSync(join(projectRoot, '.rulebook', 'rulebook.json'), 'utf-8')
        );
        const dir = (config as { rulebookDir?: unknown } | null)?.rulebookDir;
        return typeof dir === 'string' && dir ? dir : '.rulebook';
    } catch {
        return '.rulebook';
    }
}

async function resolveContext(
    project: string | undefined,
    deps: TeamCommandDeps
): Promise<ProjectContext> {
    if (deps.projectRoot) {
        return { projectRoot: deps.projectRoot, rulebookDir: readRulebookDir(deps.projectRoot) };
    }
    const { resolveProjectRoot } = await import('./task.js');
    const { projectRoot, projectLabel } = resolveProjectRoot(process.cwd(), { project });
    return { projectRoot, rulebookDir: readRulebookDir(projectRoot), label: projectLabel };
}

function tasksPathOf(ctx: ProjectContext): string {
    return join(ctx.projectRoot, ctx.rulebookDir, 'tasks');
}

function gitPath(ctx: ProjectContext, path: string): string {
    return relative(ctx.projectRoot, path).split(sep).join('/') || '.';
}

function errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/**
 * The git runner for a migration, after the dirty-tree guard. Returns
 * `dirty` (porcelain lines under `tasks/`) when the folder has uncommitted
 * changes; `git: null` (with a warning) when the project is not a git repo.
 */
function guardCleanTree(
    ctx: ProjectContext,
    deps: TeamCommandDeps
): { git: GitRunner | null; dirty: string[] } {
    const git = deps.git === undefined ? createGitRunner(ctx.projectRoot) : deps.git;
    if (!git) {
        console.log(chalk.yellow('⚠ Not a git repository: tasks are moved with a plain rename.'));
        return { git: null, dirty: [] };
    }
    let status: string;
    try {
        status = git(['status', '--porcelain', '--', gitPath(ctx, tasksPathOf(ctx))]);
    } catch (err) {
        console.log(
            chalk.yellow(
                `⚠ git is unavailable here (${errorText(err).split(/\r?\n/)[0]}): tasks are moved with a plain rename.`
            )
        );
        return { git: null, dirty: [] };
    }
    return { git, dirty: status.split(/\r?\n/).filter((l) => l.trim()) };
}

/**
 * Report uncommitted changes under `tasks/`. True when the run must stop; a
 * dry run (which changes nothing) only warns.
 */
function stopOnDirty(ctx: ProjectContext, dirty: string[], dryRun: boolean): boolean {
    if (dirty.length === 0) return false;
    const where = `${gitPath(ctx, tasksPathOf(ctx))}/`;
    console.error(
        dryRun
            ? chalk.yellow(
                  `⚠ ${where} has uncommitted changes; the real run refuses until they are committed:`
              )
            : chalk.red(`❌ ${where} has uncommitted changes. Commit or stash them first:`)
    );
    for (const line of dirty) console.error(chalk.gray(`  ${line}`));
    return !dryRun;
}

function requireConfig(ctx: ProjectContext): boolean {
    if (existsSync(join(ctx.projectRoot, ctx.rulebookDir, 'rulebook.json'))) return true;
    console.error(
        chalk.red(
            `❌ No ${ctx.rulebookDir}/rulebook.json in ${ctx.projectRoot}: run "rulebook init" first.`
        )
    );
    return false;
}

/**
 * My handle for a migration. Resolves it; when unset, asks on a TTY (the
 * suggestion as default) and saves the answer, or fails with the fix command.
 * `dryRun` never asks or saves: it plans with the suggestion.
 */
async function resolveMyHandle(
    ctx: ProjectContext,
    deps: TeamCommandDeps,
    dryRun: boolean
): Promise<string | null> {
    const identity = resolveIdentity(ctx.projectRoot, deps.identity);
    if (identity.handle !== null) return identity.handle;
    if (dryRun) {
        console.log(
            chalk.yellow(
                `⚠ Your handle is not set${identity.suggested ? `; planning with the suggestion "${identity.suggested}"` : ''}. Save it with: rulebook team whoami --set <handle>`
            )
        );
        return identity.suggested;
    }
    if (!(deps.isTTY ?? process.stdin.isTTY)) {
        throw new Error(
            `Your handle is not set. Run "rulebook team whoami --set ${identity.suggested ?? '<handle>'}" (or set ${RULEBOOK_USER_ENV}) and retry.`
        );
    }
    const handle = await (deps.askHandle ?? defaultAskHandle)(identity.suggested);
    setIdentity(ctx.projectRoot, handle, deps.identity);
    console.log(
        chalk.green(`✓ Handle "${handle}" saved for this clone (git config rulebook.user)`)
    );
    return handle;
}

const SOURCE_LABEL = {
    assign: '--assign',
    metadata: 'recorded author',
    git: 'git creator',
    me: 'you (fallback)',
} as const;

/** Print the enable plan as a table (task, handle, source) plus its problems. */
function printPlan(plan: MigrationPlan): void {
    if (plan.entries.length > 0) {
        const idWidth = Math.max(4, ...plan.entries.map((e) => e.id.length));
        const handleWidth = Math.max(6, ...plan.entries.map((e) => e.handle.length));
        console.log(
            chalk.bold(`\n${'Task'.padEnd(idWidth)}  ${'Handle'.padEnd(handleWidth)}  Source`)
        );
        for (const e of plan.entries) {
            const flag = e.looksLikeHandle ? chalk.yellow('  ⚠ name reads as a handle folder') : '';
            console.log(
                `${e.id.padEnd(idWidth)}  ${chalk.cyan(e.handle.padEnd(handleWidth))}  ${chalk.gray(SOURCE_LABEL[e.source])}${flag}`
            );
        }
        if (plan.entries.some((e) => e.looksLikeHandle)) {
            console.log(
                chalk.yellow(
                    '\n⚠ Tasks marked above have no phase prefix and a name that is a valid handle: team mode would read them as handle folders, so they move in this same run.'
                )
            );
        }
    }
    if (plan.problems.length > 0) {
        console.error(chalk.red(`\n❌ ${plan.problems.length} problem(s); nothing was moved:`));
        for (const p of plan.problems) console.error(chalk.red(`  - ${p}`));
    }
}

/**
 * Confirm a change: `--yes` proceeds; a TTY asks; anything else refuses
 * (returns false after saying how to proceed).
 */
async function confirmOrRefuse(
    message: string,
    yes: boolean | undefined,
    deps: TeamCommandDeps
): Promise<boolean> {
    if (yes) return true;
    if (!(deps.isTTY ?? process.stdin.isTTY)) {
        console.error(
            chalk.red('❌ No terminal to confirm in: re-run with --yes to apply this plan.')
        );
        return false;
    }
    if (await (deps.confirm ?? defaultConfirm)(message)) return true;
    console.log(chalk.yellow(CANCELLED));
    return false;
}

function reportStopped(err: unknown): void {
    console.error(chalk.red(`❌ ${errorText(err)}`));
    if (err instanceof TeamMigrationError) {
        console.error(
            chalk.yellow(
                '  The config was not changed. Fix the cause and run the command again: it continues with the tasks not yet moved.'
            )
        );
    }
}

export interface TeamEnableOptions {
    dryRun?: boolean;
    yes?: boolean;
    /** `<task-id>=<handle>` overrides (repeatable). */
    assign?: string[];
    project?: string;
}

/**
 * `rulebook team enable`: guard against uncommitted task changes, resolve my
 * handle, plan each flat task's author (--assign, recorded author, git
 * creator, me), print the plan, confirm, move (git mv when tracked), turn
 * `tasks.team` on and print the rollout steps. Rerunning with the mode on and nothing flat is a no-op.
 */
export async function teamEnableCommand(
    options: TeamEnableOptions = {},
    deps: TeamCommandDeps = {}
): Promise<number> {
    try {
        const ctx = await resolveContext(options.project, deps);
        if (!requireConfig(ctx)) return 1;
        const assign = parseAssignments(options.assign);
        const { git, dirty } = guardCleanTree(ctx, deps);
        if (stopOnDirty(ctx, dirty, options.dryRun === true)) return 1;
        const me = await resolveMyHandle(ctx, deps, options.dryRun === true);
        const team = readTeamConfig(ctx.projectRoot, ctx.rulebookDir);
        const teamMode = team?.enabled === true;
        const plan = planTeamMigration({
            projectRoot: ctx.projectRoot,
            rulebookDir: ctx.rulebookDir,
            me,
            assign,
            git,
        });

        if (teamMode && plan.entries.length === 0 && plan.problems.length === 0) {
            console.log(chalk.green('✓ Team mode is already on; nothing to migrate.'));
            return 0;
        }
        console.log(
            chalk.bold.blue(
                `\n👥 Team mode${ctx.label ? ` [${ctx.label}]` : ''}: ${plan.entries.length} flat task(s) to move into tasks/<handle>/`
            )
        );
        printPlan(plan);
        if (plan.problems.length > 0) return 1;
        if (options.dryRun) {
            console.log(chalk.gray('\nDry run: nothing was changed.'));
            return 0;
        }
        if (
            !(await confirmOrRefuse(
                `Move ${plan.entries.length} task(s) and turn team mode on?`,
                options.yes,
                deps
            ))
        ) {
            return 1;
        }

        const tm = new TaskManager(ctx.projectRoot, ctx.rulebookDir, deps.identity);
        try {
            await applyTeamMigration(tm, plan, ctx.projectRoot, git);
        } catch (err) {
            reportStopped(err);
            return 1;
        }
        const minVersion =
            team?.minVersion && compareVersions(team.minVersion, TEAM_MIN_VERSION) > 0
                ? team.minVersion
                : TEAM_MIN_VERSION;
        writeTeamConfig(ctx.projectRoot, ctx.rulebookDir, { enabled: true, minVersion });
        await tm.refreshIndexes();

        console.log(chalk.green(`\n✅ Team mode on; ${plan.entries.length} task(s) moved.`));
        console.log(chalk.white('\nNext steps:'));
        console.log(
            chalk.gray(
                `  1. Commit everything as ONE commit: git add ${ctx.rulebookDir} && git commit -m "chore(rulebook): enable team mode"`
            )
        );
        console.log(
            chalk.gray(
                `  2. Everyone on this project needs rulebook >= ${minVersion} before pulling it (older versions misread tasks/<handle>/).`
            )
        );
        console.log(
            chalk.gray(
                '  3. Each developer runs once per clone: rulebook team whoami --set <handle>'
            )
        );
        console.log(
            chalk.gray('  4. Merge or rebase open branches onto the migration commit afterwards.')
        );
        return 0;
    } catch (err) {
        console.error(chalk.red(`❌ team enable failed: ${errorText(err)}`));
        return 1;
    }
}

export interface TeamDisableOptions {
    dryRun?: boolean;
    yes?: boolean;
    project?: string;
}

/**
 * `rulebook team disable`: move every task in a handle folder back to
 * `tasks/<id>/` (refusing the whole run on an id clash or a non-prefixed id)
 * and set `tasks.team.enabled` to false (the key stays, so `update` never
 * hints again).
 */
export async function teamDisableCommand(
    options: TeamDisableOptions = {},
    deps: TeamCommandDeps = {}
): Promise<number> {
    try {
        const ctx = await resolveContext(options.project, deps);
        if (!requireConfig(ctx)) return 1;
        const { git, dirty } = guardCleanTree(ctx, deps);
        if (stopOnDirty(ctx, dirty, options.dryRun === true)) return 1;
        const team = readTeamConfig(ctx.projectRoot, ctx.rulebookDir);
        const plan = planTeamDisable(ctx.projectRoot, ctx.rulebookDir, git);
        if (plan.entries.length === 0 && plan.problems.length === 0) {
            if (team?.enabled !== false) {
                if (options.dryRun) {
                    console.log(chalk.gray('Dry run: would turn team mode off; no task to move.'));
                    return 0;
                }
                writeTeamConfig(ctx.projectRoot, ctx.rulebookDir, { enabled: false });
            }
            console.log(chalk.green('✓ Team mode is off; no task in a handle folder.'));
            return 0;
        }

        console.log(
            chalk.bold.blue(`\n👥 ${plan.entries.length} task(s) to move back to tasks/<task-id>/`)
        );
        const idWidth = Math.max(4, ...plan.entries.map((e) => e.id.length));
        for (const e of plan.entries) {
            console.log(`${e.id.padEnd(idWidth)}  ${chalk.gray(`from ${e.handle}/`)}`);
        }
        if (plan.problems.length > 0) {
            console.error(chalk.red(`\n❌ ${plan.problems.length} problem(s); nothing was moved:`));
            for (const p of plan.problems) console.error(chalk.red(`  - ${p}`));
            return 1;
        }
        if (options.dryRun) {
            console.log(chalk.gray('\nDry run: nothing was changed.'));
            return 0;
        }
        if (
            !(await confirmOrRefuse(
                `Move ${plan.entries.length} task(s) back flat and turn team mode off?`,
                options.yes,
                deps
            ))
        ) {
            return 1;
        }

        const tm = new TaskManager(ctx.projectRoot, ctx.rulebookDir, deps.identity);
        try {
            await applyTeamDisable(tm, plan, ctx.projectRoot, ctx.rulebookDir, git);
        } catch (err) {
            reportStopped(err);
            return 1;
        }
        writeTeamConfig(ctx.projectRoot, ctx.rulebookDir, { enabled: false });
        await tm.refreshIndexes();
        console.log(chalk.green(`\n✅ Team mode off; ${plan.entries.length} task(s) moved back.`));
        console.log(
            chalk.gray(
                `Commit it as ONE commit (git add ${ctx.rulebookDir} && git commit), then teammates merge or rebase open branches onto it.`
            )
        );
        return 0;
    } catch (err) {
        console.error(chalk.red(`❌ team disable failed: ${errorText(err)}`));
        return 1;
    }
}

const IDENTITY_SOURCE_LABEL = {
    env: `${RULEBOOK_USER_ENV} environment variable`,
    'git-config': 'git config rulebook.user',
} as const;

/**
 * `rulebook team whoami [--set <handle>]`: show the resolved handle and where
 * it came from, or "not set" with a suggestion; `--set` validates and saves it
 * in the local git config.
 */
export async function teamWhoamiCommand(
    options: { set?: string; project?: string } = {},
    deps: TeamCommandDeps = {}
): Promise<number> {
    try {
        const ctx = await resolveContext(options.project, deps);
        if (options.set !== undefined) {
            const handle = options.set.trim();
            const check = validateHandle(handle);
            if (!check.valid) {
                console.error(chalk.red(`❌ ${check.error}`));
                return 1;
            }
            setIdentity(ctx.projectRoot, handle, deps.identity);
            console.log(
                chalk.green(`✓ Handle "${handle}" saved for this clone (git config rulebook.user)`)
            );
            const env = (deps.identity?.env ?? process.env)[RULEBOOK_USER_ENV]?.trim();
            if (env && env !== handle) {
                console.log(
                    chalk.yellow(
                        `⚠ ${RULEBOOK_USER_ENV}=${env} is set and takes precedence in this shell.`
                    )
                );
            }
            return 0;
        }
        const identity = resolveIdentity(ctx.projectRoot, deps.identity);
        if (identity.handle !== null) {
            console.log(
                `${chalk.cyan(identity.handle)} ${chalk.gray(`(${IDENTITY_SOURCE_LABEL[identity.source]})`)}`
            );
        } else {
            console.log(
                `not set${identity.suggested ? ` (suggested: ${identity.suggested})` : ''} — save it with: rulebook team whoami --set ${identity.suggested ?? '<handle>'}`
            );
        }
        return 0;
    } catch (err) {
        console.error(chalk.red(`❌ team whoami failed: ${errorText(err)}`));
        return 1;
    }
}

/**
 * `rulebook team status`: mode, my handle, tasks per handle, legacy flat
 * strays, and `minVersion` against the running version.
 */
export async function teamStatusCommand(
    options: { project?: string } = {},
    deps: TeamCommandDeps = {}
): Promise<number> {
    try {
        const ctx = await resolveContext(options.project, deps);
        const team = readTeamConfig(ctx.projectRoot, ctx.rulebookDir);
        const tasksPath = tasksPathOf(ctx);
        const flats = listFlatTasks(tasksPath);
        const mode =
            team?.enabled === true ? 'on' : team?.enabled === false ? 'off (disabled)' : 'off';
        console.log(
            chalk.bold.blue(`\n👥 Team mode${ctx.label ? ` [${ctx.label}]` : ''}: ${mode}`)
        );

        let me: string;
        try {
            const identity = resolveIdentity(ctx.projectRoot, deps.identity);
            me =
                identity.handle !== null
                    ? `${identity.handle} (${IDENTITY_SOURCE_LABEL[identity.source]})`
                    : `not set${identity.suggested ? ` (suggested: ${identity.suggested})` : ''}`;
        } catch (err) {
            me = `invalid: ${errorText(err)}`;
        }
        console.log(`Your handle: ${me}`);

        if (team?.enabled !== true) {
            console.log(`Tasks: ${flats.length} (flat layout)`);
            console.log(chalk.gray('Turn it on with: rulebook team enable --dry-run'));
            return 0;
        }

        const running = deps.runningVersion ?? getInstalledRulebookVersion();
        const minVersion = team.minVersion ?? TEAM_MIN_VERSION;
        const versionNote =
            compareVersions(running, minVersion) < 0
                ? chalk.red(` — this rulebook (${running}) is older: upgrade`)
                : chalk.gray(` (running ${running})`);
        console.log(`Minimum version: ${minVersion}${versionNote}`);

        const counts = new Map<string, number>();
        for (const t of listNestedTasks(tasksPath)) {
            counts.set(t.handle, (counts.get(t.handle) ?? 0) + 1);
        }
        console.log(chalk.bold('\nTasks per handle:'));
        if (counts.size === 0) console.log(chalk.gray('  none'));
        for (const [handle, n] of counts) console.log(`  ${handle.padEnd(20)} ${n}`);

        if (flats.length > 0) {
            console.log(
                chalk.yellow(`\n⚠ ${flats.length} legacy flat task(s) outside author folders:`)
            );
            for (const t of flats) console.log(chalk.yellow(`  - ${t.id}`));
            console.log(chalk.gray('Move them with: rulebook team enable (or rulebook update)'));
        }
        return 0;
    } catch (err) {
        console.error(chalk.red(`❌ team status failed: ${errorText(err)}`));
        return 1;
    }
}

/** True when `dir` or an ancestor holds `.git` (file or folder); no git process. */
function insideGitRepo(dir: string): boolean {
    let current = resolve(dir);
    while (true) {
        if (existsSync(join(current, '.git'))) return true;
        const parent = dirname(current);
        if (parent === current) return false;
        current = parent;
    }
}

/**
 * The team step of `rulebook update`. Never migrates by surprise:
 * - `tasks.team` absent and 2+ git authors under `tasks/` → one hint line
 *   (one git call, none outside a git repo);
 * - mode on with legacy flat tasks → list them; `yes` moves them to their
 *   inferred author, a TTY asks first, anything else only lists; uncommitted
 *   changes under `tasks/` stop the move (listed, nothing moved);
 * - mode explicitly off, or on and clean → silent.
 */
export async function teamUpdateStep(
    projectRoot: string,
    rulebookDir: string,
    options: { yes?: boolean },
    deps: TeamCommandDeps = {}
): Promise<void> {
    const ctx: ProjectContext = { projectRoot, rulebookDir };
    const team = readTeamConfig(projectRoot, rulebookDir);

    if (team === undefined) {
        const git =
            deps.git === undefined
                ? insideGitRepo(projectRoot)
                    ? createGitRunner(projectRoot)
                    : null
                : deps.git;
        if (!git) return;
        let log: string;
        try {
            log = git([
                'log',
                '--max-count=500',
                '--format=%an',
                '--',
                gitPath(ctx, tasksPathOf(ctx)),
            ]);
        } catch {
            return;
        }
        const authors = new Set(
            log
                .split(/\r?\n/)
                .map((l) => l.trim())
                .filter(Boolean)
        );
        if (authors.size >= 2) {
            console.log(
                chalk.cyan(
                    `\n👥 ${authors.size} people create tasks here; "rulebook team enable" keeps each one's tasks apart (see docs/guides/team-mode.md).`
                )
            );
        }
        return;
    }
    if (team.enabled !== true) return;

    const flats = listFlatTasks(tasksPathOf(ctx));
    if (flats.length === 0) return;
    console.log(
        chalk.yellow(
            `\n⚠ Team mode is on and ${flats.length} task(s) sit outside author folders: ${flats.map((t) => t.id).join(', ')}`
        )
    );
    const interactive = !options.yes && (deps.isTTY ?? process.stdin.isTTY) === true;
    if (!options.yes && !interactive) {
        console.log(chalk.gray('  Move them with: rulebook update --yes, or rulebook team enable'));
        return;
    }

    // Same guard as `team enable`: never move folders over uncommitted changes.
    const { git, dirty } = guardCleanTree(ctx, {
        ...deps,
        git:
            deps.git === undefined
                ? insideGitRepo(projectRoot)
                    ? createGitRunner(projectRoot)
                    : null
                : deps.git,
    });
    if (stopOnDirty(ctx, dirty, false)) return;
    let me: string | null = null;
    try {
        me = resolveIdentity(projectRoot, deps.identity).handle;
    } catch {
        // an invalid handle reads as unknown: tasks git cannot attribute become problems
    }
    const plan = planTeamMigration({ projectRoot, rulebookDir, me, git });
    printPlan(plan);
    if (plan.problems.length > 0) {
        console.log(chalk.gray('  Fix them, then run: rulebook team enable'));
        return;
    }
    if (
        interactive &&
        !(await (deps.confirm ?? defaultConfirm)(
            `Move ${plan.entries.length} task(s) to these author folders?`
        ))
    ) {
        console.log(chalk.gray('  Left in place. Move them later with: rulebook team enable'));
        return;
    }
    const tm = new TaskManager(projectRoot, rulebookDir, deps.identity);
    try {
        await applyTeamMigration(tm, plan, projectRoot, git);
    } catch (err) {
        reportStopped(err);
        return;
    }
    await tm.refreshIndexes();
    console.log(chalk.green(`  ✓ Moved ${plan.entries.length} task(s); commit the result.`));
}
