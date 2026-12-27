import { existsSync, rmSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { fixtureDir, removeFixturesRootIfEmpty } from './helpers/fixtures-run.js';

describe('shared fixtures root', () => {
    it('stays, without an error, while a suite has a folder in it', () => {
        const dir = fixtureDir('fixtures-run');
        try {
            expect(() => removeFixturesRootIfEmpty()).not.toThrow();
            expect(existsSync(dir)).toBe(true);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
        expect(() => removeFixturesRootIfEmpty()).not.toThrow();
    });
});
