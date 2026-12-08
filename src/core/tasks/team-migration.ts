/**
 * Team mode migration (docs/analysis/teams-mode/04-config-enable-update.md):
 * plan and apply the move of flat tasks `tasks/<id>/` into author folders
 * `tasks/<handle>/<id>/` (`rulebook team enable`, and the stray offer of
 * `rulebook update`), the move back (`rulebook team disable`), and the
 * `tasks.team` config write.
 *
 * Planning is pure apart from reads (file system, an injected git runner), so
 * the CLI prints the plan before anything moves and tests need no real git.
 */

import { execFileSync } from 'child_process';
import {
    existsSync,
    readdirSync,
    readFileSync,
    renameSync,
    rmdirSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'fs';
import { join, relative, sep } from 'path';
import { slugifyHandle, validateHandle } from './identity.js';
import { TaskMetadataWriteError, type TaskManager } from './task-manager.js';

/** Oldest rulebook that reads the per-author layout; stored as `tasks.team.minVersion`. */
export const TEAM_MIN_VERSION = '7.6.0';

const TASKS_DIR = 'tasks';
const ARCHIVE_DIR = 'archive';
const CONFIG_FILE = 'rulebook.json';
const README_FILE = 'README.md';
const METADATA_FILE = '.metadata.json';
const PHASE_PREFIX_REGEX = /^phase\d+[a-z]?_/;
/** A top-level folder holding one of these is a task, not a handle folder. */
const TASK_MARKERS = ['proposal.md', 'tasks.md', METADATA_FILE];
const GIT_TIMEOUT_MS = 15000;

/**
 * Runs `git <args>` in the project root and returns stdout. Throws when git is
 * missing, the folder is not a repository, or the command fails.
 */
export type GitRunner = (args: string[]) => string;

/** The real git runner for `projectRoot`. */
export function createGitRunner(projectRoot: string): GitRunner {
    return (args) =>
        execFileSync('git', args, {
            cwd: projectRoot,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: GIT_TIMEOUT_MS,
            maxBuffer: 32 * 1024 * 1024,
        });
}

/** `tasks.team` as stored in `rulebook.json`. */
export interface TeamConfig {
    enabled?: boolean;
    minVersion?: string;
}

function configPath(projectRoot: string, rulebookDir: string): string {
    return join(projectRoot, rulebookDir, CONFIG_FILE);
}

function readConfigObject(path: string): Record<string, unknown> {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf-8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        throw new Error(`${path} is not a JSON object`);
    }
    return parsed as Record<string, unknown>;
}

function asRecord(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
}

/**
 * `tasks.team` from `<rulebookDir>/rulebook.json`; undefined when the key is
 * absent or the file is missing or unreadable (the mode was never decided).
 */
export function readTeamConfig(projectRoot: string, rulebookDir: string): TeamConfig | undefined {
    let config: Record<string, unknown>;
    try {
        config = readConfigObject(configPath(projectRoot, rulebookDir));
    } catch {
        return undefined;
    }
    const team = asRecord(config.tasks).team;
    if (team === undefined) return undefined;
    const raw = asRecord(team);
    return {
        ...(typeof raw.enabled === 'boolean' ? { enabled: raw.enabled } : {}),
        ...(typeof raw.minVersion === 'string' ? { minVersion: raw.minVersion } : {}),
    };
}

/**
 * Write `tasks.team` into `<rulebookDir>/rulebook.json`, keeping every other
 * key, every other `tasks.*` key (`backend`, `repo`, `label`) and the other
 * `tasks.team` keys. Throws when the config file is missing or not a JSON
 * object (run `rulebook init` first).
 */
export function writeTeamConfig(projectRoot: string, rulebookDir: string, team: TeamConfig): void {
    const path = configPath(projectRoot, rulebookDir);
    if (!existsSync(path)) {
        throw new Error(`${relative(projectRoot, path)} not found: run "rulebook init" first`);
    }
    const config = readConfigObject(path);
    const tasks = asRecord(config.tasks);
    const next = {
        ...config,
        tasks: { ...tasks, team: { ...asRecord(tasks.team), ...team } },
    };
    writeFileSync(path, JSON.stringify(next, null, 2));
}

/** -1, 0 or 1 comparing dotted numeric versions (`7.6.0` vs `7.10.1`); suffixes are ignored. */
export function compareVersions(a: string, b: string): number {
    const parts = (v: string): number[] =>
        v
            .split('-')[0]
            .split('.')
            .map((p) => parseInt(p, 10) || 0);
    const pa = parts(a);
    const pb = parts(b);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (d !== 0) return d < 0 ? -1 : 1;
    }
    return 0;
}

/** A task folder directly under `tasks/` (the pre-team layout). */
export interface FlatTask {
    id: string;
    /** Has the `phase<N>_` prefix; only these read as tasks once team mode is on. */
    prefixed: boolean;
    /** The name is a valid handle, so team mode would misread it as a handle folder. */
    looksLikeHandle: boolean;
}

function isDir(path: string): boolean {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
}

/**
 * Flat tasks: top-level folders of `tasks/` holding a task file
 * (`proposal.md`, `tasks.md` or `.metadata.json`). Handle folders, `archive`
 * and dot-dirs never match, so this works in either mode and after a partial
 * migration. Sorted by id.
 */
export function listFlatTasks(tasksPath: string): FlatTask[] {
    if (!isDir(tasksPath)) return [];
    return readdirSync(tasksPath, { withFileTypes: true })
        .filter(
            (e) =>
                e.isDirectory() &&
                e.name !== ARCHIVE_DIR &&
                !e.name.startsWith('.') &&
                TASK_MARKERS.some((m) => existsSync(join(tasksPath, e.name, m)))
        )
        .map((e) => ({
            id: e.name,
            prefixed: PHASE_PREFIX_REGEX.test(e.name),
            looksLikeHandle: validateHandle(e.name).valid,
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
}

/** A task inside a handle folder: `tasks/<handle>/<id>/`. */
export interface NestedTask {
    id: string;
    handle: string;
}

/** Tasks in handle folders (valid-handle top-level folders that are not tasks themselves). */
export function listNestedTasks(tasksPath: string): NestedTask[] {
    if (!isDir(tasksPath)) return [];
    const flat = new Set(listFlatTasks(tasksPath).map((t) => t.id));
    const out: NestedTask[] = [];
    for (const entry of readdirSync(tasksPath, { withFileTypes: true })) {
        if (!entry.isDirectory() || flat.has(entry.name)) continue;
        if (PHASE_PREFIX_REGEX.test(entry.name) || !validateHandle(entry.name).valid) continue;
        for (const child of readdirSync(join(tasksPath, entry.name), { withFileTypes: true })) {
            if (child.isDirectory() && !child.name.startsWith('.')) {
                out.push({ id: child.name, handle: entry.name });
            }
        }
    }
    return out.sort((a, b) => a.handle.localeCompare(b.handle) || a.id.localeCompare(b.id));
}

/** Forward-slash path of `path` relative to the project root (git pathspec form). */
function gitPath(projectRoot: string, path: string): string {
    return relative(projectRoot, path).split(sep).join('/');
}

/**
 * Every tracked path prefix under `tasks/` (`<id>`, `<handle>`, `<handle>/<id>`, ...),
 * from one `git ls-files`. Empty without git.
 */
function trackedPrefixes(
    projectRoot: string,
    tasksPath: string,
    git: GitRunner | null
): Set<string> {
    const out = new Set<string>();
    if (!git) return out;
    const base = gitPath(projectRoot, tasksPath);
    const listing = git(['ls-files', '-z', '--', base]);
    for (const file of listing.split('\0')) {
        if (!file.startsWith(`${base}/`)) continue;
        const segments = file.slice(base.length + 1).split('/');
        for (let i = 1; i < segments.length; i++) out.add(segments.slice(0, i).join('/'));
    }
    return out;
}

/** Who runs the migration: my handle and my git `user.name` / `user.email`. */
export interface MigrationSelf {
    handle: string | null;
    name: string | null;
    email: string | null;
}

/**
 * The git author who added `<task>/proposal.md`, as a handle: my handle when
 * that author is me (same name as my git `user.name`, or same email as my
 * `user.email`; so a handle chosen with `whoami --set` wins over the
 * slugified name), else the author name slugified. Null when git does not
 * know the file or the name gives no valid handle.
 */
export function inferCreator(
    projectRoot: string,
    taskDir: string,
    git: GitRunner,
    self: MigrationSelf | null = null
): string | null {
    let out: string;
    try {
        out = git([
            'log',
            '--diff-filter=A',
            '--format=%an%x00%ae',
            '--',
            gitPath(projectRoot, join(taskDir, 'proposal.md')),
        ]);
    } catch {
        return null;
    }
    const authors = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    const oldest = authors[authors.length - 1];
    if (!oldest) return null;
    const [name = '', email = ''] = oldest.split('\0').map((part) => part.trim());
    if (
        self?.handle &&
        ((self.name !== null && name === self.name) ||
            (self.email !== null &&
                email !== '' &&
                email.toLowerCase() === self.email.toLowerCase()))
    ) {
        return self.handle;
    }
    return name ? slugifyHandle(name) : null;
}

/** My git `user.name` and `user.email` (null when unset or git fails). */
function readSelf(handle: string | null, git: GitRunner): MigrationSelf {
    const read = (key: string): string | null => {
        try {
            return git(['config', '--get', key]).trim() || null;
        } catch {
            return null;
        }
    };
    return { handle, name: read('user.name'), email: read('user.email') };
}

/**
 * The author recorded in a flat task's `.metadata.json` (`author`, else
 * `createdBy`) when it is a valid handle; null without one. A task moved back
 * flat by `team disable` keeps its author there, so re-enabling restores it.
 */
function metadataAuthor(taskDir: string): string | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(readFileSync(join(taskDir, METADATA_FILE), 'utf-8'));
    } catch {
        return null;
    }
    const meta = asRecord(parsed);
    for (const value of [meta.author, meta.createdBy]) {
        if (typeof value === 'string' && validateHandle(value).valid) return value;
    }
    return null;
}

/** Where a planned handle came from. */
export type PlanSource = 'assign' | 'metadata' | 'git' | 'me';

export interface PlanEntry {
    id: string;
    handle: string;
    source: PlanSource;
    looksLikeHandle: boolean;
    /** Tracked by git: moved with `git mv`, else a plain rename. */
    tracked: boolean;
}

export interface MigrationPlan {
    entries: PlanEntry[];
    /** Blocking: when non-empty, nothing may move. */
    problems: string[];
}

export interface PlanInput {
    projectRoot: string;
    rulebookDir: string;
    /** Handle of whoever runs the migration (fallback author); null when unknown. */
    me: string | null;
    /** `--assign <id>=<handle>` overrides (see parseAssignments). */
    assign?: ReadonlyMap<string, string>;
    /** null when the project is not a git repository. */
    git: GitRunner | null;
}

/**
 * Parse `--assign id=handle` values into a Map (so a task named `toString`
 * or `constructor` never reads a prototype key); throws on a malformed one.
 */
export function parseAssignments(values: readonly string[] = []): Map<string, string> {
    const out = new Map<string, string>();
    for (const value of values) {
        const eq = value.indexOf('=');
        const id = value.slice(0, eq).trim();
        const handle = value.slice(eq + 1).trim();
        if (eq <= 0 || !id || !handle) {
            throw new Error(`--assign "${value}" must be <task-id>=<handle>`);
        }
        out.set(id, handle);
    }
    return out;
}

/**
 * Plan the move of every flat task to `tasks/<handle>/<id>/`. The handle is
 * the `--assign` override, else the author recorded in the task's metadata
 * (`author`, else `createdBy`), else the git creator of its `proposal.md`,
 * else `me`. Anything that would make a move fail or lose a task is a
 * blocking problem: a bad handle, an `--assign` for no flat task, an id that
 * already exists in a handle folder, a task or another top-level folder whose
 * name equals a target handle ignoring case (Windows and macOS would merge
 * them), and an unknown fallback author.
 */
export function planTeamMigration(input: PlanInput): MigrationPlan {
    const tasksPath = join(input.projectRoot, input.rulebookDir, TASKS_DIR);
    const assign: ReadonlyMap<string, string> = input.assign ?? new Map<string, string>();
    const flats = listFlatTasks(tasksPath);
    const problems: string[] = [];

    const flatIds = new Set(flats.map((t) => t.id));
    for (const [id, handle] of assign) {
        if (!flatIds.has(id)) problems.push(`--assign ${id}=${handle}: no flat task "${id}"`);
        const check = validateHandle(handle);
        if (!check.valid) problems.push(`--assign ${id}=${handle}: ${check.error}`);
    }

    const tracked = trackedPrefixes(input.projectRoot, tasksPath, input.git);
    const nested = listNestedTasks(tasksPath);
    const entries: PlanEntry[] = [];
    let self: MigrationSelf | null = null;
    for (const task of flats) {
        const isTracked = tracked.has(task.id);
        let handle: string | null = null;
        let source: PlanSource = 'me';
        const assigned = assign.get(task.id);
        const recorded = metadataAuthor(join(tasksPath, task.id));
        if (assigned !== undefined) {
            handle = assigned;
            source = 'assign';
        } else if (recorded) {
            handle = recorded;
            source = 'metadata';
        } else if (input.git && isTracked) {
            self ??= readSelf(input.me, input.git);
            handle = inferCreator(input.projectRoot, join(tasksPath, task.id), input.git, self);
            if (handle) source = 'git';
        }
        if (!handle) {
            handle = input.me;
            source = 'me';
        }
        if (!handle) {
            problems.push(
                `${task.id}: git cannot attribute it and your handle is not set (rulebook team whoami --set <handle>, or --assign ${task.id}=<handle>)`
            );
            continue;
        }
        const lower = task.id.toLowerCase();
        const clash = nested.find((n) => n.id.toLowerCase() === lower);
        if (clash) {
            problems.push(
                `${task.id}: tasks/${clash.handle}/${clash.id} already exists (task ids are unique project-wide)`
            );
        }
        entries.push({
            id: task.id,
            handle,
            source,
            looksLikeHandle: task.looksLikeHandle,
            tracked: isTracked,
        });
    }

    // Case-insensitive: on Windows and macOS `tasks/Bob` and `tasks/bob` are
    // one folder, so a move into "bob" would land inside it.
    const handles = new Set(entries.map((e) => e.handle.toLowerCase()));
    const flatLower = new Set(flats.map((t) => t.id.toLowerCase()));
    for (const task of flats) {
        if (handles.has(task.id.toLowerCase())) {
            problems.push(
                `tasks/${task.id} is a task named like the target handle "${task.id.toLowerCase()}"; give the tasks going to "${task.id.toLowerCase()}" another handle (--assign) or rename the task first`
            );
        }
    }
    for (const name of topLevelFolders(tasksPath)) {
        const lower = name.toLowerCase();
        if (name !== lower && handles.has(lower) && !flatLower.has(lower)) {
            problems.push(
                `tasks/${name} differs from the target handle "${lower}" only in case (one folder on Windows and macOS); rename it to "${lower}" or give those tasks another handle`
            );
        }
    }

    return { entries, problems };
}

/** Names of the folders directly under `tasks/`. */
function topLevelFolders(tasksPath: string): string[] {
    if (!isDir(tasksPath)) return [];
    return readdirSync(tasksPath, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name);
}

/** The `rename` passed to `moveTask`: `git mv` for tracked folders, else a plain rename. */
function mover(
    projectRoot: string,
    tracked: boolean,
    git: GitRunner | null
): (from: string, to: string) => void {
    if (!tracked || !git) return renameSync;
    return (from, to) => {
        git(['mv', gitPath(projectRoot, from), gitPath(projectRoot, to)]);
    };
}

/** Raised when a migration stops part-way; `done` lists the ids already moved. */
export class TeamMigrationError extends Error {
    readonly done: string[];

    constructor(message: string, done: string[]) {
        super(message);
        this.name = 'TeamMigrationError';
        this.done = done;
    }
}

/**
 * Move every planned task to its handle folder through `moveTask` (which
 * writes `author` into the metadata), with `git mv` for tracked folders so
 * the move is staged as a rename. Refuses a plan with problems. Does not
 * touch the config or regenerate README/STATE. On a failure, throws
 * TeamMigrationError naming what already moved; the rest stay flat, so
 * running the migration again picks them up. A task whose folder moved but
 * whose metadata could not be written counts as moved, and the error says so.
 */
export async function applyTeamMigration(
    tm: TaskManager,
    plan: MigrationPlan,
    projectRoot: string,
    git: GitRunner | null
): Promise<string[]> {
    if (plan.problems.length > 0) {
        throw new Error(`The plan has ${plan.problems.length} problem(s); nothing was moved`);
    }
    const done: string[] = [];
    for (const entry of plan.entries) {
        try {
            await tm.moveTask(entry.id, entry.handle, mover(projectRoot, entry.tracked, git));
        } catch (err) {
            if (err instanceof TaskMetadataWriteError) {
                done.push(entry.id);
                throw new TeamMigrationError(
                    `Stopped after ${entry.id} (${done.length} of ${plan.entries.length} moved): ${err.message}`,
                    done
                );
            }
            throw new TeamMigrationError(
                `Stopped at ${entry.id} (${done.length} of ${plan.entries.length} moved): ${
                    err instanceof Error ? err.message : String(err)
                }`,
                done
            );
        }
        done.push(entry.id);
    }
    return done;
}

export interface DisablePlan {
    entries: Array<NestedTask & { tracked: boolean }>;
    /** Blocking: when non-empty, nothing may move. */
    problems: string[];
}

/**
 * Plan the move of every task in a handle folder back to `tasks/<id>/`.
 * Blocking problems: an id without a phase prefix (a flat folder of that name
 * would read as a handle folder), an id that exists flat already, and the
 * same id in two handle folders.
 */
export function planTeamDisable(
    projectRoot: string,
    rulebookDir: string,
    git: GitRunner | null
): DisablePlan {
    const tasksPath = join(projectRoot, rulebookDir, TASKS_DIR);
    const nested = listNestedTasks(tasksPath);
    const tracked = trackedPrefixes(projectRoot, tasksPath, git);
    const flat = new Set(listFlatTasks(tasksPath).map((t) => t.id.toLowerCase()));
    const problems: string[] = [];
    const seen = new Map<string, string>();
    for (const task of nested) {
        const where = `tasks/${task.handle}/${task.id}`;
        if (!PHASE_PREFIX_REGEX.test(task.id)) {
            problems.push(`${where}: no phase prefix, so it cannot live flat`);
        }
        const lower = task.id.toLowerCase();
        if (flat.has(lower)) problems.push(`${where}: tasks/${task.id} already exists`);
        const other = seen.get(lower);
        if (other) problems.push(`${where}: the same id is also in tasks/${other}/`);
        seen.set(lower, task.handle);
    }
    return {
        entries: nested.map((t) => ({ ...t, tracked: tracked.has(`${t.handle}/${t.id}`) })),
        problems,
    };
}

/**
 * Move every planned task back flat (`moveTask(id, null)`, git mv when
 * tracked), then drop handle folders left empty (an auto-generated
 * README.md alone counts as empty). Refuses a plan with problems; on a
 * failure throws TeamMigrationError naming what already moved.
 */
export async function applyTeamDisable(
    tm: TaskManager,
    plan: DisablePlan,
    projectRoot: string,
    rulebookDir: string,
    git: GitRunner | null
): Promise<string[]> {
    if (plan.problems.length > 0) {
        throw new Error(`The plan has ${plan.problems.length} problem(s); nothing was moved`);
    }
    const done: string[] = [];
    for (const entry of plan.entries) {
        try {
            await tm.moveTask(entry.id, null, mover(projectRoot, entry.tracked, git));
        } catch (err) {
            throw new TeamMigrationError(
                `Stopped at ${entry.id} (${done.length} of ${plan.entries.length} moved): ${
                    err instanceof Error ? err.message : String(err)
                }`,
                done
            );
        }
        done.push(entry.id);
    }
    const tasksPath = join(projectRoot, rulebookDir, TASKS_DIR);
    for (const handle of new Set(plan.entries.map((e) => e.handle))) {
        const dir = join(tasksPath, handle);
        if (!isDir(dir)) continue;
        const left = readdirSync(dir);
        if (left.length === 1 && left[0] === README_FILE) {
            rmSync(join(dir, README_FILE), { force: true });
        }
        if (readdirSync(dir).length === 0) rmdirSync(dir);
    }
    return done;
}
