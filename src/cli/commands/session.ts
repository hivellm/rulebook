/**
 * `rulebook session list|show|checkpoint|resume` — the session journal from a
 * shell (docs/guides/session-journal.md): the operator's view of it, and the
 * agent's way in where the `rulebook_session` tool is missing or older than v8.
 * Each command returns its exit code.
 */

import chalk from 'chalk';
import { consolidationLine } from '../../core/tasks/consolidation.js';
import { readLearningConfig } from '../../core/tasks/project-lessons.js';
import {
    agentLabel,
    briefWork,
    checkpoint,
    checkpointHint,
    currentText,
    findSession,
    keptFacts,
    listSessions,
    oneLine,
    openRequests,
    resumeSession,
    sessionState,
    shortId,
    systemProbe,
    unrecorded,
    waitingRequests,
    waitsForSession,
    RECENT_DAYS,
    type SessionState,
    type SessionView,
} from '../../core/sessions/journal.js';

export interface SessionCommandDeps {
    projectRoot?: string;
    log?: (line: string) => void;
    /** Reads the `--json` input; defaults to process.stdin. */
    stdin?: () => Promise<string>;
}

export interface CheckpointOptions {
    add?: string[];
    done?: string[];
    wait?: string[];
    keep?: string[];
    learned?: string[];
    show?: string[];
    summary?: string;
}

async function readStdin(): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks).toString('utf8');
}

const STATE_COLOR: Record<SessionState, (s: string) => string> = {
    active: chalk.green,
    ended: chalk.gray,
    interrupted: chalk.yellow,
};

const waits = (r: { text: string; waiting?: string }): string => {
    if (!r.waiting) return '';
    if (waitsForSession(r)) return chalk.gray(` (waits for ${r.waiting})`);
    return chalk.yellow(` (waits for the operator${r.waiting === r.text ? '' : `: ${r.waiting}`})`);
};

/** `2 open`, or `2 open (1 waits for the operator)`. */
function openCount(view: SessionView): string {
    const waiting = waitingRequests(view).length;
    return `${openRequests(view).length} open${waiting > 0 ? ` (${waiting} waiting for the operator)` : ''}`;
}

const localTime = (iso: string): string => new Date(iso).toLocaleString();

export async function sessionListCommand(
    options: { all?: boolean } = {},
    deps: SessionCommandDeps = {}
): Promise<number> {
    const log = deps.log ?? console.log;
    const listed = await listSessions(deps.projectRoot ?? process.cwd(), { all: options.all });
    // Opened and closed without a word: nothing to show.
    const sessions = listed.filter(
        ({ view }) => view.requests.length + view.agents.length + view.notes.length > 0
    );
    if (sessions.length === 0) {
        log(options.all ? 'No session recorded.' : `No session in the last ${RECENT_DAYS} days.`);
        return 0;
    }
    for (const { view, state } of sessions) {
        const open = openRequests(view);
        log(
            `${chalk.bold(shortId(view.id))}  ${STATE_COLOR[state](state)}  ${localTime(view.lastAt)}  ` +
                `${view.requests.length} request(s), ${openCount(view)}`
        );
        for (const r of open) log(`    ${r.id}  ${oneLine(currentText(r), 100)}${waits(r)}`);
    }
    return 0;
}

function logOpen(view: SessionView, log: (line: string) => void): void {
    const open = openRequests(view);
    log(`Session ${shortId(view.id)}: ${openCount(view)}`);
    for (const r of open) log(`  ${r.id}  ${oneLine(currentText(r), 200)}${waits(r)}`);
    const kept = keptFacts(view);
    if (kept.length > 0) log(`Still valid: ${kept.length} fact(s)`);
    for (const k of kept) log(`  ${k.id}  ${oneLine(k.text, 100)}`);
}

export async function sessionCheckpointCommand(
    session: string,
    options: CheckpointOptions & { json?: boolean },
    deps: SessionCommandDeps = {}
): Promise<number> {
    const log = deps.log ?? console.log;
    try {
        const {
            summary: note,
            add,
            done,
            wait,
            keep,
            learned,
            show,
        } = options.json
            ? (JSON.parse(await (deps.stdin ?? readStdin)()) as CheckpointOptions)
            : options;
        const root = deps.projectRoot ?? process.cwd();
        // From the shell of another session: that one has to be told.
        const caller = process.env.CLAUDE_CODE_SESSION_ID;
        const outside = !!caller && !caller.startsWith(session);
        const input = { session, note, add, done, wait, keep, learned, show, outside };
        const view = await checkpoint(root, input);
        logOpen(view, log);
        const hint = checkpointHint(view, { keep, done, learned });
        if (hint) log(chalk.yellow(hint));
        const gather = learned?.length
            ? await consolidationLine(root, await readLearningConfig(root))
            : null;
        if (gather) log(chalk.yellow(gather));
        const lessons = await briefWork(root, view, add ?? []);
        if (lessons) log(lessons);
        return 0;
    } catch (error) {
        log(chalk.red(error instanceof Error ? error.message : String(error)));
        return 1;
    }
}

export async function sessionResumeCommand(
    from: string,
    options: { session: string },
    deps: SessionCommandDeps = {}
): Promise<number> {
    const log = deps.log ?? console.log;
    const root = deps.projectRoot ?? process.cwd();
    try {
        const result = await resumeSession(root, { session: options.session, from });
        logOpen(result.session, log);
        const lessons = await briefWork(root, result.session);
        if (lessons) log(lessons);
    } catch (error) {
        log(chalk.red(error instanceof Error ? error.message : String(error)));
        return 1;
    }
    log('');
    return sessionShowCommand(from, deps);
}

export async function sessionShowCommand(
    id: string,
    deps: SessionCommandDeps = {}
): Promise<number> {
    const log = deps.log ?? console.log;
    try {
        const view = await findSession(deps.projectRoot ?? process.cwd(), id);
        if (!view) throw new Error(`no journal for session ${id} yet; checkpoint starts one`);
        const state = sessionState(view, systemProbe());
        log(chalk.bold(`Session ${view.id}`) + `  ${STATE_COLOR[state](state)}`);
        log(`Started ${localTime(view.startedAt)}, last event ${localTime(view.lastAt)}`);
        if (view.movedTo) log(`Continued in session ${shortId(view.movedTo)}`);
        if (view.transcript) log(`Transcript: ${view.transcript}`);
        const now = view.notes[view.notes.length - 1];
        if (now) {
            log(chalk.bold(`\nWhere it stands (${localTime(now.at)})`) + `\n  ${now.text}`);
        }
        // A request keeps the words it was made with; only checkpoints move on.
        log(chalk.bold('\nRequests') + (now ? ', as first written: the above is newer' : ''));
        for (const r of view.requests) {
            // Whole texts: this is where an agent checks what the next one will read.
            log(
                `  [${r.open ? (r.waiting ? '?' : ' ') : 'x'}] ${r.id}  ${chalk.gray(localTime(r.at))}  ${r.text}` +
                    (r.open ? waits(r) : '')
            );
            if (r.now) log(`          now: ${r.now}`);
            if (r.outcome) log(chalk.gray(`          ${r.outcome}`));
        }
        const kept = keptFacts(view);
        if (kept.length > 0) {
            log(chalk.bold('\nStill valid'));
            for (const k of kept) log(`  ${k.id}  ${k.text}`);
        }
        const due = unrecorded(view);
        if (view.learned.length + due.length > 0) {
            log(chalk.bold('\nLearned'));
            for (const l of view.learned) log(`  ${localTime(l.at)}  ${l.text}`);
            for (const r of due) log(chalk.yellow(`  not written down yet: ${r.id} (${r.signal})`));
        }
        if (view.agents.length > 0) {
            log(
                chalk.bold('\nAgents') +
                    ' (stopped: read its last words, it may be waiting for a job of its own)'
            );
            for (const a of view.agents) {
                // A running agent cannot outlive its session.
                const status = a.status === 'running' && state !== 'active' ? 'lost' : a.status;
                log(`  ${status}  ${await agentLabel(view, a)}`);
                if (a.result) log(chalk.gray(`          ${oneLine(a.result, 300)}`));
            }
        }
        if (view.notes.length > 1) {
            log(chalk.bold('\nEarlier checkpoints'));
            for (const n of view.notes.slice(0, -1)) log(`  ${localTime(n.at)}  ${n.text}`);
        }
        if (view.lastTurn) log(chalk.bold('\nLast message') + `\n${view.lastTurn}`);
        return 0;
    } catch (error) {
        log(chalk.red(error instanceof Error ? error.message : String(error)));
        return 1;
    }
}
