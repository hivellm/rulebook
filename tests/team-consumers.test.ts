import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { z } from 'zod';
import { registerV7Tools } from '../src/mcp/tools/v7-tools.js';
import { TaskManager, renderTasks } from '../src/core/tasks/task-manager.js';
import { clearIdentityCache, type IdentityDeps } from '../src/core/tasks/identity.js';
import { continueCommand } from '../src/cli/commands/plans.js';
import type { ToolContext } from '../src/mcp/tools/context.js';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

/**
 * Team mode consumers (phase4): the MCP tool, STATE.md, the task READMEs and
 * `rulebook continue` scope to the current developer and read both layouts;
 * with the mode off their output is what it always was.
 */

type Handler = (args: Record<string, unknown>) => Promise<{
    content: Array<{ type: 'text'; text: string }>;
}>;

const UPDATED = '2026-12-01T10:00:00.000Z';

let projectDir: string;
let rulebookDir: string;
let tasksDir: string;

/** Identity that never touches the machine's git: `handle` via RULEBOOK_USER, or none. */
function identity(handle: string | null, userName?: string): IdentityDeps {
    return {
        env: handle ? { RULEBOOK_USER: handle } : {},
        git: (args) => {
            if (userName && args.join(' ') === 'config --get user.name') return userName;
            throw new Error('git: key not set');
        },
    };
}

function manager(handle: string | null, userName?: string): TaskManager {
    clearIdentityCache();
    return new TaskManager(projectDir, '.rulebook', identity(handle, userName));
}

function setTeam(enabled: boolean): void {
    writeFileSync(
        join(rulebookDir, 'rulebook.json'),
        JSON.stringify({ version: '7.6.0', tasks: { team: { enabled } } }, null, 2)
    );
}

function writeTask(dir: string, metadata: Record<string, unknown>): void {
    mkdirSync(join(dir, 'specs'), { recursive: true });
    writeFileSync(
        join(dir, 'proposal.md'),
        '# Proposal\n\n## Why\nA reason with more than twenty characters\n'
    );
    writeFileSync(join(dir, 'tasks.md'), renderTasks(['Step']));
    writeFileSync(
        join(dir, '.metadata.json'),
        JSON.stringify({ createdAt: UPDATED, updatedAt: UPDATED, ...metadata }, null, 2)
    );
}

/** alice: phase1_alpha (in-progress); bob: phase2_beta (open question); legacy phase3_gamma. */
function seedTeam(): void {
    setTeam(true);
    writeTask(join(tasksDir, 'alice', 'phase1_alpha'), {
        status: 'in-progress',
        author: 'alice',
    });
    writeTask(join(tasksDir, 'bob', 'phase2_beta'), {
        status: 'blocked',
        author: 'bob',
        questions: [
            {
                id: 'q1',
                question: 'Which cache?',
                options: [],
                status: 'open',
                askedAt: UPDATED,
            },
        ],
    });
    writeTask(join(tasksDir, 'phase3_gamma'), { status: 'pending' });
}

function registerTools(tm: TaskManager): Map<string, Handler> {
    const handlers = new Map<string, Handler>();
    const ctx: ToolContext = {
        projectRoot: projectDir,
        workspaceManager: null,
        projectIdSchema: z.string().optional(),
        getTaskMgr: async () => tm,
        getConfigMgr: async () => {
            throw new Error('not needed');
        },
        getSkillsMgr: async () => {
            throw new Error('not needed');
        },
    };
    const server = {
        registerTool: (name: string, _cfg: unknown, handler: Handler) => {
            handlers.set(name, handler);
        },
    } as never;
    registerV7Tools(server, ctx);
    return handlers;
}

async function callRaw(tm: TaskManager, tool: string, args: Record<string, unknown>) {
    const res = await registerTools(tm).get(tool)!(args);
    return res.content[0].text;
}

async function call(tm: TaskManager, tool: string, args: Record<string, unknown>) {
    return JSON.parse(await callRaw(tm, tool, args));
}

const readState = (): string => readFileSync(join(rulebookDir, 'STATE.md'), 'utf-8');

beforeEach(() => {
    projectDir = fixtureDir('team-consumers');
    rulebookDir = join(projectDir, '.rulebook');
    tasksDir = join(rulebookDir, 'tasks');
    mkdirSync(tasksDir, { recursive: true });
    clearIdentityCache();
});

afterEach(() => {
    vi.restoreAllMocks();
    clearIdentityCache();
    rmSync(projectDir, { recursive: true, force: true });
});

afterAll(removeFixturesRootIfEmpty);

describe('MCP rulebook_task list (team mode)', () => {
    beforeEach(seedTeam);

    it('defaults to my tasks, each with its author, plus unassigned legacy tasks', async () => {
        const out = await call(manager('alice'), 'rulebook_task', { action: 'list' });
        expect(out.tasks.map((t: { id: string }) => t.id)).toEqual([
            'phase1_alpha',
            'phase3_gamma',
        ]);
        expect(out.tasks[0].author).toBe('alice');
        // A legacy flat task nobody owns is unassigned work, visible to everyone.
        expect(out.tasks[1]).toMatchObject({ id: 'phase3_gamma', unassigned: true });
        expect(out.tasks[1].author).toBeUndefined();
        expect(out.count).toBe(2);
        // bob's open question is his operator's, not in my default list
        expect(out.awaitingDecision).toBeUndefined();
        expect(out.hint).toBeUndefined();
    });

    it('author:"all" lists everyone, author:<handle> one teammate', async () => {
        const all = await call(manager('alice'), 'rulebook_task', {
            action: 'list',
            author: 'all',
        });
        const authors = Object.fromEntries(
            all.tasks.map((t: { id: string; author?: string }) => [t.id, t.author ?? null])
        );
        expect(authors).toEqual({ phase1_alpha: 'alice', phase2_beta: 'bob', phase3_gamma: null });
        expect(all.awaitingDecision).toHaveLength(1);

        const bob = await call(manager('alice'), 'rulebook_task', {
            action: 'list',
            author: 'bob',
        });
        expect(bob.tasks.map((t: { id: string }) => t.id)).toEqual(['phase2_beta']);
    });

    it('identity unknown: the default falls back to everyone with a hint', async () => {
        const out = await call(manager(null), 'rulebook_task', { action: 'list' });
        expect(out.success).toBe(true);
        expect(out.count).toBe(3);
        expect(out.hint).toContain('rulebook team whoami --set <handle>');
        // the decision-request hint rides along in the same field
        expect(out.hint).toContain('decision request(s) await the operator');
    });

    it('identity unknown: an explicit author:"me" fails with the author-unknown envelope', async () => {
        const out = await call(manager(null, 'Alice Doe'), 'rulebook_task', {
            action: 'list',
            author: 'me',
        });
        expect(out).toMatchObject({
            success: false,
            error: 'author-unknown',
            suggested: 'alice-doe',
            fix: 'rulebook team whoami --set <handle>',
        });
        expect(out.message).toContain('author-unknown');
    });
});

describe('MCP rulebook_task create (team mode)', () => {
    it('returns { error:"author-unknown", suggested, fix, message } and creates nothing', async () => {
        setTeam(true);
        const out = await call(manager(null, 'Jane Doe'), 'rulebook_task', {
            action: 'create',
            taskId: 'phase4_new',
            why: 'A reason with more than twenty characters',
            what: 'Something',
            items: ['Step'],
        });
        expect(Object.keys(out)).toEqual(['success', 'error', 'suggested', 'fix', 'message']);
        expect(out).toMatchObject({
            success: false,
            error: 'author-unknown',
            suggested: 'jane-doe',
            fix: 'rulebook team whoami --set <handle>',
        });
        expect(existsSync(join(tasksDir, 'phase4_new'))).toBe(false);
    });
});

describe('MCP owner note on a teammate task', () => {
    beforeEach(seedTeam);

    it('show and update name the owner of a teammate task, not of mine', async () => {
        const tm = manager('alice');
        const theirs = await call(tm, 'rulebook_task', { action: 'show', taskId: 'phase2_beta' });
        expect(theirs.owner).toBe('bob');
        const mine = await call(tm, 'rulebook_task', { action: 'show', taskId: 'phase1_alpha' });
        expect(mine.owner).toBeUndefined();

        const answered = await call(tm, 'rulebook_task', {
            action: 'answer',
            taskId: 'phase2_beta',
            questionId: 'q1',
            answer: 'Redis',
        });
        expect(answered).toMatchObject({ success: true, owner: 'bob' });
        const updated = await call(tm, 'rulebook_task', {
            action: 'update',
            taskId: 'phase2_beta',
            status: 'in-progress',
        });
        expect(updated).toMatchObject({ success: true, message: 'updated', owner: 'bob' });
    });

    it('ask, delete and archive carry the owner too; a legacy task without author has none', async () => {
        const tm = manager('alice');
        await call(tm, 'rulebook_task', {
            action: 'answer',
            taskId: 'phase2_beta',
            questionId: 'q1',
            answer: 'Redis',
        });
        const archived = await call(tm, 'rulebook_task', {
            action: 'archive',
            taskId: 'phase2_beta',
            tailWaiver: 'fixture task',
        });
        expect(archived).toMatchObject({ success: true, message: 'archived', owner: 'bob' });

        writeTask(join(tasksDir, 'bob', 'phase5_delta'), { status: 'pending', author: 'bob' });
        const asked = await call(tm, 'rulebook_task', {
            action: 'ask',
            taskId: 'phase5_delta',
            question: 'Which store?',
        });
        expect(asked.owner).toBe('bob');

        const legacy = await call(tm, 'rulebook_task', {
            action: 'update',
            taskId: 'phase3_gamma',
            status: 'in-progress',
        });
        expect(legacy.success).toBe(true);
        expect(legacy.owner).toBeUndefined();

        const deleted = await call(tm, 'rulebook_task', {
            action: 'delete',
            taskId: 'phase5_delta',
        });
        expect(deleted).toMatchObject({ success: true, owner: 'bob' });
    });
});

describe('MCP session start (team mode)', () => {
    beforeEach(seedTeam);

    it('lists my tasks and unassigned legacy tasks, and counts the others', async () => {
        const out = await call(manager('alice'), 'rulebook_session', { action: 'start' });
        expect(out.tasks.map((t: { id: string }) => t.id)).toEqual([
            'phase1_alpha',
            'phase3_gamma',
        ]);
        expect(out.teammateTasks).toBe(1);
        expect(out.openQuestions).toBeUndefined();
    });

    it('identity unknown: lists everyone with the handle hint, no count', async () => {
        const out = await call(manager(null), 'rulebook_session', { action: 'start' });
        expect(out.tasks).toHaveLength(3);
        expect(out.teammateTasks).toBeUndefined();
        expect(out.hint).toContain('rulebook team whoami --set <handle>');
        expect(out.openQuestions).toHaveLength(1);
    });
});

describe('mode off: output unchanged', () => {
    beforeEach(() => {
        // A recorded author (e.g. after team disable) must not leak into mode-off output.
        writeTask(join(tasksDir, 'phase1_alpha'), { status: 'in-progress', author: 'alice' });
    });

    it('list is byte-identical to the historical shape', async () => {
        const text = await callRaw(manager('alice'), 'rulebook_task', { action: 'list' });
        expect(text).toBe(
            JSON.stringify({
                success: true,
                tasks: [
                    {
                        id: 'phase1_alpha',
                        title: 'phase1_alpha',
                        status: 'in-progress',
                        updatedAt: UPDATED,
                        openQuestions: 0,
                    },
                ],
                count: 1,
            })
        );
    });

    it('show/update carry no owner and session start no teammate count', async () => {
        const tm = manager('bob');
        const shown = await call(tm, 'rulebook_task', { action: 'show', taskId: 'phase1_alpha' });
        expect(shown.owner).toBeUndefined();
        const updated = await callRaw(tm, 'rulebook_task', {
            action: 'update',
            taskId: 'phase1_alpha',
            status: 'pending',
        });
        expect(updated).toBe(
            JSON.stringify({ success: true, taskId: 'phase1_alpha', message: 'updated' })
        );
        const session = await call(tm, 'rulebook_session', { action: 'start' });
        expect(session.teammateTasks).toBeUndefined();
        expect(session.hint).toBeUndefined();
        expect(session.tasks).toEqual([
            { id: 'phase1_alpha', title: 'phase1_alpha', status: 'pending' },
        ]);
    });

    it('README is byte-identical to the historical index and STATE.md has no team section', async () => {
        await manager('alice').updateTaskStatus('phase1_alpha', 'in-progress');
        expect(readFileSync(join(tasksDir, 'README.md'), 'utf-8')).toBe(
            [
                '# Tasks Index',
                '',
                '> Auto-generated by rulebook. Do not edit manually.',
                '',
                '**Total**: 1 tasks | **Completed**: 0 | **In Progress**: 1 | **Pending**: 0',
                '',
                '## phase1',
                '',
                '| Status | Task | Progress | Description |',
                '|--------|------|----------|-------------|',
                '| 🔄 | phase1_alpha | 0/4 | alpha |',
                '',
                '',
            ].join('\n')
        );
        const state = readState();
        expect(state).toContain('`phase1_alpha`');
        expect(state).not.toContain('My tasks');
    });
});

describe('STATE.md and READMEs (team mode)', () => {
    beforeEach(seedTeam);

    it('STATE.md: active task is mine, mine and unassigned listed, teammates counted', async () => {
        // An unassigned legacy task is in progress too: listed, but mine comes first.
        await manager('bob').updateTaskStatus('phase3_gamma', 'in-progress');
        await manager('alice').updateTaskStatus('phase1_alpha', 'in-progress');
        const state = readState();
        expect(state).toContain('- **ID**: `phase1_alpha`');
        expect(state).toContain('## My tasks (alice)');
        expect(state).toContain('- `phase1_alpha` — in-progress');
        expect(state).toContain('- `phase3_gamma` — in-progress');
        expect(state).not.toContain('phase2_beta');
        expect(state).toContain('Teammates: 1 active task(s)');
    });

    it('STATE.md: identity unknown keeps the historical behaviour', async () => {
        await manager(null).updateTaskStatus('phase3_gamma', 'pending');
        const state = readState();
        expect(state).not.toContain('My tasks');
        expect(state).toContain('phase2_beta q1: Which cache?');
    });

    it('README: one index per handle, root links them with no counts or status', async () => {
        await manager('alice').updateReadme();

        const alice = readFileSync(join(tasksDir, 'alice', 'README.md'), 'utf-8');
        expect(alice).toContain('# Tasks Index: alice');
        expect(alice).toContain('**Total**: 1 tasks');
        expect(alice).toContain('| 🔄 | phase1_alpha | 0/4 | alpha |');
        expect(alice).not.toContain('phase2_beta');

        const bob = readFileSync(join(tasksDir, 'bob', 'README.md'), 'utf-8');
        expect(bob).toContain('phase2_beta');
        expect(bob).toContain('Awaiting operator decision (1)');

        expect(readFileSync(join(tasksDir, 'README.md'), 'utf-8')).toBe(
            [
                '# Tasks Index',
                '',
                '> Auto-generated by rulebook. Do not edit manually.',
                '',
                "Team mode: each developer's tasks are indexed in their own folder.",
                '',
                '## By author',
                '',
                '- [alice](alice/README.md)',
                '- [bob](bob/README.md)',
                '',
                '## Legacy flat tasks',
                '',
                '- [phase3_gamma](phase3_gamma/)',
                '',
            ].join('\n')
        );

        // A handle README is a file, never read as a task.
        const ids = (await manager('alice').listTasks(false, { author: 'alice' })).map((t) => t.id);
        expect(ids).toEqual(['phase1_alpha']);
    });
});

describe('TaskManager.listTasks author filter', () => {
    beforeEach(seedTeam);

    it('mine needs a handle, a named author does not', async () => {
        await expect(manager(null).listTasks(false, { mine: true })).rejects.toMatchObject({
            code: 'author-unknown',
        });
        const bob = await manager(null).listTasks(false, { author: 'bob' });
        expect(bob.map((t) => t.id)).toEqual(['phase2_beta']);
    });

    it('mine adds active unowned legacy tasks; a named author and archived ones do not', async () => {
        const mine = await manager('bob').listTasks(false, { mine: true });
        expect(mine.map((t) => [t.id, t.author ?? null])).toEqual([
            ['phase2_beta', 'bob'],
            ['phase3_gamma', null],
        ]);
        mkdirSync(join(rulebookDir, 'archive', '2026-01-01-phase0_old'), { recursive: true });
        writeFileSync(join(rulebookDir, 'archive', '2026-01-01-phase0_old', 'proposal.md'), '# P');
        const withArchive = await manager('bob').listTasks(true, { mine: true });
        expect(withArchive.map((t) => t.id)).not.toContain('phase0_old');
    });
});

describe('rulebook continue (plans.ts) reads both layouts', () => {
    async function runContinue(): Promise<string> {
        vi.spyOn(process, 'cwd').mockReturnValue(projectDir);
        const lines: string[] = [];
        vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
            lines.push(args.map(String).join(' '));
        });
        await continueCommand();
        return lines.join('\n');
    }

    it('mode off: flat tasks', async () => {
        writeTask(join(tasksDir, 'phase1_alpha'), { status: 'pending' });
        const out = await runContinue();
        expect(out).toContain('**phase1_alpha** (3+ pending):');
    });

    it('reads only: a legacy tasks/archive is not migrated, nothing is created', async () => {
        writeTask(join(tasksDir, 'phase1_alpha'), { status: 'pending' });
        const legacy = join(tasksDir, 'archive', '2025-01-01-phase0_old');
        mkdirSync(legacy, { recursive: true });
        writeFileSync(join(legacy, 'proposal.md'), '# Proposal');
        const out = await runContinue();
        expect(out).toContain('**phase1_alpha** (3+ pending):');
        expect(out).not.toContain('phase0_old');
        expect(existsSync(join(legacy, 'proposal.md'))).toBe(true);
        expect(existsSync(join(rulebookDir, 'archive'))).toBe(false);
        expect(existsSync(join(rulebookDir, 'rulebook.json'))).toBe(false);
    });

    it('team mode: tasks in handle folders and legacy flat tasks, never a handle as a task', async () => {
        seedTeam();
        const out = await runContinue();
        expect(out).toContain('**phase1_alpha**');
        expect(out).toContain('**phase2_beta**');
        expect(out).toContain('**phase3_gamma**');
        expect(out).not.toContain('**alice**');
        expect(out).not.toContain('**bob**');
    });
});
