import type { RulebookTask, TaskContent, TaskValidationResult } from './task-manager.js';
import type { AskQuestionInput, TaskQuestion } from './task-questions.js';

/**
 * The task surface every backend must provide.
 *
 * `TaskManager` (files under `<rulebookDir>/tasks/`) is the default and the
 * historical implementation; `GitHubTaskBackend` stores the same task shape as
 * labelled GitHub issues. Callers — the MCP tools, the CLI, the update command
 * — talk to this interface so neither has to know which store is active.
 *
 * The method set is exactly what those callers already used on TaskManager, so
 * adding the interface changed no behaviour on the file side.
 */
export interface TaskBackend {
    initialize(): Promise<void>;
    validateTaskId(taskId: string): { valid: boolean; error?: string };
    extractPhase(taskId: string): { phase: number; subletter: string };

    /** v7.5: a task is created with its content — there is no empty scaffold. */
    createTask(taskId: string, content: TaskContent): Promise<void>;
    /**
     * `filter` narrows the list to one author (team mode). `{ mine: true }`
     * throws `AuthorUnknownError` when the current developer has no handle.
     */
    listTasks(includeArchived?: boolean, filter?: TaskAuthorFilter): Promise<RulebookTask[]>;
    loadTask(taskId: string, archived?: boolean): Promise<RulebookTask | null>;
    showTask(taskId: string): Promise<RulebookTask | null>;
    validateTask(taskId: string): Promise<TaskValidationResult>;
    updateTaskStatus(taskId: string, status: RulebookTask['status']): Promise<void>;
    archiveTask(taskId: string, skipValidation?: boolean, tailWaiver?: string): Promise<void>;
    deleteTask(taskId: string): Promise<void>;
    getTaskMetadata(taskId: string): Promise<Record<string, unknown> | null>;
    updateReadme(): Promise<void>;

    /**
     * Decision requests (v7.2). `askQuestion` files one and marks the task
     * blocked; `answerQuestion` records the answer and unblocks the task once
     * no open question remains; `listOpenQuestions` spans every active task.
     */
    askQuestion(taskId: string, input: AskQuestionInput): Promise<TaskQuestion>;
    answerQuestion(taskId: string, questionId: string, answer: string): Promise<TaskQuestion>;
    listOpenQuestions(): Promise<Array<{ taskId: string; question: TaskQuestion }>>;

    /** Team mode (`tasks.team.enabled`), read on every call. Absent means off. */
    isTeamMode?(): boolean;
    /** The current developer's handle (file) or login (GitHub); null when unknown. Never throws. */
    currentAuthor?(): Promise<string | null>;
}

/** Narrow a task list to one author: the current developer, or a named handle. */
export type TaskAuthorFilter = { mine: true } | { author: string };

export type TaskBackendKind = 'files' | 'github';

export interface GitHubBackendOptions {
    /** owner/name. When omitted, `gh` infers it from the git remote. */
    repo?: string;
    /** Label marking rulebook-owned issues. */
    label?: string;
    /** `<rulebookDir>/rulebook.json`, re-read per call for `tasks.team.enabled`. */
    configPath?: string;
}

export const DEFAULT_TASK_LABEL = 'rulebook-task';

/** Status labels are namespaced so they cannot collide with a project's own. */
export const STATUS_LABEL_PREFIX = 'rulebook-status:';
