#!/usr/bin/env node
// Watches the session journals of every project under the given folders: what the operator
// said and what the learning loop did. One line per event that matters, a digest at the end.
// Usage: node scripts/observe-sessions.mjs --since 2026-12-26T16:32 --minutes 29 F:/ G:/UzmiGames
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const at = args.indexOf(`--${name}`);
    return at < 0 ? fallback : args.splice(at, 2)[1];
};
const started = new Date().toISOString();
const since = option('since', started);
const minutes = Number(option('minutes', '29'));
const own = path.resolve('.rulebook/sessions').toLowerCase();

const findJournals = () =>
    args
        .flatMap((parent) => {
            try {
                return fs
                    .readdirSync(parent)
                    .map((n) => path.join(parent, n, '.rulebook/sessions'));
            } catch {
                return [];
            }
        })
        .filter((d) => path.resolve(d).toLowerCase() !== own && fs.existsSync(d));

const total = {};
const count = (name) => (total[name] = (total[name] ?? 0) + 1);
const cut = (text, n = 240) =>
    String(text ?? '')
        .replace(/\s+/g, ' ')
        .slice(0, n);
const read = new Map();
const held = new Set();
const said = [];

function take(event, file, who, say) {
    switch (event.e) {
        case 'request':
            if (event.auto) {
                count('owner');
                if (event.signal) count(`signal:${event.signal}`);
                if (event.t >= started)
                    said.push(`${who} ${event.signal ?? '-'} | ${cut(event.text)}`);
                if (event.signal === 'asked') say(`OWNER HAD TO ASK ${who} ${cut(event.text)}`);
            } else if (!event.from) {
                count(/^(state )?r\d+/.test(event.text) ? 'add:duplicate' : 'add');
            }
            return;
        case 'start':
            if (event.source === 'compact') count('compact');
            return;
        case 'gate':
            if (event.learning) held.add(file);
            count(event.learning ? 'held:learning' : 'held:open');
            say(`HELD ${who} ${event.learning ? 'learning ' : ''}${(event.open ?? []).join(',')}`);
            return;
        case 'learned':
            count('learned');
            say(`${held.delete(file) ? 'HOLD ANSWERED' : 'LEARNED'} ${who} ${cut(event.text)}`);
            return;
        case 'turn':
            if (event.held) say(`AFTER HOLD ${who} ${cut(event.text)}`);
            return;
        case 'moved':
        case 'end':
            count(event.e);
            say(`${event.e.toUpperCase()} ${who} ${cut(event.reason ?? event.to)}`);
            return;
        default:
            count(event.e);
    }
}

function scan(first) {
    for (const dir of findJournals()) {
        const project = path.basename(path.resolve(dir, '../..'));
        for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl'))) {
            const file = path.join(dir, name);
            const text = fs.readFileSync(file, 'utf8');
            const end = text.lastIndexOf('\n') + 1;
            const lines = text.slice(read.get(file) ?? 0, end).split('\n');
            read.set(file, end);
            // Claude Code opens and closes sessions of its own that never get a prompt.
            // A script (`claude -p`) is not the operator.
            if (!text.includes('"e":"request"') || text.includes('"e":"program"')) continue;
            for (const line of lines) {
                let event;
                try {
                    event = JSON.parse(line);
                } catch {
                    continue;
                }
                if (!(event.t >= since)) continue;
                const who = `${project} ${name.slice(0, 4)} ${event.t.slice(11, 16)}`;
                take(event, file, who, first ? () => {} : console.log);
            }
        }
    }
}

const digest = (name) => console.log(`${name} ${JSON.stringify(total)}`);
scan(true);
digest('SO FAR');
setInterval(() => scan(false), 5000);
setTimeout(() => {
    digest('TOTAL');
    console.log([`OWNER SAID (${said.length})`, ...said].join('\n'));
    process.exit(0);
}, minutes * 60_000);
