import { existsSync, promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { redactSecrets } from '../typesafe/client.js';

/**
 * How the operator works, in every project (v8, docs/guides/operator.md). Notes about
 * it used to stay in the project, or the account, where they were made: the same rule
 * was taught again in up to six of them. One file in the home folder, read at the
 * start of each session whatever the project and the account; the operator owns it.
 */
const MAX_CHARS = 3000;

export const operatorPath = (home: string = os.homedir()): string =>
    path.join(home, '.claude', 'operator.md');

/** The rules, without headings and comments; null when there are none. */
export async function readOperator(home?: string): Promise<string | null> {
    const file = operatorPath(home);
    if (!existsSync(file)) return null;
    const text = (await fs.readFile(file, 'utf-8'))
        .replace(/<!--[\s\S]*?-->/g, '')
        .split(/\r?\n/)
        .filter((line) => line.trim() && !line.startsWith('#'))
        .join('\n');
    if (!text) return null;
    return text.length > MAX_CHARS
        ? `${text.slice(0, MAX_CHARS)}…\n(cut: the whole is in ${file})`
        : text;
}

/** Changed after `at`: an open session does not know the rule that was added today. */
export async function operatorChanged(at: string, home?: string): Promise<boolean> {
    try {
        return (await fs.stat(operatorPath(home))).mtimeMs > Date.parse(at);
    } catch {
        return false;
    }
}

export async function operatorContext(home?: string): Promise<string | null> {
    const rules = await readOperator(home);
    return (
        rules &&
        `How the operator works, in every project (${operatorPath(home)}). A rule of this project wins where they differ:\n${rules}`
    );
}

/** Adds one rule. False when it is already there. */
export async function addOperatorRule(rule: string, home?: string): Promise<boolean> {
    const line = `- ${redactSecrets(rule).replace(/\s+/g, ' ').trim().replace(/^- /, '')}`;
    if (line === '- ') throw new Error('the rule is empty');
    const file = operatorPath(home);
    const before = existsSync(file) ? await fs.readFile(file, 'utf-8') : '# How I work\n\n';
    if (before.split(/\r?\n/).includes(line)) return false;
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(
        file,
        `${before.replace(/\s*$/, '')}\n${before.includes('\n- ') ? '' : '\n'}${line}\n`
    );
    return true;
}
