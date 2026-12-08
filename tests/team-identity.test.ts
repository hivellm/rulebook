import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { mkdirSync, rmSync, utimesSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
    AuthorUnknownError,
    clearIdentityCache,
    gitConfigPath,
    resolveIdentity,
    setIdentity,
    slugifyHandle,
    validateHandle,
    type IdentityDeps,
} from '../src/core/tasks/identity.js';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

/** A fake `git` driven by a key → value map; unset keys throw like real git (exit 1). */
function fakeGit(config: Record<string, string>, calls: string[][] = []): IdentityDeps['git'] {
    return (args) => {
        calls.push(args);
        if (args[0] === 'config' && args[1] === '--get' && args[2] in config) {
            return `${config[args[2]]}\n`;
        }
        if (args[0] === 'config' && args.length === 3 && args[1] !== '--get') {
            config[args[1]] = args[2];
            return '';
        }
        throw new Error('git: key not set');
    };
}

const ROOT = '/project/a';

beforeEach(() => {
    clearIdentityCache();
});

describe('validateHandle', () => {
    it.each(['a', 'jane-doe', '0x', 'dev-42', 'a'.repeat(39), 'phase1-x'])('accepts %j', (h) => {
        expect(validateHandle(h)).toEqual({ valid: true });
    });

    it.each(['', 'Jane', '-jane', 'jane_doe', 'a'.repeat(40), 'jane doe', 'jane.doe', '../x'])(
        'rejects %j',
        (h) => {
            const result = validateHandle(h);
            expect(result.valid).toBe(false);
            expect(result.error).toMatch(/Handle/);
        }
    );

    it('rejects a phase-prefixed name and reserved names', () => {
        expect(validateHandle('phase1_x').valid).toBe(false);
        expect(validateHandle('archive')).toEqual({
            valid: false,
            error: 'Handle "archive" is reserved',
        });
        expect(validateHandle('readme').valid).toBe(false);
    });
});

describe('slugifyHandle', () => {
    it.each([
        ['Jane Doe', 'jane-doe'],
        ['José Álvares', 'jose-alvares'],
        ['  --Ünïcödé__Name-- ', 'unicode-name'],
        ['ANDRE', 'andre'],
        ['O’Brien, Pat', 'o-brien-pat'],
    ])('%j → %j', (name, slug) => {
        expect(slugifyHandle(name)).toBe(slug);
    });

    it('cuts to 39 characters without a trailing dash', () => {
        const slug = slugifyHandle(`${'a'.repeat(38)} bcdef`);
        expect(slug).toBe('a'.repeat(38));
        expect(slugifyHandle('x'.repeat(60))).toBe('x'.repeat(39));
    });

    it('returns null when nothing valid is left', () => {
        expect(slugifyHandle('')).toBeNull();
        expect(slugifyHandle('!!! ???')).toBeNull();
        expect(slugifyHandle('Archive')).toBeNull();
        expect(slugifyHandle('README')).toBeNull();
    });
});

describe('resolveIdentity', () => {
    it('RULEBOOK_USER wins over git config', () => {
        const calls: string[][] = [];
        const id = resolveIdentity(ROOT, {
            env: { RULEBOOK_USER: ' alice ' },
            git: fakeGit({ 'rulebook.user': 'bob' }, calls),
        });
        expect(id).toEqual({ handle: 'alice', source: 'env' });
        expect(calls).toEqual([]);
    });

    it('an invalid RULEBOOK_USER is an error naming the variable', () => {
        expect(() =>
            resolveIdentity(ROOT, { env: { RULEBOOK_USER: 'Jane Doe' }, git: fakeGit({}) })
        ).toThrow(/RULEBOOK_USER is not a valid handle/);
    });

    it('falls back to git config rulebook.user', () => {
        const calls: string[][] = [];
        const id = resolveIdentity(ROOT, {
            env: {},
            git: fakeGit({ 'rulebook.user': 'bob', 'user.name': 'Robert' }, calls),
        });
        expect(id).toEqual({ handle: 'bob', source: 'git-config' });
        expect(calls).toEqual([['config', '--get', 'rulebook.user']]);
    });

    it('an invalid git config value is an error naming the key', () => {
        expect(() =>
            resolveIdentity(ROOT, { env: {}, git: fakeGit({ 'rulebook.user': 'Bob!' }) })
        ).toThrow(/git config rulebook.user is not a valid handle/);
    });

    it('never uses user.name silently: unresolved with a suggestion', () => {
        const id = resolveIdentity(ROOT, { env: {}, git: fakeGit({ 'user.name': 'Jane Doe' }) });
        expect(id).toEqual({ handle: null, suggested: 'jane-doe' });
    });

    it('no user.name, or git failing entirely, means no suggestion', () => {
        expect(resolveIdentity(ROOT, { env: {}, git: fakeGit({}) })).toEqual({
            handle: null,
            suggested: null,
        });
        const broken: IdentityDeps['git'] = () => {
            throw new Error('spawn git ENOENT');
        };
        expect(resolveIdentity(ROOT, { env: {}, git: broken })).toEqual({
            handle: null,
            suggested: null,
        });
    });

    it('caches a resolved identity per project root, until cleared', () => {
        const calls: string[][] = [];
        const deps = { env: {}, git: fakeGit({ 'rulebook.user': 'bob' }, calls) };
        resolveIdentity(ROOT, deps);
        resolveIdentity(ROOT, deps);
        expect(calls).toHaveLength(1);
        resolveIdentity('/project/b', deps);
        expect(calls).toHaveLength(2);
        clearIdentityCache();
        resolveIdentity(ROOT, deps);
        expect(calls).toHaveLength(3);
    });

    it('without a git config file, caches a miss too, for a short TTL', () => {
        const config: Record<string, string> = {};
        const calls: string[][] = [];
        let now = 1_000_000;
        const deps = { env: {}, git: fakeGit(config, calls), now: () => now };
        expect(gitConfigPath(ROOT)).toBeNull();
        expect(resolveIdentity(ROOT, deps).handle).toBeNull();
        const spawned = calls.length;
        expect(spawned).toBe(2); // rulebook.user, then user.name for the suggestion
        config['rulebook.user'] = 'carol';
        now += 1000;
        expect(resolveIdentity(ROOT, deps).handle).toBeNull(); // cached miss: no git
        expect(calls).toHaveLength(spawned);
        now += 10_000;
        expect(resolveIdentity(ROOT, deps)).toEqual({ handle: 'carol', source: 'git-config' });
    });

    it('RULEBOOK_USER is read on every call, whatever is cached', () => {
        const deps = {
            env: {} as Record<string, string>,
            git: fakeGit({ 'rulebook.user': 'bob' }),
        };
        expect(resolveIdentity(ROOT, deps).handle).toBe('bob');
        deps.env.RULEBOOK_USER = 'zed';
        expect(resolveIdentity(ROOT, deps)).toEqual({ handle: 'zed', source: 'env' });
        delete deps.env.RULEBOOK_USER;
        expect(resolveIdentity(ROOT, deps).handle).toBe('bob');
    });
});

describe('resolveIdentity cache with a repository git config', () => {
    let repo: string;

    beforeEach(() => {
        repo = fixtureDir('team-identity');
    });

    afterEach(() => {
        rmSync(repo, { recursive: true, force: true });
    });

    afterAll(removeFixturesRootIfEmpty);

    /** Rewrite a git config file and move its mtime, as `git config <key> <value>` does. */
    function touchConfig(path: string, content: string, mtime: Date): void {
        writeFileSync(path, content);
        utimesSync(path, mtime, mtime);
    }

    it('keeps a cached miss or hit until the .git/config file changes (no TTL)', () => {
        const configFile = join(repo, '.git', 'config');
        mkdirSync(join(repo, '.git'));
        touchConfig(configFile, '[core]\n', new Date('2026-01-01T00:00:00Z'));
        expect(gitConfigPath(join(repo, 'sub', 'dir'))).toBe(configFile);

        const config: Record<string, string> = {};
        const calls: string[][] = [];
        let now = 0;
        const deps = { env: {}, git: fakeGit(config, calls), now: () => now };
        expect(resolveIdentity(repo, deps).handle).toBeNull();
        const spawned = calls.length;
        now += 60 * 60 * 1000; // an hour later, file unchanged: still cached
        expect(resolveIdentity(repo, deps).handle).toBeNull();
        expect(calls).toHaveLength(spawned);

        // Another process runs `rulebook team whoami --set dana`.
        config['rulebook.user'] = 'dana';
        touchConfig(
            configFile,
            '[core]\n[rulebook]\n\tuser = dana\n',
            new Date('2026-01-02T00:00:00Z')
        );
        expect(resolveIdentity(repo, deps)).toEqual({ handle: 'dana', source: 'git-config' });
        const afterHit = calls.length;
        expect(resolveIdentity(repo, deps).handle).toBe('dana');
        expect(calls).toHaveLength(afterHit);
    });

    it('follows a .git file (worktree) to the shared config named by commondir', () => {
        const common = join(repo, 'main', '.git');
        const worktreeGitDir = join(common, 'worktrees', 'wt');
        mkdirSync(worktreeGitDir, { recursive: true });
        writeFileSync(join(worktreeGitDir, 'commondir'), '../..\n');
        writeFileSync(join(common, 'config'), '[core]\n');
        mkdirSync(join(repo, 'wt'));
        writeFileSync(join(repo, 'wt', '.git'), `gitdir: ${worktreeGitDir}\n`);
        expect(gitConfigPath(join(repo, 'wt'))).toBe(join(common, 'config'));

        // A submodule-style pointer without commondir: the git dir holds the config.
        mkdirSync(join(repo, 'modules', 'sub'), { recursive: true });
        mkdirSync(join(repo, 'sub'));
        writeFileSync(join(repo, 'sub', '.git'), 'gitdir: ../modules/sub\n');
        expect(gitConfigPath(join(repo, 'sub'))).toBe(join(repo, 'modules', 'sub', 'config'));
    });
});

describe('setIdentity', () => {
    it('saves with git config rulebook.user and drops the cached identity', () => {
        const config: Record<string, string> = { 'rulebook.user': 'old' };
        const calls: string[][] = [];
        const deps = { env: {}, git: fakeGit(config, calls) };
        expect(resolveIdentity(ROOT, deps).handle).toBe('old');
        setIdentity(ROOT, 'new-handle', deps);
        expect(calls).toContainEqual(['config', 'rulebook.user', 'new-handle']);
        expect(resolveIdentity(ROOT, deps)).toEqual({ handle: 'new-handle', source: 'git-config' });
    });

    it('rejects an invalid handle without calling git', () => {
        const calls: string[][] = [];
        expect(() => setIdentity(ROOT, 'phase1_x', { env: {}, git: fakeGit({}, calls) })).toThrow(
            /Handle/
        );
        expect(calls).toEqual([]);
    });

    it('reports a git failure', () => {
        const broken: IdentityDeps['git'] = () => {
            throw new Error('not a git repository');
        };
        expect(() => setIdentity(ROOT, 'alice', { git: broken })).toThrow(
            /Could not save the handle .*not a git repository/
        );
    });
});

describe('AuthorUnknownError', () => {
    it('carries code, suggestion and fix, and tells the agent to ask', () => {
        const err = new AuthorUnknownError('jane-doe');
        expect(err).toBeInstanceOf(Error);
        expect(err.name).toBe('AuthorUnknownError');
        expect(err.code).toBe('author-unknown');
        expect(err.suggested).toBe('jane-doe');
        expect(err.fix).toBe('rulebook team whoami --set <handle>');
        expect(err.message).toMatch(/Ask the developer which handle to use/);
        expect(err.message).toMatch(/suggested: jane-doe/);
        expect(err.message).toMatch(/rulebook team whoami --set <handle>/);
    });

    it('works without a suggestion', () => {
        const err = new AuthorUnknownError(null);
        expect(err.suggested).toBeNull();
        expect(err.message).not.toMatch(/suggested/);
    });
});
