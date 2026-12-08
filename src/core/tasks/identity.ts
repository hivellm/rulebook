/**
 * Who is the author (team mode, docs/analysis/teams-mode/03-identity.md).
 *
 * A handle is a short lowercase slug used as a folder name under
 * `tasks/<handle>/`. It is resolved in this order, first hit wins:
 *
 * 1. `RULEBOOK_USER` environment variable (CI, containers, agents).
 * 2. `git config --get rulebook.user` — per clone, never pushed.
 * 3. Nothing: the caller gets a suggestion slugified from `git config
 *    user.name`, which is offered for confirmation and never used silently.
 *
 * The handle never goes into `rulebook.json` (committed, so it would be the
 * same for every clone). What git gives (a handle, or none) is cached per
 * process and per project root until the repository's git config file
 * changes, so a handle saved by another process (`rulebook team whoami --set`)
 * is picked up on the next call; when that file cannot be found, the entry
 * lives NO_CONFIG_TTL_MS. `RULEBOOK_USER` is read on every call.
 */

import { execFileSync } from 'child_process';
import { readFileSync, statSync } from 'fs';
import { dirname, join, resolve } from 'path';

/** Same rule as TaskManager's phase prefix: a handle must never look like a task id. */
const PHASE_PREFIX_REGEX = /^phase\d+[a-z]?_/;
const HANDLE_REGEX = /^[a-z0-9][a-z0-9-]{0,38}$/;
const HANDLE_MAX_LENGTH = 39;
const RESERVED_HANDLES = ['archive', 'readme'];
const GIT_TIMEOUT_MS = 2000;
/** Lifetime of a cached identity when the repository's git config file is not found. */
const NO_CONFIG_TTL_MS = 5000;

/** Environment variable that overrides every other identity source. */
export const RULEBOOK_USER_ENV = 'RULEBOOK_USER';
/** Local git config key holding the handle for one clone. */
export const RULEBOOK_USER_GIT_KEY = 'rulebook.user';

export interface HandleValidation {
    valid: boolean;
    error?: string;
}

/**
 * Check that a handle is safe as a folder name and cannot be confused with a
 * task: `^[a-z0-9][a-z0-9-]{0,38}$`, not phase-prefixed, not `archive` or
 * `readme`.
 */
export function validateHandle(handle: string): HandleValidation {
    if (typeof handle !== 'string' || !HANDLE_REGEX.test(handle)) {
        return {
            valid: false,
            error: `Handle "${String(handle)}" must be 1-39 characters of lowercase letters, digits and "-", starting with a letter or digit (e.g. jane-doe)`,
        };
    }
    if (PHASE_PREFIX_REGEX.test(handle)) {
        return {
            valid: false,
            error: `Handle "${handle}" must not start with a phase prefix (phase<N>_)`,
        };
    }
    if (RESERVED_HANDLES.includes(handle)) {
        return { valid: false, error: `Handle "${handle}" is reserved` };
    }
    return { valid: true };
}

/**
 * Turn a display name into a handle candidate ("Jane Doe" → `jane-doe`,
 * "José Álvares" → `jose-alvares`). Returns null when nothing valid is left.
 */
export function slugifyHandle(name: string): string | null {
    const slug = name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, HANDLE_MAX_LENGTH)
        .replace(/-+$/, '');
    return slug && validateHandle(slug).valid ? slug : null;
}

/** Where an identity came from. */
export type IdentitySource = 'env' | 'git-config';

export type ResolvedIdentity =
    { handle: string; source: IdentitySource } | { handle: null; suggested: string | null };

/**
 * Injectable side effects, for tests. `git` runs `git <args>` in the project
 * root and returns trimmed stdout; it throws when git fails or the key is unset.
 */
export interface IdentityDeps {
    env?: Readonly<Record<string, string | undefined>>;
    git?: (args: string[]) => string;
    /** Clock for the cache lifetime (ms); defaults to `Date.now`. */
    now?: () => number;
}

interface CacheEntry {
    identity: ResolvedIdentity;
    /** Fingerprint of the repo's git config file when cached; null = not found (TTL applies). */
    stamp: string | null;
    at: number;
}

const cache = new Map<string, CacheEntry>();

/** Forget every cached identity (tests, or after the handle changes). */
export function clearIdentityCache(): void {
    cache.clear();
}

/**
 * The config file of the git repository holding `projectRoot`, found without
 * running git: walks up to the nearest `.git`. A `.git` folder holds `config`;
 * a `.git` file (worktree, submodule) points at the git dir with `gitdir:`,
 * and a worktree's `commondir` names the shared dir that holds the config.
 * Null when no repository is found.
 */
export function gitConfigPath(projectRoot: string): string | null {
    let current = resolve(projectRoot);
    while (true) {
        const dotGit = join(current, '.git');
        try {
            const stats = statSync(dotGit);
            if (stats.isDirectory()) return join(dotGit, 'config');
            if (stats.isFile()) return configFromGitFile(dotGit, current);
        } catch {
            // no .git here: keep walking up
        }
        const parent = dirname(current);
        if (parent === current) return null;
        current = parent;
    }
}

function configFromGitFile(dotGit: string, dir: string): string | null {
    let gitDir: string;
    try {
        const match = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf-8'));
        if (!match) return null;
        gitDir = resolve(dir, match[1].trim());
    } catch {
        return null;
    }
    try {
        return join(
            resolve(gitDir, readFileSync(join(gitDir, 'commondir'), 'utf-8').trim()),
            'config'
        );
    } catch {
        return join(gitDir, 'config'); // not a worktree: the git dir holds the config
    }
}

/** Path, mtime, size and inode of the repo's git config file; null when there is none. */
function configStamp(projectRoot: string): string | null {
    const path = gitConfigPath(projectRoot);
    if (!path) return null;
    try {
        const stats = statSync(path);
        return `${path}|${stats.mtimeMs}|${stats.size}|${stats.ino}`;
    } catch {
        return null;
    }
}

function defaultGit(projectRoot: string): (args: string[]) => string {
    return (args) =>
        execFileSync('git', args, {
            cwd: projectRoot,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: GIT_TIMEOUT_MS,
        }).trim();
}

/** A git read where any failure (no git, not a repo, key unset, timeout) means "unset". */
function readGit(git: (args: string[]) => string, args: string[]): string | null {
    try {
        return git(args).trim() || null;
    } catch {
        return null;
    }
}

/**
 * Resolve the developer's handle for `projectRoot`. Throws only when a source
 * holds an invalid handle (the message names the source); an unset identity is
 * `{ handle: null, suggested }`.
 */
export function resolveIdentity(projectRoot: string, deps: IdentityDeps = {}): ResolvedIdentity {
    const env = deps.env ?? process.env;
    const fromEnv = env[RULEBOOK_USER_ENV]?.trim();
    if (fromEnv) {
        const check = validateHandle(fromEnv);
        if (!check.valid) {
            throw new Error(`${RULEBOOK_USER_ENV} is not a valid handle: ${check.error}`);
        }
        return { handle: fromEnv, source: 'env' };
    }

    // From here on the answer depends only on git config: cache it (a miss
    // too) until the repo's config file changes, or for a short TTL without one.
    const key = resolve(projectRoot);
    const now = (deps.now ?? Date.now)();
    const stamp = configStamp(projectRoot);
    const cached = cache.get(key);
    if (
        cached &&
        cached.stamp === stamp &&
        (stamp !== null || now - cached.at < NO_CONFIG_TTL_MS)
    ) {
        return { ...cached.identity };
    }

    const git = deps.git ?? defaultGit(projectRoot);
    const fromGit = readGit(git, ['config', '--get', RULEBOOK_USER_GIT_KEY]);
    let identity: ResolvedIdentity;
    if (fromGit) {
        const check = validateHandle(fromGit);
        if (!check.valid) {
            throw new Error(
                `git config ${RULEBOOK_USER_GIT_KEY} is not a valid handle: ${check.error}`
            );
        }
        identity = { handle: fromGit, source: 'git-config' };
    } else {
        const userName = readGit(git, ['config', '--get', 'user.name']);
        identity = { handle: null, suggested: userName ? slugifyHandle(userName) : null };
    }
    cache.set(key, { identity, stamp, at: now });
    return { ...identity };
}

/**
 * Save `handle` for this clone with `git config rulebook.user <handle>` (local
 * repo config, never pushed). Throws on an invalid handle or a git failure.
 * The cached identity for `projectRoot` is dropped, so the next resolve applies
 * the normal order (a set `RULEBOOK_USER` still wins).
 */
export function setIdentity(projectRoot: string, handle: string, deps: IdentityDeps = {}): void {
    const check = validateHandle(handle);
    if (!check.valid) {
        throw new Error(check.error);
    }
    const git = deps.git ?? defaultGit(projectRoot);
    try {
        git(['config', RULEBOOK_USER_GIT_KEY, handle]);
    } catch (err) {
        throw new Error(
            `Could not save the handle with "git config ${RULEBOOK_USER_GIT_KEY} ${handle}": ${
                err instanceof Error ? err.message : String(err)
            }`
        );
    }
    cache.delete(resolve(projectRoot));
}

/**
 * Raised when team mode needs an author (creating a task) and no handle
 * resolves. Carries what an agent needs to fix it: a suggestion to offer the
 * developer and the command that saves the answer.
 */
export class AuthorUnknownError extends Error {
    readonly code = 'author-unknown';
    readonly fix = 'rulebook team whoami --set <handle>';
    readonly suggested: string | null;

    constructor(suggested: string | null) {
        super(
            `author-unknown: team mode needs your handle and none is set. Ask the developer which handle to use${
                suggested ? ` (suggested: ${suggested})` : ''
            }, run "rulebook team whoami --set <handle>", then retry.`
        );
        this.name = 'AuthorUnknownError';
        this.suggested = suggested;
    }
}
