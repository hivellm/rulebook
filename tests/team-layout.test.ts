import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import {
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    renameSync,
    rmSync,
    writeFileSync,
} from 'fs';
import { join, resolve } from 'path';
import {
    TaskManager,
    TaskMetadataWriteError,
    listTaskSummaries,
    renderTasks,
    type RulebookTask,
} from '../src/core/tasks/task-manager.js';
import {
    AuthorUnknownError,
    clearIdentityCache,
    type IdentityDeps,
} from '../src/core/tasks/identity.js';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

const CONTENT = {
    why: 'Team mode keeps each task in its author folder for shared repos',
    what: 'Exercise the per-author layout',
    items: ['First step'],
};

const UNSAFE_IDS = ['../specs', '..', 'a/../../x', 'phase1_a\\b', 'phase1_a/b', '', 'phase1_a\0b'];

const today = (): string => new Date().toISOString().split('T')[0];

let projectDir: string;
let rulebookDir: string;
let tasksDir: string;
let gitCalls: string[][];

/** Identity deps that never touch the machine's git: `handle` via RULEBOOK_USER, or none. */
function identity(handle: string | null, userName?: string): IdentityDeps {
    return {
        env: handle ? { RULEBOOK_USER: handle } : {},
        git: (args) => {
            gitCalls.push(args);
            if (userName && args.join(' ') === 'config --get user.name') return userName;
            throw new Error('git: key not set');
        },
    };
}

/** A TaskManager acting as `handle` (identity cache cleared so the switch takes effect). */
function as(handle: string | null, userName?: string): TaskManager {
    clearIdentityCache();
    return new TaskManager(projectDir, '.rulebook', identity(handle, userName));
}

function setTeam(enabled: unknown): void {
    writeFileSync(
        join(rulebookDir, 'rulebook.json'),
        JSON.stringify({ version: '7.5.0', tasks: { team: { enabled } } }, null, 2)
    );
}

/** Write a task folder by hand (legacy flat or teammate task), optional metadata. */
function writeTask(dir: string, metadata?: Record<string, unknown>): void {
    mkdirSync(join(dir, 'specs'), { recursive: true });
    writeFileSync(
        join(dir, 'proposal.md'),
        '# Proposal\n\n## Why\nA reason with more than twenty characters\n'
    );
    writeFileSync(join(dir, 'tasks.md'), renderTasks(['Step']));
    if (metadata) writeFileSync(join(dir, '.metadata.json'), JSON.stringify(metadata, null, 2));
}

function readMetadata(dir: string): Record<string, unknown> {
    return JSON.parse(readFileSync(join(dir, '.metadata.json'), 'utf-8')) as Record<
        string,
        unknown
    >;
}

function byId(tasks: Array<Pick<RulebookTask, 'id' | 'author'>>): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    for (const t of tasks) out[t.id] = t.author ?? null;
    return out;
}

beforeEach(async () => {
    projectDir = fixtureDir('team-layout');
    rulebookDir = join(projectDir, '.rulebook');
    tasksDir = join(rulebookDir, 'tasks');
    gitCalls = [];
    clearIdentityCache();
    await new TaskManager(projectDir).initialize();
});

afterEach(() => {
    clearIdentityCache();
    rmSync(projectDir, { recursive: true, force: true });
});

afterAll(removeFixturesRootIfEmpty);

describe('team mode off (default)', () => {
    it('isTeamMode is false without config, with enabled:false or a non-boolean', () => {
        const tm = as('alice');
        expect(tm.isTeamMode()).toBe(false);
        setTeam(false);
        expect(tm.isTeamMode()).toBe(false);
        setTeam('true');
        expect(tm.isTeamMode()).toBe(false);
        writeFileSync(join(rulebookDir, 'rulebook.json'), '{ not json');
        expect(tm.isTeamMode()).toBe(false);
    });

    it('creates flat tasks with the historical metadata and never resolves identity', async () => {
        // An invalid RULEBOOK_USER would throw if identity were consulted.
        clearIdentityCache();
        const tm = new TaskManager(projectDir, '.rulebook', {
            env: { RULEBOOK_USER: 'Not Valid' },
            git: (args) => {
                gitCalls.push(args);
                throw new Error('unset');
            },
        });
        await tm.createTask('phase1_flat', CONTENT);
        const dir = join(tasksDir, 'phase1_flat');
        expect(tm.findTaskDir('phase1_flat')).toBe(dir);
        expect(Object.keys(readMetadata(dir))).toEqual(['status', 'createdAt', 'updatedAt']);
        expect((await tm.loadTask('phase1_flat'))?.author).toBeUndefined();
        expect(gitCalls).toEqual([]);
        await expect(tm.createTask('phase1_flat', CONTENT)).rejects.toThrow(
            'Task phase1_flat already exists'
        );
    });

    it('still lists every top-level folder as a task, as before', async () => {
        writeTask(join(tasksDir, 'alice'));
        writeTask(join(tasksDir, 'phase1_a'));
        const tm = as(null);
        expect((await tm.listTasks()).map((t) => t.id).sort()).toEqual(['alice', 'phase1_a']);
        expect((await listTaskSummaries(projectDir)).map((t) => t.id).sort()).toEqual([
            'alice',
            'phase1_a',
        ]);
        expect(tm.findTaskDir('alice')).toBe(join(tasksDir, 'alice'));
    });
});

describe('team mode: create', () => {
    beforeEach(() => setTeam(true));

    it('writes tasks/<handle>/<id>/ with author and createdBy', async () => {
        const tm = as('alice');
        await tm.createTask('phase1_auth', CONTENT);
        const dir = join(tasksDir, 'alice', 'phase1_auth');
        expect(existsSync(join(dir, 'proposal.md'))).toBe(true);
        expect(existsSync(join(tasksDir, 'phase1_auth'))).toBe(false);
        const meta = readMetadata(dir);
        expect(meta.author).toBe('alice');
        expect(meta.createdBy).toBe('alice');
        expect(meta.status).toBe('pending');
        expect(tm.findTaskDir('phase1_auth')).toBe(dir);
        expect(tm.getTaskPath('phase1_auth')).toBe(dir);
        expect((await tm.loadTask('phase1_auth'))?.author).toBe('alice');
        // README/STATE regenerate without listing the handle folder as a task:
        // the task is in alice's own index, the root only links it (phase4).
        const readme = readFileSync(join(tasksDir, 'alice', 'README.md'), 'utf-8');
        expect(readme).toContain('phase1_auth');
        expect(readme).not.toMatch(/\| alice \|/);
        expect(readFileSync(join(tasksDir, 'README.md'), 'utf-8')).toContain(
            '- [alice](alice/README.md)'
        );
        // No temp dir left behind.
        expect(readdirSync(rulebookDir).filter((n) => n.startsWith('.creating-'))).toEqual([]);
    });

    it('throws AuthorUnknownError with a suggestion when no handle resolves', async () => {
        const tm = as(null, 'Jane Doe');
        const err = await tm.createTask('phase1_x', CONTENT).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(AuthorUnknownError);
        const unknown = err as AuthorUnknownError;
        expect(unknown.code).toBe('author-unknown');
        expect(unknown.suggested).toBe('jane-doe');
        expect(unknown.fix).toBe('rulebook team whoami --set <handle>');
        expect(readdirSync(tasksDir).filter((n) => n !== 'README.md')).toEqual([]);
    });

    it('an invalid RULEBOOK_USER fails create but not reads', async () => {
        writeTask(join(tasksDir, 'bob', 'phase1_b'));
        clearIdentityCache();
        const tm = new TaskManager(projectDir, '.rulebook', {
            env: { RULEBOOK_USER: 'Bad Handle' },
            git: () => {
                throw new Error('unset');
            },
        });
        await expect(tm.createTask('phase1_x', CONTENT)).rejects.toThrow(/RULEBOOK_USER/);
        expect((await tm.loadTask('phase1_b'))?.author).toBe('bob');
    });

    it('refuses an id that exists in another handle folder, case-insensitively', async () => {
        await as('alice').createTask('phase1_shared', CONTENT);
        const bob = as('bob');
        await expect(bob.createTask('phase1_shared', CONTENT)).rejects.toThrow(
            /already exists \(owned by alice/
        );
        await expect(bob.createTask('phase1_SHARED', CONTENT)).rejects.toThrow(/already exists/);
        await expect(as('alice').createTask('phase1_shared', CONTENT)).rejects.toThrow(
            /already exists/
        );
        expect(existsSync(join(tasksDir, 'bob'))).toBe(false);
    });

    it('refuses an id that exists as a legacy flat task', async () => {
        writeTask(join(tasksDir, 'phase2_legacy'));
        await expect(as('alice').createTask('phase2_legacy', CONTENT)).rejects.toThrow(
            /already exists \(legacy flat task/
        );
    });

    it('takes effect mid-session: the same instance switches layout', async () => {
        rmSync(join(rulebookDir, 'rulebook.json'));
        const tm = as('alice');
        await tm.createTask('phase1_before', CONTENT);
        setTeam(true);
        await tm.createTask('phase1_after', CONTENT);
        expect(existsSync(join(tasksDir, 'phase1_before'))).toBe(true);
        expect(existsSync(join(tasksDir, 'alice', 'phase1_after'))).toBe(true);
        expect(byId(await tm.listTasks())).toEqual({
            phase1_before: null,
            phase1_after: 'alice',
        });
    });
});

describe('team mode: reading', () => {
    beforeEach(() => {
        setTeam(true);
        writeTask(join(tasksDir, 'alice', 'phase1_a'), { status: 'in-progress', author: 'alice' });
        writeTask(join(tasksDir, 'bob', 'phase1_b')); // no metadata: author from folder
        writeTask(join(tasksDir, 'phase0_legacy')); // legacy flat, no author
        writeTask(join(tasksDir, 'phase0_tagged'), { status: 'pending', author: 'dave' });
        mkdirSync(join(tasksDir, 'carol'), { recursive: true }); // empty handle folder
        writeFileSync(join(tasksDir, 'alice', 'README.md'), 'not a task');
        mkdirSync(join(tasksDir, 'alice', '.scratch'), { recursive: true });
        // Not valid handles: skipped entirely, never searched.
        writeTask(join(tasksDir, 'Bad_Name', 'phase9_hidden'));
        writeTask(join(tasksDir, '.hidden', 'phase9_dot'));
    });

    const expected = {
        phase1_a: 'alice',
        phase1_b: 'bob',
        phase0_legacy: null,
        phase0_tagged: 'dave',
    };

    it('listTasks: tasks from both layouts with authors, no handle folder as a task', async () => {
        const tasks = await as(null).listTasks();
        expect(byId(tasks)).toEqual(expected);
        expect(tasks.find((t) => t.id === 'phase1_a')?.status).toBe('in-progress');
    });

    it('listTaskSummaries: same two-level read, never spawning git', async () => {
        const summaries = await listTaskSummaries(projectDir);
        expect(byId(summaries)).toEqual(expected);
        expect(summaries.find((t) => t.id === 'phase1_a')?.status).toBe('in-progress');
    });

    it('listHandles returns valid handle folders only', () => {
        expect(as(null).listHandles()).toEqual(['alice', 'bob', 'carol']);
    });

    it('reads need no identity and do not spawn git when ids are unique', async () => {
        const tm = as(null, 'Jane Doe');
        expect(tm.findTaskDir('phase1_a')).toBe(join(tasksDir, 'alice', 'phase1_a'));
        expect(tm.findTaskDir('phase0_legacy')).toBe(join(tasksDir, 'phase0_legacy'));
        expect((await tm.showTask('phase1_b'))?.author).toBe('bob');
        expect((await tm.validateTask('phase1_a')).errors).not.toContain('Task phase1_a not found');
        expect(await tm.getTaskMetadata('phase1_a')).toMatchObject({ author: 'alice' });
        expect(await tm.getTaskMetadata('phase1_b')).toBeNull();
        expect(gitCalls).toEqual([]);
    });

    it('never resolves a handle folder, an invalid folder or a dot-dir as a task', async () => {
        const tm = as(null);
        for (const id of [
            'alice',
            'carol',
            'README.md',
            '.scratch',
            'phase9_hidden',
            'phase9_dot',
        ]) {
            expect(tm.findTaskDir(id)).toBeNull();
            expect(await tm.loadTask(id)).toBeNull();
        }
        await expect(tm.deleteTask('alice')).rejects.toThrow('Task alice not found');
        await expect(tm.deleteTask('carol')).rejects.toThrow('Task carol not found');
        expect(existsSync(join(tasksDir, 'alice', 'phase1_a'))).toBe(true);
        expect(existsSync(join(tasksDir, 'carol'))).toBe(true);
    });

    it('the same id in two handle folders resolves to mine first', () => {
        writeTask(join(tasksDir, 'bob', 'phase1_a'));
        expect(as('bob').findTaskDir('phase1_a')).toBe(join(tasksDir, 'bob', 'phase1_a'));
        expect(as('alice').findTaskDir('phase1_a')).toBe(join(tasksDir, 'alice', 'phase1_a'));
        // No identity: other handles in name order, then legacy flat.
        expect(as(null).findTaskDir('phase1_a')).toBe(join(tasksDir, 'alice', 'phase1_a'));
    });

    it('rejects traversal ids in team mode', async () => {
        const tm = as('alice');
        for (const id of UNSAFE_IDS) {
            expect(() => tm.findTaskDir(id)).toThrow(/must be a single folder name/);
            await expect(tm.loadTask(id)).rejects.toThrow(/must be a single folder name/);
            await expect(tm.deleteTask(id)).rejects.toThrow(/must be a single folder name/);
            await expect(tm.moveTask(id, 'bob')).rejects.toThrow(/must be a single folder name/);
        }
        await expect(tm.createTask('phase1_../../escaped', CONTENT)).rejects.toThrow(
            /must be a single folder name/
        );
        expect(existsSync(join(projectDir, 'escaped'))).toBe(false);
        expect(existsSync(join(tasksDir, 'alice', 'phase1_a'))).toBe(true);
    });
});

describe('team mode: id-based operations on a teammate task and a legacy task', () => {
    beforeEach(async () => {
        setTeam(true);
        await as('alice').createTask('phase1_hers', CONTENT);
        writeTask(join(tasksDir, 'phase0_old'), {
            status: 'pending',
            createdAt: '2025-01-01T00:00:00.000Z',
            updatedAt: '2025-01-01T00:00:00.000Z',
        });
    });

    it.each([
        ['phase1_hers', ['alice', 'phase1_hers'], 'alice'],
        ['phase0_old', ['phase0_old'], undefined],
    ])('bob can operate on %s', async (id, segments, author) => {
        const dir = join(tasksDir, ...segments);
        const bob = as('bob');

        expect(bob.findTaskDir(id)).toBe(dir);
        expect(bob.getTaskPath(id)).toBe(dir);
        expect((await bob.loadTask(id))?.author).toBe(author);
        expect((await bob.showTask(id))?.id).toBe(id);
        expect((await bob.validateTask(id)).valid).toBe(true);

        await bob.updateTaskStatus(id, 'in-progress');
        expect(readMetadata(dir).status).toBe('in-progress');
        expect(readMetadata(dir).author).toBe(author);

        const q = await bob.askQuestion(id, {
            question: 'Which way?',
            options: ['a', 'b'],
            recommended: 'a',
        });
        expect((await bob.loadTask(id))?.status).toBe('blocked');
        await bob.answerQuestion(id, q.id, 'a');
        expect((await bob.getTaskMetadata(id))?.questions).toHaveLength(1);
        expect(existsSync(join(tasksDir, 'bob'))).toBe(false);

        await bob.archiveTask(id, true);
        const archived = join(rulebookDir, 'archive', `${today()}-${id}`);
        expect(existsSync(archived)).toBe(true);
        expect(existsSync(dir)).toBe(false);
        expect(bob.findTaskDir(id)).toBeNull();
        const fromArchive = await bob.showTask(`${today()}-${id}`);
        expect(fromArchive?.author).toBe(author);
        const all = await bob.listTasks(true);
        expect(all.find((t) => t.id === id)?.author).toBe(author);
    });

    it('bob can delete a teammate task and a legacy task', async () => {
        const bob = as('bob');
        await bob.deleteTask('phase1_hers');
        await bob.deleteTask('phase0_old');
        expect(existsSync(join(tasksDir, 'alice', 'phase1_hers'))).toBe(false);
        expect(existsSync(join(tasksDir, 'phase0_old'))).toBe(false);
        await expect(bob.deleteTask('phase1_hers')).rejects.toThrow('Task phase1_hers not found');
    });
});

describe('team mode: the same id in several folders', () => {
    beforeEach(() => {
        setTeam(true);
        writeTask(join(tasksDir, 'alice', 'phase1_dup'), { author: 'alice' });
        writeTask(join(tasksDir, 'bob', 'phase1_dup'), { author: 'bob' });
        writeTask(join(tasksDir, 'phase1_dup'));
    });

    const copies =
        /Task phase1_dup exists in 3 folders \(tasks\/alice\/phase1_dup, tasks\/bob\/phase1_dup, tasks\/phase1_dup\)/;

    it('delete, archive, move and reassign refuse and list every copy; nothing changes', async () => {
        const tm = as('bob');
        await expect(tm.deleteTask('phase1_dup')).rejects.toThrow(copies);
        await expect(tm.archiveTask('phase1_dup', true)).rejects.toThrow(copies);
        await expect(tm.moveTask('phase1_dup', 'carol')).rejects.toThrow(copies);
        await expect(tm.moveTask('phase1_dup', null)).rejects.toThrow(copies);
        for (const dir of ['alice', 'bob', '.']) {
            expect(existsSync(join(tasksDir, dir, 'phase1_dup', 'proposal.md'))).toBe(true);
        }
        expect(readdirSync(join(rulebookDir, 'archive'))).toEqual([]);
    });

    it('reads still pick one, deterministically: mine, else handles by name, then flat', async () => {
        expect(as('bob').findTaskDir('phase1_dup')).toBe(join(tasksDir, 'bob', 'phase1_dup'));
        expect(as('carol').findTaskDir('phase1_dup')).toBe(join(tasksDir, 'alice', 'phase1_dup'));
        expect((await as('bob').loadTask('phase1_dup'))?.author).toBe('bob');
    });
});

describe('team mode: a merged-in legacy task without a phase prefix', () => {
    beforeEach(() => {
        setTeam(true);
        // e.g. merged from a branch created before the prefix rule
        writeTask(join(tasksDir, 'refactor-auth'));
        mkdirSync(join(tasksDir, 'refactor-auth', 'specs', 'core'), { recursive: true });
        writeTask(join(tasksDir, 'alice', 'phase1_a'), { author: 'alice' });
    });

    it('is a legacy flat task, never a handle folder', async () => {
        const tm = as('alice');
        expect(tm.listHandles()).toEqual(['alice']);
        expect(byId(await tm.listTasks())).toEqual({ phase1_a: 'alice', 'refactor-auth': null });
        expect(byId(await listTaskSummaries(projectDir))).toEqual({
            phase1_a: 'alice',
            'refactor-auth': null,
        });
        expect(tm.findTaskDir('refactor-auth')).toBe(join(tasksDir, 'refactor-auth'));
        expect(tm.findTaskDir('specs')).toBeNull();
        await expect(tm.deleteTask('specs')).rejects.toThrow('Task specs not found');
        expect(existsSync(join(tasksDir, 'refactor-auth', 'specs', 'core'))).toBe(true);

        await tm.updateReadme();
        expect(existsSync(join(tasksDir, 'refactor-auth', 'README.md'))).toBe(false);
        expect(readFileSync(join(tasksDir, 'README.md'), 'utf-8')).toContain(
            '- [refactor-auth](refactor-auth/)'
        );
    });

    it('shows up in the "mine" view as unassigned work', async () => {
        const mine = await as('alice').listTasks(false, { mine: true });
        expect(byId(mine)).toEqual({ phase1_a: 'alice', 'refactor-auth': null });
    });

    it('moves into a handle folder like any legacy task', async () => {
        const dest = await as('alice').moveTask('refactor-auth', 'alice');
        expect(dest).toBe(join(tasksDir, 'alice', 'refactor-auth'));
        expect(readMetadata(dest).author).toBe('alice');
    });
});

describe('moveTask', () => {
    beforeEach(() => setTeam(true));

    it('moves to another handle, keeping metadata and setting author', async () => {
        const alice = as('alice');
        await alice.createTask('phase1_move', CONTENT);
        const q = await alice.askQuestion('phase1_move', {
            question: 'Keep it?',
            options: ['yes', 'no'],
            recommended: 'yes',
        });
        const src = join(tasksDir, 'alice', 'phase1_move');
        writeFileSync(
            join(src, '.metadata.json'),
            JSON.stringify({ ...readMetadata(src), blockedBy: ['phase0_dep'] }, null, 2)
        );

        const target = await alice.moveTask('phase1_move', 'bob');
        const dest = join(tasksDir, 'bob', 'phase1_move');
        expect(target).toBe(dest);
        expect(existsSync(src)).toBe(false);
        const meta = readMetadata(dest);
        expect(meta.author).toBe('bob');
        expect(meta.createdBy).toBe('alice');
        // A move between handle folders (reassign) is recorded.
        expect(meta.reassigned).toEqual([
            { from: 'alice', to: 'bob', at: expect.any(String) as string },
        ]);
        expect(meta.blockedBy).toEqual(['phase0_dep']);
        expect(meta.status).toBe('blocked');
        expect((meta.questions as Array<{ id: string }>).map((x) => x.id)).toEqual([q.id]);
        expect((await alice.loadTask('phase1_move'))?.author).toBe('bob');
    });

    it('moves to legacy flat (null) and back, keeping the recorded author', async () => {
        const alice = as('alice');
        await alice.createTask('phase1_flip', CONTENT);
        const flat = await alice.moveTask('phase1_flip', null);
        expect(flat).toBe(join(tasksDir, 'phase1_flip'));
        expect(readMetadata(flat).author).toBe('alice');
        expect(alice.findTaskDir('phase1_flip')).toBe(flat);
        const back = await alice.moveTask('phase1_flip', 'carol');
        expect(back).toBe(join(tasksDir, 'carol', 'phase1_flip'));
        expect(readMetadata(back).author).toBe('carol');
        // Moving to where it already is is a no-op.
        expect(await alice.moveTask('phase1_flip', 'carol')).toBe(back);
    });

    it('moves a legacy task without metadata into a handle folder', async () => {
        writeTask(join(tasksDir, 'phase0_bare'));
        const dest = await as(null).moveTask('phase0_bare', 'dave');
        const meta = readMetadata(dest);
        expect(meta.author).toBe('dave');
        expect(meta.createdBy).toBe('dave');
        expect(meta.reassigned).toBeUndefined();
        expect(meta.status).toBe('pending');
        expect(typeof meta.createdAt).toBe('string');
    });

    it('keeps an existing createdBy and appends to the reassign history', async () => {
        writeTask(join(tasksDir, 'alice', 'phase1_hist'), {
            author: 'alice',
            createdBy: 'zed',
            reassigned: [{ from: 'zed', to: 'alice', at: '2026-01-01T00:00:00.000Z' }],
        });
        const dest = await as('alice').moveTask('phase1_hist', 'bob');
        const meta = readMetadata(dest);
        expect(meta.createdBy).toBe('zed');
        expect(meta.reassigned).toEqual([
            { from: 'zed', to: 'alice', at: '2026-01-01T00:00:00.000Z' },
            { from: 'alice', to: 'bob', at: expect.any(String) as string },
        ]);
    });

    it('a metadata write failure after the move is reported as such, the folder moved', async () => {
        writeTask(join(tasksDir, 'phase0_meta'));
        const rename = (from: string, to: string): void => {
            renameSync(from, to);
            mkdirSync(join(to, '.metadata.json')); // the metadata write now fails
        };
        const err = await as(null)
            .moveTask('phase0_meta', 'dave', rename)
            .catch((e: unknown) => e);
        expect(err).toBeInstanceOf(TaskMetadataWriteError);
        expect((err as TaskMetadataWriteError).target).toBe(join(tasksDir, 'dave', 'phase0_meta'));
        expect((err as Error).message).toMatch(/moved to .*could not be written/);
        expect(existsSync(join(tasksDir, 'dave', 'phase0_meta', 'proposal.md'))).toBe(true);
    });

    it('refuses a target clash and leaves both folders alone', async () => {
        await as('alice').createTask('phase1_clash', CONTENT);
        mkdirSync(join(tasksDir, 'bob', 'phase1_clash'), { recursive: true });
        // The target already holds the id, so the id has two copies: refused, both listed.
        await expect(as('alice').moveTask('phase1_clash', 'bob')).rejects.toThrow(
            /Task phase1_clash exists in 2 folders \(tasks\/alice\/phase1_clash, tasks\/bob\/phase1_clash\)/
        );
        expect(existsSync(join(tasksDir, 'alice', 'phase1_clash', 'proposal.md'))).toBe(true);
        expect(existsSync(join(tasksDir, 'bob', 'phase1_clash'))).toBe(true);
    });

    it('refuses an invalid target handle and an unknown task', async () => {
        await as('alice').createTask('phase1_x', CONTENT);
        const tm = as('alice');
        for (const bad of ['../x', 'Bob', 'archive', 'phase1_y', '']) {
            await expect(tm.moveTask('phase1_x', bad)).rejects.toThrow(/Handle/);
        }
        expect(existsSync(join(tasksDir, 'alice', 'phase1_x'))).toBe(true);
        await expect(tm.moveTask('phase1_nope', 'bob')).rejects.toThrow(
            'Task phase1_nope not found'
        );
    });

    it('mode off: moves a flat task (even without a phase prefix) into a handle folder', async () => {
        setTeam(false);
        writeTask(join(tasksDir, 'old-task'), { status: 'completed' });
        const dest = await as(null).moveTask('old-task', 'alice');
        expect(dest).toBe(join(tasksDir, 'alice', 'old-task'));
        expect(readMetadata(dest)).toMatchObject({ status: 'completed', author: 'alice' });
        await expect(as(null).moveTask('old-task', null)).rejects.toThrow(/no phase prefix/);
    });

    it('resolves a moved path that stays inside the task store', async () => {
        await as('alice').createTask('phase1_inside', CONTENT);
        const dest = await as('alice').moveTask('phase1_inside', 'bob');
        expect(resolve(dest).startsWith(resolve(tasksDir))).toBe(true);
    });
});
