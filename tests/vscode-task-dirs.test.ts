import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { classifyTopLevel, listTaskDirs } from '../vscode-extension/src/services/task-dirs.js';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

let root: string;
let tasksDir: string;

function setTeam(enabled: boolean): void {
    writeFileSync(
        join(root, '.rulebook', 'rulebook.json'),
        JSON.stringify({ tasks: { team: { enabled } } })
    );
}

function writeTask(dir: string): void {
    mkdirSync(join(dir, 'specs'), { recursive: true });
    writeFileSync(join(dir, 'proposal.md'), '# Proposal');
}

beforeEach(() => {
    root = fixtureDir('vscode-task-dirs');
    tasksDir = join(root, '.rulebook', 'tasks');
    mkdirSync(tasksDir, { recursive: true });
    writeTask(join(tasksDir, 'phase1_legacy')); // legacy flat, phase-prefixed
    writeTask(join(tasksDir, 'phase12b_more')); // multi-digit phase + subletter
    writeTask(join(tasksDir, 'refactor-auth')); // legacy flat, no prefix, merged in
    writeTask(join(tasksDir, 'alice', 'phase2_mine'));
    mkdirSync(join(tasksDir, 'alice', '.scratch'), { recursive: true });
    mkdirSync(join(tasksDir, 'archive', 'old'), { recursive: true });
    mkdirSync(join(tasksDir, 'Bad_Name', 'phase9_hidden'), { recursive: true });
});

afterEach(() => {
    rmSync(root, { recursive: true, force: true });
});

afterAll(removeFixturesRootIfEmpty);

const ids = (dirs: Array<{ id: string; handle: string | null }>): string[] =>
    dirs.map((d) => `${d.handle ?? '-'}/${d.id}`).sort();

describe('VS Code extension task folders', () => {
    it('team mode: legacy flat tasks (prefixed or holding task files) stay visible', () => {
        setTeam(true);
        expect(ids(listTaskDirs(root))).toEqual([
            '-/phase12b_more',
            '-/phase1_legacy',
            '-/refactor-auth',
            'alice/phase2_mine',
        ]);
    });

    it('classifies like the CLI: prefix or task file = legacy, valid handle = handle', () => {
        expect(classifyTopLevel(tasksDir, 'phase1_legacy')).toBe('legacy');
        expect(classifyTopLevel(tasksDir, 'phased_x')).toBeNull(); // not a phase prefix
        expect(classifyTopLevel(tasksDir, 'refactor-auth')).toBe('legacy');
        expect(classifyTopLevel(tasksDir, 'alice')).toBe('handle');
        expect(classifyTopLevel(tasksDir, 'archive')).toBeNull();
        expect(classifyTopLevel(tasksDir, 'readme')).toBeNull();
        expect(classifyTopLevel(tasksDir, 'Bad_Name')).toBeNull();
        expect(classifyTopLevel(tasksDir, '.hidden')).toBeNull();
    });

    it('mode off: every top-level folder except archive is a task', () => {
        setTeam(false);
        expect(ids(listTaskDirs(root))).toEqual([
            '-/Bad_Name',
            '-/alice',
            '-/phase12b_more',
            '-/phase1_legacy',
            '-/refactor-auth',
        ]);
    });
});
