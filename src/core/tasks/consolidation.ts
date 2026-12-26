import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import type { LearningConfig } from './project-lessons.js';

/**
 * Lessons that were written down but not gathered yet (v8, docs/guides/techniques.md).
 * Single lessons pile up; the manual, or a repository that shares the method, falls
 * behind until the operator asks for it. Git knows when each place last changed and
 * which lessons came after, so nothing has to be kept up to date by hand.
 */
const ENOUGH = 10;

/** The output of git, or null when it fails: no repository, no git, too slow. */
export type RunGit = (cwd: string, args: string[]) => Promise<string | null>;

export const runGit: RunGit = (cwd, args) =>
    new Promise((resolve) => {
        execFile('git', args, { cwd, timeout: 3000, windowsHide: true }, (error, stdout) =>
            resolve(error ? null : stdout.trim())
        );
    });

/** A folder is asked in its own repository: the place may be a submodule. */
async function lastChange(root: string, place: string, git: RunGit): Promise<string | null> {
    const at = path.join(root, place);
    const isFolder = await fs.stat(at).then(
        (s) => s.isDirectory(),
        () => false
    );
    return isFolder
        ? git(at, ['log', '-1', '--format=%cI', '--', '.'])
        : git(root, ['log', '-1', '--format=%cI', '--', place]);
}

export async function consolidationLine(
    root: string,
    config: LearningConfig,
    git: RunGit = runGit
): Promise<string | null> {
    const lessons = config.lessons?.length ? config.lessons : ['.rulebook/learnings'];
    const behind = await Promise.all(
        (config.remind === false ? [] : (config.consolidate ?? [])).map(async (place) => {
            const since = await lastChange(root, place, git);
            if (!since) return null;
            // Each folder in its own repository too: the lessons may live in the shared one.
            const args = ['log', `--since=${since}`, '--name-only', '--format=', '--', '.'];
            const logs = await Promise.all(lessons.map((l) => git(path.join(root, l), args)));
            const files = new Set(
                logs
                    .flatMap((log) => (log ?? '').split('\n'))
                    .filter((f) => f.endsWith('.md') && !/(^|\/)(readme|index)\.md$/i.test(f))
            );
            return files.size >= ENOUGH
                ? `${files.size} not in ${place} (last changed ${since.slice(0, 10)})`
                : null;
        })
    );
    const places = behind.filter(Boolean).join(', ');
    return places
        ? `Lessons written or changed since they were last gathered: ${places}. Without being asked, give this to an agent now, ` +
              'unless one is on it or the operator paused the work: gather what holds, merge doubles, correct what a newer lesson overturned, commit. ' +
              'Pushing or publishing it stays with the operator.'
        : null;
}
