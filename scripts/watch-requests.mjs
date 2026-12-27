// What the operator asked of the live sessions of a project and nobody answered yet.
// Usage: node scripts/watch-requests.mjs <project> [--minutes 29] [--late 10] [--path editor] [session …]
// One line per event: a request read, answered, or older than --late minutes with nothing said
// about it and no agent on it; a question box open for five minutes (the journal hears of a
// box only once it is answered, so this reads the transcript); with --path, also each commit that touches it. Run a build first.
import { execFileSync } from 'node:child_process';
import {
    closeSync,
    existsSync,
    fstatSync,
    openSync,
    readdirSync,
    readSync,
    statSync,
} from 'node:fs';
import path from 'node:path';
import { agentWork, openRequests, readSession } from '../dist/core/sessions/journal.js';

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const at = args.indexOf(name);
    return at < 0 ? fallback : args.splice(at, 2)[1];
};
const minutes = Number(option('--minutes', 29));
const late = Number(option('--late', 10)) * 60_000;
const watched = option('--path', null);
const [root, ...only] = args;
if (!root) {
    console.error(
        'usage: watch-requests.mjs <project> [--minutes n] [--late n] [--path p] [session …]'
    );
    process.exit(2);
}

const folder = path.join(root, '.rulebook', 'sessions');
const RECENT_MS = 6 * 3_600_000;
const seen = new Map();
let lastCommit = null;
let isFirst = true;

const say = (key, line) => {
    if (seen.has(key)) return;
    seen.set(key, true);
    if (!isFirst) console.log(line);
};
const cut = (text) => text.replace(/\s+/g, ' ').slice(0, 140);

const TAIL_BYTES = 2_000_000;
const BOX_MS = 5 * 60_000;

/** The question box nobody answered yet: a call without its result, at the end of the transcript. */
function openBox(transcript) {
    const file = openSync(transcript, 'r');
    try {
        const size = fstatSync(file).size;
        const buffer = Buffer.alloc(Math.min(size, TAIL_BYTES));
        readSync(file, buffer, 0, buffer.length, size - buffer.length);
        let box = null;
        for (const line of buffer.toString('utf8').split('\n')) {
            if (!line.includes('AskUserQuestion') && !(box && line.includes(box.id))) continue;
            let entry;
            try {
                entry = JSON.parse(line);
            } catch {
                continue; // the first line is cut
            }
            const content = entry.message?.content;
            for (const part of Array.isArray(content) ? content : []) {
                if (part.type === 'tool_use' && part.name === 'AskUserQuestion')
                    box = { id: part.id, at: entry.timestamp, questions: part.input.questions };
                if (part.type === 'tool_result' && part.tool_use_id === box?.id) box = null;
            }
        }
        return box;
    } finally {
        closeSync(file);
    }
}

function boxes(id, view) {
    const box = view.transcript && existsSync(view.transcript) ? openBox(view.transcript) : null;
    const age = box ? Date.now() - Date.parse(box.at) : 0;
    if (age < BOX_MS || seen.has(box.id)) return;
    seen.set(box.id, true);
    const asked = box.questions.map((q) => cut(q.question)).join(' | ');
    console.log(`BOX ${id.slice(0, 4)} open for ${Math.round(age / 60_000)} min: ${asked}`);
}

async function look(id) {
    const view = await readSession(root, id);
    if (!view || view.program || view.ended) return;
    boxes(id, view);
    const name = id.slice(0, 4);
    const { alone } = await agentWork(view);
    const running = view.agents.some((a) => a.status === 'running');
    const free = running ? alone : openRequests(view).filter((r) => !r.waiting);
    for (const r of view.requests) {
        const key = `${id}/${r.id}`;
        if (r.typed) say(`${key}/new`, `NEW ${name} ${r.id} ${cut(r.text)}`);
        if (!r.typed && !r.unseen) say(`${key}/read`, `READ ${name} ${r.id} ${cut(r.text)}`);
        if (r.newsAt)
            say(`${key}/${r.newsAt}`, `NEWS ${name} ${r.id} ${cut(r.waiting ?? r.now ?? '')}`);
        if (!r.open) say(`${key}/done`, `DONE ${name} ${r.id} ${cut(r.outcome ?? r.text)}`);
        const quiet = Date.now() - Date.parse(r.newsAt ?? r.at);
        if (r.typed && !r.now && quiet >= late && free.includes(r)) {
            say(
                `${key}/late`,
                `LATE ${name} ${r.id} ${Math.round(quiet / 60_000)} min: ${cut(r.text)}`
            );
        }
    }
}

function commits() {
    if (!watched) return;
    const range = lastCommit ? [`${lastCommit}..HEAD`] : ['-1'];
    const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' }).trim();
    const log = git('log', ...range, '--format=%h %s', '--', watched);
    if (lastCommit && log)
        for (const line of log.split('\n').reverse()) console.log(`COMMIT ${line}`);
    lastCommit = git('rev-parse', 'HEAD');
}

const end = Date.now() + minutes * 60_000;
while (Date.now() < end) {
    try {
        const ids = readdirSync(folder)
            .filter(
                (f) => f.endsWith('.jsonl') && (!only.length || only.some((o) => f.startsWith(o)))
            )
            .filter((f) => statSync(path.join(folder, f)).mtimeMs > Date.now() - RECENT_MS)
            .map((f) => f.replace(/\.jsonl$/, ''));
        for (const id of ids) await look(id);
        commits();
        isFirst = false;
    } catch (error) {
        console.log(`ERROR ${error instanceof Error ? cut(error.message) : error}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 15_000));
}
