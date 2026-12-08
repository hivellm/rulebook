import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

/** Same rules as the CLI (src/core/tasks/identity.ts, task-manager.ts). */
const PHASE_PREFIX = /^phase\d+[a-z]?_/;
const HANDLE = /^[a-z0-9][a-z0-9-]{0,38}$/;
const RESERVED_HANDLES = ['archive', 'readme'];
/** A top-level folder holding one of these is a task, never a handle folder. */
const TASK_MARKERS = ['proposal.md', 'tasks.md', '.metadata.json'];

function isDir(path: string): boolean {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
}

/** True when `.rulebook/rulebook.json` has `tasks.team.enabled === true`. */
export function isTeamMode(root: string): boolean {
    try {
        const config = JSON.parse(readFileSync(join(root, '.rulebook', 'rulebook.json'), 'utf-8'));
        return config?.tasks?.team?.enabled === true;
    } catch {
        return false;
    }
}

/** A task folder found under `.rulebook/tasks/`; `handle` is null for a flat task. */
export interface TaskDir {
    id: string;
    dir: string;
    handle: string | null;
}

/**
 * Team mode: what the top-level folder `name` of `tasksDir` is. A
 * phase-prefixed name, or a folder holding a task file (`proposal.md`,
 * `tasks.md`, `.metadata.json`), is a legacy flat task; otherwise a valid
 * handle is a handle folder; anything else (`archive`, dot-dirs, other
 * names) is skipped.
 */
export function classifyTopLevel(tasksDir: string, name: string): 'legacy' | 'handle' | null {
    if (name === 'archive' || name.startsWith('.')) return null;
    if (PHASE_PREFIX.test(name)) return 'legacy';
    if (TASK_MARKERS.some((marker) => existsSync(join(tasksDir, name, marker)))) return 'legacy';
    return HANDLE.test(name) && !RESERVED_HANDLES.includes(name) ? 'handle' : null;
}

/**
 * Every active task folder of one workspace root. Mode off: each top-level
 * folder except `archive`. Team mode reads two levels: legacy flat tasks and
 * the children of each handle folder (see classifyTopLevel).
 */
export function listTaskDirs(root: string): TaskDir[] {
    const tasksDir = join(root, '.rulebook', 'tasks');
    if (!existsSync(tasksDir)) return [];
    const team = isTeamMode(root);
    const out: TaskDir[] = [];
    for (const entry of readdirSync(tasksDir)) {
        const dir = join(tasksDir, entry);
        if (entry === 'archive' || !isDir(dir)) continue;
        const kind = team ? classifyTopLevel(tasksDir, entry) : 'legacy';
        if (kind === 'legacy') {
            out.push({ id: entry, dir, handle: null });
        } else if (kind === 'handle') {
            for (const child of readdirSync(dir)) {
                const childDir = join(dir, child);
                if (!child.startsWith('.') && isDir(childDir)) {
                    out.push({ id: child, dir: childDir, handle: entry });
                }
            }
        }
    }
    return out;
}
