import { promises as fs } from 'fs';
import path from 'path';
import type { Learning } from '../../types.js';
import { readLearningConfig, readProjectLessons, type LearningConfig } from './project-lessons.js';

/**
 * Techniques (v8, docs/guides/techniques.md): a kind of work that comes back,
 * with the lessons learned doing it. Light on purpose: the session hook loads
 * this module at every session start.
 */

const LISTED_TECHNIQUES = 12;
/** Per prompt: a pointer to the brief, not the brief itself. */
const PROMPT_TECHNIQUES = 2;
const PROMPT_LESSONS = 5;

export function slugify(title: string): string {
    return title
        .normalize('NFD')
        .replace(/\p{M}/gu, '') // "animação" → "animacao", not "anima-o"
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

/** Every learning in the directory, newest first. No directory is an empty list. */
export async function readLearnings(dir: string): Promise<Learning[]> {
    let names: string[];
    try {
        names = (await fs.readdir(dir)).filter((n) => n.endsWith('.metadata.json'));
    } catch {
        return [];
    }
    const read = await Promise.all(
        names.map(async (name) => {
            try {
                return JSON.parse(await fs.readFile(path.join(dir, name), 'utf-8')) as Learning;
            } catch {
                return null; // malformed: skipped, as before
            }
        })
    );
    return read
        .filter((l): l is Learning => l !== null)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const seen = (l: Learning): number => l.occurrences ?? 1;

/** It happened again after its technique's skill already taught it. */
export const cameBack = (l: Learning): boolean =>
    !l.retired && l.taughtAt !== undefined && seen(l) > l.taughtAt;

/** Lessons the skill does not carry yet: what the brief has to say. */
export const isOpenLesson = (l: Learning): boolean => !l.retired && !l.reference && !l.promotedTo;

export interface TechniqueCount {
    name: string;
    /** Lessons in force, including those already in the skill. */
    lessons: number;
}

/** Techniques with anything in force, the most taught first. */
export function techniqueCounts(learnings: readonly Learning[]): TechniqueCount[] {
    const counts = new Map<string, number>();
    for (const l of learnings) {
        if (!l.technique || l.retired) continue;
        counts.set(l.technique, (counts.get(l.technique) ?? 0) + (l.reference ? 0 : 1));
    }
    return [...counts]
        .map(([name, lessons]) => ({ name, lessons }))
        .sort((a, b) => b.lessons - a.lessons || a.name.localeCompare(b.name));
}

const flat = (text: string, max: number): string => {
    const line = text.replace(/\s+/g, ' ').trim();
    return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** Slug words without their plural, between hyphens: "Run the tests" → "-run-the-test-". */
const words = (text: string): string =>
    `-${slugify(text)
        .split('-')
        .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w))
        .join('-')}-`;

/** The same for "compare-pictures" and "picture-compare": one technique, two spellings. */
export const techniqueKey = (name: string): string => words(name).split('-').sort().join('-');

/** The project's name for a technique: `learning.words` joins the ways to say it. */
export function canonicalTechnique(name: string, config: LearningConfig): string {
    const key = techniqueKey(name);
    for (const [technique, aliases] of Object.entries(config.words ?? {})) {
        if ([technique, ...aliases].some((a) => techniqueKey(a) === key)) return slugify(technique);
    }
    return slugify(name);
}

/** Rulebook's learnings and the project's own lessons, one entry per technique. */
export async function allLearnings(
    projectRoot: string,
    config: LearningConfig,
    learningsDir: string = path.join(projectRoot, '.rulebook', 'learnings')
): Promise<Learning[]> {
    const [own, project] = await Promise.all([
        readLearnings(learningsDir),
        readProjectLessons(projectRoot, config.lessons ?? []),
    ]);
    return [
        ...own.map((l) =>
            l.technique ? { ...l, technique: canonicalTechnique(l.technique, config) } : l
        ),
        ...project.flatMap(({ techniques, ...lesson }) => {
            // A name in `words` is also a subject: "skin" gathers what has skin in its title.
            const title = words(lesson.title);
            const subjects = Object.keys(config.words ?? {}).filter((w) =>
                title.includes(words(w))
            );
            const names = [...techniques, ...subjects].map((t) => canonicalTechnique(t, config));
            return [...new Set(names)].map((technique) => ({ ...lesson, technique }));
        }),
    ];
}

/**
 * The lessons of the techniques a prompt names, except those already `briefed`.
 * A session told only that techniques exist did the work without reading them,
 * so naming one is enough to get its checks.
 */
export async function promptTechniques(
    projectRoot: string,
    prompt: string,
    briefed: readonly string[]
): Promise<{ names: string[]; text: string } | null> {
    const config = await readLearningConfig(projectRoot);
    const learnings = await allLearnings(projectRoot, config);
    if (learnings.length === 0) return null;
    const said = words(prompt);
    const names = techniqueCounts(learnings)
        .map((c) => c.name)
        .filter(
            (name) =>
                !briefed.includes(name) &&
                [name, ...(config.words?.[name] ?? [])].some((w) => said.includes(words(w)))
        )
        .slice(0, PROMPT_TECHNIQUES);
    if (names.length === 0) return null;
    const text = names.map((name) => {
        const own = learnings.filter((l) => l.technique === name && !l.retired);
        const due = own
            .filter((l) => isOpenLesson(l) || cameBack(l))
            .sort((a, b) => seen(b) - seen(a) || b.createdAt.localeCompare(a.createdAt));
        const lines = [`Technique "${name}", what this project learned:`];
        if (own.some((l) => l.taughtAt !== undefined)) {
            lines.push(`- procedure: .claude/skills/${name}/SKILL.md`);
        }
        for (const l of own.filter((r) => r.reference).slice(0, 2)) {
            lines.push(`- start from ${flat(l.title, 80)}: ${flat(l.content, 160)}`);
        }
        for (const l of due.slice(0, PROMPT_LESSONS)) {
            lines.push(`- ${flat(l.title, 120)} → check: ${flat(l.check || l.content, 200)}`);
        }
        const more = due.length - PROMPT_LESSONS;
        if (more > 0) lines.push(`- and ${more} more`);
        lines.push(`Whole: \`rulebook learn brief ${name}\`.`);
        return lines.join('\n');
    });
    return { names, text: text.join('\n') };
}

/** The line a session starts with, or null when the project has no technique. */
export async function techniqueLine(projectRoot: string): Promise<string | null> {
    const config = await readLearningConfig(projectRoot);
    const counts = techniqueCounts(await allLearnings(projectRoot, config));
    if (counts.length === 0) return null;
    const listed = counts.slice(0, LISTED_TECHNIQUES).map((c) => `${c.name} (${c.lessons})`);
    const more = counts.length - listed.length;
    return (
        `Techniques with lessons in this project: ${listed.join(', ')}` +
        `${more > 0 ? `, ${more} more` : ''}. Before working in one: ` +
        'rulebook_memory {kind:"learning", action:"brief", technique} or `rulebook learn brief <technique>`.'
    );
}
