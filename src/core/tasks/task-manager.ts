import {
    writeFile as fsWriteFile,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    renameSync,
    rmSync,
    statSync,
    type Dirent,
} from 'fs';
import { readdir, readFile } from 'fs/promises';
import { promisify } from 'util';
import { isAbsolute, join, relative, resolve } from 'path';
import {
    fileExists,
    readFile as readFileUtil,
    writeFile as writeFileUtil,
} from '../../utils/file-system.js';
import type { TaskBackend } from './task-backend.js';
import {
    applyAnswer,
    assertBlockable,
    buildQuestion,
    openQuestions,
    parseQuestions,
    statusAfterAnswer,
    summarizeQuestion,
    type AskQuestionInput,
    type TaskQuestion,
} from './task-questions.js';

const writeFileAsync = promisify(fsWriteFile);

const TASKS_DIR = 'tasks';
const ARCHIVE_DIR = 'archive';
const SPECS_DIR = 'specs';
const README_FILE = 'README.md';

/**
 * Regex for phase-based task naming: phase<number>[subletter]_<version>-<description>
 * Examples: phase0_3.1.0-volumetric-clouds, phase3a_3.24.0-lens-flare
 */
const PHASE_PREFIX_REGEX = /^phase\d+[a-z]?_/;

export interface RulebookTask {
    id: string;
    title: string;
    proposal?: string;
    tasks?: string;
    design?: string;
    specs?: Record<string, string>; // module -> spec content
    status: 'pending' | 'in-progress' | 'completed' | 'blocked';
    createdAt: string;
    updatedAt: string;
    archivedAt?: string;
    /** v7.2: decision requests filed against this task (open + answered). */
    questions?: TaskQuestion[];
}

export interface TaskValidationResult {
    valid: boolean;
    errors: string[];
    warnings: string[];
}

/**
 * v5.3.0 F-NEW-3 — mandatory task tail.
 *
 * Every task MUST end with these three items. `createTask()` appends them
 * automatically; `validateTask()` refuses any task that does not have them
 * all checked; `archiveTask()` propagates that refusal.
 *
 * Idempotent: `renderMandatoryTail` is deterministic and `checkMandatoryTail`
 * is case-insensitive on the leading verb so a user who rewords the items
 * slightly (e.g. "Update docs covering the change") is still recognized.
 */
export const MANDATORY_TAIL_ITEMS = [
    {
        label: 'Update or create documentation covering the implementation',
        match: /^\s*-\s*\[[ x]\]\s.*(update|create).*documentation/i,
    },
    { label: 'Write tests covering the new behavior', match: /^\s*-\s*\[[ x]\]\s.*write.*tests?/i },
    {
        label: 'Run tests and confirm they pass',
        match: /^\s*-\s*\[[ x]\]\s.*run.*tests?.*(pass|confirm)/i,
    },
] as const;

/**
 * v7.5: what a task is created with. A task is born complete — there is no
 * empty-scaffold path — so every backend renders these same files from it.
 */
export interface TaskContent {
    /** Why the change is needed (at least 20 characters). */
    why: string;
    /** What will change. */
    what: string;
    /** Implementation checklist items, numbered 1.1…1.N in tasks.md. */
    items: string[];
    impact?: {
        specs?: string;
        code?: string;
        /** true → YES, false/absent → NO, a string is used as written. */
        breaking?: boolean | string;
        benefit?: string;
    };
}

/**
 * Every problem with a task's content, reported at once so the caller can fix
 * them in a single retry. Empty array means the content is usable.
 */
export function validateTaskContent(content: Partial<TaskContent> | undefined): string[] {
    const problems: string[] = [];
    const why = typeof content?.why === 'string' ? content.why.trim() : '';
    if (!why) problems.push('why is required');
    else if (why.length < 20) problems.push('why must have at least 20 characters');
    if (typeof content?.what !== 'string' || !content.what.trim()) {
        problems.push('what is required');
    }
    const items = Array.isArray(content?.items) ? content.items : [];
    if (!items.some((item) => typeof item === 'string' && item.trim())) {
        problems.push('items needs at least one checklist item');
    }
    return problems;
}

/**
 * proposal.md in the standard layout. Shared with the GitHub backend so a task
 * created as an issue has the same shape as one created on disk.
 */
export function renderProposal(taskId: string, content: TaskContent): string {
    const impact = content.impact ?? {};
    const breaking =
        typeof impact.breaking === 'string' && impact.breaking.trim()
            ? impact.breaking.trim()
            : impact.breaking === true
              ? 'YES'
              : 'NO';
    return `# Proposal: ${taskId}

## Why
${content.why.trim()}

## What Changes
${content.what.trim()}

## Impact
- Affected specs: ${impact.specs?.trim() || 'none'}
- Affected code: ${impact.code?.trim() || 'none'}
- Breaking change: ${breaking}
- User benefit: ${impact.benefit?.trim() || 'none'}
`;
}

/**
 * tasks.md: the items numbered 1.1…1.N under `## 1. Implementation`, then the
 * mandatory tail. A leading checkbox or number the caller already wrote
 * ("- [ ] 1.3 Foo") is dropped so items are never double-numbered.
 */
export function renderTasks(items: string[]): string {
    const lines = items
        .map((item) =>
            item
                .trim()
                .replace(/^-\s*\[[ xX]\]\s*/, '')
                .replace(/^\d+(\.\d+)+\.?\s+/, '')
        )
        .filter(Boolean)
        .map((item, i) => `- [ ] 1.${i + 1} ${item}`);
    return `## 1. Implementation
${lines.join('\n')}

${renderMandatoryTail(2)}`;
}

export function renderMandatoryTail(sectionNumber: number): string {
    return [
        `## ${sectionNumber}. Tail (docs + tests — check or waive with tailWaiver)`,
        `- [ ] ${sectionNumber}.1 Update or create documentation covering the implementation`,
        `- [ ] ${sectionNumber}.2 Write tests covering the new behavior`,
        `- [ ] ${sectionNumber}.3 Run tests and confirm they pass`,
        '',
    ].join('\n');
}

export interface TailCheckResult {
    /** True when all three tail items are present in the file. */
    present: boolean;
    /** Labels of items that are entirely missing from the file. */
    missing: string[];
    /** Labels of items that are present but unchecked (`- [ ]`). */
    unchecked: string[];
}

export function checkMandatoryTail(tasksContent: string): TailCheckResult {
    const lines = tasksContent.split('\n');
    const missing: string[] = [];
    const unchecked: string[] = [];

    for (const item of MANDATORY_TAIL_ITEMS) {
        const matched = lines.find((line) => item.match.test(line));
        if (!matched) {
            missing.push(item.label);
            continue;
        }
        // Checked if the line contains `[x]` or `[X]`; unchecked otherwise.
        if (!/\[x\]/i.test(matched)) {
            unchecked.push(item.label);
        }
    }

    return {
        present: missing.length === 0,
        missing,
        unchecked,
    };
}

/**
 * Validate an already-loaded task. Kept separate from any store so the file and
 * GitHub backends enforce identical rules on identical content.
 */
export function validateLoadedTask(
    task: RulebookTask | null,
    taskId: string
): TaskValidationResult {
    if (!task) {
        return { valid: false, errors: [`Task ${taskId} not found`], warnings: [] };
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    // Validate proposal
    if (!task.proposal) {
        errors.push('Missing proposal.md');
    } else {
        // Check Purpose section (minimum 20 characters)
        const purposeMatch = task.proposal.match(/## Why\s*\n([\s\S]*?)(?=\n##|$)/);
        if (!purposeMatch || purposeMatch[1].trim().length < 20) {
            errors.push('Purpose section (## Why) must have at least 20 characters');
        }
    }

    // v5.3.0 F-NEW-3: mandatory task tail (docs + tests + verify)
    const tail = task.tasks
        ? checkMandatoryTail(task.tasks)
        : { present: false, missing: MANDATORY_TAIL_ITEMS.map((i) => i.label), unchecked: [] };
    if (!tail.present) {
        errors.push(
            `Task tail missing from tasks.md (docs + tests scaffold): ${tail.missing.join(', ')}`
        );
    } else if (tail.unchecked.length > 0) {
        // v7 (#19): unchecked tail items warn instead of blocking — archive
        // accepts a one-line tailWaiver rationale for tasks where the tail
        // genuinely does not apply (doc-only, refactors with existing coverage).
        warnings.push(
            `Task tail items unchecked: ${tail.unchecked.join(', ')} — check them or archive with a tailWaiver rationale`
        );
    }

    // Validate specs
    if (!task.specs || Object.keys(task.specs).length === 0) {
        warnings.push('No spec files found (specs/*/spec.md)');
    } else {
        for (const [module, specContent] of Object.entries(task.specs)) {
            // Check for requirements with SHALL/MUST
            const requirementMatches = specContent.match(/### Requirement:.*/g) || [];
            for (const req of requirementMatches) {
                const reqText = specContent.substring(specContent.indexOf(req));
                const reqBody = reqText.split('\n').slice(1).join('\n').split('####')[0];
                if (!reqBody.match(/\b(SHALL|MUST)\b/i)) {
                    errors.push(
                        `Requirement in ${module}/spec.md missing SHALL or MUST keyword: ${req}`
                    );
                }
            }

            // Check for scenarios with 4 hashtags (not 3)
            // Only check at start of line (not in text content)
            const scenario3Matches = specContent.match(/^### Scenario:/gm) || [];
            if (scenario3Matches.length > 0) {
                errors.push(
                    `Scenarios in ${module}/spec.md must use 4 hashtags (####), not 3 (###)`
                );
            }

            // Check for Given/When/Then structure
            const scenarios = specContent.match(/#### Scenario:[\s\S]*?(?=####|##|$)/g) || [];
            for (const scenario of scenarios) {
                const hasGiven = /Given/i.test(scenario);
                const hasWhen = /When/i.test(scenario);
                const hasThen = /Then/i.test(scenario);
                if (!hasGiven || !hasWhen || !hasThen) {
                    warnings.push(
                        `Scenario in ${module}/spec.md should use Given/When/Then structure`
                    );
                }
            }
        }
    }

    return { valid: errors.length === 0, errors, warnings };
}

export class TaskManager implements TaskBackend {
    private rulebookPath: string;
    private tasksPath: string;
    private archivePath: string;

    constructor(projectRoot: string, rulebookDir: string = '.rulebook') {
        this.rulebookPath = join(projectRoot, rulebookDir);
        this.tasksPath = join(this.rulebookPath, TASKS_DIR);
        this.archivePath = join(this.rulebookPath, ARCHIVE_DIR);
    }

    /**
     * Initialize Rulebook tasks directory structure
     */
    async initialize(): Promise<void> {
        if (!existsSync(this.rulebookPath)) {
            mkdirSync(this.rulebookPath, { recursive: true });
        }
        if (!existsSync(this.tasksPath)) {
            mkdirSync(this.tasksPath, { recursive: true });
        }
        if (!existsSync(this.archivePath)) {
            mkdirSync(this.archivePath, { recursive: true });
        }
        // Auto-migrate legacy archive from tasks/archive to .rulebook/archive
        await this.migrateArchive();
    }

    /**
     * Get the path to a task directory
     */
    getTaskPath(taskId: string): string {
        return this.resolveTaskDir(taskId);
    }

    /**
     * Resolve a task id to its folder under `base` (the active store by
     * default). Every id-based path goes through here (F-023): the id must be
     * a single folder name, and the result must stay strictly inside `base`,
     * so an id such as `../specs` can never reach outside the task store.
     * Checks path safety only — the phase prefix is validateTaskId's job, so
     * legacy archived ids still resolve.
     */
    private resolveTaskDir(taskId: string, base: string = this.tasksPath): string {
        if (!taskId || /[/\\\0]/.test(taskId) || taskId.includes('..') || isAbsolute(taskId)) {
            throw new Error(
                `Task ID "${taskId}" must be a single folder name (no "/", "\\", "..", NUL or absolute path)`
            );
        }
        const rel = relative(resolve(base), resolve(base, taskId));
        if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
            throw new Error(`Task ID "${taskId}" resolves outside the task store`);
        }
        return join(base, taskId);
    }

    /**
     * Validate task ID follows phase naming convention: phase<x>_<description>
     */
    validateTaskId(taskId: string): { valid: boolean; error?: string } {
        if (!PHASE_PREFIX_REGEX.test(taskId)) {
            return {
                valid: false,
                error: `Task ID "${taskId}" must start with a phase prefix (e.g., phase0_, phase1_, phase2a_). Example: phase1_add-user-auth`,
            };
        }
        return { valid: true };
    }

    /**
     * Extract phase number from task ID for sorting
     */
    extractPhase(taskId: string): { phase: number; subletter: string } {
        const match = taskId.match(/^phase(\d+)([a-z])?_/);
        if (!match) return { phase: Infinity, subletter: '' };
        return { phase: parseInt(match[1], 10), subletter: match[2] || '' };
    }

    /**
     * Create a new task with its content (v7.5). The files are written to a
     * temp dir, validated, then renamed into place, so a failed create leaves
     * no task directory behind.
     */
    async createTask(taskId: string, content: TaskContent): Promise<void> {
        await this.initialize();

        // Validate phase naming convention
        const nameValidation = this.validateTaskId(taskId);
        if (!nameValidation.valid) {
            throw new Error(nameValidation.error);
        }

        const taskPath = this.resolveTaskDir(taskId);
        if (existsSync(taskPath)) {
            throw new Error(`Task ${taskId} already exists`);
        }

        const problems = validateTaskContent(content);
        if (problems.length > 0) {
            throw new Error(`Task ${taskId} not created: ${problems.join('; ')}`);
        }

        const proposal = renderProposal(taskId, content);
        // The MANDATORY tail items (v5.3.0 F-NEW-3) are appended automatically
        // here AND enforced by validateTask() / archiveTask(): a task cannot be
        // closed unless docs are updated, tests are written, and tests pass.
        const tasks = renderTasks(content.items);
        const now = new Date().toISOString();
        const metadata = { status: 'pending' as const, createdAt: now, updatedAt: now };

        // The temp dir sits beside tasks/ (same volume, so the rename is atomic)
        // rather than inside it, so listTasks() never sees a half-written task.
        const tempPath = this.resolveTaskDir(
            `.creating-${taskId}-${process.pid}-${Date.now()}`,
            this.rulebookPath
        );
        try {
            mkdirSync(join(tempPath, SPECS_DIR), { recursive: true });
            await writeFileAsync(join(tempPath, 'proposal.md'), proposal);
            await writeFileAsync(join(tempPath, 'tasks.md'), tasks);
            await writeFileAsync(
                join(tempPath, '.metadata.json'),
                JSON.stringify(metadata, null, 2)
            );

            const check = validateLoadedTask(
                { id: taskId, title: taskId, proposal, tasks, ...metadata },
                taskId
            );
            if (!check.valid) {
                throw new Error(`Task ${taskId} not created: ${check.errors.join('; ')}`);
            }
            renameSync(tempPath, taskPath);
        } catch (err) {
            rmSync(tempPath, { recursive: true, force: true });
            throw err;
        }

        // Update tasks README index + STATE.md
        await this.updateReadme();
        await this.refreshState();
    }

    /**
     * Generate and update README.md index in the tasks root directory.
     * Groups tasks by phase and shows status, description, and progress.
     */
    async updateReadme(): Promise<void> {
        const tasks = await this.listTasks(false);

        // Sort tasks by phase, then by subletter, then alphabetically
        tasks.sort((a, b) => {
            const phaseA = this.extractPhase(a.id);
            const phaseB = this.extractPhase(b.id);
            if (phaseA.phase !== phaseB.phase) return phaseA.phase - phaseB.phase;
            if (phaseA.subletter !== phaseB.subletter)
                return phaseA.subletter.localeCompare(phaseB.subletter);
            return a.id.localeCompare(b.id);
        });

        // Group by phase
        const phases = new Map<string, RulebookTask[]>();
        for (const task of tasks) {
            const match = task.id.match(/^(phase\d+[a-z]?)_/);
            const phaseKey = match ? match[1] : 'unphased';
            if (!phases.has(phaseKey)) phases.set(phaseKey, []);
            phases.get(phaseKey)!.push(task);
        }

        // Calculate progress for each task from tasks.md checklist
        const getProgress = (task: RulebookTask): { done: number; total: number } => {
            if (!task.tasks) return { done: 0, total: 0 };
            const checked = (task.tasks.match(/- \[x\]/gi) || []).length;
            const unchecked = (task.tasks.match(/- \[ \]/g) || []).length;
            return { done: checked, total: checked + unchecked };
        };

        const statusIcon = (status: string): string => {
            switch (status) {
                case 'completed':
                    return '✅';
                case 'in-progress':
                    return '🔄';
                case 'blocked':
                    return '🚫';
                default:
                    return '⬚';
            }
        };

        let readme = `# Tasks Index\n\n`;
        readme += `> Auto-generated by rulebook. Do not edit manually.\n\n`;

        const totalTasks = tasks.length;
        const completedTasks = tasks.filter((t) => t.status === 'completed').length;
        const inProgressTasks = tasks.filter((t) => t.status === 'in-progress').length;
        readme += `**Total**: ${totalTasks} tasks | **Completed**: ${completedTasks} | **In Progress**: ${inProgressTasks} | **Pending**: ${totalTasks - completedTasks - inProgressTasks}\n\n`;

        // Open decision requests first: this is what the operator has to act on.
        const awaiting = tasks.flatMap((t) =>
            openQuestions(t.questions).map((q) => summarizeQuestion(t.id, q))
        );
        if (awaiting.length > 0) {
            readme += `## ❓ Awaiting operator decision (${awaiting.length})\n\n`;
            for (const line of awaiting) readme += `- ${line}\n`;
            readme += `\nAnswer with \`rulebook task answer <task-id> <question-id>\` or \`rulebook_task {action:"answer"}\`.\n\n`;
        }

        for (const [phaseKey, phaseTasks] of phases) {
            readme += `## ${phaseKey}\n\n`;
            readme += `| Status | Task | Progress | Description |\n`;
            readme += `|--------|------|----------|-------------|\n`;

            for (const task of phaseTasks) {
                const progress = getProgress(task);
                const progressStr = progress.total > 0 ? `${progress.done}/${progress.total}` : '-';
                // Extract short description from task ID (after phase prefix)
                const desc = task.id.replace(/^phase\d+[a-z]?_/, '').replace(/-/g, ' ');
                const open = openQuestions(task.questions).length;
                const flag = open > 0 ? ` ❓ ${open} open question${open > 1 ? 's' : ''}` : '';
                readme += `| ${statusIcon(task.status)} | ${task.id} | ${progressStr} | ${desc}${flag} |\n`;
            }
            readme += `\n`;
        }

        await writeFileUtil(join(this.tasksPath, README_FILE), readme);
    }

    /**
     * Migrate archive directory from legacy location (tasks/archive) to new location (.rulebook/archive)
     */
    async migrateArchive(): Promise<boolean> {
        const legacyArchivePath = join(this.tasksPath, ARCHIVE_DIR);
        if (!existsSync(legacyArchivePath) || !statSync(legacyArchivePath).isDirectory()) {
            return false;
        }

        // Already migrated — new archive path exists and legacy also exists
        if (!existsSync(this.archivePath)) {
            mkdirSync(this.archivePath, { recursive: true });
        }

        // Move each archived task from legacy to new location
        const entries = readdirSync(legacyArchivePath, { withFileTypes: true });
        const { renameSync } = await import('fs');
        for (const entry of entries) {
            if (entry.isDirectory()) {
                const src = join(legacyArchivePath, entry.name);
                const dest = join(this.archivePath, entry.name);
                if (!existsSync(dest)) {
                    renameSync(src, dest);
                }
            }
        }

        // Remove legacy archive directory if empty
        const remaining = readdirSync(legacyArchivePath);
        if (remaining.length === 0) {
            const { rmdirSync } = await import('fs');
            rmdirSync(legacyArchivePath);
        }

        return true;
    }

    /**
     * List all tasks
     */
    async listTasks(includeArchived: boolean = false): Promise<RulebookTask[]> {
        // Reading never creates tasks/ or archive/; a legacy archive still migrates.
        await this.migrateArchive();

        const tasks: RulebookTask[] = [];

        // List active tasks
        if (existsSync(this.tasksPath)) {
            const entries = readdirSync(this.tasksPath, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isDirectory() && entry.name !== ARCHIVE_DIR) {
                    const task = await this.loadTask(entry.name);
                    if (task) {
                        tasks.push(task);
                    }
                }
            }
        }

        // List archived tasks if requested
        if (includeArchived && existsSync(this.archivePath)) {
            const archiveEntries = readdirSync(this.archivePath, { withFileTypes: true });
            for (const entry of archiveEntries) {
                if (entry.isDirectory()) {
                    const task = await this.loadTask(entry.name, true);
                    if (task) {
                        // Extract date from archive name (YYYY-MM-DD-task-id format)
                        const dateMatch = entry.name.match(/^(\d{4}-\d{2}-\d{2})-/);
                        if (dateMatch) {
                            task.archivedAt = dateMatch[1];
                        } else {
                            task.archivedAt = new Date().toISOString().split('T')[0];
                        }
                        tasks.push(task);
                    }
                }
            }
        }

        return tasks;
    }

    /**
     * Load a task by ID
     */
    async loadTask(taskId: string, archived: boolean = false): Promise<RulebookTask | null> {
        const basePath = archived ? this.archivePath : this.tasksPath;
        const taskPath = this.resolveTaskDir(taskId, basePath);

        if (!existsSync(taskPath)) {
            return null;
        }

        const proposalPath = join(taskPath, 'proposal.md');
        const tasksPath = join(taskPath, 'tasks.md');
        const designPath = join(taskPath, 'design.md');
        const specsPath = join(taskPath, SPECS_DIR);
        const metadataPath = join(taskPath, '.metadata.json');

        // Extract original task ID from archive name if archived (YYYY-MM-DD-task-id format)
        let originalTaskId = taskId;
        if (archived) {
            const dateMatch = taskId.match(/^(\d{4}-\d{2}-\d{2})-(.+)$/);
            if (dateMatch) {
                originalTaskId = dateMatch[2];
            }
        }

        const task: RulebookTask = {
            id: originalTaskId,
            title: originalTaskId,
            status: 'pending',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            specs: {},
        };

        // Load metadata (status, dates, etc.)
        if (await fileExists(metadataPath)) {
            try {
                const metadata = JSON.parse(await readFileUtil(metadataPath));
                if (metadata.status) task.status = metadata.status;
                if (metadata.createdAt) task.createdAt = metadata.createdAt;
                if (metadata.updatedAt) task.updatedAt = metadata.updatedAt;
                const questions = parseQuestions(metadata.questions);
                if (questions.length > 0) task.questions = questions;
            } catch {
                // Ignore invalid metadata
            }
        }

        // Load proposal
        if (await fileExists(proposalPath)) {
            task.proposal = await readFileUtil(proposalPath);
        }

        // Load tasks
        if (await fileExists(tasksPath)) {
            task.tasks = await readFileUtil(tasksPath);
        }

        // Load design
        if (await fileExists(designPath)) {
            task.design = await readFileUtil(designPath);
        }

        // Load specs
        if (existsSync(specsPath)) {
            const specEntries = readdirSync(specsPath, { withFileTypes: true });
            for (const specEntry of specEntries) {
                if (specEntry.isDirectory()) {
                    const specFile = join(specsPath, specEntry.name, 'spec.md');
                    if (await fileExists(specFile)) {
                        task.specs![specEntry.name] = await readFileUtil(specFile);
                    }
                }
            }
        }

        // Fallback to file stats for dates if metadata doesn't exist
        if (!(await fileExists(metadataPath))) {
            try {
                const stats = statSync(taskPath);
                task.createdAt = stats.birthtime.toISOString();
                task.updatedAt = stats.mtime.toISOString();
            } catch {
                // Use defaults if stats fail
            }
        }

        return task;
    }

    /**
     * Validate task format
     */
    async validateTask(taskId: string): Promise<TaskValidationResult> {
        return validateLoadedTask(await this.loadTask(taskId), taskId);
    }

    /**
     * Archive a completed task.
     *
     * v7 (#19): unchecked tail items are validation WARNINGS. Archiving over
     * them requires an explicit one-line `tailWaiver` rationale, which is
     * recorded in the archived tasks.md — honest and auditable, unlike the
     * all-or-nothing `skipValidation` escape hatch (kept for compat).
     */
    async archiveTask(
        taskId: string,
        skipValidation: boolean = false,
        tailWaiver?: string
    ): Promise<void> {
        const task = await this.loadTask(taskId);
        if (!task) {
            throw new Error(`Task ${taskId} not found`);
        }

        // An unanswered decision request must never be archived away: that is
        // exactly how stuck work goes silent. No waiver, no skipValidation.
        const open = openQuestions(task.questions);
        if (open.length > 0) {
            throw new Error(
                `Task ${taskId} has ${open.length} open decision request(s): ${open
                    .map((q) => q.id)
                    .join(', ')}. Answer them (rulebook_task {action:"answer"}) before archiving.`
            );
        }

        // Validate before archiving (unless skipped)
        if (!skipValidation) {
            const validation = await this.validateTask(taskId);
            if (!validation.valid) {
                throw new Error(`Task validation failed:\n${validation.errors.join('\n')}`);
            }
            const tailWarning = validation.warnings.find((w) =>
                w.startsWith('Task tail items unchecked')
            );
            if (tailWarning && !tailWaiver) {
                throw new Error(
                    `${tailWarning}\nPass tailWaiver (one line on why the tail does not apply) to archive anyway.`
                );
            }
            if (tailWarning && tailWaiver) {
                const tasksMdPath = join(this.resolveTaskDir(taskId), 'tasks.md');
                try {
                    const current = readFileSync(tasksMdPath, 'utf-8');
                    await writeFileAsync(
                        tasksMdPath,
                        current.trimEnd() +
                            `\n\n<!-- tail-waiver: ${tailWaiver.replace(/-->/g, '')} -->\n`
                    );
                } catch {
                    // waiver recording is best-effort
                }
            }
        }

        const taskPath = this.resolveTaskDir(taskId);
        const archiveDate = new Date().toISOString().split('T')[0];
        const archiveName = `${archiveDate}-${taskId}`;
        const archiveTaskPath = this.resolveTaskDir(archiveName, this.archivePath);

        // Ensure archive directory exists
        if (!existsSync(this.archivePath)) {
            mkdirSync(this.archivePath, { recursive: true });
        }

        if (existsSync(archiveTaskPath)) {
            throw new Error(`Archive ${archiveName} already exists`);
        }

        // Move task to archive using cross-platform filesystem operations
        const { renameSync } = await import('fs');
        renameSync(taskPath, archiveTaskPath);

        // Update tasks README index + STATE.md
        await this.updateReadme();
        await this.refreshState();
    }

    /**
     * Update task status
     */
    async updateTaskStatus(taskId: string, status: RulebookTask['status']): Promise<void> {
        const task = await this.loadTask(taskId);
        if (!task) {
            throw new Error(`Task ${taskId} not found`);
        }

        const existing = (await this.getTaskMetadata(taskId)) ?? {};
        if (status === 'blocked') {
            assertBlockable(taskId, parseQuestions(existing.questions), existing);
        }

        // Merge over the existing record so blocks/blockedBy/questions survive
        // a status change (v7.2 — they used to be dropped here).
        await this.writeMetadata(taskId, {
            ...existing,
            status,
            createdAt: task.createdAt,
            updatedAt: new Date().toISOString(),
        });

        // Update tasks README index + STATE.md
        await this.updateReadme();
        await this.refreshState();
    }

    private async writeMetadata(taskId: string, metadata: Record<string, unknown>): Promise<void> {
        const metadataPath = join(this.resolveTaskDir(taskId), '.metadata.json');
        await writeFileUtil(metadataPath, JSON.stringify(metadata, null, 2));
    }

    // ── Decision requests (v7.2) ─────────────────────────────────────────

    /**
     * File a decision request and mark the task blocked. The returned record
     * is what the caller shows the operator.
     */
    async askQuestion(taskId: string, input: AskQuestionInput): Promise<TaskQuestion> {
        const task = await this.loadTask(taskId);
        if (!task) {
            throw new Error(`Task ${taskId} not found`);
        }
        const existing = (await this.getTaskMetadata(taskId)) ?? {};
        const questions = parseQuestions(existing.questions);
        const question = buildQuestion(questions, input);
        await this.writeMetadata(taskId, {
            ...existing,
            status: 'blocked',
            createdAt: task.createdAt,
            updatedAt: question.askedAt,
            questions: [...questions, question],
        });
        await this.updateReadme();
        await this.refreshState();
        return question;
    }

    /**
     * Record the operator's answer. The task leaves `blocked` as soon as no
     * open question (and no blockedBy dependency) remains.
     */
    async answerQuestion(
        taskId: string,
        questionId: string,
        answer: string
    ): Promise<TaskQuestion> {
        const task = await this.loadTask(taskId);
        if (!task) {
            throw new Error(`Task ${taskId} not found`);
        }
        const existing = (await this.getTaskMetadata(taskId)) ?? {};
        const { questions, answered } = applyAnswer(
            parseQuestions(existing.questions),
            questionId,
            answer
        );
        const remaining = openQuestions(questions).length;
        await this.writeMetadata(taskId, {
            ...existing,
            status:
                task.status === 'blocked' ? statusAfterAnswer(remaining, existing) : task.status,
            createdAt: task.createdAt,
            updatedAt: answered.answeredAt,
            questions,
        });
        await this.updateReadme();
        await this.refreshState();
        return answered;
    }

    /** Every open decision request across active tasks, oldest first. */
    async listOpenQuestions(): Promise<Array<{ taskId: string; question: TaskQuestion }>> {
        const tasks = await this.listTasks(false);
        const out: Array<{ taskId: string; question: TaskQuestion }> = [];
        for (const task of tasks) {
            for (const question of openQuestions(task.questions)) {
                out.push({ taskId: task.id, question });
            }
        }
        return out.sort((a, b) => a.question.askedAt.localeCompare(b.question.askedAt));
    }

    /**
     * v5.3.0 F3: refresh .rulebook/STATE.md after task state changes.
     */
    private async refreshState(): Promise<void> {
        try {
            const { writeState } = await import('../state/state-writer.js');
            const tasks = await this.listTasks(false);
            const active =
                tasks.find((t) => t.status === 'in-progress') ??
                tasks.find((t) => t.status === 'pending') ??
                null;
            const totalItems = tasks.reduce((n, t) => {
                const m = t.tasks?.match(/- \[x\]/gi);
                const u = t.tasks?.match(/- \[ \]/g);
                return n + (m?.length ?? 0) + (u?.length ?? 0);
            }, 0);
            const checkedItems = tasks.reduce((n, t) => {
                const m = t.tasks?.match(/- \[x\]/gi);
                return n + (m?.length ?? 0);
            }, 0);
            const awaiting = tasks.flatMap((t) =>
                openQuestions(t.questions).map((q) => summarizeQuestion(t.id, q))
            );
            await writeState(join(this.rulebookPath, '..'), {
                activeTask: active
                    ? {
                          id: active.id,
                          phase: active.id.match(/^(phase\d+[a-z]?)_/)?.[1] ?? '?',
                          progress: `${checkedItems}/${totalItems} items`,
                      }
                    : null,
                openQuestions: awaiting,
                updatedAt: new Date().toISOString(),
            });
        } catch {
            // Non-fatal — STATE.md refresh must never break task operations
        }
    }

    /**
     * Get raw task metadata (including blocks/blockedBy/cascadeImpact for v5 blocker tracking)
     */
    async getTaskMetadata(taskId: string): Promise<Record<string, unknown> | null> {
        const metadataPath = join(this.resolveTaskDir(taskId), '.metadata.json');
        if (!(await fileExists(metadataPath))) return null;
        try {
            return JSON.parse(await readFileUtil(metadataPath));
        } catch {
            return null;
        }
    }

    /**
     * Show task details
     */
    async showTask(taskId: string): Promise<RulebookTask | null> {
        // Try active tasks first
        let task = await this.loadTask(taskId, false);
        if (task) {
            return task;
        }

        // Try archived tasks
        task = await this.loadTask(taskId, true);
        if (task) {
            task.archivedAt = taskId.split('-').slice(0, 3).join('-'); // Extract date from task ID
            return task;
        }

        return null;
    }

    /**
     * Delete a task permanently
     */
    async deleteTask(taskId: string): Promise<void> {
        const taskPath = this.resolveTaskDir(taskId);

        if (!existsSync(taskPath)) {
            throw new Error(`Task ${taskId} not found`);
        }

        // Remove task directory recursively
        const { rmSync } = await import('fs');
        rmSync(taskPath, { recursive: true, force: true });

        // Update tasks README index
        await this.updateReadme();
    }
}

/** What the Jev gate needs from a task: no proposal, checklist, design or specs. */
export type TaskSummary = Pick<RulebookTask, 'id' | 'title' | 'status' | 'questions'>;

/**
 * Active tasks of the file backend from their `.metadata.json` alone (id from
 * the folder name, status and decision requests from the metadata), for the
 * per-prompt gate. Read-only: never creates folders and never runs
 * migrateArchive. A missing or invalid metadata file reads as `pending`.
 */
export async function listTaskSummaries(
    projectRoot: string,
    rulebookDir: string = '.rulebook'
): Promise<TaskSummary[]> {
    const tasksPath = join(projectRoot, rulebookDir, TASKS_DIR);
    let entries: Dirent[];
    try {
        entries = await readdir(tasksPath, { withFileTypes: true });
    } catch {
        return [];
    }
    const dirs = entries.filter((e) => e.isDirectory() && e.name !== ARCHIVE_DIR);
    return Promise.all(
        dirs.map(async ({ name }): Promise<TaskSummary> => {
            const task: TaskSummary = { id: name, title: name, status: 'pending' };
            try {
                const metadata = JSON.parse(
                    await readFile(join(tasksPath, name, '.metadata.json'), 'utf-8')
                );
                if (metadata.status) task.status = metadata.status;
                const questions = parseQuestions(metadata.questions);
                if (questions.length > 0) task.questions = questions;
            } catch {
                // no metadata, or invalid: pending
            }
            return task;
        })
    );
}

export function createTaskManager(
    projectRoot: string,
    rulebookDir: string = '.rulebook'
): TaskManager {
    return new TaskManager(projectRoot, rulebookDir);
}

/**
 * Resolve the task backend a project is configured for.
 *
 * Reads `tasks.backend` from `<rulebookDir>/rulebook.json`; anything other than
 * an explicit "github" (including a missing key, an unreadable file, or an
 * unknown value) resolves to the file backend, so a config problem degrades to
 * the historical behaviour rather than losing access to tasks.
 */
export async function resolveTaskBackend(
    projectRoot: string,
    rulebookDir: string = '.rulebook'
): Promise<TaskBackend> {
    let tasksConfig: { backend?: string; repo?: string; label?: string } | undefined;
    try {
        const raw = await readFileUtil(join(projectRoot, rulebookDir, 'rulebook.json'));
        tasksConfig = JSON.parse(raw).tasks;
    } catch {
        // No config, or unreadable — fall through to the file backend.
    }

    if (tasksConfig?.backend === 'github') {
        const { GitHubTaskBackend } = await import('./github-backend.js');
        return new GitHubTaskBackend({ repo: tasksConfig.repo, label: tasksConfig.label });
    }

    return new TaskManager(projectRoot, rulebookDir);
}
