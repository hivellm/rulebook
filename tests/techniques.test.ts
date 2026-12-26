import { describe, it, expect, beforeEach, vi } from 'vitest';
import path from 'path';

/**
 * Techniques (v8, docs/guides/techniques.md): lessons that come back before the
 * work, climb to one skill per technique, and are flagged when that is not
 * enough. Files under ROOT live in memory: no test writes a directory.
 */
const { files, ROOT } = vi.hoisted(() => ({
    files: new Map<string, string>(),
    ROOT: '/techniques-test-project',
}));

vi.mock('fs', async (importOriginal) => {
    const actual = await importOriginal<typeof import('fs')>();
    const key = (p: unknown): string | null => {
        const s = String(p).replace(/\\/g, '/');
        return s.startsWith(ROOT) ? s : null;
    };
    const missing = (p: unknown) => Object.assign(new Error(`ENOENT ${p}`), { code: 'ENOENT' });
    const under = (dir: string) => [...files.keys()].filter((f) => f.startsWith(`${dir}/`));
    const memory = {
        mkdir: async () => undefined,
        readdir: async (dir: unknown) => {
            const names = under(key(dir)!).map((f) => path.posix.basename(f));
            if (names.length === 0) throw missing(dir);
            return names;
        },
        readFile: async (p: unknown) => {
            const content = files.get(key(p)!);
            if (content === undefined) throw missing(p);
            return content;
        },
        writeFile: async (p: unknown, content: unknown) => {
            files.set(key(p)!, String(content));
        },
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

import { LearnManager, nextStep } from '../src/core/tasks/learn-manager';
import { slugify, techniqueLine } from '../src/core/tasks/techniques';
import { learnBriefCommand, learnRetireCommand } from '../src/cli/commands/context-intelligence';

const lm = new LearnManager(ROOT);
const SKILL = `${ROOT}/.claude/skills/release/SKILL.md`;
const lesson = (title: string, extra: Record<string, unknown> = {}) =>
    lm.capture(title, `why and how: ${title}`, {
        technique: 'Release',
        check: `run ${title}`,
        ...extra,
    });

beforeEach(() => files.clear());

describe('brief', () => {
    it('returns the lessons of one technique with their checks, most recurrent first', async () => {
        await lesson('tag before publish', { proven: true });
        await lesson('lockfile left behind');
        await lesson('lockfile left behind');
        await lm.capture('other', 'x', { technique: 'migration' });
        await lm.capture('no technique', 'x');

        const brief = (await lm.brief('release'))!;
        expect(brief.lessons.map((l) => [l.title, l.seen, l.proven])).toEqual([
            ['lockfile left behind', 2, false],
            ['tag before publish', 1, true],
        ]);
        expect(brief.lessons[0].check).toBe('run lockfile left behind');
        expect(brief.skill).toBeUndefined();
        expect(brief.next).toContain('promote');
        expect(await lm.techniques()).toEqual([
            { name: 'release', lessons: 2 },
            { name: 'migration', lessons: 1 },
        ]);
        expect(await lm.brief('unknown')).toBeNull();
        // A rewritten lesson has to be seen working again.
        const rewritten = await lm.capture('tag before publish', 'another fix');
        expect(rewritten).toMatchObject({ technique: 'release', occurrences: 2 });
        expect(rewritten.proven).toBeUndefined();
    });

    it('keeps references apart: replaced by the newer one, never counted or promoted', async () => {
        const first = await lesson('best release', { reference: true });
        const again = await lm.capture('best release', 'commit abc', {
            technique: 'release',
            reference: true,
        });
        expect(again).toMatchObject({ id: first.id, occurrences: 1, content: 'commit abc' });
        const brief = (await lm.brief('release'))!;
        expect(brief.lessons).toEqual([]);
        expect(brief.references).toEqual([
            { id: first.id, title: 'best release', content: 'commit abc' },
        ]);
        await expect(lm.promote(first.id, 'skill')).rejects.toThrow(/reference/);
        await expect(lm.capture('x', 'y', { reference: true })).rejects.toThrow(/technique/);
    });

    it('takes a name with other word order or plural for the same technique', async () => {
        await lm.capture('a', 'mask counts holes', { technique: 'compare-pictures', check: 'x' });
        const second = await lm.capture('b', 'y', { technique: 'Picture compare' });
        expect(second.technique).toBe('compare-pictures');
        const brief = (await lm.brief('picture-compare'))!;
        expect(brief.lessons).toHaveLength(2);
        expect(brief.lessons.find((l) => l.title === 'a')!.lesson).toBe('mask counts holes');
        expect(await lm.brief('compare')).toBeNull();
    });

    it('says how many it left out when a technique has too many open lessons', async () => {
        for (let i = 0; i < 17; i++) await lesson(`lesson ${i}`);
        const brief = (await lm.brief('release'))!;
        expect(brief.lessons).toHaveLength(15);
        expect(brief.more).toHaveLength(2);
        expect(brief.next).toContain('retire');
    });
});

describe('the ladder', () => {
    it('lessons of a technique go into one skill, and leave the open list', async () => {
        const a = await lesson('lockfile left behind');
        const b = await lesson('tag before publish');
        const promoted = await lm.promote(a.id, 'skill');
        expect(promoted).toMatchObject({ type: 'skill', id: 'release' });
        await lm.promote(b.id, 'skill');

        const skill = files.get(SKILL)!;
        expect(skill).toMatch(/^---\nname: release\ndescription: [^:\n]+\n---\n/);
        expect(skill.match(/^- \*\*/gm)).toHaveLength(2);
        expect(skill).toContain('Check: run lockfile left behind');
        const brief = (await lm.brief('release'))!;
        expect(brief.lessons).toEqual([]);
        expect(brief.cameBack).toEqual([]);
        expect(brief.skill!.replace(/\\/g, '/')).toBe(SKILL);
    });

    it('a lesson that returns after the skill teaches it asks for more than words', async () => {
        const a = await lesson('lockfile left behind');
        await lm.promote(a.id, 'skill');
        const back = await lesson('lockfile left behind', { check: 'npm run check:lock' });
        expect(back).toMatchObject({ id: a.id, occurrences: 2 });
        expect(nextStep(back)).toMatch(/test, script or hook/);
        expect((await lm.brief('release'))!.cameBack.map((l) => l.id)).toEqual([a.id]);

        await lm.promote(a.id, 'skill');
        const skill = files.get(SKILL)!;
        expect(skill.match(/^- \*\*/gm)).toHaveLength(1);
        expect(skill).toContain('Check: npm run check:lock');
        expect((await lm.brief('release'))!.cameBack).toEqual([]);
    });

    it('adds to a hand-written skill without touching the rest, CRLF included', async () => {
        const own =
            '---\r\nname: release\r\n---\r\n## Lessons\r\n\r\n- mine\r\n\r\n## Verify\r\n\r\nx\r\n';
        files.set(SKILL, own);
        const a = await lesson('lockfile left behind');
        await lm.promote(a.id, 'skill');
        const skill = files.get(SKILL)!;
        const added = skill.split('\r\n').find((l) => l.includes(`learning:${a.id}`))!;
        expect(skill).toBe(own.replace('- mine\r\n', `- mine\r\n${added}\r\n`));
    });
});

describe('retire', () => {
    it('leaves every brief but stays on disk with the reason', async () => {
        const a = await lesson('lockfile left behind');
        await lesson('lockfile left behind');
        const lines: string[] = [];
        expect(await learnRetireCommand(a.id, 'npm does it now', (l) => lines.push(l), ROOT)).toBe(
            0
        );
        expect(await learnRetireCommand('nope', 'x', (l) => lines.push(l), ROOT)).toBe(1);
        expect(await lm.brief('release')).toBeNull();
        expect(await lm.skillCandidates()).toEqual([]);
        expect((await lm.show(a.id))!.content).toContain('**Retired**: npm does it now');
        await expect(lm.promote(a.id, 'skill')).rejects.toThrow(/retired/);
        // The same subject later is a new lesson, not the retired one.
        expect((await lesson('lockfile left behind')).id).not.toBe(a.id);
    });
});

describe('what a session and a shell see', () => {
    it('names the techniques at session start, and nothing when there is none', async () => {
        expect(await techniqueLine(ROOT)).toBeNull();
        await lesson('a');
        expect(await techniqueLine(ROOT)).toContain('release (1)');
    });

    it('prints the brief, and the known names for an unknown one', async () => {
        await lesson('lockfile left behind');
        await lesson('v8', { reference: true });
        const lines: string[] = [];
        expect(await learnBriefCommand('release', (l) => lines.push(l), ROOT)).toBe(0);
        const text = lines.join('\n');
        expect(text).toContain('Start from (accepted by the operator):');
        expect(text).toContain('check: run lockfile left behind');
        lines.length = 0;
        await learnBriefCommand('deploy', (l) => lines.push(l), ROOT);
        expect(lines.join('\n')).toContain('Techniques: release (1)');
    });

    it('keeps accented names readable', () => {
        expect(slugify('Animação de Passagem')).toBe('animacao-de-passagem');
    });
});
