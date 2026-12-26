export interface MonorepoDetection {
    detected: boolean;
    tool: 'turborepo' | 'nx' | 'pnpm' | 'lerna' | 'manual' | null;
    packages: string[]; // relative paths to package roots
}

export interface DetectionResult {
    languages: LanguageDetection[];
    libraries: LibraryDetection[];
    modules: ModuleDetection[];
    existingAgents: ExistingAgentsInfo | null;
    projectType?: 'monorepo' | 'library' | 'application' | 'cli';
    monorepo?: MonorepoDetection;
    gitHooks?: {
        preCommitExists: boolean;
        prePushExists: boolean;
    };
}

export interface LanguageDetection {
    language:
        | 'rust'
        | 'typescript'
        | 'javascript'
        | 'python'
        | 'go'
        | 'java'
        | 'elixir'
        | 'csharp'
        | 'php'
        | 'swift'
        | 'kotlin'
        | 'cpp'
        | 'c'
        | 'solidity'
        | 'zig'
        | 'erlang'
        | 'dart'
        | 'ruby'
        | 'scala'
        | 'r'
        | 'haskell'
        | 'julia'
        | 'lua'
        | 'ada'
        | 'sas'
        | 'lisp'
        | 'objectivec'
        | 'sql';
    confidence: number;
    indicators: string[];
}

export type LibraryId =
    // TypeScript / JavaScript
    | 'react'
    | 'next'
    | 'vue'
    | 'svelte'
    | 'angular'
    | 'tailwind'
    | 'heroui'
    | 'radix'
    | 'shadcn'
    | 'prisma'
    | 'drizzle'
    | 'trpc'
    | 'zod'
    | 'express'
    | 'nestjs'
    | 'vitest'
    | 'jest'
    // Python
    | 'django'
    | 'fastapi'
    | 'flask'
    | 'sqlalchemy'
    | 'pydantic'
    | 'pytest'
    // Rust
    | 'axum'
    | 'actix'
    | 'tokio'
    | 'serde'
    | 'sqlx'
    // Go
    | 'gin'
    | 'echo'
    | 'gorm';

/**
 * A library/framework detected in the project (e.g. React, Prisma). Distinct from
 * {@link ModuleDetection}, which models MCP servers and external integrations.
 */
export interface LibraryDetection {
    library: LibraryId;
    confidence: number;
    indicators: string[];
    source: string;
}

export interface ModuleDetection {
    module:
        | 'vectorizer'
        | 'synap'
        | 'context7'
        | 'github'
        | 'playwright'
        | 'supabase'
        | 'serena'
        | 'rulebook_mcp'
        | 'sequential_thinking';
    detected: boolean;
    source?: string;
}

export interface ExistingAgentsInfo {
    exists: boolean;
    path: string;
    content?: string;
    blocks: AgentBlock[];
}

export interface AgentBlock {
    name: string;
    startLine: number;
    endLine: number;
    content: string;
}

export interface ProjectConfig {
    languages: string[];
    libraries?: string[];
    modules: string[];
    projectType: 'monorepo' | 'library' | 'application' | 'cli';
    coverageThreshold: number;
    strictDocs: boolean;
    generateWorkflows: boolean;
    includeGitWorkflow?: boolean;
    gitPushMode?: 'manual' | 'prompt' | 'auto';
    installGitHooks?: boolean;
    minimal?: boolean;
    lightMode?: boolean;
    modular?: boolean; // Enable modular /.rulebook directory structure
    rulebookDir?: string; // Custom rulebook directory (default: '.rulebook')
    agentsMode?: 'full' | 'lean'; // AGENTS.md generation mode: full (default) or lean (index-only)
    // Orchestration text to render (v7.5); defaults to rulebook.json, else 'judgment'.
    orchestration?: 'judgment' | 'orchestrator';
}

export interface RuleConfig {
    name: string;
    enabled: boolean;
    content: string;
}

export interface TemplateData {
    projectName: string;
    languages: string[];
    modules: string[];
    coverageThreshold: number;
    strictDocs: boolean;
    timestamp: string;
}

export interface RulebookConfig {
    version: string;
    installedAt: string;
    updatedAt: string;
    projectId: string;
    mode: 'full' | 'minimal';
    features: {
        logging: boolean;
        gitHooks: boolean;
        templates: boolean;
        context: boolean;
        health: boolean;
        parallel: boolean;
        smartContinue: boolean;
    };
    coverageThreshold: number;
    language: 'en' | 'pt-BR';
    outputLanguage: 'en' | 'pt-BR';
    cliTools: string[];
    maxParallelTasks: number;
    timeouts: {
        taskExecution: number;
        cliResponse: number;
        testRun: number;
    };
    // Project configuration detected/set during init/update
    languages?: LanguageDetection['language'][];
    modules?: ModuleDetection['module'][];
    modular?: boolean; // Enable modular /.rulebook directory structure
    rulebookDir?: string; // Custom rulebook directory (default: '.rulebook')
    agentsMode?: 'full' | 'lean'; // AGENTS.md generation mode: full (default) or lean (index-only)
    // Git push mode stamped into <rulebookDir>/specs/git.md. Persisted so that
    // `rulebook update` regenerates the spec with the project's chosen mode
    // instead of silently resetting it to 'manual'.
    gitPushMode?: 'manual' | 'prompt' | 'auto';
    // Orchestration directive (v7.5). 'judgment' (default): the main session does
    // small, local work itself and delegates when it pays. 'orchestrator' (opt-in):
    // the v7.4 protocol — every task goes to a model-routed subagent. Rendered into
    // CLAUDE.md, the lean AGENTS.md and specs/orchestration.md by init/update.
    orchestration?: 'judgment' | 'orchestrator';
    // Monorepo configuration (v4.0)
    monorepo?: {
        detected?: boolean;
        tool?: 'turborepo' | 'nx' | 'pnpm' | 'lerna' | 'manual' | null;
        packages?: string[]; // relative paths to package roots
    };
    // Task backend (v7.1): 'files' keeps tasks in <rulebookDir>/tasks/ (default);
    // 'github' stores each task as a labelled GitHub issue, so parallel agents
    // and separate machines share one store instead of conflicting on files.
    tasks?: {
        backend?: 'files' | 'github';
        repo?: string; // owner/name — defaults to whatever `gh` infers from the remote
        label?: string; // issue label marking rulebook tasks (default: rulebook-task)
        // Team mode (people, not Claude Code Agent Teams): tasks live in
        // tasks/<handle>/<task-id>/ and record their author. Off unless
        // enabled === true. minVersion = oldest rulebook the team must run.
        team?: {
            enabled?: boolean;
            minVersion?: string;
        };
    };
    // Optional third-party integrations (v7.3). The stored decision is
    // remembered so init/update never re-decide.
    integrations?: {
        // v7.4: on by default; enabled:false = operator opted out (never overridden).
        typesafe?: {
            enabled: boolean;
            askedAt?: string;
        };
    };
    // Jev gate hooks (v7.4). promptHook and scope are resolved (defaults + clamps) by
    // resolvePromptHookConfig() and resolveScopeConfig() in src/core/typesafe/prompt-hook.ts.
    gate?: {
        // UserPromptSubmit hook that runs the entry gate on every prompt (opt-in since v7.5).
        promptHook?: {
            enabled?: boolean; // default false; always off when integrations.typesafe.enabled === false
            deadlineMs?: number; // default 1500, clamped 1000–8500
            blockThreshold?: number; // risk_os_scheduling ≥ this blocks; default 0.9, clamped 0.5–1
        };
        // Project-scope question (in_project_scope) and the prompt hook's off-topic action.
        scope?: {
            enabled?: boolean; // default true; false → the question is never asked
            description?: string; // default: package.json description, then README.md's first prose paragraph
            offTopicBelow?: number; // in_project_scope ≤ this → onOffTopic; default 0.15, clamped 0–0.3
            onOffTopic?: 'ask' | 'block'; // default 'ask'
        };
        // PreToolUse tool-call gate (opt-in). Resolved by resolveToolHookConfig()
        // in src/core/typesafe/tool-gate.ts.
        toolHook?: {
            enabled?: boolean; // default false; always off when integrations.typesafe.enabled === false
            matcher?: string; // PreToolUse matcher; default 'Bash|Edit|Write'
            denyBelow?: number; // criterion p < this → deny; default 0.5, clamped 0–1 and ≤ askBelow
            askBelow?: number; // criterion p < this → ask; default 0.7, clamped 0–1
            deadlineMs?: number; // default 2000, clamped 500–5000
            cacheTtlMs?: number; // default 900000 (15 min), clamped 0–86400000
        };
    };
    // Session journal (v8): hooks record prompts, agents and turns in
    // .rulebook/sessions/ (local, git-ignored) so work survives a crash or a new session.
    sessions?: {
        journal?: boolean; // default true; false + `rulebook update` removes the hooks
        uncommitted?: boolean; // default true: files changed over an hour ago and in no commit are named now and then
        questionBox?: boolean; // default true: a turn that ends with a question only in the text is held once for the question box
        keepGoing?: boolean; // default true: a turn is held once per open request that waits for nobody
    };
    // Learning (v8, docs/guides/techniques.md): the project's own places for what it learns.
    learning?: {
        lessons?: string[]; // folders with one markdown file per lesson; read into every brief
        update?: string[]; // rules, guides, manual: named when something has to be written down
        consolidate?: string[]; // where lessons are gathered (manual, shared repository): named once ten did not reach it
        words?: Record<string, string[]>; // technique → other words that mean it, in any language
        remind?: boolean; // default true: corrections and accepted results are asked for
    };
    // Claude Code permissions (v7.5). Until 7.4 the PreToolUse guards answered
    // "allow" on every passing call, auto-approving Bash/Edit/Write; that is now
    // explicit `permissions.allow` rules written while autoApprove is true.
    permissions?: {
        autoApprove?: boolean; // default true; `rulebook update` asks once (interactive) and records it
    };
    // MCP server configuration
    mcp?: {
        enabled?: boolean;
        tasksDir?: string; // Relative to project root
        archiveDir?: string; // Relative to project root
    };
    // Multi-agent teams (v7: feature enable only — never enforcement)
    multiAgent?: {
        enabled?: boolean; // sets CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1
    };
    // Skills configuration (v2.0)
    skills?: {
        enabled: string[]; // List of enabled skill IDs
        disabled?: string[]; // List of explicitly disabled skill IDs
        order?: string[]; // Order for merging skills into AGENTS.md
        customSkillsPath?: string; // Path to custom skills directory
        autoDetect?: boolean; // Auto-enable skills based on detection
    };
    // Agent framework configuration (v5.0)
    agentFramework?: {
        projectType?: 'game-engine' | 'compiler' | 'web-app' | 'mobile' | 'generic';
        enableAgents?: boolean; // default: true when complexity is large/complex
        enableMemory?: boolean; // default: true — create agent-memory/ dirs
        // v7.4 routing: fable for architecture / complex bugs / code review,
        // opus for edits / tests / docs / refactoring, haiku for research.
        modelAssignment?: {
            core?: string; // default: 'fable' (architecture, complex bugs, review)
            standard?: string; // default: 'opus' (edits, tests, docs, refactoring)
            research?: string; // default: 'haiku' (research, summaries)
        };
    };
    // Reference implementation configuration (v5.0)
    referenceSource?: {
        enabled?: boolean;
        path?: string; // Path to reference source tree
        type?: 'source-tree' | 'compiler' | 'api-spec';
        citationFormat?: string; // e.g., "@source UE5 <file>:<line>"
        mandatoryFor?: string[]; // Domains requiring reference (e.g., ["rendering", "physics"])
    };
}

export interface LogEntry {
    timestamp: string;
    level: 'debug' | 'info' | 'warn' | 'error';
    message: string;
    context?: Record<string, unknown>;
    taskId?: string;
    duration?: number;
}

export interface TelemetryData {
    taskMetrics: {
        [taskId: string]: {
            executionTime: number[];
            attempts: number[];
            successRate: number;
            coverageTrend: number[];
        };
    };
    systemMetrics: {
        cpuUsage: number[];
        memoryUsage: number[];
        diskUsage: number[];
    };
    cliMetrics: {
        [cliTool: string]: {
            responseTime: number[];
            timeoutCount: number;
            successRate: number;
        };
    };
    lastUpdated: string;
}

// Skills System Types (v2.0)

export type SkillCategory =
    | 'languages'
    | 'modules'
    | 'workflows'
    | 'ides'
    | 'core'
    /** Opt-in development skills (`templates/skills/dev/`); never auto-enabled. */
    | 'dev'
    | 'cli'
    | 'git'
    | 'hooks'
    /** v7.2: skills under the project's own `.claude/skills/` (user-owned). */
    | 'project';

export interface SkillMetadata {
    name: string;
    description: string;
    version?: string;
    category?: SkillCategory;
    author?: string;
    tags?: string[];
    dependencies?: string[];
    conflicts?: string[];
}

export interface Skill {
    id: string;
    path: string;
    metadata: SkillMetadata;
    content: string;
    category: SkillCategory;
    enabled: boolean;
}

export interface SkillsIndex {
    skills: Skill[];
    categories: Record<SkillCategory, Skill[]>;
    lastUpdated: string;
}

export interface SkillsConfig {
    enabled: string[];
    disabled?: string[];
    order?: string[];
    customSkillsPath?: string;
    autoDetect?: boolean;
}

export interface SkillConflict {
    skillA: string;
    skillB: string;
    reason: string;
    resolution?: 'choose_a' | 'choose_b' | 'manual';
}

export interface SkillValidationResult {
    valid: boolean;
    errors: string[];
    warnings: string[];
    conflicts: SkillConflict[];
}

// Context Intelligence Layer Types (v4.4)

export type DecisionStatus = 'proposed' | 'accepted' | 'superseded' | 'deprecated';

export interface Decision {
    id: number;
    slug: string;
    title: string;
    status: DecisionStatus;
    date: string;
    context: string;
    decision: string;
    alternatives: string[];
    consequences: string;
    supersededBy?: number;
    relatedTasks?: string[];
}

export type KnowledgeType = 'pattern' | 'anti-pattern';
export type KnowledgeCategory =
    'architecture' | 'code' | 'testing' | 'security' | 'performance' | 'devops';

export interface KnowledgeEntry {
    id: string;
    type: KnowledgeType;
    title: string;
    category: KnowledgeCategory;
    description: string;
    example?: string;
    whenToUse?: string;
    whenNotToUse?: string;
    createdAt: string;
    tags: string[];
    source: 'manual' | 'learn';
}

export interface Learning {
    id: string;
    title: string;
    content: string;
    source: 'manual' | 'task-archive';
    relatedTask?: string;
    relatedDecision?: number;
    tags: string[];
    createdAt: string;
    /**
     * v7.2: how many times this learning was captured under the same title.
     * Absent on legacy entries (treated as 1). At 2+ it is a skill candidate.
     */
    occurrences?: number;
    /** v7.2: last time it was captured again. */
    lastSeenAt?: string;
    promotedTo?: {
        type: 'knowledge' | 'decision' | 'skill';
        id: string;
    };
    /** v8: slug of the kind of work it belongs to; also names the technique's skill. */
    technique?: string;
    /** v8: how the next run catches this before delivery. */
    check?: string;
    /** v8: the fix was seen working. False or absent: still a hypothesis. */
    proven?: boolean;
    /** v8: not a lesson but a result the operator accepted, to start from. */
    reference?: boolean;
    /** v8: why it no longer holds. Kept on disk, out of every brief. */
    retired?: string;
    /** v8: `occurrences` when it last went into the technique's skill. */
    taughtAt?: number;
}

export type {
    WorkspaceConfig,
    WorkspaceProject,
    WorkspaceStatus,
    WorkspaceProjectStatus,
} from './core/workspace/workspace-types.js';
