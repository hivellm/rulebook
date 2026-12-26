import { promises as fs } from 'fs';
import path from 'path';
import type { Learning, RulebookConfig } from '../../types.js';

/**
 * Lessons a project already writes in folders of its own (`learning.lessons` in
 * rulebook.json), read as they are: one markdown file per lesson. The metadata may be
 * a JSON object in a leading HTML comment, or front matter. The techniques are its
 * `technique` and `stages`, and the first word of the file name ("painting-hems.md").
 */

export type LearningConfig = NonNullable<RulebookConfig['learning']>;

/** The `learning` settings; an absent or unreadable config is an empty one. */
export async function readLearningConfig(projectRoot: string): Promise<LearningConfig> {
    try {
        const raw = await fs.readFile(
            path.join(projectRoot, '.rulebook', 'rulebook.json'),
            'utf-8'
        );
        return (JSON.parse(raw) as Partial<RulebookConfig>).learning ?? {};
    } catch {
        return {};
    }
}

export interface ProjectLesson extends Omit<Learning, 'technique'> {
    techniques: string[];
}

const list = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [value])
        .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
        .map((v) => v.trim());

/** `key: value` and `key: [a, b]` lines; anything richer is left out. */
function frontMatter(raw: string): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const line of raw.split('\n')) {
        const m = line.match(/^(\w+):\s*(.+?)\s*$/);
        if (!m) continue;
        const items = m[2].match(/^\[(.*)\]$/);
        const bare = (s: string): string => s.trim().replace(/^(['"])(.*)\1$/, '$2');
        out[m[1]] = items ? items[1].split(',').map(bare) : bare(m[2]);
    }
    return out;
}

function split(raw: string): { meta: Record<string, unknown>; body: string } {
    const comment = raw.match(/^\s*<!--([\s\S]*?)-->/);
    if (comment) {
        const json = comment[1].slice(comment[1].indexOf('{'), comment[1].lastIndexOf('}') + 1);
        try {
            return {
                meta: JSON.parse(json) as Record<string, unknown>,
                body: raw.slice(comment[0].length),
            };
        } catch {
            // an ordinary comment
        }
    }
    const front = raw.match(/^---\n([\s\S]*?)\n---\n/);
    if (front) return { meta: frontMatter(front[1]), body: raw.slice(front[0].length) };
    return { meta: {}, body: raw };
}

/** One lesson file, or null when it has no title and no text. `file` is relative to the project. */
export function parseLesson(file: string, text: string): ProjectLesson | null {
    const { meta, body } = split(text.replace(/\r\n/g, '\n'));
    const name = path.posix.basename(file, '.md');
    const title = body.match(/^#\s+(.+)$/m)?.[1].trim() ?? list(meta.title)[0];
    const prose = body.replace(/^#\s+.+$/m, '').trim();
    if (!title || !prose) return null;
    const section = (heading: string): string =>
        prose.match(
            new RegExp(`\\*\\*${heading}\\.?:?\\*\\*:?\\s*([\\s\\S]*?)(?=\\n\\s*\\n|$)`, 'i')
        )?.[1] ?? '';
    const checks = Array.isArray(meta.checks)
        ? meta.checks.map((c: unknown) => (c as { scope?: unknown } | null)?.scope ?? c)
        : [];
    const check = section('check') || [...list(meta.check), ...list(checks)].join(' ');
    const techniques = [...list(meta.technique), ...list(meta.stages), name.split('-')[0]];
    const cause = section('cause');
    const fix = section('fix');
    const date = list(meta.date)[0] ?? '';
    return {
        id: file,
        title,
        content:
            [cause && `Cause: ${cause}`, fix && `Fix: ${fix}`].filter(Boolean).join(' ') || prose,
        source: 'manual',
        tags: [],
        createdAt: date,
        lastSeenAt: date,
        occurrences: Math.max(1, Number(meta.recurrences) || 1),
        techniques,
        ...(check ? { check } : {}),
        proven: meta.fix === 'validated' || meta.proven === true || meta.proven === 'true',
        ...(meta.status === 'superseded' || meta.status === 'retired'
            ? { retired: String(meta.status) }
            : {}),
    };
}

/** Every lesson file in the folders; a folder that is not there has none. */
export async function readProjectLessons(
    projectRoot: string,
    folders: readonly string[]
): Promise<ProjectLesson[]> {
    const read = async (folder: string): Promise<Array<ProjectLesson | null>> => {
        let names: string[];
        try {
            names = await fs.readdir(path.join(projectRoot, folder));
        } catch {
            return [];
        }
        const files = names.filter((n) => n.endsWith('.md') && !/^(readme|index)\.md$/i.test(n));
        return Promise.all(
            files.map(async (n) => {
                try {
                    const text = await fs.readFile(path.join(projectRoot, folder, n), 'utf-8');
                    return parseLesson(path.posix.join(folder.replace(/\\/g, '/'), n), text);
                } catch {
                    return null;
                }
            })
        );
    };
    return (await Promise.all(folders.map(read))).flat().filter((l): l is ProjectLesson => !!l);
}
