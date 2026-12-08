import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { execFileSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { TaskManager, renderTasks } from '../src/core/tasks/task-manager.js';
import { clearIdentityCache, type IdentityDeps } from '../src/core/tasks/identity.js';
import {
    TEAM_MIN_VERSION,
    applyTeamMigration,
    compareVersions,
    listFlatTasks,
    parseAssignments,
    planTeamMigration,
    writeTeamConfig,
    type GitRunner,
} from '../src/core/tasks/team-migration.js';
import {
    teamDisableCommand,
    teamEnableCommand,
    teamStatusCommand,
    teamWhoamiCommand,
    type TeamCommandDeps,
} from '../src/cli/commands/team.js';
import { taskListCommand, taskReassignCommand } from '../src/cli/commands/task.js';
import { FIXTURES_ROOT, fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

// `task list` / `task reassign` route through the workspace resolver, which
// walks up from cwd; pin it to "no workspace" so the fixture is the project.
vi.mock('../src/core/workspace/workspace-manager.js', () => ({
    WorkspaceManager: {
        findWorkspaceFromCwd: () => null,
        resolveProjectFromCwd: () => null,
    },
}));

let projectDir: string;
let tasksDir: string;
let out: string[];
let gitCalls: string[][];
const savedEnv: Record<string, string | undefined> = {};
const ISOLATED_GIT_ENV = [
    'GIT_CONFIG_NOSYSTEM',
    'GIT_CONFIG_GLOBAL',
    'GIT_CEILING_DIRECTORIES',
    'RULEBOOK_USER',
];

beforeAll(() => {
    // Keep the machine's git config and the enclosing repo out of every test.
    for (const key of ISOLATED_GIT_ENV) savedEnv[key] = process.env[key];
    process.env.GIT_CONFIG_NOSYSTEM = '1';
    process.env.GIT_CONFIG_GLOBAL = join(FIXTURES_ROOT, 'no-global-gitconfig');
    process.env.GIT_CEILING_DIRECTORIES = FIXTURES_ROOT;
    delete process.env.RULEBOOK_USER;
});

afterAll(() => {
    for (const key of ISOLATED_GIT_ENV) {
        if (savedEnv[key] === undefined) delete process.env[key];
        else process.env[key] = savedEnv[key];
    }
    removeFixturesRootIfEmpty();
});

beforeEach(() => {
    projectDir = fixtureDir('team-command');
    tasksDir = join(projectDir, '.rulebook', 'tasks');
    mkdirSync(tasksDir, { recursive: true });
    writeFileSync(
        join(projectDir, '.rulebook', 'rulebook.json'),
        JSON.stringify(
            { version: '7.5.0', mode: 'full', tasks: { backend: 'files', label: 'x' } },
            null,
            2
        )
    );
    out = [];
    gitCalls = [];
    clearIdentityCache();
    const capture = (...args: unknown[]): void => {
        out.push(args.map(String).join(' '));
    };
    vi.spyOn(console, 'log').mockImplementation(capture);
    vi.spyOn(console, 'error').mockImplementation(capture);
});

afterEach(() => {
    vi.restoreAllMocks();
    rmSync(projectDir, { recursive: true, force: true });
});

const text = (): string => out.join('\n');

function writeTask(dir: string, metadata?: Record<string, unknown>): void {
    mkdirSync(join(dir, 'specs'), { recursive: true });
    writeFileSync(
        join(dir, 'proposal.md'),
        '# Proposal\n\n## Why\nA reason with more than twenty characters\n'
    );
    writeFileSync(join(dir, 'tasks.md'), renderTasks(['Step']));
    if (metadata) writeFileSync(join(dir, '.metadata.json'), JSON.stringify(metadata, null, 2));
}

function readJson(path: string): Record<string, unknown> {
    return JSON.parse(readFileSync(path, 'utf-8')) as Record<string, unknown>;
}

function config(): Record<string, unknown> {
    return readJson(join(projectDir, '.rulebook', 'rulebook.json'));
}

/** Identity that never touches git: `handle` via RULEBOOK_USER (or unset), suggestion from `userName`. */
function identity(handle: string | null, userName?: string): IdentityDeps {
    return {
        env: handle ? { RULEBOOK_USER: handle } : {},
        git: (args) => {
            gitCalls.push(['identity', ...args]);
            if (userName && args.join(' ') === 'config --get user.name') return userName;
            if (args[0] === 'config' && args.length === 3) return '';
            throw new Error('git: key not set');
        },
    };
}

interface FakeGitOptions {
    /** `git status --porcelain` output. */
    status?: string;
    /** Tracked files, relative to the project root. */
    tracked?: string[];
    /** proposal.md path (relative) → authors, newest first (as git log prints them). */
    creators?: Record<string, string[]>;
    /** `git log --format=%an -- tasks` output lines (update hint). */
    log?: string[];
}

/** A git double: status, ls-files, log and mv (a real rename), recording every call. */
function fakeGit(opts: FakeGitOptions = {}): GitRunner {
    return (args) => {
        gitCalls.push(args);
        const [cmd] = args;
        if (cmd === 'status') return opts.status ?? '';
        if (cmd === 'ls-files') return (opts.tracked ?? []).join('\0');
        if (cmd === 'log' && args.includes('--diff-filter=A')) {
            return (opts.creators?.[args[args.length - 1]] ?? []).join('\n');
        }
        if (cmd === 'log') return (opts.log ?? []).join('\n');
        if (cmd === 'mv') {
            renameSync(join(projectDir, args[1]), join(projectDir, args[2]));
            return '';
        }
        throw new Error(`unexpected git ${args.join(' ')}`);
    };
}

function deps(extra: Partial<TeamCommandDeps> = {}): TeamCommandDeps {
    return {
        projectRoot: projectDir,
        git: fakeGit(),
        identity: identity('me'),
        isTTY: false,
        runningVersion: '7.6.0',
        ...extra,
    };
}

const rel = (id: string): string => `.rulebook/tasks/${id}/proposal.md`;

describe('helpers', () => {
    it('parses --assign values and rejects malformed ones', () => {
        expect(parseAssignments(['phase1_a=jane', ' phase1_b = ravi '])).toEqual({
            phase1_a: 'jane',
            phase1_b: 'ravi',
        });
        expect(() => parseAssignments(['phase1_a'])).toThrow(/must be <task-id>=<handle>/);
        expect(() => parseAssignments(['=jane'])).toThrow(/must be/);
        expect(() => parseAssignments(['phase1_a='])).toThrow(/must be/);
    });

    it('compares versions numerically', () => {
        expect(compareVersions('7.6.0', '7.6.0')).toBe(0);
        expect(compareVersions('7.10.0', '7.6.0')).toBe(1);
        expect(compareVersions('7.5.9', '7.6.0')).toBe(-1);
        expect(compareVersions('7.6.0-beta.1', '7.6.0')).toBe(0);
    });

    it('lists flat tasks by their files, skipping handle folders, archive and dot-dirs', () => {
        writeTask(join(tasksDir, 'phase1_a'));
        writeTask(join(tasksDir, 'oldtask'));
        writeTask(join(tasksDir, 'alice', 'phase1_b'));
        mkdirSync(join(tasksDir, 'archive', 'x'), { recursive: true });
        mkdirSync(join(tasksDir, '.creating-x'), { recursive: true });
        expect(listFlatTasks(tasksDir)).toEqual([
            { id: 'oldtask', prefixed: false, looksLikeHandle: true },
            { id: 'phase1_a', prefixed: true, looksLikeHandle: false },
        ]);
    });

    it('writeTeamConfig keeps tasks.backend and every other key', () => {
        writeTeamConfig(projectDir, '.rulebook', { enabled: true, minVersion: '7.6.0' });
        writeTeamConfig(projectDir, '.rulebook', { enabled: false });
        const cfg = config();
        expect(cfg.mode).toBe('full');
        expect(cfg.tasks).toEqual({
            backend: 'files',
            label: 'x',
            team: { enabled: false, minVersion: '7.6.0' },
        });
    });
});

describe('planTeamMigration', () => {
    it('takes --assign, then the git creator of proposal.md, then me', () => {
        writeTask(join(tasksDir, 'phase1_a'));
        writeTask(join(tasksDir, 'phase1_b'));
        writeTask(join(tasksDir, 'phase1_c'));
        const git = fakeGit({
            tracked: [rel('phase1_a'), rel('phase1_c')],
            // newest first: the oldest (last) entry is the creator
            creators: {
                [rel('phase1_a')]: ['Bob Jones', 'Alice Smith'],
                [rel('phase1_c')]: ['Bob'],
            },
        });
        const plan = planTeamMigration({
            projectRoot: projectDir,
            rulebookDir: '.rulebook',
            me: 'me',
            assign: { phase1_c: 'ravi' },
            teamMode: false,
            git,
        });
        expect(plan.problems).toEqual([]);
        expect(plan.entries.map((e) => [e.id, e.handle, e.source, e.tracked])).toEqual([
            ['phase1_a', 'alice-smith', 'git', true],
            ['phase1_b', 'me', 'me', false],
            ['phase1_c', 'ravi', 'assign', true],
        ]);
        // untracked tasks never cost a git log
        expect(gitCalls.filter((c) => c[0] === 'log')).toHaveLength(1);
    });

    it('falls back to me when the git author gives no valid handle', () => {
        writeTask(join(tasksDir, 'phase1_a'));
        const plan = planTeamMigration({
            projectRoot: projectDir,
            rulebookDir: '.rulebook',
            me: 'me',
            teamMode: false,
            git: fakeGit({ tracked: [rel('phase1_a')], creators: { [rel('phase1_a')]: ['***'] } }),
        });
        expect(plan.entries[0]).toMatchObject({ handle: 'me', source: 'me' });
    });

    it('reports blocking problems instead of moving', () => {
        writeTask(join(tasksDir, 'phase1_a'));
        writeTask(join(tasksDir, 'phase1_dup'));
        writeTask(join(tasksDir, 'bob', 'phase1_dup'));
        writeTask(join(tasksDir, 'ravi'));
        const plan = planTeamMigration({
            projectRoot: projectDir,
            rulebookDir: '.rulebook',
            me: 'me',
            assign: {
                phase1_missing: 'jane',
                phase1_a: 'Bad Handle!',
                ravi: 'jane',
                phase1_dup: 'ravi',
            },
            teamMode: false,
            git: null,
        });
        const problems = plan.problems.join('\n');
        expect(problems).toMatch(/--assign phase1_missing=jane: no flat task/);
        expect(problems).toMatch(/--assign phase1_a=Bad Handle!: Handle/);
        expect(problems).toMatch(/phase1_dup: tasks\/bob\/phase1_dup already exists/);
        expect(problems).toMatch(/tasks\/ravi is a task named like the target handle "ravi"/);
    });

    it('needs an author for tasks git cannot attribute', () => {
        writeTask(join(tasksDir, 'phase1_a'));
        const plan = planTeamMigration({
            projectRoot: projectDir,
            rulebookDir: '.rulebook',
            me: null,
            teamMode: false,
            git: null,
        });
        expect(plan.problems[0]).toMatch(/phase1_a: git cannot attribute it/);
    });

    it('with the mode on, refuses a flat task without a phase prefix', () => {
        writeTask(join(tasksDir, 'oldtask'));
        const plan = planTeamMigration({
            projectRoot: projectDir,
            rulebookDir: '.rulebook',
            me: 'me',
            teamMode: true,
            git: null,
        });
        expect(plan.entries).toEqual([]);
        expect(plan.problems[0]).toMatch(/tasks\/oldtask has no phase prefix/);
    });

    it('applies through moveTask: git mv when tracked, rename otherwise, author written', async () => {
        writeTask(join(tasksDir, 'phase1_a'), { status: 'in-progress', blockedBy: ['phase0_x'] });
        writeTask(join(tasksDir, 'phase1_b'));
        const git = fakeGit({
            tracked: [rel('phase1_a')],
            creators: { [rel('phase1_a')]: ['Ann'] },
        });
        const plan = planTeamMigration({
            projectRoot: projectDir,
            rulebookDir: '.rulebook',
            me: 'me',
            teamMode: false,
            git,
        });
        const tm = new TaskManager(projectDir, '.rulebook', identity('me'));
        expect(await applyTeamMigration(tm, plan, projectDir, git)).toEqual([
            'phase1_a',
            'phase1_b',
        ]);
        expect(gitCalls.filter((c) => c[0] === 'mv')).toEqual([
            ['mv', '.rulebook/tasks/phase1_a', '.rulebook/tasks/ann/phase1_a'],
        ]);
        const meta = readJson(join(tasksDir, 'ann', 'phase1_a', '.metadata.json'));
        expect(meta).toMatchObject({
            status: 'in-progress',
            blockedBy: ['phase0_x'],
            author: 'ann',
        });
        expect(readJson(join(tasksDir, 'me', 'phase1_b', '.metadata.json')).author).toBe('me');
    });
});

describe('rulebook team enable', () => {
    it('refuses while tasks/ has uncommitted changes, listing them', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        const code = await teamEnableCommand(
            { yes: true },
            deps({
                git: fakeGit({
                    status: ' M .rulebook/tasks/phase1_a/tasks.md\n?? .rulebook/tasks/phase1_b/',
                }),
            })
        );
        expect(code).toBe(1);
        expect(text()).toMatch(/uncommitted changes/);
        expect(text()).toMatch(/M \.rulebook\/tasks\/phase1_a\/tasks\.md/);
        expect(existsSync(join(tasksDir, 'phase1_a'))).toBe(true);
        expect(config().tasks).toEqual({ backend: 'files', label: 'x' });

        // A dry run changes nothing, so it only warns and still shows the plan.
        out = [];
        const dirtyGit = fakeGit({ status: ' M .rulebook/tasks/phase1_a/tasks.md' });
        expect(await teamEnableCommand({ dryRun: true }, deps({ git: dirtyGit }))).toBe(0);
        expect(text()).toMatch(/the real run refuses until they are committed/);
        expect(text()).toMatch(/phase1_a\s+me/);
    });

    it('without a terminal and without --yes prints the plan, exits non-zero, moves nothing', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        const code = await teamEnableCommand({}, deps());
        expect(code).toBe(1);
        expect(text()).toMatch(/phase1_a\s+me\s+you \(fallback\)/);
        expect(text()).toMatch(/re-run with --yes/);
        expect(existsSync(join(tasksDir, 'phase1_a'))).toBe(true);
        expect(config().tasks).toEqual({ backend: 'files', label: 'x' });
    });

    it('--dry-run prints the plan and changes nothing', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        expect(await teamEnableCommand({ dryRun: true, assign: ['phase1_a=jane'] }, deps())).toBe(
            0
        );
        expect(text()).toMatch(/phase1_a\s+jane\s+--assign/);
        expect(text()).toMatch(/Dry run: nothing was changed/);
        expect(existsSync(join(tasksDir, 'phase1_a'))).toBe(true);
    });

    it('--yes moves, writes tasks.team keeping tasks.backend, regenerates the index; rerun is a no-op', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        writeTask(join(tasksDir, 'oldtask'));
        expect(await teamEnableCommand({ yes: true }, deps())).toBe(0);
        expect(existsSync(join(tasksDir, 'me', 'phase1_a', 'proposal.md'))).toBe(true);
        expect(existsSync(join(tasksDir, 'me', 'oldtask', 'proposal.md'))).toBe(true);
        expect(text()).toMatch(/name reads as a handle folder/);
        expect(config().tasks).toEqual({
            backend: 'files',
            label: 'x',
            team: { enabled: true, minVersion: TEAM_MIN_VERSION },
        });
        expect(config().mode).toBe('full');
        expect(readFileSync(join(tasksDir, 'README.md'), 'utf-8')).toMatch(/me/);
        expect(text()).toMatch(/ONE commit/);
        expect(text()).toMatch(new RegExp(`rulebook >= ${TEAM_MIN_VERSION.replace(/\./g, '\\.')}`));
        expect(text()).toMatch(/rulebook team whoami --set <handle>/);
        expect(text()).toMatch(/Merge or rebase open branches/);

        const tm = new TaskManager(projectDir, '.rulebook', identity('me'));
        expect((await tm.listTasks()).map((t) => [t.id, t.author]).sort()).toEqual([
            ['oldtask', 'me'],
            ['phase1_a', 'me'],
        ]);

        out = [];
        expect(await teamEnableCommand({ yes: true }, deps())).toBe(0);
        expect(text()).toMatch(/already on; nothing to migrate/);
    });

    it('keeps a higher minVersion already in the config', async () => {
        writeTeamConfig(projectDir, '.rulebook', { minVersion: '9.0.0' });
        expect(await teamEnableCommand({ yes: true }, deps())).toBe(0);
        expect((config().tasks as { team: unknown }).team).toEqual({
            enabled: true,
            minVersion: '9.0.0',
        });
    });

    it('outside a git repo warns and renames', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        expect(await teamEnableCommand({ yes: true }, deps({ git: null }))).toBe(0);
        expect(text()).toMatch(/Not a git repository/);
        expect(existsSync(join(tasksDir, 'me', 'phase1_a'))).toBe(true);
    });

    it('unknown handle: fails without a terminal, asks and saves on one', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        expect(
            await teamEnableCommand({ yes: true }, deps({ identity: identity(null, 'Jane Doe') }))
        ).toBe(1);
        expect(text()).toMatch(/rulebook team whoami --set jane-doe/);
        expect(existsSync(join(tasksDir, 'phase1_a'))).toBe(true);

        const asked: Array<string | null> = [];
        const code = await teamEnableCommand(
            { yes: true },
            deps({
                identity: identity(null, 'Jane Doe'),
                isTTY: true,
                askHandle: async (suggested) => {
                    asked.push(suggested);
                    return 'jane';
                },
            })
        );
        expect(code).toBe(0);
        expect(asked).toEqual(['jane-doe']);
        expect(gitCalls).toContainEqual(['identity', 'config', 'rulebook.user', 'jane']);
        expect(existsSync(join(tasksDir, 'jane', 'phase1_a'))).toBe(true);
    });

    it('a declined confirmation moves nothing', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        const code = await teamEnableCommand({}, deps({ isTTY: true, confirm: async () => false }));
        expect(code).toBe(1);
        expect(text()).toMatch(/Cancelled/);
        expect(existsSync(join(tasksDir, 'phase1_a'))).toBe(true);
    });

    it('a plan with problems exits non-zero and moves nothing', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        writeTask(join(tasksDir, 'phase1_b'));
        const code = await teamEnableCommand({ yes: true, assign: ['phase1_b=NOPE'] }, deps());
        expect(code).toBe(1);
        expect(text()).toMatch(/problem\(s\); nothing was moved/);
        expect(existsSync(join(tasksDir, 'phase1_a'))).toBe(true);
    });
});

describe('rulebook team disable', () => {
    it('round-trips: moves everything back flat, keeps the key as enabled:false', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        writeTask(join(tasksDir, 'phase1_b'));
        expect(await teamEnableCommand({ yes: true, assign: ['phase1_b=bob'] }, deps())).toBe(0);
        expect(existsSync(join(tasksDir, 'bob', 'phase1_b'))).toBe(true);

        out = [];
        expect(await teamDisableCommand({ yes: true }, deps())).toBe(0);
        expect(existsSync(join(tasksDir, 'phase1_a', 'proposal.md'))).toBe(true);
        expect(existsSync(join(tasksDir, 'phase1_b', 'proposal.md'))).toBe(true);
        expect(existsSync(join(tasksDir, 'bob'))).toBe(false);
        expect(existsSync(join(tasksDir, 'me'))).toBe(false);
        expect(config().tasks).toEqual({
            backend: 'files',
            label: 'x',
            team: { enabled: false, minVersion: TEAM_MIN_VERSION },
        });
        const tm = new TaskManager(projectDir, '.rulebook', identity('me'));
        expect((await tm.listTasks()).map((t) => t.id).sort()).toEqual(['phase1_a', 'phase1_b']);
    });

    it('refuses the whole run on an id clash or a non-prefixed id', async () => {
        writeTeamConfig(projectDir, '.rulebook', { enabled: true });
        writeTask(join(tasksDir, 'alice', 'phase1_x'));
        writeTask(join(tasksDir, 'bob', 'phase1_x'));
        writeTask(join(tasksDir, 'bob', 'phase1_ok'));
        writeTask(join(tasksDir, 'carol', 'noprefix'));
        const code = await teamDisableCommand({ yes: true }, deps());
        expect(code).toBe(1);
        expect(text()).toMatch(/tasks\/bob\/phase1_x: the same id is also in tasks\/alice\//);
        expect(text()).toMatch(/tasks\/carol\/noprefix: no phase prefix/);
        expect(existsSync(join(tasksDir, 'bob', 'phase1_ok'))).toBe(true);
        expect((config().tasks as { team: unknown }).team).toEqual({ enabled: true });
    });

    it('refuses when the flat id already exists', async () => {
        writeTeamConfig(projectDir, '.rulebook', { enabled: true });
        writeTask(join(tasksDir, 'alice', 'phase1_x'));
        writeTask(join(tasksDir, 'phase1_x'));
        expect(await teamDisableCommand({ yes: true }, deps())).toBe(1);
        expect(text()).toMatch(/tasks\/phase1_x already exists/);
    });
});

describe('rulebook team whoami / status', () => {
    it('shows the handle and its source, or the suggestion', async () => {
        expect(await teamWhoamiCommand({}, deps())).toBe(0);
        expect(text()).toMatch(/me .*RULEBOOK_USER/);
        out = [];
        clearIdentityCache();
        expect(await teamWhoamiCommand({}, deps({ identity: identity(null, 'Jane Doe') }))).toBe(0);
        expect(text()).toMatch(/not set \(suggested: jane-doe\)/);
    });

    it('--set validates and saves to the local git config', async () => {
        expect(
            await teamWhoamiCommand({ set: 'Bad Name' }, deps({ identity: identity(null) }))
        ).toBe(1);
        expect(await teamWhoamiCommand({ set: 'jane' }, deps({ identity: identity(null) }))).toBe(
            0
        );
        expect(gitCalls).toContainEqual(['identity', 'config', 'rulebook.user', 'jane']);
        expect(text()).toMatch(/"jane" saved/);
    });

    it('status: mode, handle, tasks per handle, strays and version', async () => {
        writeTeamConfig(projectDir, '.rulebook', { enabled: true, minVersion: '7.6.0' });
        writeTask(join(tasksDir, 'alice', 'phase1_a'));
        writeTask(join(tasksDir, 'alice', 'phase1_b'));
        writeTask(join(tasksDir, 'bob', 'phase1_c'));
        writeTask(join(tasksDir, 'phase1_stray'));
        expect(await teamStatusCommand({}, deps({ runningVersion: '7.5.0' }))).toBe(0);
        const s = text();
        expect(s).toMatch(/Team mode: on/);
        expect(s).toMatch(/Your handle: me/);
        expect(s).toMatch(/alice\s+2/);
        expect(s).toMatch(/bob\s+1/);
        expect(s).toMatch(/1 legacy flat task\(s\)/);
        expect(s).toMatch(/phase1_stray/);
        expect(s).toMatch(/this rulebook \(7\.5\.0\) is older/);
    });

    it('status with the mode off counts flat tasks', async () => {
        writeTask(join(tasksDir, 'phase1_a'));
        expect(await teamStatusCommand({}, deps())).toBe(0);
        expect(text()).toMatch(/Team mode: off/);
        expect(text()).toMatch(/Tasks: 1 \(flat layout\)/);
    });
});

describe('rulebook task list / reassign (team mode)', () => {
    beforeEach(() => {
        vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
        vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
        writeTask(join(tasksDir, 'alice', 'phase1_mine'), { status: 'pending', author: 'alice' });
        writeTask(join(tasksDir, 'bob', 'phase1_theirs'), { status: 'pending', author: 'bob' });
    });

    afterEach(() => {
        delete process.env.RULEBOOK_USER;
        clearIdentityCache();
    });

    it('mode off: unchanged output, no Author column', async () => {
        writeTask(join(tasksDir, 'phase1_flat'));
        await taskListCommand(false, {}, {});
        expect(text()).toMatch(/pending\s+phase1_flat - phase1_flat/);
        expect(text()).not.toMatch(/Author/);
        out = [];
        await taskListCommand(false, {}, { all: true });
        expect(text()).toMatch(/Team mode is off: --all\/--author are ignored/);
    });

    it('mode on: mine by default, --all and --author widen it, with an Author column', async () => {
        writeTeamConfig(projectDir, '.rulebook', { enabled: true });
        process.env.RULEBOOK_USER = 'alice';
        clearIdentityCache();

        await taskListCommand(false, {}, {});
        expect(text()).toMatch(/yours \(alice\)/);
        expect(text()).toMatch(/Author/);
        expect(text()).toMatch(/pending\s+alice\s+phase1_mine/);
        expect(text()).not.toMatch(/phase1_theirs/);

        out = [];
        await taskListCommand(false, {}, { all: true });
        expect(text()).toMatch(/phase1_mine/);
        expect(text()).toMatch(/pending\s+bob\s+phase1_theirs/);

        out = [];
        await taskListCommand(false, {}, { author: 'bob' });
        expect(text()).toMatch(/phase1_theirs/);
        expect(text()).not.toMatch(/phase1_mine/);
    });

    it('mode on with no handle: everything, with a hint', async () => {
        writeTeamConfig(projectDir, '.rulebook', { enabled: true });
        await taskListCommand(false, {}, {});
        expect(text()).toMatch(/Your handle is not set, so every task is listed/);
        expect(text()).toMatch(/phase1_mine/);
        expect(text()).toMatch(/phase1_theirs/);
    });

    it('reassign moves the task and records the author; refused with the mode off', async () => {
        await taskReassignCommand('phase1_mine', 'bob');
        expect(process.exit).toHaveBeenCalledWith(1);
        expect(text()).toMatch(/Team mode is off/);
        expect(existsSync(join(tasksDir, 'alice', 'phase1_mine'))).toBe(true);

        writeTeamConfig(projectDir, '.rulebook', { enabled: true });
        vi.mocked(process.exit).mockClear();
        await taskReassignCommand('phase1_mine', 'Not Valid');
        expect(process.exit).toHaveBeenCalledWith(1);

        vi.mocked(process.exit).mockClear();
        await taskReassignCommand('phase1_mine', 'bob');
        expect(process.exit).not.toHaveBeenCalled();
        const dest = join(tasksDir, 'bob', 'phase1_mine');
        expect(readJson(join(dest, '.metadata.json')).author).toBe('bob');
        expect(text()).toMatch(/phase1_mine now belongs to bob/);
    });
});

describe('rulebook team enable on a real git repository', () => {
    const user = (name: string): string[] => [
        '-c',
        `user.name=${name}`,
        '-c',
        `user.email=${name.toLowerCase().replace(/\s+/g, '.')}@example.test`,
        '-c',
        'commit.gpgsign=false',
    ];
    const git = (args: string[]): string =>
        execFileSync('git', args, {
            cwd: projectDir,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'pipe'],
        });

    it('infers each creator from git and keeps history through git mv', async () => {
        git(['-c', 'init.defaultBranch=main', 'init', '-q']);
        // Never run git commands against the enclosing repository.
        expect(resolve(git(['rev-parse', '--show-toplevel']).trim())).toBe(resolve(projectDir));

        writeTask(join(tasksDir, 'phase1_alice-task'));
        git(['add', '.']);
        git([...user('Alice Smith'), 'commit', '-q', '-m', 'alice creates a task']);
        writeTask(join(tasksDir, 'phase1_bob-task'));
        git(['add', '.']);
        git([...user('Bob Jones'), 'commit', '-q', '-m', 'bob creates a task']);
        // A later edit by someone else does not change the creator.
        writeFileSync(join(tasksDir, 'phase1_alice-task', 'tasks.md'), renderTasks(['Edited']));
        git(['add', '.']);
        git([...user('Bob Jones'), 'commit', '-q', '-m', 'bob edits alice task']);

        const code = await teamEnableCommand(
            { yes: true },
            { projectRoot: projectDir, identity: { env: { RULEBOOK_USER: 'carol' } }, isTTY: false }
        );
        expect(code).toBe(0);
        expect(text()).toMatch(/phase1_alice-task\s+alice-smith\s+git creator/);
        expect(text()).toMatch(/phase1_bob-task\s+bob-jones\s+git creator/);

        const status = git(['status', '--porcelain', '--', '.rulebook/tasks']);
        expect(status).toMatch(
            /R {2}\.rulebook\/tasks\/phase1_alice-task\/proposal\.md -> \.rulebook\/tasks\/alice-smith\/phase1_alice-task\/proposal\.md/
        );

        git(['add', '-A']);
        git([...user('Carol'), 'commit', '-q', '-m', 'enable team mode']);
        const history = git([
            'log',
            '--follow',
            '--format=%an',
            '--',
            '.rulebook/tasks/alice-smith/phase1_alice-task/proposal.md',
        ])
            .trim()
            .split(/\r?\n/);
        expect(history[history.length - 1]).toBe('Alice Smith');
        expect(
            readJson(join(tasksDir, 'bob-jones', 'phase1_bob-task', '.metadata.json')).author
        ).toBe('bob-jones');
    });
});
