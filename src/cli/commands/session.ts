/**
 * `rulebook session list|show` — the operator's view of the session journal
 * (docs/guides/session-journal.md). Read-only; each command returns its exit code.
 */

import chalk from 'chalk';
import {
    agentLabel,
    findSession,
    listSessions,
    oneLine,
    openRequests,
    sessionState,
    shortId,
    systemProbe,
    RECENT_DAYS,
    type SessionState,
} from '../../core/sessions/journal.js';

export interface SessionCommandDeps {
    projectRoot?: string;
    log?: (line: string) => void;
}

const STATE_COLOR: Record<SessionState, (s: string) => string> = {
    active: chalk.green,
    ended: chalk.gray,
    interrupted: chalk.yellow,
};

const localTime = (iso: string): string => new Date(iso).toLocaleString();

export async function sessionListCommand(
    options: { all?: boolean } = {},
    deps: SessionCommandDeps = {}
): Promise<number> {
    const log = deps.log ?? console.log;
    const sessions = await listSessions(deps.projectRoot ?? process.cwd(), { all: options.all });
    if (sessions.length === 0) {
        log(options.all ? 'No session recorded.' : `No session in the last ${RECENT_DAYS} days.`);
        return 0;
    }
    for (const { view, state } of sessions) {
        const open = openRequests(view);
        log(
            `${chalk.bold(shortId(view.id))}  ${STATE_COLOR[state](state)}  ${localTime(view.lastAt)}  ` +
                `${view.requests.length} request(s), ${open.length} open`
        );
        for (const r of open) log(`    ${r.id}  ${oneLine(r.text, 100)}`);
    }
    return 0;
}

export async function sessionShowCommand(
    id: string,
    deps: SessionCommandDeps = {}
): Promise<number> {
    const log = deps.log ?? console.log;
    try {
        const view = await findSession(deps.projectRoot ?? process.cwd(), id);
        if (!view) throw new Error(`session not found: ${id}`);
        const state = sessionState(view, systemProbe());
        log(chalk.bold(`Session ${view.id}`) + `  ${STATE_COLOR[state](state)}`);
        log(`Started ${localTime(view.startedAt)}, last event ${localTime(view.lastAt)}`);
        if (view.movedTo) log(`Continued in session ${shortId(view.movedTo)}`);
        if (view.transcript) log(`Transcript: ${view.transcript}`);
        log(chalk.bold('\nRequests'));
        for (const r of view.requests) {
            log(`  [${r.open ? ' ' : 'x'}] ${r.id}  ${oneLine(r.text, 300)}`);
            if (r.outcome) log(chalk.gray(`          ${oneLine(r.outcome, 300)}`));
        }
        if (view.agents.length > 0) {
            log(chalk.bold('\nAgents'));
            for (const a of view.agents) {
                // A running agent cannot outlive its session.
                const status = a.status === 'running' && state !== 'active' ? 'lost' : a.status;
                log(`  ${status}  ${await agentLabel(view, a)}`);
                if (a.result) log(chalk.gray(`          ${oneLine(a.result, 300)}`));
            }
        }
        if (view.notes.length > 0) {
            log(chalk.bold('\nCheckpoints'));
            for (const n of view.notes) log(`  ${localTime(n.at)}  ${n.text}`);
        }
        if (view.lastTurn) log(chalk.bold('\nLast message') + `\n${view.lastTurn}`);
        return 0;
    } catch (error) {
        log(chalk.red(error instanceof Error ? error.message : String(error)));
        return 1;
    }
}
