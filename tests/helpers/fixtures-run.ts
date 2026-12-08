import { existsSync, mkdirSync, readdirSync, rmdirSync } from 'fs';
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

/** Drop the shared fixtures root, only when no other suite still uses it. */
export function removeFixturesRootIfEmpty(): void {
    if (existsSync(FIXTURES_ROOT) && readdirSync(FIXTURES_ROOT).length === 0) {
        rmdirSync(FIXTURES_ROOT);
    }
}
