import { describe, expect, it } from 'vitest';
import path from 'path';
import { isTimeToLook } from '../src/core/sessions/journal';
import { uncommittedLine } from '../src/core/sessions/uncommitted';

const HOUR = 3_600_000;

describe('work that is in no commit', () => {
    /** `old 3.ts` and the like, each with its age in hours. */
    const say = (ages: Record<string, number>, gone: string[] = []) => {
        const entries = [...Object.keys(ages).map((f) => `?? ${f}`), ...gone.map((f) => `D  ${f}`)];
        return uncommittedLine(
            '/p',
            async () => entries.join('\0'),
            async (file) => {
                const age = ages[path.basename(file)];
                return age === undefined ? null : Date.now() - age * HOUR;
            }
        );
    };
    const files = (count: number, hours: number, prefix: string) =>
        Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix} ${i}.ts`, hours]));

    it('names old changes, not the work of the moment', async () => {
        const fresh = files(30, 0, 'new');
        const old = files(9, 7.5, 'old');
        expect(await say(fresh)).toBeNull();
        expect(await say({ ...fresh, ...old })).toBeNull();
        expect(await say({ ...fresh, ...old, 'other.ts': 2 }, ['gone.ts'])).toMatch(
            /^10 files changed more than an hour ago \(the oldest 7 h\)/
        );
    });

    it('says nothing without a repository', async () => {
        expect(await uncommittedLine('/p', async () => null)).toBeNull();
    });

    it('looks every 45 minutes at most', () => {
        const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
        expect(isTimeToLook({ startedAt: ago(10) })).toBe(false);
        expect(isTimeToLook({ startedAt: ago(50) })).toBe(true);
        expect(isTimeToLook({ startedAt: ago(500), commitsAt: ago(20) })).toBe(false);
    });
});
