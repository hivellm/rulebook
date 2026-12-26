#!/usr/bin/env node

import { Command } from 'commander';
import type { TaskCreateOptions } from './cli/commands/task.js';
import type { CheckpointOptions } from './cli/commands/session.js';
import {
    initCommand,
    validateCommand,
    workflowsCommand,
    checkDepsCommand,
    checkCoverageCommand,
    versionCommand,
    configCommand,
    tasksCommand,
    taskCreateCommand,
    taskListCommand,
    taskShowCommand,
    taskValidateCommand,
    taskArchiveCommand,
    taskAskCommand,
    taskQuestionsCommand,
    taskAnswerCommand,
    updateCommand,
    mcpServerCommand,
    mcpInitCommand,
    // Skills commands (v2.0)
    skillListCommand,
    skillAddCommand,
    skillRemoveCommand,
    skillShowCommand,
    skillSearchCommand,
    // Plans commands (v4.0)
    plansShowCommand,
    plansInitCommand,
    plansClearCommand,
    continueCommand,
    modeSetCommand,
    // Override commands (v4.0)
    overrideShowCommand,
    overrideEditCommand,
    overrideClearCommand,
    // Setup commands
    migrateMemoryDirectory,
    // Workspace commands (v4.2)
    workspaceInitCommand,
    workspaceAddCommand,
    workspaceRemoveCommand,
    workspaceListCommand,
    workspaceStatusCommand,
    // Context Intelligence commands (v4.4)
    decisionCreateCommand,
    decisionListCommand,
    decisionShowCommand,
    decisionSupersedeCommand,
    knowledgeAddCommand,
    knowledgeListCommand,
    knowledgeShowCommand,
    knowledgeRemoveCommand,
    learnCaptureCommand,
    learnBriefCommand,
    learnListCommand,
    learnPromoteCommand,
    learnRetireCommand,
    // Analysis commands (v5.3.0)
    // Doctor command (v5.3.0)
    doctorCommand,
} from './cli/commands/index.js';
import { DEFAULT_CLAUDE_MODEL } from './cli/commands/claude.js';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

// Get version from package.json
function getVersion(): string {
    try {
        const __dirname = path.dirname(fileURLToPath(import.meta.url));
        const packagePath = path.join(__dirname, '..', 'package.json');
        const packageJson = JSON.parse(readFileSync(packagePath, 'utf-8'));
        return packageJson.version;
    } catch {
        return '0.12.1'; // Fallback version
    }
}

const program = new Command();

program
    .name('rulebook')
    .description('CLI tool to standardize AI-generated projects with templates and rules')
    .version(getVersion())
    // Root options only before the subcommand, so `changelog preview --version <v>`
    // reaches the subcommand instead of printing rulebook's version.
    .enablePositionalOptions();

program
    .command('init')
    .description('Initialize rulebook for current project')
    .option('-y, --yes', 'Skip prompts and use detected defaults')
    .option('-q, --quick', 'Quick setup with minimal prompts (language, MCP, hooks only)')
    .option('--minimal', 'Enable essentials-only setup mode')
    .option('--light', 'Light mode: bare minimum rules (no tests, no linting)')
    .option('--lean', 'Lean mode: AGENTS.md is a lightweight index (<3KB) referencing spec files')
    .option('--package <name>', 'Initialize only a single package inside a monorepo')
    .option('--add-sequential-thinking', 'Auto-add sequential-thinking MCP to .mcp.json')
    .option('--typesafe', 'Enable the TypeSafe (Jev) integration (on by default)')
    .option('--no-typesafe', 'Disable the TypeSafe (Jev) integration for this project')
    .option(
        '--tools <tools>',
        'Comma-separated AI tools to generate for (e.g., claude-code,cursor,gemini)'
    )
    .action(initCommand);

program
    .command('workflows')
    .description('Generate GitHub Actions workflows for detected languages')
    .action(workflowsCommand);

program
    .command('validate')
    .description('Validate project structure against rulebook standards')
    .action(validateCommand);

program
    .command('check-deps')
    .description('Check for outdated and vulnerable dependencies')
    .action(checkDepsCommand);

program
    .command('check-coverage')
    .description('Check test coverage against threshold')
    .option('-t, --threshold <number>', 'Coverage threshold percentage', '95')
    .action((options) => checkCoverageCommand({ threshold: parseInt(options.threshold) }));

program
    .command('version')
    .description('Bump project version (semantic versioning)')
    .argument('<type>', 'Version bump type: major, minor, or patch')
    .action((type: string) => {
        if (!['major', 'minor', 'patch'].includes(type)) {
            console.error('Error: type must be major, minor, or patch');
            process.exit(1);
        }
        versionCommand({ type: type as 'major' | 'minor' | 'patch' });
    });

program
    .command('doctor')
    .description('Run rulebook health checks (file sizes, broken imports, stale state)')
    .option(
        '--perf',
        'Read-only per-call cost report: hooks with p50/p90 from transcripts, CLI resolution, MCP launch and live servers, leftovers, Codex'
    )
    .option('--json', 'Print the full report as JSON')
    .option('--days <n>', 'Transcript window for hook timing (with --perf)', '3')
    .action((options) => doctorCommand(options));

program
    .command('config')
    .description('Manage rulebook configuration')
    .option('--show', 'Show current configuration')
    .option('--set <key=value>', 'Set configuration value')
    .option('--feature <name>', 'Feature name for enable/disable')
    .option('--enable', 'Enable feature')
    .option('--disable', 'Disable feature')
    .action((options) =>
        configCommand({
            show: options.show,
            set: options.set,
            feature: options.feature,
            enable: options.enable,
            disable: options.disable,
        })
    );

// Task management commands
const taskCommand = program.command('task').description('Manage Rulebook tasks');

taskCommand
    .command('create <task-id>')
    .description('Create a new task with its content (why, what, checklist items)')
    .option('--why <text>', 'Why the change is needed (20+ characters)')
    .option('--what <text>', 'What will change')
    .option(
        '--item <text>',
        'Checklist item (repeatable)',
        (value: string, previous: string[] = []) => [...previous, value]
    )
    .option('--impact-specs <text>', 'Affected specs')
    .option('--impact-code <text>', 'Affected code')
    .option('--impact-breaking <yes|no|text>', 'Breaking change')
    .option('--impact-benefit <text>', 'User benefit')
    .option('--from <file>', 'JSON file with { why, what, items, impact }; flags override it')
    .option('--project <name>', 'Target a specific workspace project')
    .action((taskId: string, options: TaskCreateOptions & { project?: string }) =>
        taskCreateCommand(taskId, options, { project: options.project })
    );

taskCommand
    .command('list')
    .description('List all tasks')
    .option('--archived', 'Include archived tasks')
    .option('--project <name>', 'Target a specific workspace project')
    .option('--all-projects', 'List tasks from all workspace projects')
    .option('--all', "Team mode: every author's tasks (default: yours)")
    .option('--author <handle>', "Team mode: one author's tasks")
    .action(
        (options: {
            archived?: boolean;
            project?: string;
            allProjects?: boolean;
            all?: boolean;
            author?: string;
        }) =>
            taskListCommand(
                options.archived || false,
                { project: options.project, allProjects: options.allProjects },
                { all: options.all, author: options.author }
            )
    );

taskCommand
    .command('reassign <task-id> <handle>')
    .description('Team mode: move a task to another author folder')
    .option('--project <name>', 'Target a specific workspace project')
    .action(async (taskId: string, handle: string, options: { project?: string }) => {
        const { taskReassignCommand } = await import('./cli/commands/task.js');
        await taskReassignCommand(taskId, handle, { project: options.project });
    });

taskCommand
    .command('show <task-id>')
    .description('Show task details')
    .option('--project <name>', 'Target a specific workspace project')
    .action((taskId: string, options: { project?: string }) =>
        taskShowCommand(taskId, { project: options.project })
    );

taskCommand
    .command('validate <task-id>')
    .description('Validate task format')
    .option('--project <name>', 'Target a specific workspace project')
    .action((taskId: string, options: { project?: string }) =>
        taskValidateCommand(taskId, { project: options.project })
    );

taskCommand
    .command('archive <task-id>')
    .description('Archive a completed task')
    .option('--skip-validation', 'Skip validation before archiving')
    .option('--project <name>', 'Target a specific workspace project')
    .action((taskId: string, options: { skipValidation?: boolean; project?: string }) =>
        taskArchiveCommand(taskId, options.skipValidation || false, { project: options.project })
    );

taskCommand
    .command('ask <task-id>')
    .description('File a decision request the agent cannot settle; marks the task blocked')
    .requiredOption('-q, --question <text>', 'One line: what must be decided')
    .option('-c, --context <text>', 'Why it cannot be decided from the spec')
    .option(
        '-o, --option <label — trade-off>',
        'A choice (repeatable)',
        (v: string, acc: string[]) => [...acc, v],
        [] as string[]
    )
    .option('-r, --recommend <label>', 'Option the agent would pick if forced')
    .option('-b, --blocks <item>', 'Checklist item waiting on this answer')
    .option('--project <name>', 'Target a specific workspace project')
    .action(
        (
            taskId: string,
            options: {
                question: string;
                context?: string;
                option: string[];
                recommend?: string;
                blocks?: string;
                project?: string;
            }
        ) => taskAskCommand(taskId, options)
    );

taskCommand
    .command('questions [task-id]')
    .description('List open decision requests awaiting the operator')
    .option('--project <name>', 'Target a specific workspace project')
    .action((taskId: string | undefined, options: { project?: string }) =>
        taskQuestionsCommand(taskId, { project: options.project })
    );

taskCommand
    .command('answer <task-id> [question-id] [answer]')
    .description('Answer a decision request (interactive form when no answer is given)')
    .option('--project <name>', 'Target a specific workspace project')
    .action(
        (
            taskId: string,
            questionId: string | undefined,
            answer: string | undefined,
            options: { project?: string }
        ) => taskAnswerCommand(taskId, questionId, answer, { project: options.project })
    );

taskCommand
    .command('blockers')
    .description('Show task blocker chain with cascade impact')
    .option('--project <name>', 'Target a specific workspace project')
    .action(async (_options: { project?: string }) => {
        const chalk = (await import('chalk')).default;
        const { resolveTaskBackend } = await import('./core/tasks/task-manager.js');
        const { ConfigManager } = await import('./core/state/config-manager.js');
        const cwd = process.cwd();
        const cm = new ConfigManager(cwd);
        const config = await cm.loadConfig();
        const rulebookDir = config?.rulebookDir || '.rulebook';
        const tm = await resolveTaskBackend(cwd, rulebookDir);
        const tasks = await tm.listTasks();
        const blockers: Array<{ taskId: string; blocks: string[]; cascadeImpact: number }> = [];

        for (const task of tasks) {
            const metadata = await tm.getTaskMetadata(task.id);
            if (metadata?.blocks && Array.isArray(metadata.blocks) && metadata.blocks.length > 0) {
                blockers.push({
                    taskId: task.id,
                    blocks: metadata.blocks as string[],
                    cascadeImpact:
                        (metadata.cascadeImpact as number) || (metadata.blocks as string[]).length,
                });
            }
        }

        if (blockers.length === 0) {
            console.log(
                chalk.gray(
                    'No blocker chains found. Add "blocks" field to task .metadata.json to track dependencies.'
                )
            );
            return;
        }

        blockers.sort((a, b) => b.cascadeImpact - a.cascadeImpact);
        console.log(chalk.bold('\nBlocker Chain (highest cascade impact first)\n'));
        for (const b of blockers) {
            const impact =
                b.cascadeImpact >= 3
                    ? chalk.red('HIGH')
                    : b.cascadeImpact >= 2
                      ? chalk.yellow('MEDIUM')
                      : chalk.gray('LOW');
            console.log(
                `  ${chalk.green(b.taskId)} → blocks: ${b.blocks.join(', ')} (${b.cascadeImpact} tasks, ${impact} impact)`
            );
        }
        console.log('');
    });

taskCommand
    .command('blocked-by <task-id>')
    .description('Show what blocks a specific task')
    .action(async (taskId: string) => {
        const chalk = (await import('chalk')).default;
        const { resolveTaskBackend } = await import('./core/tasks/task-manager.js');
        const { ConfigManager } = await import('./core/state/config-manager.js');
        const cwd = process.cwd();
        const cm = new ConfigManager(cwd);
        const config = await cm.loadConfig();
        const rulebookDir = config?.rulebookDir || '.rulebook';
        const tm = await resolveTaskBackend(cwd, rulebookDir);
        const metadata = await tm.getTaskMetadata(taskId);
        if (!metadata) {
            console.log(chalk.yellow(`Task "${taskId}" not found or has no metadata.`));
            return;
        }
        const blockedBy = Array.isArray(metadata.blockedBy) ? (metadata.blockedBy as string[]) : [];
        if (blockedBy.length === 0) {
            console.log(chalk.green(`Task "${taskId}" is not blocked by anything.`));
        } else {
            console.log(chalk.bold(`\nTask "${taskId}" is blocked by:\n`));
            for (const b of blockedBy) {
                console.log(`  ${chalk.red('→')} ${b}`);
            }
            console.log('');
        }
    });

// Legacy tasks command (deprecated)
program
    .command('tasks')
    .description('Manage tasks (DEPRECATED - use "task" commands)')
    .option('--tree', 'Show task dependency tree')
    .option('--current', 'Show current active task')
    .option('--status <taskId>', 'Update task status')
    .action((options) =>
        tasksCommand({
            tree: options.tree,
            current: options.current,
            status: options.status,
        })
    );

// Team mode (v7.6): per-author task folders for people sharing a repo — not
// Claude Code Agent Teams.
const teamCommand = program
    .command('team')
    .description("Team mode: keep each developer's tasks in their own folder");

teamCommand
    .command('enable')
    .description('Move flat tasks into tasks/<handle>/ (author from git) and turn team mode on')
    .option('--dry-run', 'Print the plan without changing anything')
    .option('-y, --yes', 'Apply without confirmation')
    .option(
        '--assign <id=handle>',
        'Override the inferred author of a task (repeatable)',
        (value: string, previous: string[] = []) => [...previous, value]
    )
    .option('--project <name>', 'Target a specific workspace project')
    .action(
        async (options: {
            dryRun?: boolean;
            yes?: boolean;
            assign?: string[];
            project?: string;
        }) => {
            const { teamEnableCommand } = await import('./cli/commands/team.js');
            process.exitCode = await teamEnableCommand(options);
        }
    );

teamCommand
    .command('disable')
    .description('Move every task back to tasks/<task-id>/ and turn team mode off')
    .option('--dry-run', 'Print the plan without changing anything')
    .option('-y, --yes', 'Apply without confirmation')
    .option('--project <name>', 'Target a specific workspace project')
    .action(async (options: { dryRun?: boolean; yes?: boolean; project?: string }) => {
        const { teamDisableCommand } = await import('./cli/commands/team.js');
        process.exitCode = await teamDisableCommand(options);
    });

teamCommand
    .command('whoami')
    .description('Show your handle in this repo, or save it with --set')
    .option('--set <handle>', 'Save your handle for this clone (local git config)')
    .option('--project <name>', 'Target a specific workspace project')
    .action(async (options: { set?: string; project?: string }) => {
        const { teamWhoamiCommand } = await import('./cli/commands/team.js');
        process.exitCode = await teamWhoamiCommand(options);
    });

teamCommand
    .command('status')
    .description('Mode, your handle, tasks per handle and legacy flat tasks')
    .option('--project <name>', 'Target a specific workspace project')
    .action(async (options: { project?: string }) => {
        const { teamStatusCommand } = await import('./cli/commands/team.js');
        process.exitCode = await teamStatusCommand(options);
    });

// How the operator works, in every project (v8).
program
    .command('operator [action] [rule]')
    .description('How you work, for every project: show it, or operator add "<rule>"')
    .action(async (action?: string, rule?: string) => {
        const { operatorCommand } = await import('./cli/commands/operator.js');
        if (action !== undefined && (action !== 'add' || rule === undefined)) {
            console.log('Usage: rulebook operator | rulebook operator add "<rule>"');
            process.exitCode = 1;
            return;
        }
        process.exitCode = await operatorCommand(rule);
    });

// Session journal (v8): what each agent session was asked, did and left open.
const sessionCommand = program
    .command('session')
    .description('Session journal: what each agent session was asked and left open');

sessionCommand
    .command('list')
    .description('Recent sessions, newest first, with their open requests')
    .option('--all', 'Include sessions older than 14 days')
    .action(async (options: { all?: boolean }) => {
        const { sessionListCommand } = await import('./cli/commands/session.js');
        process.exitCode = await sessionListCommand(options);
    });

sessionCommand
    .command('show <id>')
    .description('Requests, agents and checkpoints of one session (id or prefix)')
    .action(async (id: string) => {
        const { sessionShowCommand } = await import('./cli/commands/session.js');
        process.exitCode = await sessionShowCommand(id);
    });

const repeatable = (value: string, previous: string[] = []): string[] => [...previous, value];

sessionCommand
    .command('checkpoint <id>')
    .description('Record progress in a session (its id, a prefix, or any label for a new one)')
    .option('--add <request>', 'Register a request (repeatable)', repeatable)
    .option(
        '--done <rN: outcome>',
        'Close a request; "k2" drops a kept fact that no longer holds (repeatable)',
        repeatable
    )
    .option(
        '--wait <rN: question>',
        'The request waits for this answer of the operator, or "rN: session <name>: what it owes" (repeatable)',
        repeatable
    )
    .option(
        '--keep <fact>',
        'A rule, decision or file owner that stays valid (repeatable)',
        repeatable
    )
    .option(
        '--learned <rN: what, where>',
        'What was written down after a correction or an accepted result (repeatable)',
        repeatable
    )
    .option(
        '--show <rN: title | agent: line>',
        'What the side panel shows, in the language of the operator (repeatable)',
        repeatable
    )
    .option('--summary <text>', 'Current state and next step')
    .option(
        '--json',
        'Read {"add":[],"done":[],"wait":[],"keep":[],"learned":[],"show":[],"summary":""} from stdin instead'
    )
    .action(async (id: string, options: CheckpointOptions & { json?: boolean }) => {
        const { sessionCheckpointCommand } = await import('./cli/commands/session.js');
        process.exitCode = await sessionCheckpointCommand(id, options);
    });

sessionCommand
    .command('resume <from>')
    .description('Move the open work of session <from> into another one and print what it left')
    .requiredOption('--session <id>', 'The session that takes the work over')
    .action(async (from: string, options: { session: string }) => {
        const { sessionResumeCommand } = await import('./cli/commands/session.js');
        process.exitCode = await sessionResumeCommand(from, options);
    });

// Changelog fragments (v7.7, issue #33): one file per change, collected at
// release, so parallel branches never edit the same CHANGELOG.md lines.
const changelogCommand = program
    .command('changelog')
    .description(
        'Changelog fragments: one file per change in .rulebook/changes/, collected into CHANGELOG.md at release'
    );

changelogCommand
    .command('add')
    .description('Write a changelog fragment (.rulebook/changes/<name>.md); prints its path')
    .option('--type <type>', 'added | changed | deprecated | removed | fixed | security')
    .option('--name <name>', 'Kebab-case fragment name (default: the current git branch)')
    .option('--breaking', 'Mark the change as breaking')
    .option('-m, --message <markdown>', 'The entry; required without a terminal')
    .action(
        async (options: { type?: string; name?: string; breaking?: boolean; message?: string }) => {
            const { changelogAddCommand } = await import('./cli/commands/changelog.js');
            process.exitCode = await changelogAddCommand(options);
        }
    );

changelogCommand
    .command('preview')
    .description('Print the section `release` would write; changes nothing')
    .option('--version <version>', 'Version for the heading (default: [Unreleased])')
    .action(async (options: { version?: string }) => {
        const { changelogPreviewCommand } = await import('./cli/commands/changelog.js');
        process.exitCode = await changelogPreviewCommand(options);
    });

changelogCommand
    .command('release <version>')
    .description(
        'Collect the fragments and any [Unreleased] section into "## [<version>] - <date>" in CHANGELOG.md, then delete the fragments. Does not bump package.json.'
    )
    .option('--date <YYYY-MM-DD>', 'Release date (default: today)')
    .option('--dry-run', 'Print the section without writing or deleting anything')
    .action(async (version: string, options: { date?: string; dryRun?: boolean }) => {
        const { changelogReleaseCommand } = await import('./cli/commands/changelog.js');
        process.exitCode = await changelogReleaseCommand(version, options);
    });

program
    .command('update')
    .description('Update AGENTS.md and .rulebook to latest version')
    .option('-y, --yes', 'Skip confirmation prompt')
    .option('--dry-run', 'Print the v6->v7 migration plan without changing any file')
    .option('--minimal', 'Regenerate using minimal mode (essentials only)')
    .option('--light', 'Light mode: bare minimum rules (no tests, no linting)')
    .option('--lean', 'Lean mode: AGENTS.md is a lightweight index (<3KB) referencing spec files')
    .option('--typesafe', 'Enable the TypeSafe (Jev) integration (on by default)')
    .option('--no-typesafe', 'Disable the TypeSafe (Jev) integration for this project')
    .option(
        '--tools <tools>',
        'Comma-separated AI tools to generate for (e.g., claude-code,cursor,gemini)'
    )
    .action(updateCommand);

// Jev entry gate (v7.4)
program
    .command('gate [prompt]')
    .description('Route an operator prompt through the Jev entry gate (TypeSafe System One)')
    .option('--notes <text>', 'What you want decided')
    .option('--json', 'Print the full result as JSON')
    .option('--check', 'Verify the TypeSafe key and one live call')
    .option('--strict', 'With --check: exit 2 when the gate is unavailable')
    .action(
        async (
            prompt: string | undefined,
            opts: { notes?: string; json?: boolean; check?: boolean; strict?: boolean }
        ) => {
            const { gateCommand } = await import('./cli/commands/gate.js');
            process.exitCode = await gateCommand(prompt, opts);
        }
    );

// Claude Code hook entry point (v7.4) — called by .claude/hooks/jev-gate.sh,
// not by people, so it stays out of the help list. Always exits 0.
program
    .command('hook <event>', { hidden: true })
    .description('Run a rulebook Claude Code hook (reads the hook JSON on stdin)')
    .action(async (event: string) => {
        const { hookCommand } = await import('./cli/commands/hook.js');
        process.exitCode = await hookCommand(event);
    });

// MCP commands
const mcpCommand = program.command('mcp').description('Manage Rulebook MCP server');

mcpCommand
    .command('init')
    .description('Initialize MCP configuration in .rulebook and .cursor/mcp.json')
    .option('--workspace', 'Configure MCP for workspace mode (multi-project)')
    .option(
        '--fast',
        'Register `node <installed server>` in Claude Code local scope (this machine only) and print the Codex snippet'
    )
    .action((options: { workspace?: boolean; fast?: boolean }) => mcpInitCommand(options));

program
    .command('mcp-server')
    .description('Start Rulebook MCP server for task management via MCP protocol (stdio transport)')
    .option('--workspace', 'Run in workspace mode (multi-project)')
    .action(() => {
        mcpServerCommand();
    });

// Claude Code setup command
const claudeCommand = program
    .command('claude')
    .description('Apply the recommended Claude Code setup (MCP, agents, workflows, settings)');

claudeCommand
    .command('setup', { isDefault: true })
    .description('Install integrations and apply opinionated, cost-aware settings')
    .option('--model <model>', `Default model for settings.json (default: ${DEFAULT_CLAUDE_MODEL})`)
    .option('--typesafe', 'Enable the TypeSafe (Jev) integration (on by default)')
    .option('--no-typesafe', 'Disable the TypeSafe (Jev) integration for this project')
    .action(async (opts: { model?: string; typesafe?: boolean }) => {
        const { claudeSetupCommand } = await import('./cli/commands/claude.js');
        await claudeSetupCommand({ model: opts.model, typesafe: opts.typesafe });
    });

// Skills commands (v2.0)
const skillCommand = program.command('skill').description('Manage Rulebook skills (v2.0)');

skillCommand
    .command('list')
    .description('List all available skills')
    .option('-c, --category <category>', 'Filter by category')
    .option('-e, --enabled', 'Show only enabled skills')
    .action((options: { category?: string; enabled?: boolean }) =>
        skillListCommand({ category: options.category, enabled: options.enabled })
    );

skillCommand
    .command('add <skill-id>')
    .description('Add (enable) a skill')
    .action((skillId: string) => skillAddCommand(skillId));

skillCommand
    .command('remove <skill-id>')
    .description('Remove (disable) a skill')
    .action((skillId: string) => skillRemoveCommand(skillId));

skillCommand
    .command('show <skill-id>')
    .description('Show skill details')
    .action((skillId: string) => skillShowCommand(skillId));

skillCommand
    .command('search <query>')
    .description('Search for skills by name, description, or tags')
    .action((query: string) => skillSearchCommand(query));

// Plans commands (v4.0) — PLANS.md session scratchpad
const plansCommand = program.command('plans').description('Manage PLANS.md session scratchpad');

plansCommand
    .command('show')
    .description('Display current PLANS.md context and history')
    .action(() => plansShowCommand());

plansCommand
    .command('init')
    .description('Create PLANS.md in .rulebook/')
    .action(() => plansInitCommand());

plansCommand
    .command('clear')
    .description('Reset PLANS.md to empty template')
    .action(() => plansClearCommand());

// Continue command — generate session continuity context
program
    .command('continue')
    .description('Generate session continuity context for a new AI session')
    .action(() => continueCommand());

// Mode command — set AGENTS.md generation mode
const modeCommand = program.command('mode').description('Configure AGENTS.md generation mode');
modeCommand
    .command('set <mode>')
    .description('Set AGENTS.md mode: lean (lightweight index) or full (all rules inline)')
    .action((mode: string) => {
        if (mode !== 'lean' && mode !== 'full') {
            console.error(`Invalid mode "${mode}". Use "lean" or "full".`);
            process.exit(1);
        }
        modeSetCommand(mode as 'lean' | 'full');
    });

// Override commands (v4.0) — AGENTS.override.md management
const overrideCommand = program
    .command('override')
    .description('Manage AGENTS.override.md — project-specific rules that survive updates');

overrideCommand
    .command('show')
    .description('Display current override content')
    .action(() => overrideShowCommand());

overrideCommand
    .command('edit')
    .description('Open AGENTS.override.md in $EDITOR (or print path)')
    .action(() => overrideEditCommand());

overrideCommand
    .command('clear')
    .description('Reset AGENTS.override.md to empty template')
    .action(() => overrideClearCommand());

program
    .command('migrate:memory')
    .description('Migrate .rulebook-memory to .rulebook/memory structure')
    .action(() => migrateMemoryDirectory());

// Workspace commands (v4.2)
const workspaceCommand = program.command('workspace').description('Manage multi-project workspace');

workspaceCommand
    .command('init')
    .description('Initialize workspace config (auto-detects monorepo, .code-workspace, etc.)')
    .action(() => workspaceInitCommand());

workspaceCommand
    .command('add <path>')
    .description('Add a project to the workspace')
    .action((projectPath: string) => workspaceAddCommand(projectPath));

workspaceCommand
    .command('remove <name>')
    .description('Remove a project from the workspace')
    .action((name: string) => workspaceRemoveCommand(name));

workspaceCommand
    .command('list')
    .description('List all projects in the workspace')
    .action(() => workspaceListCommand());

workspaceCommand
    .command('status')
    .description('Show detailed workspace status (workers, tasks, memory)')
    .action(() => workspaceStatusCommand());

// Context Intelligence commands (v4.4)
const decisionCommand = program
    .command('decision')
    .description('Manage Architecture Decision Records');

decisionCommand
    .command('create <title>')
    .description('Create a new decision record')
    .option('--context <context>', 'Decision context')
    .option('--related-task <taskId>', 'Related task ID')
    .action((title: string, options: { context?: string; relatedTask?: string }) =>
        decisionCreateCommand(title, options)
    );

decisionCommand
    .command('list')
    .description('List all decisions')
    .option('--status <status>', 'Filter by status: proposed, accepted, superseded, deprecated')
    .action((options: { status?: string }) => decisionListCommand(options));

decisionCommand
    .command('show <id>')
    .description('Show decision details')
    .action((id: string) => decisionShowCommand(id));

decisionCommand
    .command('supersede <oldId> <newId>')
    .description('Mark a decision as superseded by another')
    .action((oldId: string, newId: string) => decisionSupersedeCommand(oldId, newId));

const knowledgeCommand = program.command('knowledge').description('Manage project knowledge base');

knowledgeCommand
    .command('add <type> <title>')
    .description('Add a pattern or anti-pattern')
    .option(
        '--category <category>',
        'Category: architecture, code, testing, security, performance, devops',
        'code'
    )
    .option('--description <desc>', 'Description of the pattern')
    .action((type: string, title: string, options: { category?: string; description?: string }) =>
        knowledgeAddCommand(type, title, options)
    );

knowledgeCommand
    .command('list')
    .description('List knowledge entries')
    .option('--type <type>', 'Filter by type: pattern, anti-pattern')
    .option('--category <category>', 'Filter by category')
    .action((options: { type?: string; category?: string }) => knowledgeListCommand(options));

knowledgeCommand
    .command('show <id>')
    .description('Show knowledge entry details')
    .action((id: string) => knowledgeShowCommand(id));

knowledgeCommand
    .command('remove <id>')
    .description('Remove a knowledge entry')
    .action((id: string) => knowledgeRemoveCommand(id));

const learnCommand = program.command('learn').description('Capture and promote learnings');

learnCommand
    .command('capture')
    .alias('add')
    .description('Capture a learning')
    .option('--title <title>', 'Learning title')
    .option('--content <content>', 'Learning content')
    .option('--related-task <taskId>', 'Related task ID')
    .option('--tags <tags>', 'Comma-separated tags')
    .option('--technique <name>', 'Kind of work it belongs to (release, migration, …)')
    .option('--check <text>', 'How the next run catches this before delivery')
    .option('--proven', 'The fix was seen working')
    .option('--reference', 'Not a lesson: a result the operator accepted, to start from')
    .action((options: Parameters<typeof learnCaptureCommand>[0]) => learnCaptureCommand(options));

learnCommand
    .command('brief [technique]')
    .description('What to read before working in a technique; without a name, lists them')
    .action(async (technique?: string) => {
        process.exitCode = await learnBriefCommand(technique);
    });

learnCommand
    .command('retire <id>')
    .description('Take a lesson or reference out of force; the file stays')
    .requiredOption('--reason <text>', 'Why it no longer holds')
    .action(async (id: string, options: { reason: string }) => {
        process.exitCode = await learnRetireCommand(id, options.reason);
    });

learnCommand
    .command('list')
    .description('List learnings')
    .option('--limit <n>', 'Max results', '20')
    .action((options: { limit?: string }) => learnListCommand(options));

learnCommand
    .command('promote <id> <target>')
    .description('Promote learning to knowledge, decision, or skill (.claude/skills/<slug>/)')
    .option('--title <title>', 'Override title for the promoted entry')
    .action((id: string, target: string, options: { title?: string }) =>
        learnPromoteCommand(id, target, options)
    );

// ── Project Assessment (v5.0) ───────────────────────────────────────────

// ── Rules Management (v5.0) ─────────────────────────────────────────────

const rulesCommand = program
    .command('rules')
    .description('Manage canonical rules (.rulebook/rules/)');

rulesCommand
    .command('list')
    .description('List all canonical rules by tier')
    .action(async () => {
        const { listRules } = await import('./core/rule-engine.js');
        const chalk = (await import('chalk')).default;
        const rules = await listRules(process.cwd());
        if (rules.length === 0) {
            console.log(chalk.yellow('No canonical rules found in .rulebook/rules/'));
            console.log(
                chalk.gray('Run "rulebook rules add <name>" to install from template library')
            );
            return;
        }
        const tierLabels: Record<number, string> = {
            1: 'Tier 1 (Prohibition)',
            2: 'Tier 2 (Workflow)',
            3: 'Tier 3 (Standard)',
        };
        for (const tier of [1, 2, 3]) {
            const tierRules = rules.filter((r) => r.tier === tier);
            if (tierRules.length === 0) continue;
            console.log(chalk.bold(`\n${tierLabels[tier]}`));
            for (const r of tierRules) {
                const tools = r.tools.includes('all' as never) ? 'all tools' : r.tools.join(', ');
                console.log(`  ${chalk.green(r.name)} — ${r.description} [${chalk.gray(tools)}]`);
            }
        }
        console.log('');
    });

rulesCommand
    .command('add <name>')
    .description('Install a rule from the template library')
    .action(async (name: string) => {
        const { installRule } = await import('./core/rule-engine.js');
        const { getTemplatesDir } = await import('./core/generators/generator.js');
        const chalk = (await import('chalk')).default;
        const templatesDir = getTemplatesDir();
        const result = await installRule(process.cwd(), name, templatesDir);
        if (result) {
            console.log(chalk.green(`✓ Rule "${name}" installed to .rulebook/rules/${name}.md`));
            console.log(chalk.gray('Run "rulebook update" to project rules to all detected tools'));
        } else {
            console.log(chalk.red(`✗ Rule template "${name}" not found`));
            console.log(
                chalk.gray(
                    'Available: no-shortcuts, git-safety, sequential-editing, task-decomposition, research-first, incremental-tests, incremental-implementation, no-deferred, follow-task-sequence, session-workflow'
                )
            );
        }
    });

rulesCommand
    .command('project')
    .description('Project canonical rules to all detected tool formats')
    .action(async () => {
        const { projectRules } = await import('./core/rule-engine.js');
        const { existsSync } = await import('fs');
        const { join } = await import('path');
        const ora = (await import('ora')).default;
        const cwd = process.cwd();
        const spinner = ora('Projecting rules to Claude Code...').start();
        const result = await projectRules(cwd, {
            claudeCode: existsSync(join(cwd, '.claude')) || existsSync(join(cwd, 'CLAUDE.md')),
        });
        spinner.succeed(`Projected ${result.claudeCode.length} rule file(s)`);
    });

program.parse(process.argv);
