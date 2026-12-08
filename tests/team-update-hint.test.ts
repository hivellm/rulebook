import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { renderTasks } from '../src/core/tasks/task-manager.js';
import { clearIdentityCache } from '../src/core/tasks/identity.js';
import type { GitRunner } from '../src/core/tasks/team-migration.js';
import { teamUpdateStep, type TeamCommandDeps } from '../src/cli/commands/team.js';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

let projectDir: string;
let tasksDir: string;
let out: string[];
let gitCalls: string[][];

function setConfig(tasks: Record<string, unknown> | undefined): void {
    writeFileSync(
        join(projectDir, '.rulebook', 'rulebook.json'),
        JSON.stringify({ version: '7.6.0', ...(tasks ? { tasks } : {}) }, null, 2)
    );
}

function writeTask(dir: string): void {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
        join(dir, 'proposal.md'),
        '# Proposal\n\n## Why\nA reason with more than twenty characters\n'
    );
    writeFileSync(join(dir, 'tasks.md'), renderTasks(['Step']));
}

/**
 * git double: `log` prints `authors` (one per line), `ls-files` lists
 * `tracked`, `status` prints `status` (uncommitted changes under tasks/).
 */
function fakeGit(authors: string[], tracked: string[] = [], status = ''): GitRunner {
    return (args) => {
        gitCalls.push(args);
        if (args[0] === 'status') return status;
        if (args[0] === 'ls-files') return tracked.join('\0');
        if (args[0] === 'log') return authors.join('\n');
        throw new Error(`unexpected git ${args.join(' ')}`);
    };
}

function deps(extra: Partial<TeamCommandDeps> = {}): TeamCommandDeps {
    return { identity: { env: { RULEBOOK_USER: 'me' } }, isTTY: false, ...extra };
}

const text = (): string => out.join('\n');

beforeEach(() => {
    projectDir = fixtureDir('team-update');
    tasksDir = join(projectDir, '.rulebook', 'tasks');
    mkdirSync(tasksDir, { recursive: true });
    out = [];
    gitCalls = [];
    clearIdentityCache();
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
        out.push(args.map(String).join(' '));
    });
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
        out.push(args.map(String).join(' '));
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    rmSync(projectDir, { recursive: true, force: true });
});

afterAll(() => removeFixturesRootIfEmpty());

describe('rulebook update: team hint (mode never decided)', () => {
    it('prints one hint line when 2+ people created tasks, with a single git call', async () => {
        setConfig({ backend: 'files' });
        await teamUpdateStep(
            projectDir,
            '.rulebook',
            {},
            deps({ git: fakeGit(['Alice', 'Bob', 'Alice']) })
        );
        expect(out.filter((l) => l.includes('rulebook team enable'))).toHaveLength(1);
        expect(text()).toMatch(/2 people create tasks here/);
        expect(gitCalls).toHaveLength(1);
        expect(gitCalls[0]).toEqual([
            'log',
            '--max-count=500',
            '--format=%an',
            '--',
            '.rulebook/tasks',
        ]);
    });

    it('stays quiet with a single author', async () => {
        setConfig(undefined);
        await teamUpdateStep(
            projectDir,
            '.rulebook',
            {},
            deps({ git: fakeGit(['Alice', 'Alice']) })
        );
        expect(text()).toBe('');
    });

    it('outside a git repository runs no git at all', async () => {
        setConfig(undefined);
        await teamUpdateStep(projectDir, '.rulebook', {}, deps({ git: null }));
        expect(text()).toBe('');
        expect(gitCalls).toHaveLength(0);
    });

    it('is silent once the mode was explicitly turned off', async () => {
        setConfig({ team: { enabled: false } });
        writeTask(join(tasksDir, 'phase1_a'));
        await teamUpdateStep(
            projectDir,
            '.rulebook',
            { yes: true },
            deps({ git: fakeGit(['A', 'B']) })
        );
        expect(text()).toBe('');
        expect(gitCalls).toHaveLength(0);
        expect(existsSync(join(tasksDir, 'phase1_a'))).toBe(true);
    });
});

describe('rulebook update: legacy flat tasks with the mode on', () => {
    beforeEach(() => {
        setConfig({ backend: 'files', team: { enabled: true, minVersion: '7.6.0' } });
        writeTask(join(tasksDir, 'phase1_stray'));
    });

    it('is silent when every task is in an author folder', async () => {
        rmSync(join(tasksDir, 'phase1_stray'), { recursive: true });
        writeTask(join(tasksDir, 'me', 'phase1_ok'));
        await teamUpdateStep(projectDir, '.rulebook', {}, deps({ git: fakeGit([]) }));
        expect(text()).toBe('');
    });

    it('without a terminal and without --yes only lists them', async () => {
        await teamUpdateStep(projectDir, '.rulebook', {}, deps({ git: fakeGit([]) }));
        expect(text()).toMatch(/1 task\(s\) sit outside author folders: phase1_stray/);
        expect(text()).toMatch(/rulebook update --yes, or rulebook team enable/);
        expect(existsSync(join(tasksDir, 'phase1_stray'))).toBe(true);
        expect(gitCalls).toHaveLength(0);
    });

    it('--yes moves them to the inferred author', async () => {
        const git = fakeGit(['Jane Doe'], ['.rulebook/tasks/phase1_stray/proposal.md']);
        // The folder is tracked, so it goes through `git mv` (a plain rename here).
        const withMv: GitRunner = (args) => {
            if (args[0] === 'mv') {
                gitCalls.push(args);
                renameSync(join(projectDir, args[1]), join(projectDir, args[2]));
                return '';
            }
            return git(args);
        };
        await teamUpdateStep(projectDir, '.rulebook', { yes: true }, deps({ git: withMv }));
        const dest = join(tasksDir, 'jane-doe', 'phase1_stray');
        expect(existsSync(join(dest, 'proposal.md'))).toBe(true);
        expect(
            (JSON.parse(readFileSync(join(dest, '.metadata.json'), 'utf-8')) as { author: string })
                .author
        ).toBe('jane-doe');
        expect(gitCalls.some((c) => c[0] === 'mv')).toBe(true);
        expect(text()).toMatch(/Moved 1 task\(s\)/);
    });

    it('--yes refuses while tasks/ has uncommitted changes, listing them, moving nothing', async () => {
        const git = fakeGit([], [], '?? .rulebook/tasks/phase1_stray/');
        await teamUpdateStep(projectDir, '.rulebook', { yes: true }, deps({ git }));
        expect(text()).toMatch(/uncommitted changes/);
        expect(text()).toMatch(/\?\? \.rulebook\/tasks\/phase1_stray\//);
        expect(existsSync(join(tasksDir, 'phase1_stray', 'proposal.md'))).toBe(true);
        expect(gitCalls.some((c) => c[0] === 'mv' || c[0] === 'ls-files')).toBe(false);
    });

    it('on a terminal asks first; a no leaves them in place', async () => {
        await teamUpdateStep(
            projectDir,
            '.rulebook',
            {},
            deps({ git: null, isTTY: true, confirm: async () => false })
        );
        expect(existsSync(join(tasksDir, 'phase1_stray'))).toBe(true);
        expect(text()).toMatch(/Left in place/);

        out = [];
        await teamUpdateStep(
            projectDir,
            '.rulebook',
            {},
            deps({ git: null, isTTY: true, confirm: async () => true })
        );
        expect(existsSync(join(tasksDir, 'me', 'phase1_stray', 'proposal.md'))).toBe(true);
    });
});
