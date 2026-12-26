import { existsSync } from 'fs';
import { join } from 'path';
import { readFile as readFileUtil, writeFile as writeFileUtil } from '../../utils/file-system.js';
import type { Learning, KnowledgeCategory } from '../../types.js';
import { DecisionManager } from './decision-manager.js';
import { KnowledgeManager } from './knowledge-manager.js';
import { readLearningConfig } from './project-lessons.js';
import { PROJECT_SKILLS_DIR } from '../skills/skills-manager.js';
import {
    allLearnings,
    cameBack,
    canonicalTechnique,
    isOpenLesson,
    readLearnings,
    slugify,
    techniqueCounts,
    techniqueKey,
    type TechniqueCount,
} from './techniques.js';

const LEARNINGS_DIR = 'learnings';

/** A learning captured this many times (same title) is a skill candidate. */
export const SKILL_CANDIDATE_MIN_OCCURRENCES = 2;

/** Open lessons one brief shows; past this the technique needs consolidating. */
const BRIEF_LESSONS = 15;
/** A skill longer than this costs more context than its lessons save. */
const LONG_SKILL_LINES = 200;

export type PromoteTarget = 'knowledge' | 'decision' | 'skill';

export interface BriefLesson {
    id: string;
    title: string;
    /** The check, or the start of the lesson when none was recorded. */
    check: string;
    /** The start of cause and fix, when `check` does not show it already. */
    lesson?: string;
    seen: number;
    proven: boolean;
}

/** What to read before working in a technique. */
export interface TechniqueBrief {
    technique: string;
    /** The technique's skill, when it has one: the procedure to follow. */
    skill?: string;
    /** Results the operator accepted: start from the closest one. */
    references: Array<{ id: string; title: string; content: string }>;
    /** Lessons the skill does not carry yet, the most recurrent first. */
    lessons: BriefLesson[];
    /** Lessons that returned although the skill teaches them. */
    cameBack: BriefLesson[];
    /** Open lessons beyond the ones listed, by title. */
    more: string[];
    next?: string;
}

const oneLine = (text: string, max: number): string => {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const byRecurrence = (a: Learning, b: Learning): number =>
    (b.occurrences ?? 1) - (a.occurrences ?? 1) ||
    (b.lastSeenAt ?? b.createdAt).localeCompare(a.lastSeenAt ?? a.createdAt);

const briefLesson = (l: Learning): BriefLesson => ({
    id: l.id,
    title: l.title,
    check: oneLine(l.check || l.content, 300),
    ...(l.check ? { lesson: oneLine(l.content, 600) } : {}),
    seen: l.occurrences ?? 1,
    proven: l.proven === true,
});

/** What a lesson needs next to stop costing time, or undefined when nothing. */
export function nextStep(learning: Learning): string | undefined {
    if (learning.reference || learning.retired) return undefined;
    if (cameBack(learning)) {
        return (
            `The skill "${learning.promotedTo?.id}" already teaches this and it came back: words are not holding it. ` +
            'Turn the check into a test, script or hook, or change the technique; then promote it again to update the skill.'
        );
    }
    if (!learning.promotedTo && (learning.occurrences ?? 1) >= SKILL_CANDIDATE_MIN_OCCURRENCES) {
        return `Seen ${learning.occurrences} times: promote it with target "skill".`;
    }
    if (learning.technique && !learning.check) {
        return 'No check recorded: capture it again with how the next run catches this before delivery.';
    }
    return undefined;
}

export class LearnManager {
    private projectRoot: string;
    private learningsPath: string;
    private decisionManager: DecisionManager;
    private knowledgeManager: KnowledgeManager;

    constructor(projectRoot: string, rulebookDir: string = '.rulebook') {
        const rbPath = join(projectRoot, rulebookDir);
        this.projectRoot = projectRoot;
        this.learningsPath = join(rbPath, LEARNINGS_DIR);
        this.decisionManager = new DecisionManager(projectRoot, rulebookDir);
        this.knowledgeManager = new KnowledgeManager(projectRoot, rulebookDir);
    }

    private renderMarkdown(learning: Learning): string {
        const seen = learning.occurrences ?? 1;
        return [
            `# ${learning.title}`,
            '',
            `**Source**: ${learning.source}`,
            `**Date**: ${learning.createdAt.split('T')[0]}`,
            seen > 1
                ? `**Seen**: ${seen} times (last ${(learning.lastSeenAt ?? learning.createdAt).split('T')[0]})`
                : '',
            learning.relatedTask ? `**Related Task**: ${learning.relatedTask}` : '',
            learning.tags.length > 0 ? `**Tags**: ${learning.tags.join(', ')}` : '',
            learning.technique
                ? `**Technique**: ${learning.technique}${learning.reference ? ' (accepted reference)' : ''}`
                : '',
            learning.check ? `**Check**: ${learning.check}` : '',
            learning.proven !== undefined ? `**Proven**: ${learning.proven ? 'yes' : 'no'}` : '',
            learning.retired ? `**Retired**: ${learning.retired}` : '',
            '',
            learning.content,
            '',
        ]
            .filter(Boolean)
            .join('\n');
    }

    private async write(learning: Learning): Promise<void> {
        await writeFileUtil(
            join(this.learningsPath, `${learning.id}.md`),
            this.renderMarkdown(learning)
        );
        await writeFileUtil(
            join(this.learningsPath, `${learning.id}.metadata.json`),
            JSON.stringify(learning, null, 2)
        );
    }

    /**
     * Capture a learning. v7.2: capturing the same title again (unpromoted)
     * is a recurrence — the count grows and the newest content wins instead
     * of a duplicate file piling up. That count is what turns a repeated
     * operator request into a skill candidate. v8: a lesson its technique's
     * skill already teaches keeps counting too, so that a return is seen.
     */
    async capture(
        title: string,
        content: string,
        options: {
            source?: Learning['source'];
            relatedTask?: string;
            relatedDecision?: number;
            tags?: string[];
            technique?: string;
            check?: string;
            proven?: boolean;
            reference?: boolean;
        } = {}
    ): Promise<Learning> {
        const slug = slugify(title);
        const now = new Date().toISOString();
        const technique = options.technique
            ? await this.techniqueName(options.technique)
            : undefined;
        if (options.technique && !technique) {
            throw new Error(`Cannot derive a technique name from "${options.technique}"`);
        }
        if (options.reference && !technique) throw new Error('a reference requires technique');
        const extra: Partial<Learning> = {
            ...(technique ? { technique } : {}),
            ...(options.check ? { check: options.check } : {}),
            ...(options.proven !== undefined ? { proven: options.proven } : {}),
            ...(options.reference ? { reference: true } : {}),
        };

        const existing = (await this.list()).find(
            (l) =>
                slugify(l.title) === slug &&
                !l.retired &&
                (!l.promotedTo || l.taughtAt !== undefined) &&
                (!technique || !l.technique || l.technique === technique) &&
                (l.reference ?? false) === (options.reference ?? false)
        );
        if (existing) {
            // A reference is replaced by the newer accepted result, not counted.
            if (!existing.reference) existing.occurrences = (existing.occurrences ?? 1) + 1;
            // What was proven is the old text; a rewritten one is proven anew.
            if (existing.content !== content) delete existing.proven;
            Object.assign(existing, extra);
            existing.lastSeenAt = now;
            existing.content = content;
            if (options.relatedTask) existing.relatedTask = options.relatedTask;
            if (options.relatedDecision !== undefined)
                existing.relatedDecision = options.relatedDecision;
            existing.tags = Array.from(new Set([...existing.tags, ...(options.tags ?? [])]));
            await this.write(existing);
            return existing;
        }

        const timestamp = now.replace(/[:.]/g, '-').slice(0, 19);
        // Same title within the same second (e.g. right after a promotion)
        // must not overwrite the earlier entry: suffix until the id is free.
        let id = `${timestamp}-${slug}`;
        for (let n = 2; existsSync(join(this.learningsPath, `${id}.metadata.json`)); n++) {
            id = `${timestamp}-${slug}-${n}`;
        }
        const learning: Learning = {
            id,
            title,
            content,
            source: options.source ?? 'manual',
            relatedTask: options.relatedTask,
            relatedDecision: options.relatedDecision,
            tags: options.tags ?? [],
            createdAt: now,
            occurrences: 1,
            lastSeenAt: now,
            ...extra,
        };
        await this.write(learning);
        return learning;
    }

    async list(limit?: number): Promise<Learning[]> {
        const learnings = await readLearnings(this.learningsPath);
        return limit ? learnings.slice(0, limit) : learnings;
    }

    /**
     * Unpromoted learnings captured at least `min` times, most recurrent
     * first. These are the "the operator keeps asking for this" signals.
     */
    async skillCandidates(min: number = SKILL_CANDIDATE_MIN_OCCURRENCES): Promise<Learning[]> {
        const all = await this.list();
        return all.filter((l) => isOpenLesson(l) && (l.occurrences ?? 1) >= min).sort(byRecurrence);
    }

    async techniques(): Promise<TechniqueCount[]> {
        return techniqueCounts(await this.all());
    }

    /** With the lessons the project keeps in folders of its own. */
    private async all(): Promise<Learning[]> {
        const config = await readLearningConfig(this.projectRoot);
        return allLearnings(this.projectRoot, config, this.learningsPath);
    }

    /** The slug of a technique: the one in use when only word order or a plural differs. */
    private async techniqueName(name: string): Promise<string> {
        const slug = canonicalTechnique(name, await readLearningConfig(this.projectRoot));
        const known = (await this.techniques()).map((t) => t.name);
        if (known.includes(slug)) return slug;
        return known.find((k) => techniqueKey(k) === techniqueKey(slug)) ?? slug;
    }

    /** What to read before working in a technique, or null when it is unknown. */
    async brief(name: string): Promise<TechniqueBrief | null> {
        const technique = await this.techniqueName(name);
        const own = (await this.all()).filter((l) => l.technique === technique && !l.retired);
        const skill = technique ? this.skillPath(technique) : '';
        const hasSkill = skill !== '' && existsSync(skill);
        if (own.length === 0 && !hasSkill) return null;
        const open = own.filter(isOpenLesson).sort(byRecurrence);
        const more = open.slice(BRIEF_LESSONS).map((l) => `${oneLine(l.title, 120)} [${l.id}]`);
        // Lessons in the project's own folders are kept by its own rules.
        const ours = open.filter((l) => !l.id.endsWith('.md'));
        const next = [
            ours.some((l) => (l.occurrences ?? 1) >= SKILL_CANDIDATE_MIN_OCCURRENCES) &&
                'Lessons seen 2+ times belong in the skill: promote them.',
            ours.length > BRIEF_LESSONS &&
                'Too many open lessons: merge duplicates, promote, retire what no longer holds.',
        ].filter(Boolean);
        return {
            technique,
            ...(hasSkill ? { skill } : {}),
            references: own
                .filter((l) => l.reference)
                .map((l) => ({ id: l.id, title: l.title, content: l.content })),
            lessons: open.slice(0, BRIEF_LESSONS).map(briefLesson),
            cameBack: own.filter(cameBack).sort(byRecurrence).map(briefLesson),
            more,
            ...(next.length > 0 ? { next: next.join(' ') } : {}),
        };
    }

    /** Take a lesson or reference out of force, with the reason. Nothing is deleted. */
    async retire(id: string, reason: string): Promise<Learning | null> {
        if (!reason.trim()) throw new Error('retire requires the reason');
        const found = await this.show(id);
        if (!found) return null;
        found.learning.retired = reason.trim();
        await this.write(found.learning);
        return found.learning;
    }

    async show(id: string): Promise<{ learning: Learning; content: string } | null> {
        const metaPath = join(this.learningsPath, `${id}.metadata.json`);
        if (!existsSync(metaPath)) return null;

        const raw = await readFileUtil(metaPath);
        if (!raw) return null;

        const learning = JSON.parse(raw) as Learning;
        const content = (await readFileUtil(join(this.learningsPath, `${id}.md`))) ?? '';
        return { learning, content };
    }

    /** Where `promote(id, "skill")` writes: `.claude/skills/<slug>/SKILL.md`. */
    skillPath(slug: string): string {
        return join(this.projectRoot, PROJECT_SKILLS_DIR, slug, 'SKILL.md');
    }

    /**
     * Render a learning as a project skill. A skill is only worth its context
     * cost as a procedure, so the body is forced into when-to-use / steps /
     * verify sections; the learning content lands under Steps for the author
     * to tighten.
     */
    static renderSkill(learning: Learning, slug: string, description: string): string {
        const seen = learning.occurrences ?? 1;
        return [
            '---',
            `name: ${slug}`,
            `description: ${description.replace(/\n/g, ' ').trim()}`,
            '---',
            `# ${learning.title}`,
            '',
            `Promoted from learning \`${learning.id}\` (captured ${seen} time${seen === 1 ? '' : 's'}).`,
            'Keep this a procedure: exact commands, files touched, how to verify.',
            '',
            '## When to use',
            '',
            `The operator asks for: ${learning.title}.`,
            '',
            '## Steps',
            '',
            learning.content.trim(),
            '',
            '## Verify',
            '',
            '- State what must be true when the procedure is done (tests green, file present, output shape).',
            '',
        ].join('\n');
    }

    /** The first version of a technique's skill; its lessons arrive one by one. */
    private static renderTechniqueSkill(technique: string, description?: string): string {
        const summary =
            description?.replace(/\n/g, ' ').trim() ||
            `How this project does ${technique}, with the lessons learned. Read before working on it.`;
        return [
            '---',
            `name: ${technique}`,
            `description: ${summary}`,
            '---',
            `# ${technique}`,
            '',
            'This procedure improves with use. Work a line of Lessons into the step it changes, then delete the line.',
            '',
            '## Steps',
            '',
            `1. \`rulebook learn brief ${technique}\`: accepted references and lessons not written here yet.`,
            '2. Start from the closest accepted reference, not from scratch.',
            '3. Run every check below and in the brief before delivering.',
            '',
        ].join('\n');
    }

    /** Add the lesson to the skill's Lessons section, or replace its earlier line. */
    static withLesson(skill: string, learning: Learning): string {
        const eol = skill.includes('\r\n') ? '\r\n' : '\n';
        const lines = skill.trimEnd().split(/\r?\n/);
        const marker = `<!-- learning:${learning.id} -->`;
        const seen = learning.occurrences ?? 1;
        const line =
            `- **${oneLine(learning.title, 200)}** ${oneLine(learning.content, 400)}` +
            `${learning.check ? ` Check: ${oneLine(learning.check, 300)}` : ''}` +
            ` (seen ${seen}×, ${learning.proven ? 'proven' : 'not proven yet'}) ${marker}`;
        const known = lines.findIndex((l) => l.includes(marker));
        if (known !== -1) {
            lines[known] = line;
            return lines.join(eol) + eol;
        }
        const heading = lines.findIndex((l) => /^## Lessons\s*$/.test(l));
        if (heading === -1) return [...lines, '', '## Lessons', '', line].join(eol) + eol;
        let end = lines.findIndex((l, i) => i > heading && /^#{1,2} /.test(l));
        if (end === -1) end = lines.length;
        while (end > heading + 1 && lines[end - 1].trim() === '') end--;
        lines.splice(end, 0, ...(end === heading + 1 ? ['', line] : [line]));
        return lines.join(eol) + eol;
    }

    async promote(
        id: string,
        target: PromoteTarget,
        options: {
            title?: string;
            category?: KnowledgeCategory;
            /** skill: one-line description for the SKILL.md frontmatter. */
            description?: string;
        } = {}
    ): Promise<{ type: PromoteTarget; id: string; path?: string; next?: string } | null> {
        const result = await this.show(id);
        if (!result) return null;

        const { learning } = result;
        if (learning.retired) throw new Error(`"${id}" is retired: ${learning.retired}`);
        if (learning.reference)
            throw new Error(`"${id}" is a reference: the brief already shows it`);
        const title = options.title ?? learning.title;

        let targetId: string;
        let path: string | undefined;
        let next: string | undefined;

        if (target === 'knowledge') {
            const entry = await this.knowledgeManager.add('pattern', title, {
                category: options.category ?? 'code',
                description: learning.content,
                tags: learning.tags,
                source: 'learn',
            });
            targetId = entry.id;
        } else if (target === 'decision') {
            const decision = await this.decisionManager.create(title, {
                context: learning.content,
                relatedTasks: learning.relatedTask ? [learning.relatedTask] : undefined,
            });
            targetId = String(decision.id);
        } else if (learning.technique) {
            // One skill per technique, better with each lesson.
            targetId = learning.technique;
            path = this.skillPath(targetId);
            const before = existsSync(path)
                ? await readFileUtil(path)
                : LearnManager.renderTechniqueSkill(targetId, options.description);
            const after = LearnManager.withLesson(before, learning);
            await writeFileUtil(path, after);
            learning.taughtAt = learning.occurrences ?? 1;
            next =
                after.split('\n').length > LONG_SKILL_LINES
                    ? `The skill has over ${LONG_SKILL_LINES} lines: consolidate it, work the lessons into the steps and drop what no longer holds.`
                    : 'Work the new line under Lessons into the step it changes, then delete the line.';
        } else {
            const slug = slugify(title);
            if (!slug) throw new Error(`Cannot derive a skill name from "${title}"`);
            path = this.skillPath(slug);
            if (existsSync(path)) {
                throw new Error(
                    `Skill "${slug}" already exists at ${path} — edit it instead of promoting again`
                );
            }
            await writeFileUtil(
                path,
                LearnManager.renderSkill(
                    learning,
                    slug,
                    options.description ?? `Procedure for: ${learning.title}`
                )
            );
            targetId = slug;
        }

        // Mark as promoted
        learning.promotedTo = { type: target, id: targetId };
        await writeFileUtil(
            join(this.learningsPath, `${id}.metadata.json`),
            JSON.stringify(learning, null, 2)
        );

        return {
            type: target,
            id: targetId,
            ...(path ? { path } : {}),
            ...(next ? { next } : {}),
        };
    }
}
