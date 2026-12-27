import { describe, it, expect, beforeEach, vi } from 'vitest';
import path from 'path';
import { z } from 'zod';

/**
 * Session journal (v8, docs/guides/session-journal.md). The file system is the
 * module boundary: everything under ROOT lives in memory, so no test writes a
 * directory anywhere.
 */
const { files, changed, ROOT } = vi.hoisted(() => ({
    files: new Map<string, string>(),
    /** When a file was changed; now, unless a test says otherwise. */
    changed: new Map<string, number>(),
    ROOT: '/journal-test-project',
}));

vi.mock('fs', async (importOriginal) => {
    const actual = await importOriginal<typeof import('fs')>();
    const key = (p: unknown): string | null => {
        const s = String(p).replace(/\\/g, '/');
        return s.startsWith(ROOT) ? s : null;
    };
    const missing = (p: string) => Object.assign(new Error(`ENOENT ${p}`), { code: 'ENOENT' });
    const under = (dir: string) => [...files.keys()].filter((f) => f.startsWith(`${dir}/`));
    const memory = {
        mkdir: async () => undefined,
        readdir: async (dir: unknown) => {
            const names = under(key(dir)!).map((f) => path.posix.basename(f));
            if (names.length === 0) throw missing(String(dir));
            return names;
        },
        readFile: async (p: unknown) => {
            const content = files.get(key(p)!);
            if (content === undefined) throw missing(String(p));
            return content;
        },
        rename: async (from: unknown, to: unknown) => {
            files.set(key(to)!, files.get(key(from)!)!);
            files.delete(key(from)!);
        },
        stat: async (p: unknown) => {
            if (!files.has(key(p)!)) throw missing(String(p));
            return { mtimeMs: changed.get(key(p)!) ?? Date.now() };
        },
        writeFile: async (p: unknown, text: string) => {
            files.set(key(p)!, text);
        },
        open: async (p: unknown) => ({
            write: async (text: string) => {
                files.set(key(p)!, (files.get(key(p)!) ?? '') + text);
            },
            read: async (buffer: Buffer) => {
                const text = files.get(key(p)!);
                if (text === undefined) throw missing(String(p));
                return { buffer, bytesRead: buffer.write(text) };
            },
            stat: async () => ({ size: files.get(key(p)!)?.length ?? 0 }),
            sync: async () => undefined,
            close: async () => undefined,
        }),
    };
    const promises = { ...actual.promises } as Record<string, unknown>;
    for (const [name, fake] of Object.entries(memory)) {
        const real = promises[name] as (...a: unknown[]) => unknown;
        promises[name] = (...a: unknown[]) =>
            key(a[0]) ? (fake as (...b: unknown[]) => unknown)(...a) : real(...a);
    }
    const existsSync = (p: Parameters<typeof actual.existsSync>[0]) => {
        const k = key(p);
        return k ? files.has(k) || under(k).length > 0 : actual.existsSync(p);
    };
    return { ...actual, default: { ...actual, existsSync, promises }, existsSync, promises };
});

import {
    checkpoint,
    findSession,
    foldSession,
    isUnfinished,
    listSessions,
    openRequests,
    parseEvents,
    learningDue,
    checkpointHint,
    readSession,
    resumeSession,
    sessionState,
    type ProcessProbe,
} from '../src/core/sessions/journal';
import {
    sessionHook,
    SESSION_HOOK_EVENTS,
    SESSION_HOOK_MATCHERS,
} from '../src/core/sessions/session-hook';
import {
    sessionCheckpointCommand,
    sessionListCommand,
    sessionResumeCommand,
    sessionShowCommand,
} from '../src/cli/commands/session';
import { operatorCommand } from '../src/cli/commands/operator';
import { readOperator } from '../src/core/sessions/operator';
import { registerV7Tools } from '../src/mcp/tools/v7-tools';
import type { ToolContext } from '../src/mcp/tools/context';

const A = 'aaaaaaaa-1111';
const B = 'bbbbbbbb-2222';
const LIVE_PID = process.pid;
/** No process has this id: signalling it fails with ESRCH (or is rejected). */
const DEAD_PID = 2 ** 30;

const journalFile = (id: string) => `${ROOT}/.rulebook/sessions/${id}.jsonl`;

/** Fire one hook event; returns the additionalContext, or null. */
async function fire(
    event: string,
    session: string,
    fields: Record<string, unknown> = {},
    options: { pid?: number; config?: object } = {}
): Promise<string | null> {
    const out = (await sessionHook(
        { hook_event_name: event, session_id: session, ...fields },
        {
            projectRoot: ROOT,
            config: options.config ?? null,
            pid: options.pid ?? LIVE_PID,
            home: `${ROOT}/home`,
        }
    )) as { hookSpecificOutput: { hookEventName: string; additionalContext: string } } | null;
    if (out && 'decision' in out) return `HELD ${(out as unknown as { reason: string }).reason}`;
    if (out) expect(out.hookSpecificOutput.hookEventName).toBe(event);
    return out?.hookSpecificOutput.additionalContext ?? null;
}

const prompt = (session: string, text: string) =>
    fire('UserPromptSubmit', session, { prompt: text });
const stop = (session: string, text = 'done', tasks: unknown[] = []) =>
    fire('Stop', session, { last_assistant_message: text, background_tasks: tasks });
const openTexts = async (session: string) =>
    openRequests((await readSession(ROOT, session))!).map((r) => r.text);

beforeEach(() => {
    files.clear();
    files.set(`${ROOT}/.rulebook/rulebook.json`, '{}');
});

describe('requests', () => {
    it('one prompt per turn closes by itself and adds no context', async () => {
        await fire('SessionStart', A, { source: 'startup' });
        expect(await prompt(A, 'which version is this?')).toBeNull();
        expect(await openTexts(A)).toEqual(['which version is this?']);
        await stop(A, 'It is 8.0.0.');
        const view = (await readSession(ROOT, A))!;
        expect(view.requests[0]).toMatchObject({ id: 'r1', open: false, outcome: 'It is 8.0.0.' });
        expect(await prompt(A, 'thanks')).toBeNull();
    });

    it('prompts that pile up in one turn stay open and are recalled until closed', async () => {
        await fire('SessionStart', A, { source: 'startup' });
        await prompt(A, 'fix the login');
        const second = await prompt(A, 'also update the docs');
        expect(second).toContain('this prompt is r2');
        expect(second).toContain('r1 "fix the login"');
        await stop(A);
        expect(await openTexts(A)).toEqual(['fix the login', 'also update the docs']);

        const third = await prompt(A, 'and release it');
        expect(third).toContain('r1 "fix the login"; r2 "also update the docs"');

        await checkpoint(ROOT, { session: 'aaaaaaaa', done: ['r1: fixed in abc123', 'r2'] });
        const view = (await readSession(ROOT, A))!;
        expect(view.requests[0].outcome).toBe('fixed in abc123');
        expect(openRequests(view).map((r) => r.id)).toEqual(['r3']);
    });

    it('a request that waits for the operator outlives its turn, and moves with resume', async () => {
        await prompt(A, 'prepare the release');
        await checkpoint(ROOT, { session: A, add: ['publish'], wait: ['r2: publish 8.0.0?'] });
        await checkpoint(ROOT, { session: A, wait: ['r1: push to main?'] });
        await stop(A, 'May I push?');
        const view = (await readSession(ROOT, A))!;
        expect(openRequests(view).map((r) => r.waiting)).toEqual([
            'push to main?',
            'publish 8.0.0?',
        ]);
        const text = (await prompt(A, 'yes'))!;
        expect(text).toContain('r1 "prepare the release" (waits for the operator: push to main?)');
        expect(text).toContain('If this prompt answers one');
        expect(text).not.toContain('Still open from before');

        const { session } = await resumeSession(ROOT, { session: B, from: A });
        expect(session.requests[0].waiting).toBe('push to main?');
        const lines: string[] = [];
        await sessionShowCommand('bbbb', { projectRoot: ROOT, log: (l) => void lines.push(l) });
        expect(lines.join('\n')).toMatch(/\[\?\] r1 .*waits for the operator: push to main\?/);
    });

    it('takes a question without an id as a request that waits', async () => {
        await checkpoint(ROOT, { session: A, add: ['clean up'], wait: ['delete the 69 files?'] });
        const view = (await readSession(ROOT, A))!;
        expect(view.requests[1]).toMatchObject({ id: 'r2', waiting: 'delete the 69 files?' });
        expect(await prompt(A, 'hello')).toContain(
            'r2 "delete the 69 files?" (waits for the operator).'
        );
    });

    it('refuses to wait without a question, or on a request that is unknown or closed', async () => {
        await checkpoint(ROOT, { session: A, add: ['x'], done: [] });
        for (const wait of ['r1', 'r7: when?', 'k1: when?']) {
            await expect(checkpoint(ROOT, { session: A, wait: [wait] })).rejects.toThrow(
                'cannot wait on'
            );
        }
        await checkpoint(ROOT, { session: A, done: ['r1: ok'] });
        await expect(checkpoint(ROOT, { session: A, wait: ['r1: when?'] })).rejects.toThrow(
            'r1 is closed'
        );
    });

    it('a request stays open while its background agent runs, then closes', async () => {
        await fire('SessionStart', A, { source: 'startup' });
        await prompt(A, 'refactor in parallel');
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'implementer' });
        await stop(A, 'agent started', [{ id: 'ag1', agent_type: 'implementer' }]);
        expect(await openTexts(A)).toEqual(['refactor in parallel']);
        expect(await prompt(A, '<task-notification>x</task-notification>')).toBeNull();

        await fire('SubagentStop', A, { agent_id: 'ag1', last_assistant_message: '3 files done' });
        await stop(A, 'all merged');
        const view = (await readSession(ROOT, A))!;
        expect(view.agents[0]).toMatchObject({ status: 'stopped', result: '3 files done' });
        expect(openRequests(view)).toEqual([]);
        expect(view.requests).toHaveLength(1); // the notification is not a request
    });

    it('says how long an agent runs once it is long', async () => {
        await prompt(A, 'paint the horse');
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'producer' });
        expect(await prompt(A, 'and?')).toMatch(/Agents running: producer\.$/);
        vi.useFakeTimers({ now: Date.now() + 73 * 60_000, toFake: ['Date'] });
        expect(await prompt(A, 'and now?')).toMatch(
            /producer \(73 min\)\. .*before the operator asks/
        );
        vi.useRealTimers();
    });

    it('names running agents on the next prompt', async () => {
        await prompt(A, 'go');
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'researcher' });
        expect(await prompt(A, 'how is it going?')).toContain('Agents running: researcher.');
        const transcript = `${ROOT}/transcripts/a.jsonl`;
        files.set(
            `${ROOT}/transcripts/a/subagents/agent-ag1.meta.json`,
            '{"name":"reader","description":"read the specs"}'
        );
        await fire('SessionStart', A, { source: 'compact', transcript_path: transcript });
        expect(await prompt(A, 'and now?')).toContain('researcher "reader": read the specs');
    });

    it('counts agents older than the hooks, and those that only wait for a job', async () => {
        const task = (id: string) => ({ id, agent_type: 'producer' });
        await fire('SubagentStart', A, { agent_id: 'new', agent_type: 'producer' });
        await fire('SubagentStop', A, { agent_id: 'new', last_assistant_message: 'waiting' });
        await stop(A, 'four at work', [task('new'), task('old'), { id: 'shell' }]);
        const agents = (await readSession(ROOT, A))!.agents;
        expect(agents.map((a) => [a.id, a.type, a.status])).toEqual([
            ['new', 'producer', 'running'],
            ['old', 'producer', 'running'],
        ]);
        await stop(A, 'all in');
        expect((await readSession(ROOT, A))!.agents.every((a) => a.status === 'stopped')).toBe(
            true
        );
    });

    it('keeps nothing of an agent that never started', async () => {
        // Claude Code reports its own calls the same way: the next prompt it
        // suggests reads like a yes of the operator, which nobody gave.
        await prompt(A, 'ship it when it is green');
        await fire('SubagentStop', A, { agent_id: 'own', last_assistant_message: 'yes, push it' });
        expect([...files.values()].join('\n')).not.toContain('yes, push it');
        expect((await readSession(ROOT, A))!.agents).toEqual([]);
    });

    it('an agent stopped without an event is settled by the end of the turn', async () => {
        await prompt(A, 'go');
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'researcher' });
        // Unknown ids prove nothing about ag1; an empty list does.
        await stop(A, 'x', [{ id: 'other-scheme', agent_type: 'researcher' }]);
        expect((await readSession(ROOT, A))!.agents[0].status).toBe('running');
        await stop(A, 'x', [{ id: 'shell1', type: 'shell' }]);
        expect((await readSession(ROOT, A))!.agents[0].status).toBe('stopped');
    });

    it('a session open before the hooks were installed still learns its id', async () => {
        await stop(A, 'x', []);
        expect((await readSession(ROOT, A))!.pid).toBe(LIVE_PID);
        expect(await prompt(A, 'first')).toContain('session journal "aaaaaaaa": this prompt is r1');
        await stop(A);
        expect(await prompt(A, 'second')).toBeNull();
    });

    it('never stores a credential', async () => {
        await prompt(A, 'use API_KEY=supersecretvalue to deploy');
        expect(files.get(journalFile(A))).not.toContain('supersecretvalue');
    });
});

describe('crash safety', () => {
    it('a line torn by a power cut loses only itself', async () => {
        await prompt(A, 'first');
        files.set(journalFile(A), files.get(journalFile(A))! + '\n{"t":"2026-01-01T00:0');
        await prompt(A, 'second');
        const view = (await readSession(ROOT, A))!;
        expect(view.requests.map((r) => r.text)).toEqual(['first', 'second']);
    });

    it('ignores foreign lines', () => {
        expect(parseEvents('null\n42\n\u0000\u0000\n{"x":1}\n')).toEqual([]);
        expect(foldSession('x', [])).toBeNull();
    });

    it('tells an active, an ended and an interrupted session apart', async () => {
        await fire('SessionStart', A, { source: 'startup' }, { pid: 42 });
        const view = (await readSession(ROOT, A))!;
        const last = Date.parse(view.lastAt);
        const probe = (over: Partial<ProcessProbe>): ProcessProbe => ({
            isAlive: () => true,
            bootTime: last - 1000,
            now: last + 1000,
            ...over,
        });
        expect(sessionState(view, probe({}))).toBe('active');
        expect(sessionState(view, probe({ isAlive: () => false }))).toBe('interrupted');
        // After a reboot the pid may belong to someone else.
        expect(sessionState(view, probe({ bootTime: last + 500 }))).toBe('interrupted');
        await fire('SessionEnd', A, { reason: 'clear' });
        expect(sessionState((await readSession(ROOT, A))!, probe({}))).toBe('ended');
    });

    it('a session reopened after a crash marks its agents lost and lists what is open', async () => {
        await fire('SessionStart', A, { source: 'startup' });
        await prompt(A, 'migrate the db');
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'implementer' });
        const text = await fire('SessionStart', A, { source: 'resume' });
        expect(text).toContain('Open in this session: r1 "migrate the db"');
        expect(text).toContain('Agents without a recorded result: implementer');
    });

    it('compaction keeps the agents running and restores the last checkpoint', async () => {
        await prompt(A, 'migrate the db');
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'implementer' });
        await checkpoint(ROOT, { session: A, note: 'tables done; next: indexes' });
        const text = await fire('SessionStart', A, { source: 'compact' });
        expect(text).toContain('Last checkpoint: tables done; next: indexes');
        expect((await readSession(ROOT, A))!.agents[0].status).toBe('running');
    });
});

describe('continuing in another session', () => {
    async function interrupted() {
        await fire('SessionStart', A, { source: 'startup' }, { pid: DEAD_PID });
        await prompt(A, 'port the parser');
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'tester' });
        await checkpoint(ROOT, { session: A, add: ['write the guide'], note: 'lexer done' });
    }

    it('a new session is told what was left; resume moves it and the old one goes quiet', async () => {
        await interrupted();
        const text = await fire('SessionStart', B, { source: 'startup' });
        expect(text).toContain('"aaaaaaaa" (interrupted');
        expect(text).toContain('port the parser');
        expect(text).toContain('checkpoint: lexer done');
        expect(text).toContain('from:"<id>"');

        const r = await resumeSession(ROOT, { session: 'bbbbbbbb', from: 'aaaaaaaa' });
        expect(r.state).toBe('interrupted');
        expect(await openTexts(B)).toEqual([
            'port the parser',
            'write the guide',
            'Interrupted agent — tester',
        ]);
        expect(r.session.requests[0].from).toBe('aaaaaaaa/r1');
        expect(r.session.notes[0].text).toBe('From session aaaaaaaa: lexer done');

        const old = (await readSession(ROOT, A))!;
        expect(isUnfinished(old, 'interrupted')).toBe(false);
        await expect(resumeSession(ROOT, { session: 'third', from: A })).rejects.toThrow(
            /nothing open; it was continued in session bbbbbbbb/
        );
    });

    it('requests taken over are not closed by the end of a turn', async () => {
        await interrupted();
        await resumeSession(ROOT, { session: B, from: A });
        await prompt(B, 'continue');
        await stop(B, 'ok');
        expect(await openTexts(B)).toHaveLength(3);
    });

    it('a finished session is not offered', async () => {
        await fire('SessionStart', A, { source: 'startup' }, { pid: DEAD_PID });
        await prompt(A, 'hello');
        await stop(A);
        expect(await fire('SessionStart', B, { source: 'startup' })).not.toContain('Unfinished');
    });

    it('refuses itself, an unknown session and an ambiguous prefix', async () => {
        await interrupted();
        await expect(resumeSession(ROOT, { session: A, from: A })).rejects.toThrow(/itself/);
        await expect(resumeSession(ROOT, { session: B, from: 'zzz' })).rejects.toThrow(/not found/);
        await prompt('aaaaaaaa-9999', 'x');
        await expect(findSession(ROOT, 'aaaaaaaa')).rejects.toThrow(/ambiguous/);
    });
});

describe('checkpoint', () => {
    it('starts a journal under any label, for tools without hooks', async () => {
        const view = await checkpoint(ROOT, { session: 'codex main', add: ['do x'] });
        expect(view.id).toBe('codex-main');
        expect((await listSessions(ROOT))[0].state).toBe('active');
    });

    it('a journal started by prefix is adopted by the hooks of that session', async () => {
        await checkpoint(ROOT, { session: 'aaaaaaaa', add: ['old request'] });
        const text = await prompt(A, 'go on');
        expect(text).toContain('this prompt is r2');
        expect(text).toContain('requests made earlier in this conversation are not in it');
        expect(text).toContain('r1 "old request"');
        expect((await listSessions(ROOT)).map((s) => s.view.id)).toEqual([A]);
        expect(await prompt(A, 'and then')).not.toContain('requests made earlier');
    });

    it('kept facts survive compaction, move with resume, and can be dropped', async () => {
        const rule = 'never touch vendor/ — the operator refused it';
        await prompt(A, 'x');
        await checkpoint(ROOT, { session: A, keep: [rule, 'build: make all'] });
        const view = await checkpoint(ROOT, { session: A, done: ['k2'], note: 'half way' });
        expect(view.kept.map((k) => k.open)).toEqual([true, false]);
        expect(await fire('SessionStart', A, { source: 'compact' })).toContain(`k1 ${rule}`);
        const r = await resumeSession(ROOT, { session: B, from: A });
        expect(r.session.kept).toEqual([{ id: 'k1', text: rule, open: true }]);
    });

    it('gives long kept facts back whole, and says where the rest of a cut text is', async () => {
        const rule = `not mine: ${'src/some/file.cpp, '.repeat(40)}last.cpp`;
        await checkpoint(ROOT, { session: A, keep: [rule], add: ['short'] });
        const text = await fire('SessionStart', A, { source: 'compact' });
        expect(text).toContain('last.cpp');
        expect(text).not.toContain('are cut');
        await checkpoint(ROOT, { session: A, add: ['long '.repeat(100)] });
        expect(await fire('SessionStart', A, { source: 'compact' })).toContain(
            'rulebook session show aaaaaaaa'
        );
    });

    it('cuts only the longest kept facts when all together are too long, and says why', async () => {
        const rule = 'never push';
        const state = Array.from({ length: 40 }, (_, i) => `state ${i} ${'word '.repeat(80)}`);
        await checkpoint(ROOT, { session: A, keep: [rule, ...state] });
        const text = (await fire('SessionStart', A, { source: 'compact' }))!;
        expect(text.length).toBeLessThan(8000);
        expect(text).toContain(`k1 ${rule}\n`);
        expect(text).toContain('k41 state 39');
        expect(text).toContain('41 facts are kept');
    });

    it('news on an open request updates it, and keeps the words of the operator', async () => {
        await prompt(A, 'new chest is bad');
        const add = ['r1: rounder, +40 mm', 'r1: paint it again', 'r7: unknown id'];
        await checkpoint(ROOT, { session: A, add });
        await stop(A);
        const view = await checkpoint(ROOT, { session: A, add: ['r1: form done, bake missing'] });
        expect(openRequests(view).map((r) => [r.text, r.now])).toEqual([
            ['new chest is bad', 'form done, bake missing'],
            ['r1: paint it again', undefined],
            ['r7: unknown id', undefined],
        ]);
        expect(await prompt(A, 'next')).toContain('r1 "form done, bake missing"');
        const loose = await checkpoint(ROOT, { session: A, add: ['r1 bake done'] });
        expect(loose.requests[0].now).toBe('bake done');
        const said = await checkpoint(ROOT, { session: A, add: ['state r1: paint next'] });
        expect(said.requests[0].now).toBe('paint next');
        await checkpoint(ROOT, { session: A, add: ['r1: form done, bake missing'] });

        const moved = await resumeSession(ROOT, { session: B, from: A });
        expect(moved.session.requests[0]).toMatchObject({
            text: 'new chest is bad',
            now: 'form done, bake missing',
        });
        const closed = await checkpoint(ROOT, { session: B, done: ['r1'], add: ['r1: again'] });
        expect(closed.requests[0]).toMatchObject({ open: false });
    });

    it('a long list of open requests shows the newest too, and asks to close in one call', async () => {
        const add = Array.from({ length: 12 }, (_, i) => `work ${i + 1}`);
        await checkpoint(ROOT, { session: A, add });
        const text = (await prompt(A, 'go on'))!;
        expect(text).toContain('12 are open');
        expect(text).toContain(
            'r1 "work 1"; r2 "work 2"; r10 "work 10"; r11 "work 11"; r12 "work 12" (+7 more)'
        );
        // Those in the middle take turns: each one is named within a few prompts.
        let named = text;
        for (let i = 0; i < 4; i++) {
            await stop(A, 'ok', [{ id: 'sh1' }]);
            named += await prompt(A, `next ${i}`);
        }
        for (const one of add) expect(named).toContain(`"${one}"`);
    });

    describe('a conversation reopened under a new id', () => {
        const transcript = `${ROOT}/copy.jsonl`;
        const reopen = () =>
            fire('SessionStart', B, { source: 'resume', transcript_path: transcript });
        beforeEach(async () => {
            files.set(
                transcript,
                `{"type":"user","forkedFrom":{"sessionId":"${A}","messageUuid":"m"}}\n`
            );
            await fire('SessionStart', A, { source: 'startup' });
            await prompt(A, 'paint the horse');
            await checkpoint(ROOT, { session: A, add: ['show the manual'], keep: ['50 credits'] });
        });

        it('takes the open work of the old window along', async () => {
            await fire('SessionEnd', A, { reason: 'other' });
            const text = (await reopen())!;
            expect(text).toMatch(/went on from session "aaaaaaaa"/);
            expect(text).toMatch(/Still valid:\n- k1 50 credits/);
            expect(await openTexts(B)).toContain('show the manual');
            expect(await openTexts(A)).toEqual([]);
        });

        it('waits while the old window is open, and takes it at the next prompt', async () => {
            const text = (await reopen())!;
            expect(text).not.toMatch(/Unfinished work|went on/);
            expect(await openTexts(B)).toEqual([]);
            await fire('SessionEnd', A, { reason: 'other' });
            expect(await prompt(B, 'go on')).toMatch(/went on from session "aaaaaaaa"/);
            expect(await openTexts(B)).toContain('show the manual');
            expect(await prompt(B, 'next')).not.toContain('went on from');
        });

        it('leaves the work where the operator went on in the old window', async () => {
            await reopen();
            vi.useFakeTimers({ now: Date.now() + 10 * 60_000, toFake: ['Date'] });
            await prompt(A, 'the horse again');
            await fire('SessionEnd', A, { reason: 'other' });
            expect((await prompt(B, 'something else')) ?? '').not.toMatch(/went on from/);
            vi.useRealTimers();
        });
    });

    it('gives a subagent that compacts nothing of the session, and records no start', async () => {
        await prompt(A, 'port the parser');
        const before = files.get(journalFile(A));
        expect(await fire('SessionStart', A, { source: 'compact', agent_id: 'ag1' })).toBeNull();
        expect(files.get(journalFile(A))).toBe(before);
    });

    it('asks for what a correction taught until it is written down', async () => {
        const config = { learning: { lessons: ['Docs/Lessons'] } };
        const say = (text: string) => fire('UserPromptSubmit', A, { prompt: text }, { config });
        const notice = () => say('<task-notification>x</task-notification>');
        expect(await say('the wing looks bad')).toMatch(/r1 reads as a correction.*Docs\/Lessons/);
        expect(await notice()).toBeNull(); // still at it
        await stop(A, 'fixed', [{ id: 'ag1', agent_type: 'producer' }]);
        expect(await notice()).toContain('not written down yet: r1 "the wing looks bad"');
        expect(await notice()).toBeNull(); // once between prompts
        expect(await say('open the catalogue')).toContain('not written down yet: r1');

        await expect(checkpoint(ROOT, { session: A, learned: ['r1'] })).rejects.toThrow(
            'does not say'
        );
        const learned = ['r1: taut membrane, Docs/Lessons/wing.md'];
        await expect(checkpoint(ROOT, { session: A, learned })).rejects.toThrow('no file');
        files.set(`${ROOT}/Docs/Lessons/wing.md`, '# Wing');
        await checkpoint(ROOT, { session: A, learned });
        await stop(A, 'done');
        expect((await say('and now?')) ?? '').not.toContain('written down');
        const lines: string[] = [];
        await sessionShowCommand('aaaa', { projectRoot: ROOT, log: (l) => void lines.push(l) });
        expect(lines.join('\n')).toContain('taut membrane, Docs/Lessons/wing.md');
    });

    it('counts prompts for what the words miss, and stays quiet when turned off', async () => {
        const ask = async (session: string, config: object) => {
            let last: string | null = null;
            for (let i = 1; i <= 8; i++) {
                last = await fire('UserPromptSubmit', session, { prompt: `step ${i}` }, { config });
                await stop(session, 'ok');
            }
            return last;
        };
        expect(await ask(A, {})).toContain('nothing written down for 8 prompt(s)');
        expect(await ask(B, { learning: { remind: false } })).toBeNull();
    });

    it('holds the end of a turn once while something learned is not written down', async () => {
        await prompt(A, 'the wing looks bad');
        const agent = [{ id: 'ag1', agent_type: 'producer' }];
        expect(await stop(A, 'agent on it', agent)).toBeNull();
        expect(await stop(A, 'Fixed: taut now.')).toMatch(/^HELD .*r1 "the wing looks bad".*once/);
        const again = { last_assistant_message: 'Not finished yet.', stop_hook_active: true };
        expect(await fire('Stop', A, again)).toBeNull();
        expect((await readSession(ROOT, A))!.lastTurn).toBe(
            'Fixed: taut now.\n\nNot finished yet.'
        );
        await prompt(A, 'open the catalogue');
        expect(await stop(A)).toBeNull(); // the same debt is not asked twice

        await prompt(A, 'the tail is wrong');
        expect(await stop(A)).toContain('HELD');
        await checkpoint(ROOT, { session: A, learned: ['nothing new, because both were typos'] });
        await prompt(A, 'the horn is wrong');
        await checkpoint(ROOT, { session: A, learned: ['r4: nada novo, era so escala'] });
        expect(await stop(A)).toBeNull();
        const off = { config: { learning: { remind: false } } };
        await prompt(B, 'the wing looks bad');
        expect(await fire('Stop', B, { last_assistant_message: 'x' }, off)).toBeNull();
    });

    it('holds a session that always has agents at work, once its debt is old', async () => {
        const agent = [{ id: 'ag1', agent_type: 'producer' }];
        await prompt(A, 'the wing looks bad');
        for (let i = 0; i < 6; i++) {
            expect(await stop(A, 'ok', agent)).toBeNull();
            await prompt(A, `next piece ${i}`);
        }
        expect(await stop(A, 'ok', agent)).toBeNull();
        await prompt(A, 'and the last piece');
        expect(await stop(A, 'ok', agent)).toMatch(/^HELD Learning: .*"the wing looks bad"/);
        expect(await stop(A, 'ok', agent)).toBeNull();
    });

    it('takes a compaction as work that taught something, named by what it finished', async () => {
        await prompt(A, 'motion blur');
        await checkpoint(ROOT, { session: A, add: ['depth of field'], done: ['r1: two layers'] });
        const text = await fire('SessionStart', A, { source: 'compact' });
        expect(text).toMatch(/nothing written down for 1 prompt.*1 compaction.*r1 "two layers"/);
        expect(await stop(A)).toContain('HELD');
        await fire('SessionEnd', A, { reason: 'other' });

        await checkpoint(ROOT, { session: A, done: ['r2'] });
        await fire('SessionEnd', A, { reason: 'other' });
        expect(await fire('SessionStart', B, { source: 'startup' })).toContain(
            'closed with something learned not written down'
        );
        const { session } = await resumeSession(ROOT, { session: B, from: A });
        expect(session.requests[0].text).toMatch(/session aaaaaaaa learned.*finished: two layers/);
        expect(session.requests[0].signal).toBe('asked');
        expect(isUnfinished((await readSession(ROOT, A))!, 'ended')).toBe(false);
    });

    it('takes a file that exists for an answer, not a promise', async () => {
        files.set(`${ROOT}/Races/Big Wolf/notes.md`, '#');
        files.set(`${ROOT}/.rulebook/learnings/2026-12-26T10-00-00-x.md`, '#');
        const say = (text: string) => checkpoint(ROOT, { session: A, add: ['x'], learned: [text] });
        for (const promise of ['agent legs writes the lesson', 'see Docs/none.md', 'in Races/']) {
            await expect(say(promise)).rejects.toThrow('no file that exists');
        }
        // The memory of one account is lost to the next one.
        const memory = '/home/me/.claude/projects/p--x/memory/price.md';
        files.set(memory, '#');
        await expect(say(`memory, ${memory}`)).rejects.toThrow('memory of one account');
        await say('fur by weight (Races/Big Wolf/notes.md:12).');
        await say('kept as 2026-12-26T10-00-00-x');
        expect((await readSession(ROOT, A))!.learned).toHaveLength(2);
    });

    it('hands what was not written down to the session that resumes', async () => {
        await prompt(A, 'the wing looks bad');
        await stop(A, 'fixed');
        await checkpoint(ROOT, { session: A, add: ['go on'] });
        const { session } = await resumeSession(ROOT, { session: B, from: A });
        expect(session.requests.map((r) => [r.text, r.signal])).toEqual([
            ['go on', undefined],
            ['Write down what was learned from: the wing looks bad', 'correction'],
        ]);
    });

    it("gives an agent the project's lessons for what it is sent to do, once", async () => {
        files.set(
            `${ROOT}/.rulebook/rulebook.json`,
            '{"learning":{"lessons":["Docs/Lessons"],"words":{"wing":["asa"]}}}'
        );
        files.set(
            `${ROOT}/Docs/Lessons/rig-fold.md`,
            '# A wing is taut skin\n\n**Check.** 5 cm.\n'
        );
        files.set(`${ROOT}/t/a/subagents/agent-ag1.meta.json`, '{"description":"firm asa"}');
        const start = () =>
            fire('SubagentStart', A, {
                agent_id: 'ag1',
                agent_type: 'producer',
                transcript_path: `${ROOT}/t/a.jsonl`,
            });
        const text = (await start())!;
        expect(text).toContain('A wing is taut skin → check: 5 cm.');
        expect(text).toContain('End your report with what you learned');
        expect(await start()).toBeNull();
        expect(await prompt(A, 'a asa ta dura')).toContain('A wing is taut skin');
    });

    it('work noted or taken over brings the lessons its own words name', async () => {
        files.set(
            `${ROOT}/.rulebook/rulebook.json`,
            '{"learning":{"lessons":["Docs/Lessons"],"words":{"concept":["concepts"]}}}'
        );
        files.set(
            `${ROOT}/Docs/Lessons/concept-hands.md`,
            '# Hands lie on the thigh\n\n**Check.** Thumb side in front.\n'
        );
        const lines: string[] = [];
        const deps = { projectRoot: ROOT, log: (l: string) => void lines.push(l) };
        await prompt(A, 'where is my cover?');
        await sessionCheckpointCommand(A, { add: ['r1: concepts v1 refused'] }, deps);
        expect(lines.join('\n')).toContain('Hands lie on the thigh → check: Thumb side in front.');
        lines.length = 0;
        await sessionCheckpointCommand(A, { add: ['r1: concepts v2 ready'] }, deps);
        expect(lines.join('\n')).not.toContain('Hands lie');
        await sessionResumeCommand(A, { session: B }, deps);
        expect(lines.join('\n')).toContain('Hands lie on the thigh');
        expect((await readSession(ROOT, B))!.briefed).toEqual(['concept']);
    });

    it('a prompt that names a technique brings its checks, once until compaction', async () => {
        files.set(
            `${ROOT}/.rulebook/learnings/x.metadata.json`,
            JSON.stringify({
                id: 'x',
                title: 'Lockfile left behind',
                content: 'c',
                check: 'npm ci passes',
                technique: 'release',
                source: 'manual',
                tags: [],
                createdAt: '2026-01-01T00:00:00.000Z',
            })
        );
        expect(await fire('SessionStart', A, { source: 'startup' })).toContain('release (1)');
        expect(await prompt(A, 'what time is it?')).toBeNull();
        expect(await prompt(A, 'Prepare the Releases, please')).toContain('check: npm ci passes');
        expect(await prompt(A, 'the release again')).not.toContain('npm ci');
        await fire('SessionStart', A, { source: 'compact' });
        expect(await prompt(A, 'finish the release')).toContain('npm ci passes');
    });

    it('show puts the latest checkpoint above requests that keep their first wording', async () => {
        await checkpoint(ROOT, { session: A, add: ['editor; missing: tests'], note: 'started' });
        await checkpoint(ROOT, { session: A, note: 'tests pass, docs missing' });
        const lines: string[] = [];
        await sessionShowCommand(A, { projectRoot: ROOT, log: (l) => void lines.push(l) });
        const text = lines.join('\n');
        expect(text.indexOf('tests pass, docs missing')).toBeLessThan(
            text.indexOf('missing: tests')
        );
        expect(text.indexOf('Earlier checkpoints')).toBeLessThan(text.indexOf('started'));
        expect(text.match(/tests pass, docs missing/g)).toHaveLength(1);
    });

    it('keeps what the agent writes whole, and show prints it whole', async () => {
        const long = `${'word '.repeat(1200)}END`;
        const input = JSON.stringify({ add: [long], keep: ['"quoted" ação'] });
        const lines: string[] = [];
        const deps = {
            projectRoot: ROOT,
            log: (l: string) => void lines.push(l),
            stdin: async () => input,
        };
        expect(await sessionCheckpointCommand(A, { json: true }, deps)).toBe(0);
        // What was just recorded is confirmed, with the id that closes it.
        expect(lines.join('\n')).toContain('k1  "quoted" ação');
        lines.length = 0;
        expect(await sessionShowCommand(A, deps)).toBe(0);
        expect(lines.join('\n')).toContain('word END');
        expect(lines.join('\n')).toContain('k1  "quoted" ação');
    });

    it('refuses an unknown request, an empty call and a label with no usable character', async () => {
        await prompt(A, 'x');
        await expect(checkpoint(ROOT, { session: A, done: ['r9'] })).rejects.toThrow(/open: r1/);
        await expect(checkpoint(ROOT, { session: 'typo', done: ['r1'] })).rejects.toThrow(
            /unknown/
        );
        expect(files.has(journalFile('typo'))).toBe(false);
        await expect(checkpoint(ROOT, { session: A })).rejects.toThrow(/requires/);
        await expect(checkpoint(ROOT, { session: '../..', add: ['x'] })).rejects.toThrow(/empty/);
    });
});

describe('the way the operator works', () => {
    it('gives an open session the file again once it changed', async () => {
        const file = `${ROOT}/home/.claude/operator.md`;
        const t0 = Date.now();
        vi.useFakeTimers({ now: t0, toFake: ['Date'] });
        files.set(file, '- commit on main');
        changed.set(file, t0 - 1000);
        await fire('SessionStart', A, { source: 'startup' });
        vi.setSystemTime(t0 + 60_000);
        expect(await prompt(A, 'paint the horse')).toBeNull();
        files.set(file, '- show what is finished');
        changed.set(file, t0 + 70_000);
        vi.setSystemTime(t0 + 80_000);
        const text = await prompt(A, 'and the saddle');
        expect(text).toMatch(/^Changed since this session read it\. .*\n- show what is finished/);
        vi.setSystemTime(t0 + 90_000);
        expect(await prompt(A, 'and the mane')).not.toContain('Changed since');
        vi.useRealTimers();
    });

    const home = `${ROOT}/home`;

    it('is one file for every project, given at the start of each session', async () => {
        expect(await fire('SessionStart', A, { source: 'startup' })).not.toContain(
            'operator works'
        );
        const lines: string[] = [];
        const deps = { home, log: (l: string) => void lines.push(l) };
        expect(await operatorCommand(undefined, deps)).toBe(0);
        expect(lines.join(' ')).toContain('No rule yet');
        expect(await operatorCommand('commit on main', deps)).toBe(0);
        expect(await operatorCommand('- commit  on main', deps)).toBe(0);
        expect(lines.at(-1)).toContain('Already in');
        expect(await operatorCommand('answer in Portuguese', deps)).toBe(0);
        expect(await operatorCommand('  ', deps)).toBe(1);

        const text = await fire('SessionStart', B, { source: 'compact' });
        expect(text).toMatch(/in every project .*operator\.md/);
        expect(text).toContain('\n- commit on main\n- answer in Portuguese');
        expect(text).not.toContain('# How I work');
    });

    it('cuts a file that is too long, and says where the whole is', async () => {
        files.set(`${home}/.claude/operator.md`, `<!-- mine -->\n- ${'word '.repeat(1000)}`);
        const rules = (await readOperator(home))!;
        expect(rules.length).toBeLessThan(3200);
        expect(rules).toMatch(/^- word .*…\n\(cut: the whole is in /s);
    });

    it('a question and a stop are closed by the answer, also with agents at work', async () => {
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'producer' });
        for (const p of ['port the parser', 'kd o relatorio ?', 'pq ta escuro ?', 'para'])
            await prompt(A, p);
        const running = [{ id: 'ag1', type: 'subagent', status: 'running' }];
        await fire('Stop', A, { last_assistant_message: 'here', background_tasks: running });
        const open = openRequests((await readSession(ROOT, A))!).map((r) => r.text);
        expect(open).toEqual(['port the parser', 'pq ta escuro ?']);
    });

    it('a checkpoint asks to clear a pile of open requests, others each time', async () => {
        const add = Array.from({ length: 20 }, (_, i) => `step number ${i + 1}`);
        const first = checkpointHint(await checkpoint(ROOT, { session: A, add }), {});
        expect(first).toContain('20 requests are open');
        expect(first).toContain('r8 "step number 8"');
        expect(first).not.toContain('r9 ');
        const next = await checkpoint(ROOT, { session: A, note: 'going on' });
        expect(checkpointHint(next, {})).toContain('r9 "step number 9"');
        const done = ['r1', 'r2', 'r3', 'r4', 'r5'];
        const less = await checkpoint(ROOT, {
            session: A,
            done,
            learned: ['nothing new, because x'],
        });
        expect(checkpointHint(less, {})).toBeNull();
    });

    it('does not push work that was just taken over before the operator says go', async () => {
        await checkpoint(ROOT, { session: A, add: ['port the parser'] });
        await resumeSession(ROOT, { session: B, from: A });
        await prompt(B, 'tell me what is on the list');
        expect(await stop(B, 'the parser')).toBeNull();
        await prompt(B, 'go on');
        expect(await stop(B, 'done for now')).toContain('port the parser');
    });

    it('tells a session what another window put into its journal, once, also between prompts', async () => {
        await prompt(A, 'make the cover');
        await checkpoint(ROOT, {
            session: A,
            add: ['the title goes to the footer'],
            outside: true,
        });
        const notice = () =>
            fire('UserPromptSubmit', A, {
                prompt: '<task-notification>\n<task-id>x</task-id>\n</task-notification>',
            });
        expect(await notice()).toContain('r2 "the title goes to the footer"');
        expect(await notice()).toBeNull();
        await checkpoint(ROOT, { session: A, add: ['a smaller title'], outside: true });
        const start = await fire('SessionStart', A, { source: 'compact' });
        expect(start).toContain('New from another window');
        expect(await notice()).toBeNull();
    });

    it('keeps the list of what is still to do beside the journal, newest first', async () => {
        const todo = (id: string) =>
            JSON.parse(files.get(`${ROOT}/.rulebook/sessions/${id}.todo.json`)!).open;
        await prompt(A, 'make the cover');
        await checkpoint(ROOT, { session: A, add: ['order paper', 'r1: first draft'] });
        expect(todo(A)).toMatchObject([
            { id: 'r2', text: 'order paper', typed: false },
            { id: 'r1', text: 'make the cover', typed: true, now: 'first draft' },
        ]);
        await resumeSession(ROOT, { session: B, from: A });
        expect(todo(B)).toMatchObject([{ typed: false }, { text: 'make the cover', typed: true }]);
        await checkpoint(ROOT, { session: B, show: ['r2: The cover', 'painter: first layer'] });
        expect(todo(B)).toMatchObject([{ id: 'r2', title: 'The cover' }, { id: 'r1' }]);
        await expect(checkpoint(ROOT, { session: B, show: ['no id'] })).rejects.toThrow(/show/);
        await checkpoint(ROOT, { session: B, done: ['r1', 'r2'] });
        expect(todo(B)).toEqual([]);
        const whole = JSON.parse(files.get(`${ROOT}/.rulebook/sessions/${B}.todo.json`)!);
        expect(whole).toMatchObject({ closed: 2, agents: { painter: 'first layer' } });
        expect(whole.done.map((d: { text: string }) => d.text)).toContain('The cover');
    });

    it('leaves a session alone that a script started: its last message is the result', async () => {
        const transcript_path = `${ROOT}/t/p.jsonl`;
        await fire('UserPromptSubmit', A, { prompt: 'the wing looks bad', transcript_path });
        await checkpoint(ROOT, { session: A, add: ['port the parser'] });
        files.set(transcript_path, '{"type":"user","turnOrigin":"sdk"}\n');
        const end = { transcript_path, last_assistant_message: 'verdict', background_tasks: [] };
        expect(await fire('Stop', A, end)).toBeNull();
        expect(learningDue((await readSession(ROOT, A))!)).toBe(false);
        files.set(transcript_path, '{"type":"user","turnOrigin":"human"}\n');
        await fire('UserPromptSubmit', B, { prompt: 'the wing looks bad', transcript_path });
        expect(await stop(B, 'ok')).toContain('the wing looks bad');
    });

    it('does not hold a session that was paused on purpose', async () => {
        await checkpoint(ROOT, { session: A, add: ['port the parser'] });
        expect(await stop(A, 'Sessão pausada para a troca de conta.')).toBeNull();
        await prompt(A, 'vamos trocar de conta, faz o handoff e para tudo');
        expect(await stop(A, 'tudo parado')).toBeNull();
        await prompt(A, 'the wing looks bad');
        await prompt(A, 'para');
        expect(await stop(A, 'Parei tudo.')).toBeNull();
        await prompt(A, 'para o que voce esta fazendo');
        expect(await stop(A, 'ok')).toBeNull();
        await prompt(A, 'para de criar pasta');
        expect(await stop(A, 'ok')).toContain('port the parser');
    });

    it('does not hold for the part of another session, nor show it as a question', async () => {
        await prompt(A, 'open the editor');
        await checkpoint(ROOT, {
            session: A,
            add: ['look at the light again'],
            done: ['r1'],
            wait: ['r2: session render: builds the engine'],
        });
        expect(await stop(A, 'The render session builds it.')).toBeNull();
        const todo = () =>
            JSON.parse(files.get(`${ROOT}/.rulebook/sessions/${A}.todo.json`)!).open.at(-1);
        expect(todo()).toMatchObject({ now: 'session render: builds the engine' });
        expect(todo()).not.toHaveProperty('waiting');
        expect(await prompt(A, 'and now ?')).toMatch(
            /r2 "look at the light again" \(waits for session render: builds the engine\)\. When/
        );
        // Its news ends the wait: from here on it is work of this session.
        await checkpoint(ROOT, { session: A, add: ['r2: the engine is there'] });
        expect(await stop(A)).toMatch(/nobody: .*r2 "the engine is there"/);
    });

    it('gives the words of the operator back when an agent returns, and names what nobody is on', async () => {
        const transcript_path = `${ROOT}/t/a.jsonl`;
        const send = async (id: string, card: object) => {
            files.set(`${ROOT}/t/a/subagents/agent-${id}.meta.json`, JSON.stringify(card));
            await fire('SubagentStart', A, { agent_id: id, agent_type: 'producer' });
        };
        const at = (id: string) => ({ id, agent_type: 'producer' });
        await fire('SessionStart', A, { source: 'startup', transcript_path });
        const asked = 'move the messages to a bar in the footer, and list what is still to do';
        await prompt(A, asked);
        await checkpoint(ROOT, {
            session: A,
            add: ['paint the saddle', 'comb the mane'],
        });
        await send('ag1', { name: 'layout', description: 'r1: new layout' });
        await send('ag2', { name: 'horse-mane', description: 'the mane' });
        await checkpoint(ROOT, { session: A, add: ['r3: horse-mane combs it'] });
        // Later news does not name the agent again.
        await checkpoint(ROOT, { session: A, add: ['r3: four points sent back'] });
        // Just asked for: it may still get its agent.
        expect(await stop(A, 'both at work', [at('ag1'), at('ag2')])).toBeNull();

        vi.useFakeTimers({ now: Date.now() + 10 * 60_000, toFake: ['Date'] });
        expect(await prompt(A, 'open the catalogue')).toContain('Nobody is on r2.');
        const held = (await stop(A, 'opened', [at('ag1'), at('ag2')]))!;
        expect(held).toMatch(/nobody is on: r2 "paint the saddle"\. For/);
        expect(await stop(A, 'it comes next', [at('ag1'), at('ag2')])).toBeNull(); // asked once
        await checkpoint(ROOT, { session: A, add: ['r2: after the mane'] });
        expect(await prompt(A, 'and now')).not.toContain('Nobody is on');

        await fire('SubagentStop', A, { agent_id: 'ag1', last_assistant_message: 'All done.' });
        const note = '<task-notification><task-id>ag1</task-id></task-notification>';
        expect(await prompt(A, note)).toMatch(
            /Came back: producer "layout".*sent for r1 "move the/
        );
        const back = (await stop(A, 'The layout is ready.', [at('ag2')]))!;
        expect(back).toContain(`sent for r1 "${asked}"`);
        expect(back).toContain('look at it yourself');

        // Something was said about it after the agent came back: it was looked at.
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'producer' });
        await fire('SubagentStop', A, { agent_id: 'ag1', last_assistant_message: 'Footer too.' });
        vi.useFakeTimers({ now: Date.now() + 1000, toFake: ['Date'] });
        await checkpoint(ROOT, { session: A, add: ['r1: bar seen, the list is missing'] });
        // Seen, but what is missing has nobody.
        const missing = (await stop(A, 'The list is missing.', [at('ag2')]))!;
        expect(missing).toMatch(/nobody is on: r1 "bar seen, the list is missing"/);
        expect(missing).not.toContain('Came back');
        vi.useRealTimers();
    });

    it('does not take an agent that waits for its own job for one that delivered', async () => {
        const transcript_path = `${ROOT}/t/a.jsonl`;
        files.set(`${ROOT}/t/a/subagents/agent-ag1.meta.json`, '{"description":"r1: paint it"}');
        await fire('SessionStart', A, { source: 'startup', transcript_path });
        await checkpoint(ROOT, { session: A, add: ['paint the saddle'] });
        const say = async (last_assistant_message: string) => {
            await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'producer' });
            await fire('SubagentStop', A, { agent_id: 'ag1', last_assistant_message });
            return stop(A, 'ok', [{ id: 'sh1' }]);
        };
        for (const words of [
            "The bake is running. I'll go on when it ends.",
            'The strip is fourth in line. All else is ready.',
            'Eight of ten places match, the back is too dark. Now the pictures.',
            'When the sheets arrive I look at them and report.',
        ]) {
            expect(await say(words), words).toBeNull();
        }
        expect(await say('The saddle is painted: leather, iron, red cloth.')).toMatch(/Came back/);
    });

    it('says when an agent is so full that a new one is cheaper', async () => {
        const transcript_path = `${ROOT}/t/a.jsonl`;
        const usage = (n: number) =>
            `{"message":{"usage":{"input_tokens":2,"cache_creation_input_tokens":4000,"cache_read_input_tokens":${n}}}}\n`;
        const back = '<task-notification><task-id>ag1</task-id></task-notification>';
        await fire('SessionStart', A, { source: 'startup', transcript_path });
        await fire('SubagentStart', A, { agent_id: 'ag1', agent_type: 'producer' });
        const file = `${ROOT}/t/a/subagents/agent-ag1.jsonl`;
        files.set(file, usage(300_000) + usage(60_000));
        expect(await prompt(A, back)).toBeNull();
        files.set(file, usage(60_000) + usage(300_000));
        expect(await prompt(A, back)).toMatch(/producer \(304k tokens\).*new agent/);
    });

    it('takes the main session for the one who has a request, while its command runs', async () => {
        const at = (id: string) => ({ id, agent_type: 'producer' });
        await checkpoint(ROOT, { session: B, add: ['a loading screen'] });
        await fire('SubagentStart', B, { agent_id: 'ag9', agent_type: 'producer' });
        await checkpoint(ROOT, { session: B, add: ['r1: coordinator itself, tests run'] });
        vi.useFakeTimers({ now: Date.now() + 10 * 60_000, toFake: ['Date'] });
        expect(await stop(B, 'tests run', [at('ag9'), { id: 'sh1' }])).toBeNull();
        expect(await stop(B, 'ok', [at('ag9')])).toContain('nobody is on: r1');
        vi.useRealTimers();
    });

    it('names every request it counts as asked for', async () => {
        const add = Array.from({ length: 14 }, (_, i) => `part ${i + 1}`);
        await checkpoint(ROOT, { session: A, add });
        const held = (await stop(A, 'ok'))!;
        for (const text of add.slice(0, 12)) expect(held).toContain(`"${text}"`);
        expect(await stop(A, 'ok')).toMatch(/nobody: r13 "part 13"; r14 "part 14"\./);
        expect(await stop(A, 'ok')).toBeNull();
    });

    it('holds a turn once for each open request that waits for nobody', async () => {
        await prompt(A, 'port the parser');
        await checkpoint(ROOT, {
            session: A,
            add: ['write the guide', 'publish'],
            wait: ['r3: publish now?'],
        });
        const busy = await stop(A, 'building', [{ id: 'sh1' }]);
        expect(busy).toMatch(/^HELD The operator overlooks .*r3 "publish"/);
        expect(busy).not.toContain('guide');
        const held = (await stop(A, 'parser done'))!;
        expect(held).toMatch(/^HELD Still open and waiting for nobody: .*"write the guide"/);
        expect(held).not.toContain('publish');
        expect(await stop(A)).toBeNull();
        await checkpoint(ROOT, { session: A, add: ['port the tests'] });
        expect(await stop(A)).toMatch(/nobody: r4 "port the tests"\./);

        await checkpoint(ROOT, { session: B, add: ['x'] });
        const off = { config: { sessions: { keepGoing: false } } };
        expect(await fire('Stop', B, { background_tasks: [] }, off)).toBeNull();
        expect(await fire('Stop', B, {})).toBeNull(); // what runs is not known
    });
});

describe('the question box', () => {
    const box = (answers: object, extra: object = {}) =>
        fire('PostToolUse', A, {
            tool_name: 'AskUserQuestion',
            tool_input: { questions: [] },
            tool_response: { answers },
            ...extra,
        });

    it('holds a turn once for a question that stands only in the text', async () => {
        await prompt(A, 'tidy the shelf');
        const asks = 'The shelf is tidy.\n\n**Shall I throw the old labels away?**';
        const held = await stop(A, asks);
        expect(held).toMatch(/^HELD The operator overlooks .*throw the old labels away/);
        expect(held).toContain('AskUserQuestion');
        expect(await stop(A, asks)).toBeNull();
        expect(await stop(A, 'Why did it fall? The screw was loose.')).toBeNull();
        expect(await stop(A, 'Another one.\n\nBlue or green?')).toContain('Blue or green?');

        const off = { config: { sessions: { questionBox: false } } };
        const turn = { last_assistant_message: 'Red or grey?', background_tasks: [] };
        expect(await fire('Stop', A, turn, off)).toBeNull();
    });

    it('keeps the answer as the word of the operator, also after a compaction', async () => {
        await prompt(A, 'tidy the shelf');
        await checkpoint(ROOT, { session: A, wait: ['r1: old labels away?'] });
        expect(await prompt(A, 'hi')).toContain('ask it in the question box');
        const text = await box({ 'Old labels away?': 'Yes, but keep the red one' });
        expect(text).toContain('r1 "tidy the shelf"');
        expect(await stop(A)).toBeNull();
        expect(await prompt(A, 'so?')).toContain('remind them in one line');
        const start = await fire('SessionStart', A, { source: 'compact' });
        expect(start).toContain('"Old labels away?" → "Yes, but keep the red one"');

        await checkpoint(ROOT, { session: A, wait: ['r1: and the red one?'] });
        expect(await stop(A)).toContain('and the red one?');
    });

    it('hears nothing else: other tools, agents, an empty box', async () => {
        expect(await box({ 'a?': 'b' }, { tool_name: 'Bash' })).toBeNull();
        expect(await box({ 'a?': 'b' }, { agent_id: 'ag1' })).toBeNull();
        expect(await box({})).toBeNull();
        expect(files.has(journalFile(A))).toBe(false);
    });
});

describe('when it stays out of the way', () => {
    it('keeps no record of a session that only ended, and lists no empty one', async () => {
        await fire('SessionEnd', A, { reason: 'other' });
        expect(files.has(journalFile(A))).toBe(false);
        await fire('SessionStart', A, { source: 'startup' });
        const lines: string[] = [];
        await sessionListCommand({}, { projectRoot: ROOT, log: (l) => void lines.push(l) });
        expect(lines).toEqual(['No session in the last 14 days.']);
    });

    it('writes nothing when turned off, without .rulebook/, or for a subagent prompt', async () => {
        const off = { config: { sessions: { journal: false } } };
        await fire('UserPromptSubmit', A, { prompt: 'x' }, off);
        await fire('UserPromptSubmit', A, { prompt: 'x', agent_id: 'ag1' });
        expect(files.has(journalFile(A))).toBe(false);
        files.clear();
        await prompt(A, 'x');
        expect(files.size).toBe(0);
    });

    it('hears one tool only, the question box, and decides nothing when nothing is due', async () => {
        const perTool = SESSION_HOOK_EVENTS.filter((e) => e.includes('ToolUse'));
        expect(perTool.map((e) => SESSION_HOOK_MATCHERS[e])).toEqual(['AskUserQuestion']);
        for (const event of SESSION_HOOK_EVENTS) {
            const out = await sessionHook(
                { hook_event_name: event, session_id: A, prompt: 'x', agent_id: '' },
                { projectRoot: ROOT, config: null, home: `${ROOT}/home` }
            );
            expect(Object.keys(out ?? {}).filter((k) => k !== 'hookSpecificOutput')).toEqual([]);
        }
    });
});

describe('rulebook_session and rulebook session', () => {
    type Handler = (args: object) => Promise<{ content: Array<{ text: string }> }>;
    async function tool(args: object) {
        const handlers = new Map<string, Handler>();
        registerV7Tools(
            { registerTool: (n: string, _c: unknown, h: Handler) => handlers.set(n, h) } as never,
            {
                projectRoot: ROOT,
                workspaceManager: null,
                projectIdSchema: z.string().optional(),
                getTaskMgr: async () => ({ listTasks: async () => [] }),
            } as unknown as ToolContext
        );
        return JSON.parse((await handlers.get('rulebook_session')!(args)).content[0].text);
    }

    it('start lists unfinished work, checkpoint and resume move it along', async () => {
        await fire('SessionStart', A, { source: 'startup' }, { pid: DEAD_PID });
        await prompt(A, 'port the parser');
        const start = await tool({ action: 'start' });
        expect(start.unfinishedSessions).toEqual([
            expect.objectContaining({ id: A, state: 'interrupted', open: 'r1 "port the parser"' }),
        ]);
        const resumed = await tool({ action: 'resume', session: B, from: 'aaaaaaaa' });
        expect(resumed).toMatchObject({ success: true, open: [{ id: 'r1' }] });
        const closed = await tool({ action: 'checkpoint', session: B, done: ['r1: ported'] });
        expect(closed).toMatchObject({ success: true, session: B, open: [] });
        expect((await tool({ action: 'start' })).unfinishedSessions).toBeUndefined();
    });

    it('says what is missing', async () => {
        expect((await tool({ action: 'checkpoint' })).error).toContain('requires session');
        expect((await tool({ action: 'resume', session: B })).error).toContain('requires from');
    });

    it('the CLI lists and shows a session', async () => {
        await prompt(A, 'port the parser');
        const lines: string[] = [];
        const deps = { projectRoot: ROOT, log: (l: string) => void lines.push(l) };
        expect(await sessionListCommand({}, deps)).toBe(0);
        expect(await sessionShowCommand('aaaa', deps)).toBe(0);
        expect(lines.join('\n')).toContain('1 request(s), 1 open');
        expect(lines.join('\n')).toMatch(/\[ \] r1 .*\d:\d\d.* port the parser/);
        expect(await sessionShowCommand('nope', deps)).toBe(1);
    });

    it('the CLI records progress and takes a session over', async () => {
        await prompt(A, 'port the parser');
        const lines: string[] = [];
        const deps = { projectRoot: ROOT, log: (l: string) => void lines.push(l) };
        expect(await sessionCheckpointCommand('aaaa', { add: ['docs'] }, deps)).toBe(0);
        expect(await sessionResumeCommand('aaaa', { session: B }, deps)).toBe(0);
        expect(await openTexts(B)).toEqual(['port the parser', 'docs']);
        expect(await sessionCheckpointCommand(B, { done: ['r1: ported'] }, deps)).toBe(0);
        expect(await openTexts(B)).toEqual(['docs']);
        expect(await sessionResumeCommand('aaaa', { session: B }, deps)).toBe(1);
        expect(await sessionCheckpointCommand(B, {}, deps)).toBe(1);
    });
});
