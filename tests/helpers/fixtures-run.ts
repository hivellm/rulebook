import { mkdirSync, rmdirSync } from 'fs';
import { join } from 'path';

/**
 * Root of per-run test fixtures. Lives inside the project (owner's rule: no OS
 * temp dirs) and is gitignored (`/tests/.fixtures-run/`).
 */
export const FIXTURES_ROOT = join(__dirname, '..', '.fixtures-run');

/** Create a unique fixture folder `<suite>-<pid>-<time>-<rand>` under FIXTURES_ROOT. */
export function fixtureDir(suite: string): string {
    const dir = join(
        FIXTURES_ROOT,
        `${suite}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    );
    mkdirSync(dir, { recursive: true });
    return dir;
}

/** What rmdir answers while another suite uses the folder, or has already dropped it. */
const STILL_IN_USE = new Set(['ENOTEMPTY', 'EEXIST', 'ENOENT', 'EBUSY', 'EPERM']);

/**
 * Drop the shared fixtures root, only when no other suite still uses it. Suites
 * run in parallel, so looking first and removing after lets another one write in
 * between: remove, and let the file system refuse.
 */
export function removeFixturesRootIfEmpty(): void {
    try {
        rmdirSync(FIXTURES_ROOT);
    } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? '';
        if (!STILL_IN_USE.has(code)) throw error;
    }
}
