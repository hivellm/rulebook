import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { createTaskManager, type TaskManager } from '../src/core/tasks/task-manager.js';
import { configCommand } from '../src/cli/commands/misc.js';
import { createConfigManager, getDefaultConfig } from '../src/core/state/config-manager.js';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

const TASK_CONTENT = {
    why: 'Valid task used to prove path safety leaves real ids alone',
    what: 'Exercise the task store',
    items: ['First step'],
};

/** Ids that must never be joined into a path (F-023). */
const UNSAFE_IDS = [
    '../specs',
    '..',
    'a/../../x',
    'C:\\x',
    resolve('/x'),
    'phase1_a\\..\\..\\specs',
    'phase1_a\\b',
    'phase1_a/b',
    'phase1_..', // trailing dot: Windows would strip it
    'phase1_a.',
    'phase1_a ',
    '.',
    '',
    'phase1_a\0b',
];

afterAll(removeFixturesRootIfEmpty);

describe('TaskManager path safety (F-023)', () => {
    let projectDir: string;
    let tm: TaskManager;
    let specsDir: string;
    let siblingFile: string;

    beforeEach(async () => {
        projectDir = fixtureDir('task-path-safety');
        tm = createTaskManager(projectDir);
        await tm.initialize();
        // Siblings of the task store that a traversal id would reach.
        specsDir = join(projectDir, '.rulebook', 'specs');
        mkdirSync(specsDir, { recursive: true });
        writeFileSync(join(specsDir, 'keep.md'), 'keep');
        siblingFile = join(projectDir, 'x');
        writeFileSync(siblingFile, 'keep');
    });

    afterEach(() => {
        rmSync(projectDir, { recursive: true, force: true });
    });

    function assertNothingDeleted(): void {
        expect(existsSync(join(specsDir, 'keep.md'))).toBe(true);
        expect(existsSync(siblingFile)).toBe(true);
        expect(existsSync(join(projectDir, '.rulebook', 'tasks'))).toBe(true);
        expect(existsSync(join(projectDir, '.rulebook', 'archive'))).toBe(true);
    }

    it.each(UNSAFE_IDS)('deleteTask(%j) throws and deletes nothing', async (id) => {
        await expect(tm.deleteTask(id)).rejects.toThrow(/Task ID .* must be a single folder name/);
        assertNothingDeleted();
    });

    it.each(UNSAFE_IDS)('loadTask(%j) throws for active and archived lookups', async (id) => {
        await expect(tm.loadTask(id)).rejects.toThrow(/must be a single folder name/);
        await expect(tm.loadTask(id, true)).rejects.toThrow(/must be a single folder name/);
    });

    it.each(UNSAFE_IDS)('id-based mutators reject %j and touch nothing', async (id) => {
        await expect(tm.showTask(id)).rejects.toThrow(/must be a single folder name/);
        await expect(tm.validateTask(id)).rejects.toThrow(/must be a single folder name/);
        await expect(tm.archiveTask(id, true)).rejects.toThrow(/must be a single folder name/);
        await expect(tm.updateTaskStatus(id, 'completed')).rejects.toThrow(
            /must be a single folder name/
        );
        await expect(
            tm.askQuestion(id, {
                question: 'Which way?',
                options: ['a', 'b'],
                recommended: 'a',
            })
        ).rejects.toThrow(/must be a single folder name/);
        await expect(tm.answerQuestion(id, 'q1', 'a')).rejects.toThrow(
            /must be a single folder name/
        );
        await expect(tm.getTaskMetadata(id)).rejects.toThrow(/must be a single folder name/);
        expect(() => tm.getTaskPath(id)).toThrow(/must be a single folder name/);
        assertNothingDeleted();
    });

    it('createTask rejects a phase-prefixed traversal id and writes nothing outside', async () => {
        await expect(tm.createTask('phase1_../../escaped', TASK_CONTENT)).rejects.toThrow(
            /must be a single folder name/
        );
        expect(existsSync(join(projectDir, 'escaped'))).toBe(false);
        assertNothingDeleted();
    });

    it('createTask keeps the phase-prefix error for ids without a prefix', async () => {
        await expect(tm.createTask('no-prefix', TASK_CONTENT)).rejects.toThrow(
            /must start with a phase prefix/
        );
    });

    it('valid ids behave as before: create, load, show, delete', async () => {
        const id = 'phase1_safe-task';
        await tm.createTask(id, TASK_CONTENT);
        expect(tm.getTaskPath(id)).toBe(join(projectDir, '.rulebook', 'tasks', id));
        expect((await tm.loadTask(id))?.id).toBe(id);
        expect((await tm.showTask(id))?.id).toBe(id);
        expect(await tm.loadTask('phase1_missing')).toBeNull();
        await expect(tm.deleteTask('phase1_missing')).rejects.toThrow(
            'Task phase1_missing not found'
        );
        await tm.deleteTask(id);
        expect(existsSync(join(projectDir, '.rulebook', 'tasks', id))).toBe(false);
        assertNothingDeleted();
    });

    it('an id with an inner ".." is a plain name: create, show, delete, archive', async () => {
        const id = 'phase1_v1..2-upgrade';
        const dir = join(projectDir, '.rulebook', 'tasks', id);
        await tm.createTask(id, TASK_CONTENT);
        expect(tm.getTaskPath(id)).toBe(dir);
        expect((await tm.showTask(id))?.id).toBe(id);
        await tm.deleteTask(id);
        expect(existsSync(dir)).toBe(false);

        await tm.createTask(id, TASK_CONTENT);
        await tm.archiveTask(id, true);
        expect(existsSync(dir)).toBe(false);
        const archived = (await tm.listTasks(true)).find((t) => t.id === id);
        expect(archived?.archivedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        assertNothingDeleted();
    });

    it('legacy archived ids without a phase prefix still load', async () => {
        const archived = join(projectDir, '.rulebook', 'archive', '2025-01-01-legacy-task');
        mkdirSync(archived, { recursive: true });
        writeFileSync(join(archived, 'proposal.md'), '# Proposal');
        const task = await tm.showTask('2025-01-01-legacy-task');
        expect(task?.id).toBe('legacy-task');
        expect(task?.archivedAt).toBe('2025-01-01');
    });
});

describe('configCommand --feature --disable (F-015)', () => {
    let projectDir: string;

    beforeEach(async () => {
        projectDir = fixtureDir('config-disable');
        const manager = createConfigManager(projectDir);
        const config = getDefaultConfig();
        config.features.logging = true;
        config.features.health = false;
        await manager.saveConfig(config);
        vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
        vi.spyOn(console, 'log').mockImplementation(() => undefined);
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        rmSync(projectDir, { recursive: true, force: true });
    });

    function features(): Record<string, boolean> {
        const raw = readFileSync(join(projectDir, '.rulebook', 'rulebook.json'), 'utf-8');
        return (JSON.parse(raw) as { features: Record<string, boolean> }).features;
    }

    it('--disable turns a feature off', async () => {
        await configCommand({ feature: 'logging', disable: true });
        expect(features().logging).toBe(false);
    });

    it('--enable still turns a feature on', async () => {
        await configCommand({ feature: 'health', enable: true });
        expect(features().health).toBe(true);
    });

    it('--enable together with --disable is rejected', async () => {
        const exit = vi.spyOn(process, 'exit').mockImplementation((code) => {
            throw new Error(`exit ${String(code)}`);
        });
        await expect(
            configCommand({ feature: 'logging', enable: true, disable: true })
        ).rejects.toThrow('exit 1');
        expect(exit).toHaveBeenCalledWith(1);
        expect(features().logging).toBe(true);
    });
});
