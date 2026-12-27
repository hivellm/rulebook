import { existsSync, promises as fs } from 'fs';
import { operatorPath } from './operator.js';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { redactSecrets } from '../typesafe/client.js';
import type { LearningSignal } from '../tasks/learning-loop.js';
import { promptTechniques } from '../tasks/techniques.js';

/**
 * Session journal (v8): `.rulebook/sessions/<session-id>.jsonl`, one
 * append-only file per agent session, so parallel sessions never write the
 * same file. Hooks write it (session-hook.ts), not the model's memory; the
 * model only closes requests and adds state through `rulebook_session`.
 *
 * Built to survive a power cut: every event is one line, flushed to disk
 * before the call returns, and starts with a newline so a line torn by a crash
 * never swallows the next one. Unreadable lines are skipped. State is never
 * stored — it is folded from the events (foldSession). Local only: rulebook's
 * .gitignore block ignores `.rulebook/*`.
 */

export const SESSIONS_DIR = path.join('.rulebook', 'sessions');
/** Sessions untouched for longer than this are not offered for resuming. */
export const RECENT_DAYS = 14;
/** Without a recorded process id, a session counts as active this long after its last event. */
const NO_PID_ACTIVE_MS = 2 * 60 * 60 * 1000;
/** Cap for what hooks record (pasted logs, long reports); what the agent writes itself is kept whole. */
const TEXT_MAX = 4000;
const SHORT_ID = 8;

export type JournalEvent =
    | { e: 'start'; source: string; pid?: number; transcript?: string; copyOf?: string }
    /** `auto`: a typed prompt, closed by the end of its turn when it was the only one pending. */
    | {
          e: 'request';
          key: string;
          text: string;
          auto?: boolean;
          /** Typed by the operator in a session this one took over. */
          typed?: boolean;
          /** Put here from another window: this session has to be told. */
          outside?: boolean;
          title?: string;
          now?: string;
          from?: string;
          waiting?: string;
          signal?: LearningSignal;
      }
    /** Something was written down: for the named request, or for all that was due. */
    | { e: 'learned'; id?: string; text: string }
    /** The agent was reminded, between prompts, of what is not written down. */
    | { e: 'nudge' }
    /** The request cannot go on before the operator answers `needs`. */
    | { e: 'wait'; id: string; needs: string }
    | { e: 'done'; id: string; outcome?: string }
    | { e: 'note'; text: string }
    /** Something that stays true: a rule of the operator, a decision, whose files are whose. */
    | { e: 'keep'; text: string }
    /** Techniques whose lessons were put in front of the agent: once per context. */
    /** The operator's file changed while the session was open, and was given again. */
    | { e: 'operator' }
    /** The requests put here from another window were shown. */
    | { e: 'seen' }
    /** Git was asked for work that is in no commit. */
    | { e: 'commits' }
    | { e: 'program' }
    /** The line a panel shows for a request (`r3`) or an agent (its name), in the operator's language. */
    | { e: 'show'; id: string; text: string }
    | { e: 'brief'; names: string[] }
    | { e: 'agent'; id: string; type: string }
    | { e: 'agent-done'; id: string; result: string }
    /** `running`: ids of the background agents still running, when Claude Code reports them. */
    | { e: 'turn'; text: string; held?: boolean; running?: string[] }
    /** Another session took over everything that was open. */
    | { e: 'moved'; to: string }
    | { e: 'restate'; id: string; text: string }
    /** The end of a turn was held once: something learned not written down, or open requests. */
    | {
          e: 'gate';
          learning?: boolean;
          open?: string[];
          /** Requests that wait for the operator, and the question the message ended with. */
          unasked?: string[];
          question?: string;
      }
    /** What the operator chose or typed in the question box: their word, like a prompt. */
    | { e: 'answers'; given: Answer[] }
    | { e: 'end'; reason: string };

type StoredEvent = JournalEvent & { t: string };

export interface Answer {
    question: string;
    answer: string;
}

export interface SessionRequest {
    /** `r1`, `r2`, … — the position in the file, so it never changes. */
    id: string;
    key: string;
    text: string;
    at: string;
    open: boolean;
    auto: boolean;
    /** The operator's own words, here or in the session it came from. */
    typed: boolean;
    /** A short name for it in the operator's language, for a panel. */
    title?: string;
    closedAt?: string;
    /** From another window, not shown to this session yet. */
    unseen?: boolean;
    outcome?: string;
    from?: string;
    /** Where it stands in the agent's words; `text` keeps the operator's. */
    now?: string;
    /** All that was said about it: the agent is named once, later news leaves it out. */
    said: string;
    /** When something was last said about it. */
    newsAt?: string;
    /** What the operator still has to answer, or `session <name>: what it owes`. */
    waiting?: string;
    /** `waiting` was put in the question box, or its turn was held for that once. */
    boxed?: boolean;
    /** The operator corrected or accepted something here, and it is not written down yet. */
    signal?: LearningSignal;
}

export interface KeptFact {
    /** `k1`, `k2`, … */
    id: string;
    text: string;
    open: boolean;
}

export interface SessionAgent {
    id: string;
    type: string;
    at: string;
    /**
     * `stopped`: it ended a turn. No hook tells a delivered report from a pause to wait
     * for a job of its own, so the last words (`result`) have to be read.
     * `lost`: it was running when its session's process went away.
     */
    status: 'running' | 'stopped' | 'lost';
    result?: string;
    /** When it last ended a turn. */
    doneAt?: string;
}

export interface SessionView {
    id: string;
    startedAt: string;
    lastAt: string;
    /** Source of the last start; absent until one is recorded. */
    source?: string;
    pid?: number;
    transcript?: string;
    /** The session whose conversation this one is a copy of (reopened in another account, or forked). */
    copyOf?: string;
    /** Started by a script (`claude -p`): nobody corrects it, and its last message is the result. */
    program?: boolean;
    /** `SessionEnd` reason; absent while the session goes on, or after a crash. */
    ended?: string;
    /** Ends of the last turn and of the one before it, holds not counted. */
    turnAt?: string;
    previousTurnAt?: string;
    /** How many prompts the hooks recorded, as opposed to requests the agent added. */
    prompts: number;
    /** The last of them. `auto` cannot tell it: the end of a turn clears that. */
    lastPrompt?: { at: string; text: string };
    requests: SessionRequest[];
    agents: SessionAgent[];
    /** What each agent is doing, by its name, in the operator's language. */
    agentLines: Record<string, string>;
    notes: Array<{ at: string; text: string }>;
    kept: KeptFact[];
    /** When git was last asked for work that is in no commit. */
    commitsAt?: string;
    /** When it last got the operator's file. */
    operatorAt: string;
    /** Techniques briefed since the last start or compaction. */
    briefed: string[];
    /** Prompts of the operator since the agent last wrote down what it learned. */
    promptsSinceLearned: number;
    /** Compactions since then: each one is hours of work whose details are gone. */
    compactionsSinceLearned: number;
    /** Requests closed by name since then. */
    finishedSinceLearned: SessionRequest[];
    /** The end of a turn was already held for what is due now. */
    gated: boolean;
    /** Open requests a turn was already held for. */
    heldFor: string[];
    /** The last question at the end of a message a turn was held for. */
    question?: string;
    /** What the operator answered in the question box. */
    answers: Answer[];
    /** What it wrote down, as it said it. */
    learned: Array<{ at: string; text: string }>;
    /** A reminder between prompts is due: a turn ended since the last signal, none was given. */
    nudgeDue: boolean;
    lastTurn?: string;
    movedTo?: string;
}

export type SessionState = 'active' | 'ended' | 'interrupted';

export const shortId = (id: string): string => id.slice(0, SHORT_ID);

/** A session id or label as a safe file name; throws when nothing usable is left. */
export function sessionFileId(id: string): string {
    const safe = id
        .trim()
        .replace(/[^A-Za-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 100);
    if (!safe) throw new Error('session id is empty');
    return safe;
}

const sessionPath = (root: string, id: string): string =>
    path.join(root, SESSIONS_DIR, `${sessionFileId(id)}.jsonl`);

/** One line of at most `max` characters. */
export function oneLine(text: string, max: number): string {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Text as stored: credentials redacted first, then clipped. */
export function storedText(text: string, max = TEXT_MAX): string {
    const clean = redactSecrets(text.trim());
    return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function requestEvent(
    text: string,
    extra: {
        auto?: boolean;
        typed?: boolean;
        outside?: boolean;
        from?: string;
        now?: string;
        title?: string;
        waiting?: string;
        signal?: LearningSignal;
    } = {}
): Extract<JournalEvent, { e: 'request' }> {
    // A typed prompt may hold a pasted log; a registered request is what someone must act on.
    const stored = storedText(text, extra.auto ? TEXT_MAX : Infinity);
    return { e: 'request', key: randomUUID().slice(0, 8), text: stored, ...extra };
}

/** Append events and flush them to disk before returning. */
export async function appendEvents(
    root: string,
    id: string,
    events: readonly JournalEvent[],
    now: Date = new Date()
): Promise<void> {
    if (events.length === 0) return;
    const file = sessionPath(root, id);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const t = now.toISOString();
    const lines = events.map((event) => `\n${JSON.stringify({ t, ...event })}\n`).join('');
    const handle = await fs.open(file, 'a');
    try {
        await handle.write(lines);
        await handle.sync();
    } finally {
        await handle.close();
    }
}

/** The whole prompt is an order to stop; "stop doing X" is another thing. */
export const STOP =
    /^(para|pare|parar|pausa|stop)( (tudo|ai|aí|agora|já|ja|isso|por favor|pfv|everything|now|please|(o )?(oq|que|q) (vc|voc[eê]|tu) (t[aá]|est[aá]s?) fazendo|what you are doing))*[\s.!]*$/i;

/** Asks only where something is or whether it is ready: the turn's last message answers it. */
const QUESTION =
    /^(j[aá]|kd|cad[eê]|a?onde|quais?|quando|quanto|atualizou|terminou|acabou|where|when|which|did|has|is)\s[^?]*\?\s*$/i;

/** Parse a journal; blank, torn and foreign lines are skipped. */
export function parseEvents(raw: string): StoredEvent[] {
    const events: StoredEvent[] = [];
    for (const line of raw.split('\n')) {
        if (!line.trim()) continue;
        try {
            const event = JSON.parse(line) as StoredEvent | null;
            if (event && typeof event.e === 'string' && typeof event.t === 'string') {
                events.push(event);
            }
        } catch {
            // a line cut short by a crash
        }
    }
    return events;
}

/** The state of a session, computed from its events. Null when there are none. */
export function foldSession(id: string, events: readonly StoredEvent[]): SessionView | null {
    if (events.length === 0) return null;
    const view: SessionView = {
        id,
        startedAt: events[0].t,
        lastAt: events[events.length - 1].t,
        prompts: 0,
        requests: [],
        agents: [],
        agentLines: {},
        notes: [],
        kept: [],
        operatorAt: events[0].t,
        briefed: [],
        promptsSinceLearned: 0,
        compactionsSinceLearned: 0,
        finishedSinceLearned: [],
        gated: false,
        heldFor: [],
        answers: [],
        learned: [],
        nudgeDue: false,
    };
    let nudged = true;
    let now = '';
    const close = (request: SessionRequest, outcome?: string): void => {
        request.open = false;
        request.closedAt = now;
        if (outcome) request.outcome = outcome;
    };
    const settled = (): void => {
        view.promptsSinceLearned = 0;
        view.compactionsSinceLearned = 0;
        view.finishedSinceLearned = [];
        view.gated = false;
    };
    for (const event of events) {
        now = event.t;
        // Any later activity means the session was reopened after its end.
        if (event.e !== 'end' && event.e !== 'moved') view.ended = undefined;
        switch (event.e) {
            case 'start':
                view.source = event.source;
                view.operatorAt = event.t;
                view.pid = event.pid;
                view.transcript = event.transcript ?? view.transcript;
                view.copyOf = event.copyOf ?? view.copyOf;
                view.briefed = [];
                if (event.source === 'compact') {
                    view.compactionsSinceLearned++;
                    view.gated = false;
                }
                // Compaction keeps the process and its agents; every other start is a new one.
                if (event.source !== 'compact') {
                    for (const a of view.agents) if (a.status === 'running') a.status = 'lost';
                }
                break;
            case 'request': {
                const signal = view.program ? undefined : event.signal;
                if (event.auto) {
                    view.prompts++;
                    view.lastPrompt = { at: event.t, text: event.text };
                    view.promptsSinceLearned++;
                }
                if (signal) {
                    nudged = false;
                    view.gated = false;
                    view.nudgeDue = false;
                }
                view.requests.push({
                    id: `r${view.requests.length + 1}`,
                    key: event.key,
                    text: event.text,
                    at: event.t,
                    open: true,
                    auto: event.auto === true,
                    typed: event.auto === true || event.typed === true,
                    ...(event.outside ? { unseen: true } : {}),
                    ...(event.title ? { title: event.title } : {}),
                    ...(event.from ? { from: event.from } : {}),
                    ...(event.now ? { now: event.now } : {}),
                    said: event.now ?? '',
                    ...(event.waiting ? { waiting: event.waiting } : {}),
                    ...(signal ? { signal } : {}),
                });
                break;
            }
            case 'restate': {
                const request = view.requests.find((r) => r.id === event.id);
                if (!request) break;
                request.now = event.text;
                request.said += `\n${event.text}`;
                request.newsAt = event.t;
                if (waitsForSession(request)) request.waiting = undefined; // the news it waited for
                request.auto = false; // registered as work: the end of a turn does not close it
                break;
            }
            case 'learned':
                settled();
                view.learned.push({ at: event.t, text: event.text });
                for (const r of view.requests) {
                    if (!event.id || r.id === event.id) r.signal = undefined;
                }
                if (unrecorded(view).length === 0) view.nudgeDue = false;
                break;
            case 'gate':
                if (event.learning !== false) view.gated = true;
                view.heldFor.push(...(event.open ?? []));
                view.question = event.question ?? view.question;
                for (const r of view.requests) if (event.unasked?.includes(r.id)) r.boxed = true;
                break;
            case 'answers':
                view.answers.push(...event.given);
                for (const r of view.requests) if (r.open && r.waiting) r.boxed = true;
                break;
            case 'nudge':
                nudged = true;
                view.nudgeDue = false;
                break;
            case 'wait': {
                const request = view.requests.find((r) => r.id === event.id);
                if (!request) break;
                if (request.waiting !== event.needs) request.boxed = undefined;
                request.waiting = event.needs;
                request.newsAt = event.t;
                request.auto = false; // the end of the turn that asks does not answer it
                break;
            }
            case 'done': {
                const request = view.requests.find((r) => r.id === event.id);
                if (request) {
                    close(request, event.outcome);
                    view.finishedSinceLearned.push(request);
                }
                const fact = view.kept.find((k) => k.id === event.id);
                if (fact) fact.open = false;
                break;
            }
            case 'note':
                view.notes.push({ at: event.t, text: event.text });
                break;
            case 'keep':
                view.kept.push({
                    id: `k${view.kept.length + 1}`,
                    text: event.text,
                    open: true,
                });
                break;
            case 'program':
                view.program = true;
                view.nudgeDue = false;
                for (const r of view.requests) r.signal = undefined;
                break;
            case 'show': {
                const request = view.requests.find((r) => r.id === event.id);
                if (request) request.title = event.text;
                else if (!/^r\d+$/.test(event.id)) view.agentLines[event.id] = event.text;
                break;
            }
            case 'seen':
                for (const r of view.requests) r.unseen = undefined;
                break;
            case 'commits':
                view.commitsAt = event.t;
                break;
            case 'operator':
                view.operatorAt = event.t;
                break;
            case 'brief':
                view.briefed.push(...event.names);
                break;
            case 'agent': {
                const known = view.agents.find((a) => a.id === event.id);
                if (known)
                    known.status = 'running'; // continued with a new message
                else {
                    view.agents.push({
                        id: event.id,
                        type: event.type,
                        at: event.t,
                        status: 'running',
                    });
                }
                break;
            }
            case 'agent-done': {
                const agent = view.agents.find((a) => a.id === event.id);
                if (agent) {
                    agent.status = 'stopped';
                    agent.result = event.result;
                    agent.doneAt = event.t;
                }
                break;
            }
            case 'turn': {
                if (!nudged && unrecorded(view).length > 0) view.nudgeDue = true;
                if (!event.held) {
                    view.previousTurnAt = view.turnAt;
                    view.turnAt = event.t;
                }
                // After a hold the agent only adds a line: what it told the operator came before.
                view.lastTurn =
                    event.held && view.lastTurn && event.text
                        ? `${view.lastTurn}\n\n${event.text}`
                        : event.text || view.lastTurn;
                settleAgents(view.agents, event.running);
                // With agents always at work nothing below is reached, and these pile up.
                for (const r of view.requests) {
                    if (
                        r.open &&
                        r.auto &&
                        !r.signal &&
                        (STOP.test(r.text) || QUESTION.test(r.text))
                    )
                        close(r, oneLine(event.text, 200));
                }
                if (view.agents.some((a) => a.status === 'running')) break;
                // One prompt, one finished turn, nothing in the background: answered.
                // Several at once is where requests get lost, so those stay open
                // until they are closed by name.
                const pending = view.requests.filter((r) => r.open && r.auto);
                if (pending.length === 1) close(pending[0], oneLine(event.text, 200));
                else for (const r of pending) r.auto = false;
                break;
            }
            case 'moved':
                view.movedTo = event.to;
                for (const r of view.requests) {
                    if (r.open) close(r, `continued in session ${shortId(event.to)}`);
                }
                for (const a of view.agents) a.status = 'stopped';
                // What was still to be written down went along.
                for (const r of view.requests) r.signal = undefined;
                settled();
                break;
            case 'end':
                view.ended = event.reason;
                break;
        }
    }
    return view;
}

/**
 * A stopped agent sends no event, so the end of a turn is used to notice it:
 * no background agent reported means none is running, and a reported one is,
 * whatever its last event says. Ids are trusted only when at least one of them
 * is known here.
 */
function settleAgents(agents: SessionAgent[], running: string[] | undefined): void {
    if (!running) return;
    const known = agents.some((a) => running.includes(a.id));
    if (running.length > 0 && !known) return;
    for (const a of agents) {
        if (running.includes(a.id)) a.status = 'running';
        else if (a.status === 'running') a.status = 'stopped';
    }
}

export interface ProcessProbe {
    isAlive: (pid: number) => boolean;
    /** Epoch ms of the last boot: any process recorded before it is gone. */
    bootTime: number;
    now: number;
}

export function systemProbe(): ProcessProbe {
    const now = Date.now();
    return {
        now,
        bootTime: now - os.uptime() * 1000,
        isAlive: (pid) => {
            try {
                process.kill(pid, 0);
                return true;
            } catch (error) {
                return (error as NodeJS.ErrnoException).code === 'EPERM';
            }
        },
    };
}

export function sessionState(view: SessionView, probe: ProcessProbe): SessionState {
    if (view.ended) return 'ended';
    const last = Date.parse(view.lastAt);
    if (last < probe.bootTime) return 'interrupted';
    const alive =
        view.pid !== undefined ? probe.isAlive(view.pid) : probe.now - last < NO_PID_ACTIVE_MS;
    return alive ? 'active' : 'interrupted';
}

export const openRequests = (view: SessionView): SessionRequest[] =>
    view.requests.filter((r) => r.open);

/** What a request is about today. */
export const currentText = (r: Pick<SessionRequest, 'text' | 'now'>): string => r.now ?? r.text;

/** Corrections and accepted results that were not written down yet. */
export const unrecorded = (view: SessionView): SessionRequest[] =>
    view.requests.filter((r) => r.signal);

/** Prompts in a row with nothing written down before it is asked for anyway. */
const PROMPTS_WITHOUT_RECORD = 8;

/** Work went by with nothing written down, whatever the words of the prompts were. */
export const workUnrecorded = (view: SessionView): boolean =>
    !view.program &&
    (view.promptsSinceLearned >= PROMPTS_WITHOUT_RECORD || view.compactionsSinceLearned > 0);

/** Whether closing this session now would lose something it learned. */
export const learningDue = (view: SessionView): boolean =>
    unrecorded(view).length > 0 || workUnrecorded(view);

/** Another session has to do its part first: no question to the operator, and no reason to hold. */
export const waitsForSession = (r: { waiting?: string }): boolean =>
    /^(session|sess[aã]o) [^:?]{1,60}: /i.test(r.waiting ?? '');

export const waitingRequests = (view: SessionView): SessionRequest[] =>
    view.requests.filter((r) => r.open && r.waiting && !waitsForSession(r));

/** Git is asked this often for work in no commit: half a second in a large repository. */
const LOOK_EVERY_MS = 45 * 60_000;

export const isTimeToLook = (view: Pick<SessionView, 'commitsAt' | 'startedAt'>): boolean =>
    Date.now() - Date.parse(view.commitsAt ?? view.startedAt) >= LOOK_EVERY_MS;

export const keptFacts = (view: SessionView): KeptFact[] => view.kept.filter((k) => k.open);

/** More kept facts than this are a log of the work, not rules (62 in one morning, 2026-12-26). */
const MANY_KEPT = 20;

export function keptHint(view: SessionView): string | null {
    const count = keptFacts(view).length;
    if (count <= MANY_KEPT) return null;
    return (
        `${count} facts are kept: drop those that no longer hold (done:["k2"]). ` +
        'keep is for rules and decisions. News on a request: add:["r3: state"] with its id; ' +
        'without one it becomes a new request. Other progress: summary.'
    );
}

/**
 * What is still to do, for a panel or a script of the project to show: `<id>.todo.json`
 * beside the journal, newest first. An operator who cannot see that a request waits
 * takes it for lost.
 */
export async function writeTodo(root: string, view: SessionView): Promise<void> {
    const open = openRequests(view)
        .reverse()
        .map((r) => ({
            id: r.id,
            text: r.text,
            typed: r.typed,
            at: r.at,
            ...(r.title ? { title: r.title } : {}),
            ...(r.said ? { said: r.said } : {}),
            ...(waitsForSession(r) ? { now: r.waiting } : r.now ? { now: r.now } : {}),
            ...(r.waiting && !waitsForSession(r) ? { waiting: r.waiting } : {}),
        }));
    const closed = view.requests.filter((r) => !r.open);
    const done = closed
        .sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''))
        .slice(0, 10)
        .map((r) => ({ id: r.id, text: r.title ?? r.text, at: r.closedAt }));
    const todo = {
        session: view.id,
        at: view.lastAt,
        locale: Intl.DateTimeFormat().resolvedOptions().locale,
        open,
        done,
        closed: closed.length,
        agents: view.agentLines,
    };
    const file = sessionPath(root, view.id).replace(/\.jsonl$/, '.todo.json');
    try {
        await fs.writeFile(file, JSON.stringify(todo));
    } catch {
        // Only a copy: the journal has it all.
    }
}

/** More than this is no list any more: what is really open drowns in it. */
const OPEN_PILE = 15;
const PILE_NAMED = 8;

/** The oldest first, the next ones at each checkpoint with a summary. */
function pileHint(view: SessionView): string | null {
    const open = openRequests(view).filter((r) => !r.waiting);
    if (open.length <= OPEN_PILE) return null;
    const from = (view.notes.length * PILE_NAMED) % open.length;
    const named = [...open, ...open].slice(from, from + PILE_NAMED);
    return (
        `${open.length} requests are open. Look at these: close what is delivered, answered, replaced or only a note, and leave open what is still to do; ` +
        `several in one checkpoint, done:["r3: outcome"]: ` +
        named.map((r) => `${r.id} "${oneLine(currentText(r), 90)}"`).join('; ')
    );
}

/** What the answer to a checkpoint adds: the end of a block is when its lesson is fresh. */
export function checkpointHint(
    view: SessionView,
    input: Pick<CheckpointInput, 'done' | 'keep' | 'learned'>
): string | null {
    const lesson =
        input.done?.some((d) => /^\s*r/i.test(d)) && !input.learned?.length && learningDue(view)
            ? 'What did the closed work teach? learned:["r3: what, file"], or "r3: nothing new, because …".'
            : null;
    const kept = input.keep?.length ? keptHint(view) : null;
    return [lesson, kept, pileHint(view)].filter(Boolean).join(' ') || null;
}

export const openAgents = (view: SessionView): SessionAgent[] =>
    view.agents.filter((a) => a.status !== 'stopped');

/** Whether a session left something another one could continue. */
export function isUnfinished(view: SessionView, state: SessionState): boolean {
    return (
        openRequests(view).length > 0 ||
        (state !== 'active' &&
            (learningDue(view) || view.agents.some((a) => a.status === 'running')))
    );
}

export async function readSession(root: string, id: string): Promise<SessionView | null> {
    const fileId = sessionFileId(id);
    let raw: string;
    try {
        raw = await fs.readFile(sessionPath(root, fileId), 'utf-8');
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
    }
    return foldSession(fileId, parseEvents(raw));
}

async function sessionIds(root: string): Promise<string[]> {
    try {
        const names = await fs.readdir(path.join(root, SESSIONS_DIR));
        return names.filter((n) => n.endsWith('.jsonl')).map((n) => n.slice(0, -'.jsonl'.length));
    } catch {
        return []; // no session recorded yet
    }
}

export interface ListedSession {
    view: SessionView;
    state: SessionState;
}

/** Sessions, newest first. Without `all`, only those touched in the last RECENT_DAYS. */
export async function listSessions(
    root: string,
    options: { all?: boolean; probe?: ProcessProbe } = {}
): Promise<ListedSession[]> {
    const probe = options.probe ?? systemProbe();
    const oldest = probe.now - RECENT_DAYS * 24 * 60 * 60 * 1000;
    const out: ListedSession[] = [];
    for (const id of await sessionIds(root)) {
        if (!options.all && (await fs.stat(sessionPath(root, id))).mtimeMs < oldest) continue;
        const view = await readSession(root, id);
        if (view) out.push({ view, state: sessionState(view, probe) });
    }
    return out.sort((a, b) => b.view.lastAt.localeCompare(a.view.lastAt));
}

/** A session by full id or unique prefix. Null when none matches; throws when several do. */
export async function findSession(root: string, idOrPrefix: string): Promise<SessionView | null> {
    const wanted = sessionFileId(idOrPrefix);
    const ids = await sessionIds(root);
    const matches = ids.includes(wanted) ? [wanted] : ids.filter((id) => id.startsWith(wanted));
    if (matches.length > 1) {
        throw new Error(`session "${idOrPrefix}" is ambiguous: ${matches.join(', ')}`);
    }
    return matches.length === 1 ? readSession(root, matches[0]) : null;
}

/**
 * A journal started by prefix, before any hook of that session ran, becomes the
 * session's own: otherwise the hooks would start a second file next to it.
 */
export async function adoptPrefixJournal(root: string, id: string): Promise<void> {
    const own = sessionPath(root, id);
    const byPrefix = sessionPath(root, shortId(id));
    if (own === byPrefix || existsSync(own) || !existsSync(byPrefix)) return;
    await fs.rename(byPrefix, own);
}

/**
 * What the operator would recognise the agent by. Claude Code keeps the
 * description next to the agent's transcript, a layout it does not document:
 * the type alone is the answer when the file is not there.
 */
export async function agentLabel(
    view: Pick<SessionView, 'transcript'>,
    agent: Pick<SessionAgent, 'id' | 'type'>
): Promise<string> {
    const { name, description } = await agentCard(view, agent);
    // The name is the address to write to the agent.
    const who = name ? `${agent.type} "${name}"` : agent.type;
    return description ? `${who}: ${oneLine(description, 100)}` : who;
}

interface AgentCard {
    name?: string;
    description?: string;
}

/** What Claude Code keeps of an agent, beside the transcript of its session. */
const agentFile = (transcript: string, id: string, ending: string): string =>
    path.join(transcript.replace(/\.jsonl$/, ''), 'subagents', `agent-${id}${ending}`);

const TAIL_BYTES = 200_000;

/** Tokens an agent reads again on each step, from its last answer; 0 when not known. */
export async function agentContext(
    view: Pick<SessionView, 'transcript'>,
    agentId: string
): Promise<number> {
    if (!view.transcript) return 0;
    let file;
    try {
        file = await fs.open(agentFile(view.transcript, agentId, '.jsonl'), 'r');
        const { size } = await file.stat();
        const length = Math.min(size, TAIL_BYTES);
        const { buffer } = await file.read(Buffer.alloc(length), 0, length, size - length);
        const last = buffer.toString('utf8').split('"usage":{').pop() ?? '';
        const count = (key: string): number =>
            Number(last.match(new RegExp(`"${key}":(\\d+)`))?.[1] ?? 0);
        return count('cache_read_input_tokens') + count('cache_creation_input_tokens');
    } catch {
        return 0;
    } finally {
        await file?.close();
    }
}

async function agentCard(
    view: Pick<SessionView, 'transcript'>,
    agent: Pick<SessionAgent, 'id'>
): Promise<AgentCard> {
    if (!view.transcript) return {};
    const meta = agentFile(view.transcript, agent.id, '.meta.json');
    try {
        const card = JSON.parse(await fs.readFile(meta, 'utf-8')) as Record<string, unknown>;
        const text = (v: unknown): string | undefined =>
            typeof v === 'string' && v ? v : undefined;
        return { name: text(card.name), description: text(card.description) };
    } catch {
        return {};
    }
}

/**
 * Whether this agent was sent for the request: the description names it ("r3: paint the
 * cover"), or the news on the request names the agent.
 */
function isOn(request: SessionRequest, card: AgentCard): boolean {
    if (new RegExp(`\\b${request.id}\\b`).test(card.description ?? '')) return true;
    if (!card.name) return false;
    const name = card.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // A plain word ("cover") is a name only after "agent".
    const before = card.name.includes('-') ? '(?:^|[^\\w-])' : '\\bagente? ';
    return new RegExp(`${before}${name}(?![\\w-])`, 'i').test(request.said);
}

/** Said to wait, with the reason: nobody on it is no news. */
const ON_PURPOSE = /^(nobody|no agent|after|waits?)\b/i;

export interface Returned {
    label: string;
    requests: SessionRequest[];
}

/**
 * An agent that waits for a job of its own ends its turn like one that delivers; only its
 * last words tell ("The build is running. I'll go on when it ends."). A report is longer.
 */
const OWN_JOB =
    /\b(in the background|(is|are) (still |now |both )?(running|building|rendering|waiting)|still running|(go on|continue|carry on) when|wait(s|ing)? (in|for|behind)|(next|first|second|third|\w+th) in line|I'll|I will|I (go|carry) on|now the \w+(?=\W*$)|vou \w+r|as soon as|once the|when (it|they|either|the \w+)( \w+)? (ends?|finish(es)?|reports?|arrives?|comes?)|em segundo plano|rodando)\b/i;
const PAUSE_CHARS = 400;
const LONGEST_JOB_MS = 60 * 60_000;

function waitsForItsJob(agent: SessionAgent): boolean {
    const words = agent.result ?? '';
    return (
        agent.status === 'stopped' &&
        words.length <= PAUSE_CHARS &&
        OWN_JOB.test(words) &&
        Date.now() - Date.parse(agent.doneAt ?? '') < LONGEST_JOB_MS
    );
}

/** A request may take this long to get its agent. */
const TO_ASSIGN_MS = 5 * 60_000;

/**
 * Who has which open request: agents that came back since the last turn with nothing said
 * about what they were sent for, and requests that nobody is on while agents are at work.
 */
export async function agentWork(
    view: SessionView,
    only?: readonly string[]
): Promise<{ returned: Returned[]; alone: SessionRequest[] }> {
    const open = openRequests(view).filter((r) => !r.waiting);
    if (open.length === 0) return { returned: [], alone: [] };
    const cardsOf = (agents: SessionAgent[]) =>
        Promise.all(agents.map(async (agent) => ({ agent, card: await agentCard(view, agent) })));
    const working = view.agents.filter(
        (a) => (a.status === 'running' || waitsForItsJob(a)) && !only?.includes(a.id)
    );
    const running = await cardsOf(working);
    const free = open.filter((r) => !running.some(({ card }) => isOn(r, card)));
    const back = view.agents.filter((a) =>
        only
            ? only.includes(a.id)
            : a.status === 'stopped' &&
              !waitsForItsJob(a) &&
              (a.doneAt ?? '') >= (view.previousTurnAt ?? '')
    );
    const returned: Returned[] = [];
    for (const { agent, card } of await cardsOf(back)) {
        const requests = free.filter(
            (r) => isOn(r, card) && (r.newsAt ?? '') < (agent.doneAt ?? '~')
        );
        if (requests.length > 0) returned.push({ label: await agentLabel(view, agent), requests });
    }
    const alone = free.filter(
        (r) =>
            working.length > 0 &&
            !ON_PURPOSE.test(r.now ?? '') &&
            Date.now() - Date.parse(r.at) >= TO_ASSIGN_MS &&
            !returned.some((b) => b.requests.includes(r))
    );
    return { returned, alone };
}

const DONE_ENTRY = /^([rk]\d+)(?:\s*[:—–-]\s*([\s\S]*))?$/i;
/** News on a request; agents also write "r47 light done" and "state r47: light done". */
const NEWS_ENTRY = /^(?:state\s+)?(r\d+)(?:\s*[:—–-]\s*|\s+)([\s\S]+)$/i;

export interface CheckpointInput {
    session: string;
    /** A new request, or `r3: where it stands` for an open one. */
    add?: string[];
    /** `r3` or `r3: outcome`; `k2` drops a kept fact. */
    done?: string[];
    /**
     * `r3: what the operator has to answer`, also for a request of this same call; or a question
     * alone. `r3: session <name>: what it owes` waits for another session.
     */
    wait?: string[];
    keep?: string[];
    /** `r3: what was learned, file`; without an id it answers for all that is due. */
    learned?: string[];
    /** `r3: title` or `<agent name>: what it is doing`, in the operator's language, for the panel. */
    show?: string[];
    note?: string;
    /** Written from another window: the session is told at its next activity. */
    outside?: boolean;
}

/** Claude Code's own memory belongs to one account: the next one does not see it. */
const ACCOUNT_MEMORY = /[\\/]projects[\\/][^\\/]+[\\/]memory[\\/]/i;

/**
 * Whether an answer about learning can be believed: it names a file that is there, a
 * recorded lesson, or says that nothing was new. "An agent will write it" is neither.
 */
function isWrittenDown(root: string, text: string): boolean {
    if (/\b(nothing new|nada (de )?novo)\b/i.test(text)) return true;
    const words = text.split(/\s+/);
    // The operator's own file is outside the project. Folder names may have spaces: a path is up to five words.
    return words.some((_, i) =>
        [1, 2, 3, 4, 5].some((n) => {
            const name = words
                .slice(i, i + n)
                .join(' ')
                .replace(/^[\s"'`(<[]+|(:\d+)?[\s"'`)>\].,;:]*$/g, '');
            if (/^\d{4}-\d\d-\d\dT/.test(name)) {
                return existsSync(path.join(root, '.rulebook', 'learnings', `${name}.md`));
            }
            if (/^(~[\\/]\.claude[\\/])?operator\.md$/.test(name))
                return existsSync(operatorPath());
            return (
                /[^\s.]\.\w+$/.test(name) &&
                !ACCOUNT_MEMORY.test(name) &&
                existsSync(path.isAbsolute(name) ? name : path.join(root, name))
            );
        })
    );
}

/** Record progress. An unknown session starts a journal, for tools without hooks. */
export async function checkpoint(root: string, input: CheckpointInput): Promise<SessionView> {
    const existing = await findSession(root, input.session);
    const id = existing?.id ?? sessionFileId(input.session);
    const events: JournalEvent[] = [];
    for (const entry of input.done ?? []) {
        const match = entry.trim().match(DONE_ENTRY);
        const wantedId = match?.[1].toLowerCase();
        const request =
            match &&
            [...(existing?.requests ?? []), ...(existing?.kept ?? [])].find(
                (r) => r.id === wantedId
            );
        if (!request) {
            const known = existing ? openRequests(existing).map((r) => r.id) : [];
            throw new Error(
                `unknown request "${entry}" in session ${shortId(id)}; use "r3" or "r3: outcome"` +
                    ` (open: ${known.join(', ') || 'none'})`
            );
        }
        const outcome = match[2] ? storedText(match[2], Infinity) : undefined;
        events.push({ e: 'done', id: request.id, ...(outcome ? { outcome } : {}) });
    }
    let requests = existing?.requests.length ?? 0;
    const restated = new Set<string>();
    for (const text of input.add ?? []) {
        if (!text.trim()) continue;
        const match = text.trim().match(NEWS_ENTRY);
        const id = match?.[1].toLowerCase();
        const known = match && existing?.requests.some((r) => r.id === id && r.open);
        // The second "r3: …" of one call is another part of r3, not a newer state of it.
        if (known && id && !restated.has(id)) {
            restated.add(id);
            events.push({ e: 'restate', id, text: storedText(match![2], Infinity) });
            continue;
        }
        events.push(requestEvent(text));
        requests++;
    }
    for (const entry of input.wait ?? []) {
        const match = entry.trim().match(DONE_ENTRY);
        if (!match && entry.trim()) {
            // A question of its own: the agent need not guess the id it will get.
            events.push(requestEvent(entry, { waiting: storedText(entry, Infinity) }));
            continue;
        }
        const needs = match?.[2]?.trim();
        const known = match && /^r/i.test(match[1]) && Number(match[1].slice(1)) <= requests;
        if (!known || !needs) {
            throw new Error(`cannot wait on "${entry}"; use "r3: what the operator has to answer"`);
        }
        const id = match[1].toLowerCase();
        if (existing?.requests.some((r) => r.id === id && !r.open)) {
            throw new Error(`${id} is closed; add what is left as a new request`);
        }
        events.push({ e: 'wait', id, needs: storedText(needs, Infinity) });
    }
    for (const text of input.keep ?? []) {
        if (text.trim()) events.push({ e: 'keep', text: storedText(text, Infinity) });
    }
    for (const entry of input.learned ?? []) {
        if (!entry.trim()) continue;
        const match = entry.trim().match(DONE_ENTRY);
        const id = match?.[1].toLowerCase();
        if (id && !existing?.requests.some((r) => r.id === id)) {
            throw new Error(`unknown request "${entry}"; use "r3: what, where"`);
        }
        const text = (match ? match[2] : entry)?.trim();
        if (!text) throw new Error(`"${entry}" does not say what was learned, or why nothing was`);
        if (!isWrittenDown(root, text)) {
            if (ACCOUNT_MEMORY.test(text)) {
                throw new Error(
                    `"${oneLine(entry, 80)}" is in the memory of one account, and the operator works with several: write it in this project ` +
                        '(rulebook_memory {kind:"learning", action:"add"} or the lesson folder), or, if it holds everywhere, `rulebook operator add "…"`'
                );
            }
            throw new Error(
                `"${oneLine(entry, 80)}" names no file that exists: write it down first, then say "what, path/to/file.md"` +
                    ' (or the id of the learning, or "nothing new, because …"). What an agent will still write stays due'
            );
        }
        events.push({ e: 'learned', ...(id ? { id } : {}), text: storedText(text, Infinity) });
    }
    for (const entry of input.show ?? []) {
        const match = entry.trim().match(/^([^:\s]+):\s*(\S[\s\S]*)$/);
        if (!match)
            throw new Error(`cannot show "${entry}"; use "r3: title" or "agent-name: line"`);
        const id = /^r\d+$/i.test(match[1]) ? match[1].toLowerCase() : match[1];
        events.push({ e: 'show', id, text: oneLine(redactSecrets(match[2]), 160) });
    }
    if (input.note?.trim()) events.push({ e: 'note', text: storedText(input.note, Infinity) });
    if (events.length === 0)
        throw new Error('checkpoint requires add, done, wait, keep, learned, show or summary');
    if (!existing) events.unshift({ e: 'start', source: 'manual' });
    if (input.outside) {
        for (const event of events) if (event.e === 'request') event.outside = true;
    }
    await appendEvents(root, id, events);
    const view = (await readSession(root, id))!;
    await writeTodo(root, view);
    return view;
}

export interface ResumeResult {
    /** The session as it was left, before its open work moved. */
    from: SessionView;
    state: SessionState;
    agents: Array<{ label: string; status: SessionAgent['status']; result?: string }>;
    session: SessionView;
}

/**
 * Move everything open in session `from` into `session`. The new journal is
 * written first: a crash in between leaves the work listed twice, never lost.
 */
export async function resumeSession(
    root: string,
    input: { session: string; from: string },
    probe: ProcessProbe = systemProbe()
): Promise<ResumeResult> {
    const from = await findSession(root, input.from);
    if (!from) throw new Error(`session not found: ${input.from}`);
    const target = await findSession(root, input.session);
    const id = target?.id ?? sessionFileId(input.session);
    if (id === from.id) throw new Error('a session cannot resume itself');
    const state = sessionState(from, probe);
    if (!isUnfinished(from, state)) {
        throw new Error(
            `session ${shortId(from.id)} has nothing open` +
                (from.movedTo ? `; it was continued in session ${shortId(from.movedTo)}` : '')
        );
    }

    const agents = await Promise.all(
        from.agents.map(async (a) => ({
            label: await agentLabel(from, a),
            status: a.status,
            ...(a.result ? { result: a.result } : {}),
        }))
    );
    const events: JournalEvent[] = target ? [] : [{ e: 'start', source: 'manual' }];
    for (const r of openRequests(from)) {
        events.push(
            requestEvent(r.text, {
                from: `${shortId(from.id)}/${r.id}`,
                ...(r.typed ? { typed: true } : {}),
                ...(r.title ? { title: r.title } : {}),
                ...(r.now ? { now: r.now } : {}),
                ...(r.waiting ? { waiting: r.waiting } : {}),
                ...(r.signal ? { signal: r.signal } : {}),
            })
        );
    }
    for (const r of unrecorded(from).filter((q) => !q.open)) {
        const text = `Write down what was learned from: ${oneLine(r.text, 300)}`;
        const origin = `${shortId(from.id)}/${r.id}`;
        events.push(requestEvent(text, { from: origin, signal: r.signal }));
    }
    if (workUnrecorded(from) && unrecorded(from).length === 0) {
        const finished = from.finishedSinceLearned.map((r) =>
            oneLine(r.outcome ?? currentText(r), 80)
        );
        const text =
            `Write down what session ${shortId(from.id)} learned and closed without recording` +
            (finished.length > 0 ? `; it finished: ${finished.slice(-5).join('; ')}` : '') +
            (from.transcript ? `. Transcript: ${from.transcript}` : '');
        events.push(requestEvent(text, { from: shortId(from.id), signal: 'asked' }));
    }
    for (const a of agents) {
        if (a.status === 'stopped') continue;
        events.push(
            requestEvent(`Interrupted agent — ${a.label}`, { from: `${shortId(from.id)}/agent` })
        );
    }
    for (const k of keptFacts(from)) events.push({ e: 'keep', text: k.text });
    const lastNote = from.notes[from.notes.length - 1];
    if (lastNote) {
        events.push({
            e: 'note',
            text: `From session ${shortId(from.id)}: ${lastNote.text}`,
        });
    }
    await appendEvents(root, id, events);
    await appendEvents(root, from.id, [{ e: 'moved', to: id }]);
    const session = (await readSession(root, id))!;
    await writeTodo(root, session);
    return { from, state, agents, session };
}

/**
 * The lessons of the techniques that work names in the agent's own words. The operator
 * says "go on"; the agent writes "concept refused, new texts ready", and there the known
 * mistakes of concepts have to arrive, not after the operator found one again.
 */
export async function briefWork(
    root: string,
    view: SessionView,
    texts: readonly string[] = openRequests(view).map((r) => `${r.text}\n${r.now ?? ''}`)
): Promise<string | null> {
    const technique = texts.length
        ? await promptTechniques(root, texts.join('\n'), view.briefed)
        : null;
    if (!technique) return null;
    await appendEvents(root, view.id, [{ e: 'brief', names: technique.names }]);
    return technique.text;
}

/** The session a transcript was copied from: Claude Code names it on each copied line. */
export async function copiedFrom(transcript: string): Promise<string | null> {
    return inHead(transcript, /"forkedFrom":\{"sessionId":"([\w-]+)"/);
}

/** Whether a script asked, not a person: Claude Code notes the origin of each prompt. */
export async function startedByProgram(transcript: string): Promise<boolean> {
    return (await inHead(transcript, /"turnOrigin":"(\w+)"/)) === 'sdk';
}

async function inHead(transcript: string, pattern: RegExp): Promise<string | null> {
    try {
        const handle = await fs.open(transcript, 'r');
        try {
            const { buffer, bytesRead } = await handle.read(
                Buffer.alloc(HEAD_BYTES),
                0,
                HEAD_BYTES,
                0
            );
            const head = buffer.toString('utf-8', 0, bytesRead);
            return head.match(pattern)?.[1] ?? null;
        } finally {
            await handle.close();
        }
    } catch {
        return null;
    }
}

const HEAD_BYTES = 256 * 1024;
/** The old window may close only after the copy opened. */
const HANDED_OVER_MS = 2 * 60_000;

/**
 * A conversation reopened under a new id (another account) goes on in the copy: what
 * its old session left open belongs here. Null while the old one is open, or when its
 * operator went on there: then there are two conversations, each with its own work.
 */
export async function takeOver(
    root: string,
    view: SessionView,
    probe: ProcessProbe = systemProbe()
): Promise<SessionView | null> {
    const from = view.copyOf ? await readSession(root, view.copyOf) : null;
    if (!from) return null;
    const state = sessionState(from, probe);
    if (state === 'active' || !isUnfinished(from, state)) return null;
    const lastPrompt = from.lastPrompt?.at ?? from.startedAt;
    if (Date.parse(lastPrompt) > Date.parse(view.startedAt) + HANDED_OVER_MS) return null;
    return (await resumeSession(root, { session: view.id, from: from.id }, probe)).from;
}

/** Whether this project keeps a journal: it has a `.rulebook/` and did not turn it off. */
export function journalEnabled(
    root: string,
    config: { sessions?: { journal?: boolean } } | null | undefined
): boolean {
    return config?.sessions?.journal !== false && existsSync(path.join(root, '.rulebook'));
}
