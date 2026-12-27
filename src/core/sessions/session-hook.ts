import { classifiablePrompt } from '../typesafe/prompt-hook.js';
import {
    adoptPrefixJournal,
    agentContext,
    agentLabel,
    agentWork,
    appendEvents,
    briefWork,
    copiedFrom,
    STOP,
    startedByProgram,
    writeTodo,
    currentText,
    isTimeToLook,
    isUnfinished,
    learningDue,
    journalEnabled,
    keptFacts,
    keptHint,
    listSessions,
    oneLine,
    openAgents,
    openRequests,
    waitingRequests,
    waitsForSession,
    readSession,
    requestEvent,
    shortId,
    storedText,
    takeOver,
    unrecorded,
    workUnrecorded,
    type Answer,
    type JournalEvent,
    type ListedSession,
    type Returned,
    type SessionRequest,
    type SessionView,
} from './journal.js';
import { operatorChanged, operatorContext } from './operator.js';
import { promptTechniques, techniqueLine } from '../tasks/techniques.js';
import {
    dueLine,
    gateLine,
    learningSignal,
    signalLine,
    type LearningDue,
} from '../tasks/learning-loop.js';
import type { RulebookConfig } from '../../types.js';

/**
 * The `session` hook (v8): one handler for the six Claude Code events the
 * session journal needs. It records and informs. It never blocks a prompt or an
 * agent, and holds the end of a turn when no agent is running and either something
 * learned is not written down or requests are open that wait for nobody. That
 * happens once for the same debt or request, whatever the answer (the retired v6 handoff held every turn over a threshold, docs/analysis/
 * session-auto-cleanup/ F-003). It adds context at session start, and on a prompt only while earlier
 * requests or agents are open or when it names a technique for the first time,
 * so an ordinary question costs no tokens.
 */

/** Claude Code events the hook is installed on. None of them runs per tool call. */
export const SESSION_HOOK_EVENTS = [
    'SessionStart',
    'UserPromptSubmit',
    'SubagentStart',
    'SubagentStop',
    'PostToolUse',
    'Stop',
    'SessionEnd',
] as const;

/** The question box is the one tool call the journal hears: the operator speaks in it. */
const QUESTION_BOX = 'AskUserQuestion';
export const SESSION_HOOK_MATCHERS: Partial<Record<(typeof SESSION_HOOK_EVENTS)[number], string>> =
    { PostToolUse: QUESTION_BOX };

const LISTED_REQUESTS = 5;
/** Of a longer list, this many are the oldest; the others are the newest. */
const LISTED_OLDEST = 2;
const LISTED_SESSIONS = 3;
const LISTED_ANSWERS = 4;
const WORK_ASKED_EVERY = 8;
/** A hold names every request it counts as asked for; the others wait for the next turn. */
const HELD_REQUESTS = 12;
const LONG_RUN_MINUTES = 30;
const REQUEST_CHARS = 120;
/** What the operator asked for, when a result is held against it. */
const ASKED_CHARS = 400;
/**
 * Kept facts are rules: they come back whole. Only when all of them together
 * pass this (Claude Code cuts hook context at 10,000 characters) are the longest cut.
 */
const KEPT_TOTAL_CHARS = 6000;

const AGENT_REPORT =
    'Your report goes through what the brief asks for, wish by wish: done or not, and how you saw it. ' +
    'End your report with what you learned that is not written there: cause, fix, check. Nothing new is an answer too.';

export interface SessionHookContext {
    projectRoot: string;
    config: Partial<RulebookConfig> | null;
    /** The Claude Code process: the hook's parent, since it runs without a shell. */
    pid?: number;
    /** Where `.claude/operator.md` is; defaults to the user's home. */
    home?: string;
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

export async function sessionHook(
    input: Record<string, unknown>,
    ctx: SessionHookContext
): Promise<object | null> {
    const id = str(input.session_id);
    const root = ctx.projectRoot;
    if (!id || !journalEnabled(root, ctx.config)) return null;
    // A session that was open before the hooks were installed never fired
    // SessionStart: its first event, whichever it is, records the start.
    const record = async (...events: JournalEvent[]): Promise<void> => {
        // The same when only the agent has written to it so far (`manual`).
        const source = (await readSession(root, id))?.source;
        const known = source !== undefined && source !== 'manual';
        await appendEvents(root, id, known ? events : [start('late'), ...events]);
    };
    const start = (source: string): JournalEvent => ({
        e: 'start',
        source,
        pid: ctx.pid ?? process.ppid,
        ...(str(input.transcript_path) ? { transcript: str(input.transcript_path) } : {}),
    });

    const learning = ctx.config?.learning ?? {};
    const remind = learning.remind !== false;
    const owed = (view: SessionView, pending = unrecorded(view)): LearningDue => ({
        pending: requestList(pending),
        prompts: view.promptsSinceLearned,
        compactions: view.compactionsSinceLearned,
        finished: finishedList(view),
    });
    /** What still has to be written down, besides the prompt that is being answered. */
    const due = (view: SessionView, key?: string): string | null => {
        if (!remind) return null;
        const all = unrecorded(view);
        const pending = all.filter((r) => r.key !== key);
        // Work without a name is asked about now and then, not on every prompt.
        const now = key === undefined || view.promptsSinceLearned % WORK_ASKED_EVERY === 0;
        const work = all.length === 0 && workUnrecorded(view) && now;
        return pending.length > 0 || work ? dueLine(owed(view, pending), learning) : null;
    };

    /** Now and then, also between two prompts: a long turn is when it piles up. */
    const uncommitted = async (view: SessionView | null): Promise<string | null> => {
        if (!view || view.program || ctx.config?.sessions?.uncommitted === false) return null;
        if (!isTimeToLook(view)) return null;
        await appendEvents(root, id, [{ e: 'commits' }]);
        // Loaded only where it is used: it starts git.
        return (await import('./uncommitted.js')).uncommittedLine(root);
    };

    await adoptPrefixJournal(root, id);

    switch (input.hook_event_name) {
        case 'SessionStart': {
            // The compaction of a subagent: the work of the session is not its own.
            if (str(input.agent_id)) return null;
            const isNew = (await readSession(root, id)) === null;
            const copyOf = isNew ? await copiedFrom(str(input.transcript_path)) : null;
            await appendEvents(root, id, [
                { ...start(str(input.source) || 'startup'), ...(copyOf ? { copyOf } : {}) },
            ]);
            const taken = await takeOverLine(root, id);
            const view = await readSession(root, id);
            if (!view) return null;
            const others = (await listSessions(root)).filter((s) => s.view.id !== view.id);
            const techniques = await techniqueLine(root);
            const operator = await operatorContext(ctx.home);
            const session = await startContext(view, others, operator?.length);
            // Loaded only where it is used: it starts git.
            const gather = learning.consolidate?.length
                ? await (
                      await import('../tasks/consolidation.js')
                  ).consolidationLine(root, learning)
                : null;
            const news = await outsideLine(root, view);
            const parts = [session, taken, news, operator, techniques, due(view), gather];
            return context('SessionStart', parts.filter(Boolean).join('\n'));
        }
        case 'UserPromptSubmit': {
            // Notifications and agent messages are not requests of the operator.
            const prompt = classifiablePrompt(str(input.prompt));
            if (str(input.agent_id)) return null;
            if (prompt === null) {
                const ids = [...str(input.prompt).matchAll(/<task-id>([^<]+)</g)].map((m) => m[1]);
                // An agent came back between two prompts: a good moment for what is due, once.
                const view = await readSession(root, id);
                const outside = view && (await outsideLine(root, view));
                const text = view?.nudgeDue ? due(view) : null;
                if (text) await appendEvents(root, id, [{ e: 'nudge' }]);
                const back = view && ids.length > 0 ? (await agentWork(view, ids)).returned : [];
                const parts = [
                    outside,
                    returnedLine(back),
                    view && (await fullLine(view, ids)),
                    text,
                    await uncommitted(view),
                ].filter(Boolean);
                return parts.length > 0 ? context('UserPromptSubmit', parts.join('\n')) : null;
            }
            const taken = await takeOverLine(root, id);
            const program = await startedByProgram(str(input.transcript_path));
            if (program) await appendEvents(root, id, [{ e: 'program' }]);
            const signal = remind && !program ? learningSignal(prompt) : null;
            const request = requestEvent(prompt, { auto: true, ...(signal ? { signal } : {}) });
            await record(request);
            const view = await readSession(root, id);
            // No SessionStart told this session its id: the first prompt does.
            const announce = view?.source === 'late' && view.prompts === 1;
            const text = view && (await promptContext(view, request.key, announce));
            const technique = await promptTechniques(root, prompt, view?.briefed ?? []);
            if (technique) await appendEvents(root, id, [{ e: 'brief', names: technique.names }]);
            const current = view?.requests.find((r) => r.key === request.key);
            const learn = signal && current && signalLine(current.id, signal, learning);
            const changed = view && (await operatorChanged(view.operatorAt, ctx.home));
            const operator = changed ? await operatorContext(ctx.home) : null;
            if (operator) await appendEvents(root, id, [{ e: 'operator' }]);
            if (view) await writeTodo(root, view);
            const parts = [
                taken,
                view && (await outsideLine(root, view)),
                operator && `Changed since this session read it. ${operator}`,
                text,
                technique?.text,
                learn,
                view && due(view, request.key),
                await uncommitted(view),
            ].filter(Boolean);
            return parts.length > 0 ? context('UserPromptSubmit', parts.join('\n')) : null;
        }
        case 'SubagentStart':
            if (str(input.agent_id)) {
                const agent = { id: str(input.agent_id), type: str(input.agent_type) || 'agent' };
                const before = await readSession(root, id);
                await record({ e: 'agent', ...agent });
                // Continued with a message: it had its lessons at the first start.
                if (before?.agents.some((a) => a.id === agent.id)) return null;
                const transcript = str(input.transcript_path) || before?.transcript;
                const label = await agentLabel({ transcript }, agent);
                const technique = await promptTechniques(root, label, []);
                if (technique)
                    return context('SubagentStart', `${technique.text}\n${AGENT_REPORT}`);
            }
            return null;
        case 'SubagentStop': {
            // Claude Code reports calls of its own here too (a summary, the next prompt
            // it suggests). Those never started, and a suggestion reads like the operator.
            const agent = str(input.agent_id);
            const agents = agent ? (await readSession(root, id))?.agents : undefined;
            if (agents?.some((a) => a.id === agent)) {
                const result = storedText(str(input.last_assistant_message));
                await record({ e: 'agent-done', id: agent, result });
            }
            return null;
        }
        case 'PostToolUse': {
            if (input.tool_name !== QUESTION_BOX || str(input.agent_id)) return null;
            const given = boxAnswers(input);
            if (given.length === 0) return null;
            await record({ e: 'answers', given });
            const view = await readSession(root, id);
            const waiting = view ? waitingRequests(view) : [];
            if (waiting.length === 0) return null;
            return context(
                'PostToolUse',
                `${requestList(waiting)}. Answered here: go on with it and say so, add:["${waiting[0].id}: state"] or done. The answer asks for something more: add it as a request.`
            );
        }
        case 'Stop': {
            const running = Array.isArray(input.background_tasks)
                ? backgroundAgents(input.background_tasks)
                : undefined;
            // Agents started before the hooks were installed sent no SubagentStart. When a
            // running one is recorded and no id matches, the ids are of another kind: skip.
            const known = running?.length ? ((await readSession(root, id))?.agents ?? []) : [];
            const isKnown = (a: { id: string }): boolean => known.some((k) => k.id === a.id);
            const comparable = running?.some(isKnown) || !known.some((k) => k.status === 'running');
            const missed = comparable ? (running ?? []).filter((a) => !isKnown(a)) : [];
            await record(...missed.map((a): JournalEvent => ({ e: 'agent', ...a })), {
                e: 'turn',
                text: storedText(str(input.last_assistant_message)),
                ...(running ? { running: running.map((a) => a.id) } : {}),
                ...(input.stop_hook_active === true ? { held: true } : {}),
            });
            // Already held once for this turn, by this hook or another.
            if (input.stop_hook_active === true) return null;
            const view = await readSession(root, id);
            if (!view) return null;
            await writeTodo(root, view);
            // The caller reads the last message: a hold would put another one in its place.
            if (view.program || (await startedByProgram(str(input.transcript_path)))) {
                if (!view.program) await appendEvents(root, id, [{ e: 'program' }]);
                return null;
            }
            // "Stop" means now: nothing is asked, what is owed is named again later.
            if (STOP.test(lastAsked(view))) return null;
            // With agents at work the last correction has no outcome yet; older debt has. A
            // session that coordinates never ends a turn without them.
            const owes = running?.length ? workUnrecorded(view) : learningDue(view);
            const lesson = remind && !view.gated && owes;
            // A command in the background: the turn ends to wait for it.
            const idle = Array.isArray(input.background_tasks) && !input.background_tasks.length;
            // Work that came along was stopped where it was: the first prompt here may only
            // ask what is on the list.
            const arrived = (r: SessionRequest): boolean => !!r.from && view.prompts <= 1;
            const goOn = ctx.config?.sessions?.keepGoing !== false && !paused(view, input);
            const toHold = (r: SessionRequest): boolean =>
                !r.waiting && !arrived(r) && !view.heldFor.includes(r.id);
            const work = goOn && running ? await agentWork(view) : { returned: [], alone: [] };
            const isBack = (r: SessionRequest): boolean =>
                work.returned.some((b) => b.requests.includes(r));
            const left = (
                goOn && idle ? openRequests(view).filter((r) => toHold(r) && !isBack(r)) : []
            ).slice(0, HELD_REQUESTS);
            // The main session has it, and a command of its own is running for it.
            const tasks = Array.isArray(input.background_tasks) ? input.background_tasks : [];
            const isBusy = tasks.length > (running?.length ?? 0);
            const alone = work.alone
                .filter((r) => toHold(r) && !(isBusy && MYSELF.test(r.said)))
                .slice(0, HELD_REQUESTS);
            // In the text the operator overlooks it: a question goes in the question box.
            const asks = ctx.config?.sessions?.questionBox !== false && !paused(view, input);
            const unasked = asks ? waitingRequests(view).filter((r) => !r.boxed) : [];
            const last = asks ? closingQuestion(str(input.last_assistant_message)) : '';
            const question = last !== view.question ? last : '';
            const held = left.length + alone.length + work.returned.length + unasked.length;
            if (!lesson && !question && held === 0) return null;
            await appendEvents(root, id, [
                {
                    e: 'gate',
                    learning: lesson,
                    open: [...left, ...alone].map((r) => r.id),
                    ...(unasked.length > 0 ? { unasked: unasked.map((r) => r.id) } : {}),
                    ...(question ? { question } : {}),
                },
            ]);
            const reasons = [
                returnedLine(work.returned),
                alone.length > 0 && aloneLine(alone),
                left.length > 0 && keepGoingLine(left),
                lesson && gateLine(owed(view), learning),
                (unasked.length > 0 || question) && boxLine(unasked, question),
            ];
            return { decision: 'block', reason: reasons.filter(Boolean).join('\n') };
        }
        case 'SessionEnd':
            // `claude mcp add` and the like end a session that never started.
            if ((await readSession(root, id)) === null) return null;
            await record({ e: 'end', reason: str(input.reason) || 'other' });
            return null;
        default:
            return null;
    }
}

function boxAnswers(input: Record<string, unknown>): Answer[] {
    const inside = (value: unknown): unknown => (value as { answers?: unknown } | null)?.answers;
    const answers = inside(input.tool_response) ?? inside(input.tool_input);
    if (typeof answers !== 'object' || answers === null) return [];
    return Object.entries(answers)
        .map(([question, answer]) => ({
            question: storedText(question),
            answer: storedText(Array.isArray(answer) ? answer.join(', ') : str(answer)),
        }))
        .filter((a) => a.answer);
}

/** The question a message ends with, or nothing. */
function closingQuestion(message: string): string {
    const last =
        message
            .trim()
            .split(/\n\s*\n/)
            .pop() ?? '';
    return /\?[\s*_"'”)]*$/.test(last) ? storedText(oneLine(last, ASKED_CHARS)) : '';
}

function boxLine(unasked: readonly SessionRequest[], question: string): string {
    const list = [
        unasked.length > 0 && requestList(unasked, 0, HELD_REQUESTS),
        question && `your message ends with "${question}"`,
    ];
    return (
        `The operator overlooks a question that stands only in the text: ${list.filter(Boolean).join('; ')}. ` +
        'What you can justify, decide yourself. The rest goes in the question box now (AskUserQuestion), all in one box: what it is about in plain words, ' +
        'where to look, your recommendation first. Before that, hand out the work that does not need the answer: the box waits. ' +
        'Without that tool, just stop. This is asked once per question.'
    );
}

/** How a main session says that it does a request itself. */
const MYSELF = /\b(coordinator|main session|myself)\b/i;

/** Stopped on purpose (a pause, a change of account): what is open waits for the return. */
const PAUSED =
    /\b(handoff|pausa|pausar|pausad[oa]s?|pausei|paused|trocar? de conta|para tudo|stop everything)\b/i;

const lastAsked = (view: SessionView): string => view.lastPrompt?.text.trim() ?? '';

function paused(view: SessionView, input: Record<string, unknown>): boolean {
    return PAUSED.test(lastAsked(view)) || PAUSED.test(str(input.last_assistant_message));
}

function keepGoingLine(open: readonly SessionRequest[]): string {
    return (
        `Still open and waiting for nobody: ${requestList(open, 0, HELD_REQUESTS)}. Go on with them now; what you can justify, decide yourself. ` +
        'Done or replaced: close it (done). Only the operator can answer: wait:["r3: question"], go on with the others, then ask it in the question box (AskUserQuestion). ' +
        'Another session has to do its part first: wait:["r3: session <name>: what it owes"]. ' +
        'The operator asked you to stop or pause: say so in one line and stop. This is asked once per request.'
    );
}

/** The operator's words come back with the result: "the agent says it is done" is no check. */
function returnedLine(returned: readonly Returned[]): string {
    if (returned.length === 0) return '';
    const list = returned
        .slice(0, LISTED_REQUESTS)
        .map(
            ({ label, requests }) =>
                `${label}, sent for ${requests.map((r) => `${r.id} "${oneLine(r.text, ASKED_CHARS)}"`).join(' and ')}`
        );
    return (
        `Came back: ${list.join('; ')}. Check it before you tell the operator: hold the result against these words, wish by wish, ` +
        'and look at it yourself (picture, program, file, test), not only at the report. Something is missing: send the agent back with it. ' +
        'All there: done:["r3: outcome, what you looked at"]. Not finished: add:["r3: what is still to do, agent <name>"].'
    );
}

/** From here on each step of an agent costs more than a new one that gets a short brief. */
const FULL_CONTEXT = 150_000;

async function fullLine(view: SessionView, ids: readonly string[]): Promise<string> {
    const full: string[] = [];
    for (const agent of view.agents.filter((a) => ids.includes(a.id))) {
        const tokens = await agentContext(view, agent.id);
        if (tokens < FULL_CONTEXT) continue;
        full.push(`${await agentLabel(view, agent)} (${Math.round(tokens / 1000)}k tokens)`);
    }
    if (full.length === 0) return '';
    return (
        `Read again on every step: ${full.join('; ')}. Its next step goes to a new agent with a short brief ` +
        '(files, decisions, what is left), not to this one. An interim notice needs no answer.'
    );
}

function aloneLine(alone: readonly SessionRequest[]): string {
    return (
        `Agents are at work, but nobody is on: ${requestList(alone, 0, HELD_REQUESTS)}. For each one: start an agent, or give it to one that fits; ` +
        'the id at the start of its description ("r3: …"), or add:["r3: agent <name> does …"] ("coordinator does …"), tells who has it. ' +
        'Delivered or replaced: close it. Has to wait: add:["r3: after what"], and tell the operator so. This is asked once per request.'
    );
}

/** The background tasks that are agents (shells and monitors have no agent_type). */
function backgroundAgents(tasks: unknown[]): Array<{ id: string; type: string }> {
    return tasks
        .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object')
        .map((t) => ({ id: str(t.id), type: str(t.agent_type) }))
        .filter((a) => a.id !== '' && a.type !== '');
}

function context(hookEventName: string, additionalContext: string): object {
    return { hookSpecificOutput: { hookEventName, additionalContext } };
}

/** The longest share that keeps the texts, each cut to it, within `total`. */
function fairShare(texts: readonly string[], total: number): number {
    let left = total;
    const lengths = texts.map((t) => t.length).sort((a, b) => a - b);
    for (const [i, length] of lengths.entries()) {
        const share = Math.floor(left / (lengths.length - i));
        if (length > share) return share;
        left -= length;
    }
    return Infinity;
}

/**
 * `r3 "…"; r4 "…" (+2 more)`, oldest first. A long list shows the newest, and of the
 * others the next few at each turn: with fixed ends, one in the middle was never named.
 */
export function requestList(
    requests: readonly SessionRequest[],
    turn = 0,
    limit = LISTED_REQUESTS
): string {
    const older = requests.slice(0, LISTED_OLDEST - LISTED_REQUESTS);
    const from = (turn * LISTED_OLDEST) % Math.max(1, older.length);
    const listed =
        requests.length > limit
            ? [
                  ...[...older, ...older].slice(from, from + LISTED_OLDEST),
                  ...requests.slice(LISTED_OLDEST - LISTED_REQUESTS),
              ]
            : requests;
    const shown = listed.map(
        (r) =>
            `${r.id} "${oneLine(currentText(r), REQUEST_CHARS)}"` +
            (r.waiting
                ? waitsForSession(r)
                    ? ` (waits for ${oneLine(r.waiting, REQUEST_CHARS)})`
                    : r.waiting === r.text
                      ? ' (waits for the operator)'
                      : ` (waits for the operator: ${oneLine(r.waiting, REQUEST_CHARS)})`
                : '')
    );
    const more = requests.length - shown.length;
    return shown.join('; ') + (more > 0 ? ` (+${more} more)` : '');
}

/** The latest finished work by its result: "continue" says nothing about what was done. */
function finishedList(view: SessionView): string {
    return view.finishedSinceLearned
        .slice(-LISTED_REQUESTS)
        .map((r) => `${r.id} "${oneLine(r.outcome ?? currentText(r), REQUEST_CHARS)}"`)
        .join('; ');
}

const minutesSince = (at: string): number => Math.floor((Date.now() - Date.parse(at)) / 60_000);

async function agentList(view: SessionView): Promise<string> {
    const labels = await Promise.all(
        openAgents(view).map(async (a) => {
            const label = await agentLabel(view, a);
            const long = a.status === 'running' && minutesSince(a.at) >= LONG_RUN_MINUTES;
            return long ? `${label} (${minutesSince(a.at)} min)` : label;
        })
    );
    return labels.join('; ');
}

/** Context for a prompt: what is still open besides it, or null when nothing is. */
export async function promptContext(
    view: SessionView,
    key: string,
    announce = false
): Promise<string | null> {
    const session = shortId(view.id);
    const current = view.requests.find((r) => r.key === key);
    const others = openRequests(view).filter((r) => r.key !== key);
    const earlier = others.filter((r) => !r.waiting);
    const waiting = waitingRequests(view).filter((r) => r.key !== key);
    const elsewhere = others.filter(waitsForSession);
    const running = view.agents.some((a) => a.status === 'running');
    if (others.length === 0 && !running && !announce) return null;
    const lines = [`Rulebook session journal "${session}": this prompt is ${current?.id}.`];
    if (announce) {
        lines.push(
            'The journal starts here: requests made earlier in this conversation are not in it. ' +
                'Register the ones still open, and the rules that apply to them, with checkpoint (add, keep).'
        );
    }
    if (earlier.length > 0) {
        const all =
            earlier.length > LISTED_REQUESTS
                ? `${earlier.length} are open: go through \`rulebook session show ${session}\` and close in one call all that are done or replaced. `
                : '';
        lines.push(
            `Still open from before: ${requestList(earlier, view.prompts - 1)}. ${all}Finish them too, or close what is done and the operator has seen: ` +
                `rulebook_session {action:"checkpoint", session:"${session}", done:["${earlier[0].id}: outcome"]}.`
        );
    }
    if (waiting.length > 0) {
        lines.push(
            `${requestList(waiting)}. If this prompt answers one, go on with it; if not, ` +
                (waiting.every((r) => r.boxed)
                    ? 'remind them in one line.'
                    : 'ask it in the question box (AskUserQuestion) before you stop.')
        );
    }
    if (elsewhere.length > 0) {
        lines.push(
            `${requestList(elsewhere)}. When that part is done, go on, and say so: add:["${elsewhere[0].id}: state"].`
        );
    }
    if (running) {
        const agents = await agentList(view);
        const late = / min\)(;|$)/.test(agents)
            ? ' One that takes longer than its step should: find what holds it and say so before the operator asks.'
            : '';
        const { alone } = await agentWork(view);
        const free = alone.filter((r) => r.key !== key).map((r) => r.id);
        const nobody = free.length > 0 ? ` Nobody is on ${free.slice(0, 12).join(', ')}.` : '';
        lines.push(`Agents running: ${agents}.${late}${nobody}`);
    }
    return lines.join('\n');
}

/** Context at session start: this session's id and open work, then what other sessions left. */
export async function startContext(
    view: SessionView,
    others: readonly ListedSession[],
    /** Characters the rest of the context takes. */
    taken = 0
): Promise<string> {
    const session = shortId(view.id);
    const lines = [
        `Rulebook session journal "${session}" records prompts, agents and turns. Pass session:"${session}" to rulebook_session checkpoint/resume.`,
    ];
    const kept = keptFacts(view);
    if (kept.length > 0) {
        const share = fairShare(
            kept.map((k) => k.text),
            Math.max(KEPT_TOTAL_CHARS - taken, KEPT_TOTAL_CHARS / 2)
        );
        lines.push('Still valid:', ...kept.map((k) => `- ${k.id} ${oneLine(k.text, share)}`));
        const hint = keptHint(view);
        if (hint) lines.push(hint);
    }
    if (view.answers.length > 0) {
        const given = view.answers
            .slice(-LISTED_ANSWERS)
            .map(
                (a) =>
                    `"${oneLine(a.question, REQUEST_CHARS)}" → "${oneLine(a.answer, ASKED_CHARS)}"`
            );
        lines.push(`Last answers of the operator in the question box: ${given.join('; ')}.`);
    }
    const open = openRequests(view);
    if (open.length > 0) {
        lines.push(`Open in this session: ${requestList(open, view.prompts)}.`);
        const lost = await agentList(view);
        if (lost) lines.push(`Agents without a recorded result: ${lost}.`);
        const note = view.notes[view.notes.length - 1];
        if (note) lines.push(`Last checkpoint: ${oneLine(note.text, 1500)}`);
    }
    if (lines.some((l) => l.includes('…'))) {
        lines.push(`Texts ending in … are cut; whole: \`rulebook session show ${session}\`.`);
    }

    // The window this conversation was copied from: its work comes here when it closes.
    const unfinished = others.filter(
        (s) => s.view.id !== view.copyOf && isUnfinished(s.view, s.state)
    );
    if (unfinished.length > 0) {
        lines.push('Unfinished work in other sessions:');
        for (const s of unfinished.slice(0, LISTED_SESSIONS)) lines.push(await otherLine(s));
        const more = unfinished.length - LISTED_SESSIONS;
        if (more > 0) lines.push(`- ${more} more: rulebook session list`);
        lines.push(
            'Tell the operator in one line. When they say to continue it: ' +
                `rulebook_session {action:"resume", session:"${session}", from:"<id>"}, check the result against the disk, go on. ` +
                'An active session is still open in another window: do not repeat its work, and resume it only when the operator says that window is abandoned.'
        );
    }
    return lines.join('\n');
}

/** What another window put into this journal, whole and once: it may change work that runs. */
async function outsideLine(root: string, view: SessionView): Promise<string | null> {
    const news = view.requests.filter((r) => r.open && r.unseen);
    if (news.length === 0) return null;
    await appendEvents(root, view.id, [{ e: 'seen' }]);
    return (
        'New from another window of the operator, act on it now, also for agents already at work: ' +
        news.map((r) => `${r.id} "${r.text}"`).join('; ')
    );
}

async function takeOverLine(root: string, id: string): Promise<string | null> {
    const view = await readSession(root, id);
    const from = view && (await takeOver(root, view));
    if (!from) return null;
    const lessons = await briefWork(root, (await readSession(root, id)) ?? view);
    return (
        `This conversation went on from session "${shortId(from.id)}": its open requests and kept facts are in this session now, ` +
        `under new numbers: \`rulebook session show ${shortId(id)}\`.${lessons ? `\n${lessons}` : ''}`
    );
}

async function otherLine({ view, state }: ListedSession): Promise<string> {
    const parts = [
        `- "${shortId(view.id)}" (${state}, last event ${view.lastAt.slice(0, 16).replace('T', ' ')} UTC)`,
    ];
    const open = openRequests(view);
    if (open.length > 0) parts.push(requestList(open));
    if (learningDue(view)) parts.push('closed with something learned not written down');
    const agents = await agentList(view);
    if (agents) parts.push(`agents: ${agents}`);
    const note = view.notes[view.notes.length - 1];
    if (note) parts.push(`checkpoint: ${oneLine(note.text, 200)}`);
    return parts.join(' | ');
}
