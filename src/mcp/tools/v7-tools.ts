import { z } from 'zod/v3'; // same type copy as the MCP SDK — see tools/context.ts
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolContext } from './context.js';
import type { AuthorUnknownError } from '../../core/tasks/identity.js';
import type { TaskBackend } from '../../core/tasks/task-backend.js';
import type { RulebookTask } from '../../core/tasks/task-manager.js';

/**
 * v7 consolidated MCP surface (F-003/F-005): 26 per-verb tools collapsed into
 * 6 action-parameterized tools with terse schemas. Session-start returns
 * everything in one call. Enforcement (task-id format, mandatory tail) lives
 * in the managers, so a malformed request fails at the tool boundary instead
 * of via editor hooks.
 */

type ToolResult = { content: Array<{ type: 'text'; text: string }> };

/**
 * Session-boundary hygiene (docs/analysis/session-auto-cleanup/ R1): task
 * archive and session end are the natural cleanup moments — signal, in-band
 * and at zero hook cost, that rotating the session is cheapest right now.
 */
export const CONTEXT_TIP =
    'Durable state saved to .rulebook/. A fresh session boots in ~1.7k tokens — ' +
    '/clear now is the cheapest moment, or /compact <focus> to keep going.';

function ok(payload: Record<string, unknown>): ToolResult {
    return { content: [{ type: 'text', text: JSON.stringify({ success: true, ...payload }) }] };
}

/** Duck-typed so this module never loads identity.ts just to fail. */
function isAuthorUnknown(error: unknown): error is AuthorUnknownError {
    return error instanceof Error && 'code' in error && error.code === 'author-unknown';
}

function fail(error: unknown): ToolResult {
    // Team mode without a handle: structured, so the agent asks the developer
    // (offering `suggested`), runs `fix` and retries.
    if (isAuthorUnknown(error)) {
        return {
            content: [
                {
                    type: 'text',
                    text: JSON.stringify({
                        success: false,
                        error: 'author-unknown',
                        suggested: error.suggested,
                        fix: error.fix,
                        message: error.message,
                    }),
                },
            ],
        };
    }
    return {
        content: [
            {
                type: 'text',
                text: JSON.stringify({
                    success: false,
                    error: error instanceof Error ? error.message : String(error),
                }),
            },
        ],
    };
}

export function registerV7Tools(server: McpServer, ctx: ToolContext): void {
    const {
        projectRoot,
        workspaceManager,
        projectIdSchema,
        getTaskMgr,
        getSkillsMgr,
        getConfigMgr,
    } = ctx;

    /**
     * Workspace routing (#24): projectId is inferred server-side from an
     * optional path hint via longest-prefix match against project roots —
     * wrong-project calls become near-impossible instead of rule-policed.
     * An explicit projectId always wins.
     */
    function inferProjectId(pathHint?: string): string | undefined {
        if (!pathHint || !workspaceManager) return undefined;
        const norm = pathHint.replace(/\\/g, '/').toLowerCase();
        let best: { id: string; len: number } | undefined;
        for (const p of workspaceManager.getProjects()) {
            const rootNorm = p.path.replace(/\\/g, '/').toLowerCase();
            if (norm.startsWith(rootNorm) && (!best || rootNorm.length > best.len)) {
                best = { id: p.name, len: rootNorm.length };
            }
        }
        return best?.id;
    }

    function routeProjectId(args: { projectId?: string; path?: string }): string | undefined {
        return args.projectId ?? inferProjectId(args.path);
    }

    /**
     * Tasks by author (team mode, F-009): `author` is "me", "all" or a handle.
     * Team mode defaults to "me"; when no handle is set that default falls back
     * to everyone's tasks with a `hint` (an explicit "me" fails author-unknown).
     * Mode off defaults to "all", so the result is what it always was.
     */
    async function listByAuthor(
        tm: TaskBackend,
        includeArchived: boolean,
        author?: string
    ): Promise<{ tasks: RulebookTask[]; team: boolean; hint?: string }> {
        const team = tm.isTeamMode?.() ?? false;
        const wanted = author ?? (team ? 'me' : 'all');
        if (wanted === 'all') return { tasks: await tm.listTasks(includeArchived), team };
        try {
            const filter = wanted === 'me' ? { mine: true as const } : { author: wanted };
            return { tasks: await tm.listTasks(includeArchived, filter), team };
        } catch (error) {
            if (author !== undefined || !isAuthorUnknown(error)) throw error;
            return {
                tasks: await tm.listTasks(includeArchived),
                team,
                hint: 'No handle set: showing every author. Ask the developer for one, then run "rulebook team whoami --set <handle>".',
            };
        }
    }

    /** Team mode: `{ owner }` when the task is a teammate's (allowed, just noted). */
    async function ownerNote(
        tm: TaskBackend,
        taskOrId: string | RulebookTask | null
    ): Promise<{ owner?: string }> {
        if (!(tm.isTeamMode?.() ?? false)) return {};
        const task = typeof taskOrId === 'string' ? await tm.loadTask(taskOrId) : taskOrId;
        if (!task?.author) return {};
        const me = (await tm.currentAuthor?.()) ?? null;
        return task.author === me ? {} : { owner: task.author };
    }

    async function resolveRoot(projectId?: string, pathHint?: string): Promise<string> {
        const id = projectId ?? inferProjectId(pathHint);
        if (id && workspaceManager) {
            return (await workspaceManager.getWorker(id)).projectRoot;
        }
        return projectRoot;
    }

    // ── rulebook_task ────────────────────────────────────────────────────
    server.registerTool(
        'rulebook_task',
        {
            title: 'Rulebook Tasks',
            description:
                'Manage rulebook tasks. action: create|list|show|update|archive|validate|delete|ask|answer|questions. ' +
                'create needs why/what/items so the task is born complete. ' +
                'ask = a decision the spec does not settle and you cannot make: blocks the task, returns an operator form. ' +
                'blocked requires an open question or blockedBy.',
            inputSchema: {
                action: z.enum([
                    'create',
                    'list',
                    'show',
                    'update',
                    'archive',
                    'validate',
                    'delete',
                    'ask',
                    'answer',
                    'questions',
                ]),
                taskId: z.string().optional().describe('phase<N>_<kebab-name>'),
                status: z.enum(['pending', 'in-progress', 'completed', 'blocked']).optional(),
                includeArchived: z.boolean().optional(),
                skipValidation: z.boolean().optional(),
                tailWaiver: z.string().optional().describe('archive: why the tail does not apply'),
                why: z.string().optional().describe('create: >=20 chars'),
                what: z.string().optional().describe('create'),
                items: z.array(z.string()).optional().describe('create: checklist'),
                impact: z
                    .object({
                        specs: z.string().optional(),
                        code: z.string().optional(),
                        breaking: z.union([z.boolean(), z.string()]).optional(),
                        benefit: z.string().optional(),
                    })
                    .optional(),
                question: z.string().optional().describe('ask: what must be decided'),
                context: z.string().optional().describe('ask: why undecidable'),
                options: z.array(z.string()).optional().describe('ask: "Label — trade-off"'),
                recommended: z.string().optional().describe('ask: your pick'),
                blocks: z.string().optional().describe('ask: checklist item'),
                questionId: z.string().optional().describe('answer: qN'),
                answer: z.string().optional().describe('answer: decision'),
                author: z.string().optional().describe('list: me|all|<handle>'),
                path: z.string().optional().describe('file path → routes to its project'),
                projectId: projectIdSchema,
            },
            // delete removes a task; other actions add or edit records under .rulebook/
            annotations: {
                readOnlyHint: false,
                destructiveHint: true,
                idempotentHint: false,
                openWorldHint: false,
            },
        },
        async (args) => {
            try {
                const tm = await getTaskMgr(routeProjectId(args));
                const needId = [
                    'create',
                    'show',
                    'update',
                    'archive',
                    'validate',
                    'delete',
                    'ask',
                    'answer',
                ];
                if (needId.includes(args.action) && !args.taskId) {
                    return fail(`action "${args.action}" requires taskId`);
                }
                const { ASK_INSTRUCTION, openQuestions, renderOperatorPrompt } =
                    await import('../../core/tasks/task-questions.js');
                switch (args.action) {
                    case 'create': {
                        const items = (args.items ?? []).filter((i) => i.trim());
                        const missing = [
                            !args.why?.trim() && 'why',
                            !args.what?.trim() && 'what',
                            items.length === 0 && 'items',
                        ].filter(Boolean);
                        if (missing.length > 0) {
                            return fail(`create requires ${missing.join(', ')}`);
                        }
                        await tm.createTask(args.taskId!, {
                            why: args.why!,
                            what: args.what!,
                            items,
                            impact: args.impact,
                        });
                        return ok({ taskId: args.taskId, message: 'created', items: items.length });
                    }
                    case 'list': {
                        const scoped = await listByAuthor(
                            tm,
                            args.includeArchived || false,
                            args.author
                        );
                        const tasks = scoped.tasks;
                        const filtered = args.status
                            ? tasks.filter((t) => t.status === args.status)
                            : tasks;
                        const awaiting = tasks.flatMap((t) =>
                            openQuestions(t.questions).map((q) => ({
                                taskId: t.id,
                                id: q.id,
                                question: q.question,
                                recommended: q.recommended,
                            }))
                        );
                        const hint = [
                            scoped.hint,
                            awaiting.length > 0 &&
                                `${awaiting.length} decision request(s) await the operator — surface them before starting new work (action:"questions" for the full form).`,
                        ]
                            .filter(Boolean)
                            .join(' ');
                        return ok({
                            tasks: filtered.map((t) => ({
                                id: t.id,
                                title: t.title,
                                status: t.status,
                                ...(scoped.team
                                    ? t.author
                                        ? { author: t.author }
                                        : { unassigned: true }
                                    : {}),
                                updatedAt: t.updatedAt,
                                openQuestions: openQuestions(t.questions).length,
                            })),
                            count: filtered.length,
                            ...(awaiting.length > 0 ? { awaitingDecision: awaiting } : {}),
                            ...(hint ? { hint } : {}),
                        });
                    }
                    case 'ask': {
                        if (!args.question) return fail('ask requires question');
                        const owner = await ownerNote(tm, args.taskId!);
                        const split = (o: string) => {
                            const [label, ...rest] = o.split(/\s+[—–-]{1,2}\s+/);
                            return {
                                label: label.trim(),
                                description: rest.join(' — ').trim() || undefined,
                            };
                        };
                        const question = await tm.askQuestion(args.taskId!, {
                            question: args.question,
                            context: args.context,
                            options: args.options?.map(split),
                            recommended: args.recommended,
                            blocks: args.blocks,
                        });
                        return ok({
                            taskId: args.taskId,
                            question,
                            taskStatus: 'blocked',
                            operatorPrompt: renderOperatorPrompt(args.taskId!, question),
                            instruction: ASK_INSTRUCTION,
                            ...owner,
                        });
                    }
                    case 'answer': {
                        if (!args.questionId || !args.answer)
                            return fail('answer requires questionId and answer');
                        const owner = await ownerNote(tm, args.taskId!);
                        const answered = await tm.answerQuestion(
                            args.taskId!,
                            args.questionId,
                            args.answer
                        );
                        const task = await tm.loadTask(args.taskId!);
                        const remaining = openQuestions(task?.questions).length;
                        return ok({
                            taskId: args.taskId,
                            question: answered,
                            taskStatus: task?.status,
                            remainingOpen: remaining,
                            message:
                                remaining === 0
                                    ? 'answered — task unblocked, resume the blocked item'
                                    : `answered — ${remaining} open question(s) still block this task`,
                            ...owner,
                        });
                    }
                    case 'questions': {
                        const all = await tm.listOpenQuestions();
                        const scoped = args.taskId
                            ? all.filter((q) => q.taskId === args.taskId)
                            : all;
                        return ok({
                            openQuestions: scoped.map((q) => ({
                                taskId: q.taskId,
                                ...q.question,
                                operatorPrompt: renderOperatorPrompt(q.taskId, q.question),
                            })),
                            count: scoped.length,
                            ...(scoped.length > 0 ? { instruction: ASK_INSTRUCTION } : {}),
                        });
                    }
                    case 'show': {
                        const task = await tm.showTask(args.taskId!);
                        return ok({ task, found: task !== null, ...(await ownerNote(tm, task)) });
                    }
                    case 'update': {
                        const owner = await ownerNote(tm, args.taskId!);
                        if (args.status) await tm.updateTaskStatus(args.taskId!, args.status);
                        return ok({ taskId: args.taskId, message: 'updated', ...owner });
                    }
                    case 'archive': {
                        const owner = await ownerNote(tm, args.taskId!);
                        await tm.archiveTask(
                            args.taskId!,
                            args.skipValidation || false,
                            args.tailWaiver
                        );
                        return ok({
                            taskId: args.taskId,
                            message: 'archived',
                            contextTip: CONTEXT_TIP,
                            ...owner,
                        });
                    }
                    case 'validate': {
                        const v = await tm.validateTask(args.taskId!);
                        return ok({ valid: v.valid, errors: v.errors, warnings: v.warnings });
                    }
                    case 'delete': {
                        const owner = await ownerNote(tm, args.taskId!);
                        await tm.deleteTask(args.taskId!);
                        return ok({ taskId: args.taskId, message: 'deleted', ...owner });
                    }
                }
            } catch (error) {
                return fail(error);
            }
        }
    );

    // ── rulebook_memory ──────────────────────────────────────────────────
    server.registerTool(
        'rulebook_memory',
        {
            title: 'Rulebook Memory',
            description: 'Project memory (knowledge/learnings/decisions) by kind + action',
            inputSchema: {
                kind: z.enum(['knowledge', 'learning', 'decision']),
                action: z.enum(['add', 'list', 'show', 'update', 'promote', 'brief', 'retire']),
                id: z.string().optional().describe('entry id'),
                title: z.string().optional(),
                content: z.string().optional().describe('body'),
                type: z.string().optional().describe('pattern|anti-pattern'),
                category: z.string().optional(),
                example: z.string().optional(),
                whenToUse: z.string().optional(),
                whenNotToUse: z.string().optional(),
                tags: z.array(z.string()).optional(),
                relatedTask: z.string().optional(),
                technique: z.string().optional().describe('kind of work; brief: read before it'),
                check: z.string().optional().describe('how to catch it next time'),
                proven: z.boolean().optional().describe('fix seen working'),
                reference: z.boolean().optional().describe('accepted result, to start from'),
                target: z
                    .enum(['knowledge', 'decision', 'skill'])
                    .optional()
                    .describe('promote to; skill → .claude/skills/<slug>/SKILL.md'),
                status: z.string().optional().describe('status'),
                context: z.string().optional().describe('context'),
                decision: z.string().optional().describe('text'),
                alternatives: z.array(z.string()).optional(),
                consequences: z.string().optional(),
                limit: z.number().optional(),
                path: z.string().optional().describe('file path → routes to its project'),
                projectId: projectIdSchema,
            },
            // update overwrites a decision; promote may overwrite a skill file
            annotations: {
                readOnlyHint: false,
                destructiveHint: true,
                idempotentHint: false,
                openWorldHint: false,
            },
        },
        async (args) => {
            try {
                const root = await resolveRoot(args.projectId, args.path);
                if (args.kind === 'knowledge') {
                    const { KnowledgeManager } =
                        await import('../../core/tasks/knowledge-manager.js');
                    const km = new KnowledgeManager(root);
                    switch (args.action) {
                        case 'add': {
                            if (!args.type || !args.title || !args.category || !args.content)
                                return fail(
                                    'knowledge add requires type, title, category, content'
                                );
                            const entry = await km.add(args.type as any, args.title, {
                                category: args.category as any,
                                description: args.content,
                                example: args.example,
                                whenToUse: args.whenToUse,
                                whenNotToUse: args.whenNotToUse,
                                tags: args.tags,
                            });
                            return ok({ entry });
                        }
                        case 'list': {
                            const entries = await km.list(args.type as any, args.category as any);
                            return ok({ entries, count: entries.length });
                        }
                        case 'show': {
                            if (!args.id) return fail('show requires id');
                            const r = await km.show(args.id);
                            return r
                                ? ok({ entry: r.entry, content: r.content })
                                : fail('not found');
                        }
                        default:
                            return fail(`knowledge does not support action "${args.action}"`);
                    }
                }
                if (args.kind === 'learning') {
                    const { LearnManager, nextStep } =
                        await import('../../core/tasks/learn-manager.js');
                    const lm = new LearnManager(root);
                    switch (args.action) {
                        case 'add': {
                            if (!args.title || !args.content)
                                return fail('learning add requires title, content');
                            const learning = await lm.capture(args.title, args.content, {
                                tags: args.tags,
                                relatedTask: args.relatedTask,
                                technique: args.technique,
                                check: args.check,
                                proven: args.proven,
                                reference: args.reference,
                            });
                            const next = nextStep(learning);
                            return ok({ learning, ...(next ? { next } : {}) });
                        }
                        case 'brief': {
                            const techniques = await lm.techniques();
                            if (!args.technique) return ok({ techniques });
                            const brief = await lm.brief(args.technique);
                            // Unknown is an answer: the names stop a synonym from starting.
                            return ok(
                                brief ? { ...brief } : { unknown: args.technique, techniques }
                            );
                        }
                        case 'show': {
                            if (!args.id) return fail('show requires id');
                            const r = await lm.show(args.id);
                            return r ? ok({ learning: r.learning }) : fail('not found');
                        }
                        case 'retire': {
                            if (!args.id || !args.content)
                                return fail('retire requires id and content (the reason)');
                            const learning = await lm.retire(args.id, args.content);
                            return learning ? ok({ learning }) : fail('not found');
                        }
                        case 'list': {
                            const learnings = await lm.list(args.limit);
                            const candidates = await lm.skillCandidates();
                            return ok({
                                learnings,
                                count: learnings.length,
                                ...(candidates.length > 0
                                    ? {
                                          skillCandidates: candidates.map((c) => ({
                                              id: c.id,
                                              title: c.title,
                                              occurrences: c.occurrences ?? 1,
                                          })),
                                          hint: 'Captured 2+ times — promote with {action:"promote", target:"skill"} so the procedure is reloaded on demand instead of re-derived.',
                                      }
                                    : {}),
                            });
                        }
                        case 'promote': {
                            if (!args.id || !args.target)
                                return fail('promote requires id and target');
                            const r = await lm.promote(args.id, args.target, {
                                title: args.title,
                                description: args.content,
                            });
                            return r ? ok({ promoted: r }) : fail('not found');
                        }
                        default:
                            return fail(`learning does not support action "${args.action}"`);
                    }
                }
                // decision
                const { DecisionManager } = await import('../../core/tasks/decision-manager.js');
                const dm = new DecisionManager(root);
                switch (args.action) {
                    case 'add': {
                        if (!args.title) return fail('decision add requires title');
                        const d = await dm.create(args.title, {
                            context: args.context,
                            decision: args.decision,
                            alternatives: args.alternatives,
                            consequences: args.consequences,
                            relatedTasks: args.relatedTask ? [args.relatedTask] : undefined,
                        });
                        return ok({ decision: d });
                    }
                    case 'list': {
                        const decisions = await dm.list(args.status as any);
                        return ok({ decisions, count: decisions.length });
                    }
                    case 'show': {
                        if (!args.id) return fail('show requires id');
                        const r = await dm.show(Number(args.id));
                        return r
                            ? ok({ decision: r.decision, content: r.content })
                            : fail('not found');
                    }
                    case 'update': {
                        if (!args.id) return fail('update requires id');
                        const u = await dm.update(Number(args.id), {
                            status: args.status as any,
                            context: args.context,
                            decision: args.decision,
                        });
                        return u ? ok({ decision: u }) : fail('not found');
                    }
                    default:
                        return fail(`decision does not support action "${args.action}"`);
                }
            } catch (error) {
                return fail(error);
            }
        }
    );

    /** checkpoint | resume: the model's side of the session journal (v8). */
    async function journalAction(
        root: string,
        args: {
            action: string;
            session?: string;
            from?: string;
            add?: string[];
            done?: string[];
            wait?: string[];
            keep?: string[];
            learned?: string[];
            show?: string[];
            summary?: string;
        }
    ): Promise<ToolResult> {
        if (!args.session) {
            return fail(
                `${args.action} requires session: the id in the "Rulebook session journal" line, or any short label when there is none`
            );
        }
        const journal = await import('../../core/sessions/journal.js');
        const open = (view: import('../../core/sessions/journal.js').SessionView) =>
            journal.openRequests(view).map((r) => ({
                id: r.id,
                text: r.text,
                ...(r.now ? { now: r.now } : {}),
                ...(r.waiting ? { waiting: r.waiting } : {}),
            }));
        const kept = (view: import('../../core/sessions/journal.js').SessionView) =>
            journal.keptFacts(view).map((k) => ({ id: k.id, text: k.text }));
        if (args.action === 'checkpoint') {
            const view = await journal.checkpoint(root, {
                session: args.session,
                add: args.add,
                done: args.done,
                wait: args.wait,
                keep: args.keep,
                learned: args.learned,
                show: args.show,
                note: args.summary,
            });
            const { consolidationLine } = await import('../../core/tasks/consolidation.js');
            const { readLearningConfig } = await import('../../core/tasks/project-lessons.js');
            const gather = args.learned?.length
                ? await consolidationLine(root, await readLearningConfig(root))
                : null;
            const lessons = await journal.briefWork(root, view, args.add ?? []);
            const hint = [journal.checkpointHint(view, args), gather].filter(Boolean).join(' ');
            return ok({
                session: view.id,
                open: open(view),
                kept: kept(view),
                ...(hint ? { hint } : {}),
                ...(lessons ? { lessons } : {}),
            });
        }
        if (!args.from) return fail('resume requires from: the session to continue');
        const r = await journal.resumeSession(root, { session: args.session, from: args.from });
        const lessons = await journal.briefWork(root, r.session);
        return ok({
            ...(lessons ? { lessons } : {}),
            session: r.session.id,
            open: open(r.session),
            kept: kept(r.session),
            from: {
                id: r.from.id,
                state: r.state,
                lastAt: r.from.lastAt,
                closed: r.from.requests
                    .filter((q) => !q.open)
                    .slice(-10)
                    .map((q) => ({ text: journal.oneLine(q.text, 200), outcome: q.outcome })),
                checkpoints: r.from.notes.slice(-5),
                agents: r.agents.slice(-10).map((a) => ({
                    ...a,
                    ...(a.result ? { result: a.result.slice(0, 1000) } : {}),
                })),
                lastMessage: r.from.lastTurn,
                transcript: r.from.transcript,
            },
            hint:
                'Check this against git status and the files before continuing: work after the last event is not in it (the transcript has it). Requests keep their first wording; `now` and the latest checkpoint are newer. An agent shown as stopped may only have been waiting for a job of its own: read its result.' +
                (r.state === 'active'
                    ? ' That session still runs in another window: the operator must not use it for this work any more.'
                    : ''),
        });
    }

    // ── rulebook_session ─────────────────────────────────────────────────
    server.registerTool(
        'rulebook_session',
        {
            title: 'Rulebook Session',
            description:
                'start: plans+tasks+learnings+unfinished sessions | checkpoint: record progress in the session journal | ' +
                'resume: take over the open work of session "from" | end: save summary',
            inputSchema: {
                action: z.enum(['start', 'checkpoint', 'resume', 'end']),
                session: z.string().optional().describe('your journal id (any label if none)'),
                add: z
                    .array(z.string())
                    .optional()
                    .describe('checkpoint: new requests, or "r3: state"'),
                done: z.array(z.string()).optional().describe('checkpoint: "r3: outcome"'),
                wait: z
                    .array(z.string())
                    .optional()
                    .describe(
                        'checkpoint: "r3: question to operator", or "r3: session <name>: its part"'
                    ),
                keep: z
                    .array(z.string())
                    .optional()
                    .describe('checkpoint: rules/decisions that stay valid'),
                learned: z.array(z.string()).optional().describe('checkpoint: "r3: what, file"'),
                show: z.array(z.string()).optional().describe('panel: "r3: title", "agent: line"'),
                from: z.string().optional().describe('resume: session id'),
                summary: z.string().optional().describe('end|checkpoint: state, next step'),
                projectId: projectIdSchema,
            },
            // checkpoint and resume append to journals; end prepends a summary to PLANS.md; rotated history is archived, not dropped
            annotations: {
                readOnlyHint: false,
                destructiveHint: false,
                idempotentHint: false,
                openWorldHint: false,
            },
        },
        async (args) => {
            try {
                const root = await resolveRoot(args.projectId);
                if (args.action === 'checkpoint' || args.action === 'resume') {
                    return await journalAction(root, args);
                }
                const { join } = await import('path');
                const { existsSync, mkdirSync } = await import('fs');
                const { readFile, writeFile } = await import('fs/promises');
                const plansPath = join(root, '.rulebook', 'PLANS.md');

                if (args.action === 'start') {
                    // One call returns everything a session needs (F-005) —
                    // BOUNDED (#21): active context + current task + last 3
                    // history entries, never the whole file.
                    let plans: string | null = null;
                    if (existsSync(plansPath)) {
                        const full = await readFile(plansPath, 'utf-8');
                        const block = (name: string) => {
                            const m = full.match(
                                new RegExp(
                                    `<!-- PLANS:${name}:START -->([\\s\\S]*?)<!-- PLANS:${name}:END -->`
                                )
                            );
                            return m ? m[1].trim() : '';
                        };
                        const history = block('HISTORY');
                        const lastEntries = history
                            ? history.split(/^### /m).filter(Boolean).slice(0, 3)
                            : [];
                        plans =
                            [
                                block('CONTEXT') && `## Active Context\n${block('CONTEXT')}`,
                                block('TASK') && `## Current Task\n${block('TASK')}`,
                                lastEntries.length &&
                                    `## Recent Sessions\n### ${lastEntries.join('### ')}`,
                            ]
                                .filter(Boolean)
                                .join('\n\n') || null;
                        // Files without block markers (user-managed): cap at 4 KB.
                        if (!plans && full.trim()) plans = full.slice(0, 4096);
                    }
                    let tasks: unknown[] = [];
                    // Open decision requests (v7.2) ride along so a fresh
                    // session sees what the operator still owes before it
                    // picks up work — the failure mode this fixes is exactly
                    // "nobody noticed the task was waiting on a question".
                    let openQuestions: unknown[] = [];
                    let teammateTasks: number | undefined;
                    let authorHint: string | undefined;
                    try {
                        const tm = await getTaskMgr(args.projectId);
                        const { openQuestions: open, renderOperatorPrompt } =
                            await import('../../core/tasks/task-questions.js');
                        // Team mode: my tasks are listed, teammates' only counted.
                        const scoped = await listByAuthor(tm, false);
                        const listed = scoped.tasks;
                        if (scoped.team && !scoped.hint) {
                            teammateTasks = (await tm.listTasks(false)).length - listed.length;
                        }
                        authorHint = scoped.hint;
                        tasks = listed.map((t) => ({
                            id: t.id,
                            title: t.title,
                            status: t.status,
                            ...(open(t.questions).length > 0
                                ? { openQuestions: open(t.questions).length }
                                : {}),
                        }));
                        openQuestions = listed.flatMap((t) =>
                            open(t.questions).map((q) => ({
                                taskId: t.id,
                                id: q.id,
                                question: q.question,
                                recommended: q.recommended,
                                operatorPrompt: renderOperatorPrompt(t.id, q),
                            }))
                        );
                    } catch {
                        // no tasks dir yet
                    }
                    let learnings: unknown[] = [];
                    // v7.2: learnings captured 2+ times under the same title
                    // are requests the operator keeps making — surface them so
                    // the procedure becomes a skill instead of being re-derived.
                    let skillCandidates: unknown[] = [];
                    let techniques: unknown[] = [];
                    try {
                        const { LearnManager } = await import('../../core/tasks/learn-manager.js');
                        const lm = new LearnManager(root);
                        learnings = (await lm.list()).filter((l) => !l.retired).slice(0, 5);
                        techniques = await lm.techniques();
                        skillCandidates = (await lm.skillCandidates()).map((c) => ({
                            id: c.id,
                            title: c.title,
                            occurrences: c.occurrences ?? 1,
                        }));
                    } catch {
                        // no learnings yet
                    }
                    const { isUnfinished, listSessions, learningDue } =
                        await import('../../core/sessions/journal.js');
                    const { requestList } = await import('../../core/sessions/session-hook.js');
                    const unfinished = (await listSessions(root))
                        .filter((s) => isUnfinished(s.view, s.state))
                        .slice(0, 5)
                        .map(({ view, state }) => ({
                            id: view.id,
                            state,
                            lastAt: view.lastAt,
                            open: requestList(view.requests.filter((r) => r.open)),
                            ...(learningDue(view) ? { learningNotRecorded: true } : {}),
                            ...(view.notes.length > 0
                                ? { checkpoint: view.notes[view.notes.length - 1].text }
                                : {}),
                        }));
                    const hint = [
                        authorHint,
                        unfinished.length > 0 &&
                            'unfinishedSessions may include this one. Continue another when the operator says so: {action:"resume", from}.',
                        openQuestions.length > 0 &&
                            `${openQuestions.length} decision request(s) await the operator. Show them (operatorPrompt) before starting new work; answer with rulebook_task {action:"answer"}.`,
                    ]
                        .filter(Boolean)
                        .join(' ');
                    return ok({
                        plans,
                        tasks,
                        ...(teammateTasks !== undefined ? { teammateTasks } : {}),
                        learnings,
                        ...(techniques.length > 0 ? { techniques } : {}),
                        ...(skillCandidates.length > 0
                            ? {
                                  skillCandidates,
                                  skillHint: `${skillCandidates.length} learning(s) captured 2+ times — promote with rulebook_memory {kind:"learning", action:"promote", target:"skill"} and write the SKILL.md as a procedure.`,
                              }
                            : {}),
                        ...(openQuestions.length > 0 ? { openQuestions } : {}),
                        ...(unfinished.length > 0 ? { unfinishedSessions: unfinished } : {}),
                        ...(hint ? { hint } : {}),
                    });
                }

                if (!args.summary) return fail('end requires summary');
                const date = new Date().toISOString().split('T')[0];
                const entry = `### ${date}\n${args.summary}\n`;
                const MAX_HISTORY = 20;
                if (existsSync(plansPath)) {
                    let content = await readFile(plansPath, 'utf-8');
                    content = content.includes('<!-- PLANS:HISTORY:START -->')
                        ? content.replace(
                              '<!-- PLANS:HISTORY:START -->',
                              `<!-- PLANS:HISTORY:START -->\n${entry}`
                          )
                        : content +
                          `\n## Session History\n\n<!-- PLANS:HISTORY:START -->\n${entry}<!-- PLANS:HISTORY:END -->\n`;
                    // Rotation (#21): keep the newest MAX_HISTORY entries in
                    // PLANS.md; older ones move to .rulebook/archive/plans-history.md
                    // so session-start cost stays constant forever.
                    const hm = content.match(
                        /<!-- PLANS:HISTORY:START -->([\s\S]*?)<!-- PLANS:HISTORY:END -->/
                    );
                    if (hm) {
                        const entries = hm[1].split(/^### /m).filter((e) => e.trim());
                        if (entries.length > MAX_HISTORY) {
                            const keep = entries.slice(0, MAX_HISTORY);
                            const overflow = entries.slice(MAX_HISTORY);
                            content = content.replace(
                                hm[0],
                                `<!-- PLANS:HISTORY:START -->\n### ${keep.join('### ')}<!-- PLANS:HISTORY:END -->`
                            );
                            const archDir = join(root, '.rulebook', 'archive');
                            if (!existsSync(archDir)) mkdirSync(archDir, { recursive: true });
                            const archPath = join(archDir, 'plans-history.md');
                            const prev = existsSync(archPath)
                                ? await readFile(archPath, 'utf-8')
                                : '# Rotated session history\n\n';
                            await writeFile(
                                archPath,
                                prev.trimEnd() + `\n\n### ${overflow.join('### ')}`,
                                'utf-8'
                            );
                        }
                    }
                    await writeFile(plansPath, content, 'utf-8');
                } else {
                    const dir = join(root, '.rulebook');
                    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
                    await writeFile(
                        plansPath,
                        `# Project Plans & Session Context\n\n## Session History\n\n<!-- PLANS:HISTORY:START -->\n${entry}<!-- PLANS:HISTORY:END -->\n`,
                        'utf-8'
                    );
                }
                return ok({ message: 'session summary saved', contextTip: CONTEXT_TIP });
            } catch (error) {
                return fail(error);
            }
        }
    );

    // ── rulebook_skill ───────────────────────────────────────────────────
    server.registerTool(
        'rulebook_skill',
        {
            title: 'Rulebook Skills',
            description: 'action: list|show|search|enable|disable|validate',
            inputSchema: {
                action: z.enum(['list', 'show', 'search', 'enable', 'disable', 'validate']),
                skillId: z.string().optional().describe('e.g. languages/typescript'),
                query: z.string().optional(),
                category: z.string().optional(),
                enabledOnly: z.boolean().optional(),
                projectId: projectIdSchema,
            },
            // enable/disable toggle rulebook.json; repeating one changes nothing
            annotations: {
                readOnlyHint: false,
                destructiveHint: false,
                idempotentHint: true,
                openWorldHint: false,
            },
        },
        async (args) => {
            try {
                const sm = await getSkillsMgr(args.projectId);
                const cm = await getConfigMgr(args.projectId);
                const rbConfig = await cm.loadConfig();
                const enabledIds = new Set(rbConfig.skills?.enabled || []);
                const brief = (s: any) => ({
                    id: s.id,
                    name: s.metadata.name,
                    description: s.metadata.description,
                    category: s.category,
                    enabled: enabledIds.has(s.id),
                });

                switch (args.action) {
                    case 'list': {
                        const skills = args.category
                            ? await sm.getSkillsByCategory(args.category as any)
                            : await sm.getSkills();
                        let mapped = skills.map(brief);
                        if (args.enabledOnly) mapped = mapped.filter((s) => s.enabled);
                        return ok({ skills: mapped, count: mapped.length });
                    }
                    case 'show': {
                        if (!args.skillId) return fail('show requires skillId');
                        const skill = await sm.getSkillById(args.skillId);
                        if (!skill) return fail(`skill not found: ${args.skillId}`);
                        return ok({
                            skill: {
                                ...brief(skill),
                                version: skill.metadata.version,
                                tags: skill.metadata.tags,
                                content:
                                    skill.content.slice(0, 2000) +
                                    (skill.content.length > 2000 ? '...' : ''),
                            },
                        });
                    }
                    case 'search': {
                        if (!args.query) return fail('search requires query');
                        const skills = await sm.searchSkills(args.query);
                        return ok({ skills: skills.map(brief), count: skills.length });
                    }
                    case 'enable': {
                        if (!args.skillId) return fail('enable requires skillId');
                        const next = await sm.enableSkill(args.skillId, rbConfig);
                        await cm.saveConfig(next);
                        const v = await sm.validateSkills(next);
                        return ok({ skillId: args.skillId, warnings: v.warnings });
                    }
                    case 'disable': {
                        if (!args.skillId) return fail('disable requires skillId');
                        if (!rbConfig.skills?.enabled?.includes(args.skillId))
                            return fail(`skill ${args.skillId} is not enabled`);
                        const next = await sm.disableSkill(args.skillId, rbConfig);
                        await cm.saveConfig(next);
                        return ok({ skillId: args.skillId });
                    }
                    case 'validate': {
                        const v = await sm.validateSkills(rbConfig);
                        return ok({
                            valid: v.valid,
                            errors: v.errors,
                            warnings: v.warnings,
                            conflicts: v.conflicts,
                        });
                    }
                }
            } catch (error) {
                return fail(error);
            }
        }
    );

    // ── rulebook_rules ───────────────────────────────────────────────────
    server.registerTool(
        'rulebook_rules',
        {
            title: 'Rulebook Rules',
            description: 'List project rules (user-authored canonical + path-scoped language)',
            inputSchema: { projectId: projectIdSchema },
            // reads rule files only
            annotations: { readOnlyHint: true, openWorldHint: false },
        },
        async (args) => {
            try {
                const root = await resolveRoot(args.projectId);
                const { listRules } = await import('../../core/rule-engine.js');
                const { listRulesWithSource } =
                    await import('../../core/generators/rules-generator.js');
                const canonical = await listRules(root);
                const languageRules = await listRulesWithSource(root);
                return ok({ canonical, languageRules });
            } catch (error) {
                return fail(error);
            }
        }
    );

    // ── rulebook_gate (v7.4 Jev gate; v7.5: on demand, no "call first") ──
    // Advisory: failure is a state (`available:false`), never an error. The
    // gate's own 8.5 s deadline finishes inside the server's 10 s guard.
    server.registerTool(
        'rulebook_gate',
        {
            title: 'Rulebook Gate',
            description:
                'On demand: Jev routing for an operator prompt (kind, task, model, agent, ' +
                'skill, parallelism, risk). Advisory; unavailable/undecided → CLAUDE.md rules.',
            inputSchema: {
                prompt: z.string().describe('operator prompt verbatim'),
                notes: z.string().optional().describe('what you want decided'),
                projectId: projectIdSchema,
            },
            // sends the prompt to TypeSafe (external) and appends to a local ledger
            annotations: {
                readOnlyHint: false,
                destructiveHint: false,
                idempotentHint: false,
                openWorldHint: true,
            },
        },
        async (args) => {
            try {
                const root = await resolveRoot(args.projectId);
                const { existsSync } = await import('fs');
                const { join } = await import('path');
                const { runGate } = await import('../../core/typesafe/gate.js');
                // ConfigManager.loadConfig() writes a default rulebook.json when
                // missing; the gate must create nothing in a project without one.
                // Tasks come from the gate's own read-only, metadata-only listing.
                const hasConfig = existsSync(join(root, '.rulebook', 'rulebook.json'));
                const result = await runGate({
                    projectRoot: root,
                    prompt: args.prompt,
                    notes: args.notes,
                    loadConfig: async () =>
                        hasConfig ? (await getConfigMgr(args.projectId)).loadConfig() : null,
                    source: 'mcp',
                });
                return ok({ ...result });
            } catch (error) {
                return fail(error);
            }
        }
    );

    // ── rulebook_workspace (workspace mode only) ─────────────────────────
    if (!workspaceManager) return;
    server.registerTool(
        'rulebook_workspace',
        {
            title: 'Rulebook Workspace',
            description: 'action: list|status|tasks (cross-project)',
            inputSchema: {
                action: z.enum(['list', 'status', 'tasks']),
                status: z.enum(['pending', 'in-progress', 'completed', 'blocked']).optional(),
            },
            // reads workspace state only
            annotations: { readOnlyHint: true, openWorldHint: false },
        },
        async (args) => {
            try {
                switch (args.action) {
                    case 'list': {
                        const projects = workspaceManager.getProjects();
                        const activeIds = workspaceManager.getActiveWorkerIds();
                        return ok({
                            workspace: workspaceManager.getConfig().name,
                            defaultProject: workspaceManager.getDefaultProjectId(),
                            projects: projects.map((p) => ({
                                name: p.name,
                                path: p.path,
                                workerActive: activeIds.includes(p.name),
                            })),
                        });
                    }
                    case 'status':
                        return ok({ ...(await workspaceManager.getStatus()) });
                    case 'tasks': {
                        const all: Array<{ project: string; tasks: unknown[] }> = [];
                        for (const project of workspaceManager.getProjects()) {
                            try {
                                const tm = await getTaskMgr(project.name);
                                const tasks = await tm.listTasks(false);
                                const filtered = args.status
                                    ? tasks.filter((t) => t.status === args.status)
                                    : tasks;
                                if (filtered.length > 0) {
                                    all.push({
                                        project: project.name,
                                        tasks: filtered.map((t) => ({
                                            id: t.id,
                                            title: t.title,
                                            status: t.status,
                                        })),
                                    });
                                }
                            } catch {
                                // skip failing projects
                            }
                        }
                        return ok({ projects: all });
                    }
                }
            } catch (error) {
                return fail(error);
            }
        }
    );
}
