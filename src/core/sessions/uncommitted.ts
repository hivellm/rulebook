import { promises as fs } from 'fs';
import path from 'path';
import { runGit, type RunGit } from '../tasks/consolidation.js';

/** Younger changes are the work of the moment. */
const OLD_MS = 60 * 60_000;
const ENOUGH = 10;

const changedAt = (file: string): Promise<number | null> =>
    fs.stat(file).then(
        (s) => s.mtimeMs,
        () => null
    );

/**
 * Work that is finished and in no commit. "Commit each finished part" was a written rule
 * the whole day a session put it off, until an agent of it overwrote a file that existed
 * nowhere else (2026-12-26).
 */
export async function uncommittedLine(
    root: string,
    git: RunGit = runGit,
    modified = changedAt
): Promise<string | null> {
    const status = await git(root, ['--no-optional-locks', 'status', '--porcelain', '-z', '-uall']);
    if (!status) return null;
    // A rename has a second entry, the old name: no file, so it is not counted.
    const files = status.split('\0').map((entry) => entry.replace(/^.{0,2} /, ''));
    const ages = await Promise.all(
        files.map(
            async (file) => Date.now() - ((await modified(path.join(root, file))) ?? Date.now())
        )
    );
    const old = ages.filter((age) => age >= OLD_MS);
    if (old.length < ENOUGH) return null;
    const hours = Math.floor(Math.max(...old) / 3_600_000);
    return (
        `${old.length} files changed more than an hour ago (the oldest ${hours} h) are in no commit: another agent or a crash can lose them. ` +
        'Commit what is tested now, by name, before the next step, unless the operator told you not to commit. ' +
        'Those of another session: leave them and say whose they are.'
    );
}
