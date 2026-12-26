import { describe, expect, it } from 'vitest';
import { consolidationLine, type RunGit } from '../src/core/tasks/consolidation';

const lessons = (n: number): string =>
    ['Docs/Lessons/README.md', ...Array.from({ length: n }, (_, i) => `Docs/Lessons/a${i}.md`)]
        .flatMap((f) => [f, '', f]) // one lesson changed in two commits counts once
        .join('\n');

/** Git as it answers: when a place changed last, and the lessons after that date. */
const git =
    (changed: Record<string, string>, after: Record<string, number>): RunGit =>
    async (_cwd, args) => {
        const since = args.find((a) => a.startsWith('--since='))?.slice(8);
        return since ? lessons(after[since] ?? 0) : (changed[args.at(-1)!] ?? null);
    };

describe('consolidationLine', () => {
    const config = { lessons: ['Docs/Lessons'], consolidate: ['Manual.md', 'Guide.md', 'New.md'] };
    const changed = {
        'Manual.md': '2026-12-24T08:00:00-03:00',
        'Guide.md': '2026-12-26T08:00:00Z',
    };

    it('names the places that ten or more lessons did not reach', async () => {
        const after = { [changed['Manual.md']]: 12, [changed['Guide.md']]: 9 };
        const line = await consolidationLine('/p', config, git(changed, after));
        expect(line).toContain('12 not in Manual.md (last changed 2026-12-24).');
        expect(line).not.toMatch(/Guide|New/);
    });

    it('says nothing without places, with reminders off, or without git', async () => {
        const all = git(changed, { [changed['Manual.md']]: 50 });
        expect(await consolidationLine('/p', { lessons: ['Docs/Lessons'] }, all)).toBeNull();
        expect(await consolidationLine('/p', { ...config, remind: false }, all)).toBeNull();
        expect(await consolidationLine('/p', config, async () => null)).toBeNull();
    });
});
