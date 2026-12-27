# @hivehub/rulebook

[![npm version](https://img.shields.io/npm/v/@hivehub/rulebook?logo=npm&logoColor=white)](https://www.npmjs.com/package/@hivehub/rulebook)
[![npm downloads](https://img.shields.io/npm/dm/@hivehub/rulebook?logo=npm&logoColor=white)](https://www.npmjs.com/package/@hivehub/rulebook)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[![Tests](https://img.shields.io/github/actions/workflow/status/hivellm/rulebook/test.yml?label=tests&logo=github)](https://github.com/hivellm/rulebook/actions/workflows/test.yml)
[![Build](https://img.shields.io/github/actions/workflow/status/hivellm/rulebook/build.yml?label=build&logo=github)](https://github.com/hivellm/rulebook/actions/workflows/build.yml)

> Tool-agnostic AI development framework. One `init` generates **`AGENTS.md`** — the universal standard every AI coding agent reads — plus Claude Code integration, quality gates, spec-driven task management, and an MCP server. Auto-detects 28 languages.

**v8: nothing you ask gets lost, and what you teach comes back.** A
[session journal](#session-journal-v8) keeps every request until it is closed,
also across windows, accounts and crashes. Corrections become lessons that are
read [before the same kind of work](#techniques-work-that-comes-back-gets-better-v8),
questions for you come up in the question box, and a
[side panel](#side-panel-v8) shows what each agent is doing.

Built to assist frontier models, never to anchor them: ~1.6k tokens of
always-on context in Claude Code plus 6 consolidated MCP tools, no permission
prompts for routine work, and a main session that does small work itself and
delegates the rest to model-routed subagents. The context size is
[measured](docs/analysis/v7-performance/README.md) and budgeted in CI.

**Upgrading?** From v7: run `rulebook update`. It installs the journal hooks,
which need `@hivehub/rulebook` 8 in the project or globally;
[how to turn them off](#session-journal-v8). From v6: see the
[migration guide](docs/guides/migration-v6-to-v7.md). `update --dry-run` shows
the plan first.

---

## Quick Start

```bash
# Initialize — auto-detects languages and sets up rules, gates, and MCP
npx @hivehub/rulebook@latest init

# Update an existing project to the latest rules
npx @hivehub/rulebook@latest update

# Apply the recommended Claude Code setup (MCP, permissions, statusline)
npx @hivehub/rulebook@latest claude
```

Then, inside Claude Code, spec a feature and let the backlog implement itself
(workflows are opt-in — `rulebook claude --workflows` installs them):

```
/spec rate-limit the public REST API   # asks questions, creates rulebook tasks
/rulebook-driver                        # implements every task, fable review gate
```

> Install globally with `npm install -g @hivehub/rulebook` to use `rulebook` directly.

---

## Why Rulebook

AI coding agents produce inconsistent, error-prone code without clear guidelines. Rulebook gives every agent the same rules from a single source of truth — and stays tool-agnostic by generating the **`AGENTS.md`** standard that Claude Code, Cursor, Codex, Gemini, Copilot, and other agents read natively. No per-tool adapters to maintain.

| What | How |
|------|-----|
| **Universal rules** | `AGENTS.md` + `CLAUDE.md` generated from one source — read natively by any AGENTS.md-aware agent |
| **Quality gates** | Pre-commit (lint, type-check, format) + pre-push (build, tests) hooks — language-aware, cross-platform |
| **Spec-driven tasks** | OpenSpec-compatible tasks with a docs + tests tail — check it or archive with a one-line waiver |
| **6 MCP tools** | `rulebook_task` / `_memory` / `_session` / `_skill` / `_rules` / `_gate` (+ `_workspace` in workspace mode) — action-parameterized, ~7.4 KB of schemas total |
| **Nothing gets lost** | Local session journal: open requests, decisions and lessons survive a crash, `/clear` or a change of account |
| **Lean by design** | One path-only guard on edits, full-autonomy permissions, no content regexes, no ceremony for small fixes |
| **28 languages** | Auto-detected with confidence scores; language-specific templates and CI/CD workflows |

---

## Core Features

### Orchestration by judgment (v7.5)

By default (`"orchestration": "judgment"`) the main session does small, local
work itself — files already in context, about 3 or fewer to change — and
delegates when it pays: independent parts with disjoint files (in parallel),
broad exploration, long work, or a main context past ~150k tokens. Delegation
buys context protection and parallelism, not speed. Every agent call names its
model: **Fable 5.1** for architecture, hard bugs and review; **Opus 5.5** for
edits, tests and docs; **Haiku 4.5** for research. The v7.4 protocol, where the
main session delegates every task, stays available as an opt-in
(`"orchestration": "orchestrator"`). Details:
[Multi-Agent Workflows](#multi-agent-workflows).

### Codex

Codex reads `AGENTS.override.md` *instead of* `AGENTS.md` when both exist in a
folder, so `init`/`update` keep a small rulebook block (~300 tokens) at the top
of `AGENTS.override.md`, between `RULEBOOK-CODEX:START/END` markers; your own
rules below it are never touched. The block is one HTML comment: Codex reads the
file raw and sees it, while Claude Code, which imports the override from
`CLAUDE.md`, strips HTML comments and so doesn't load the same rules twice.
Rulebook's `.claude/hooks` guards do not run in Codex:
Codex runs project hooks only after you trust them, and its tools are named
differently (`exec_command`, `apply_patch`, … rather than `Bash`, `Edit`,
`Write`), so a hook matcher written for Claude never fires there. Check what
Codex loads with `codex debug prompt-input "x"`.

### Modular rules

Rulebook generates small files instead of one massive one:

```
CLAUDE.md                     — Claude Code entry point, under 200 lines
  @imports AGENTS.override.md — your project overrides (survive updates)
AGENTS.md                     — the same rules for every other agent
.claude/rules/                — language rules, loaded only for matching files
.rulebook/specs/              — longer references, read on demand
```

### Task management

Spec-driven development in an OpenSpec-compatible format — phase-prefixed task IDs, a mandatory tail (docs + tests + verify), and automatic archival.

```bash
rulebook task create phase1_add-auth --why "<why, 20+ chars>" --what "<what>" --item "<step>"   # Create a complete task
rulebook task list                       # See pending work
rulebook task validate phase1_add-auth   # Check format
rulebook task archive phase1_add-auth    # Archive when done
```

Each task gets `proposal.md` (why), `tasks.md` (checklist), and `specs/` (SHALL/MUST requirements with Given/When/Then scenarios).

#### Decision requests: no more silently stuck tasks

An agent that reaches a choice the spec does not settle is told to decide it
when the choice is reversible and in scope, and otherwise to file an explicit
**decision request** instead of burying the question in prose:

```bash
rulebook task ask phase1_add-auth -q "Which identity provider?" \
  -o "Auth0 — hosted, fastest" -o "Keycloak — self-hosted" -r "Auth0" -b "1.2 wire login"
rulebook task questions                  # everything awaiting the operator
rulebook task answer phase1_add-auth     # interactive form: pick an option or type a decision
```

Filing a question marks the task `blocked` and hands the agent a ready-to-show
operator prompt (Claude Code renders it as an `AskUserQuestion` form). Answering
records the decision on the task and moves it back to `in-progress`. A task
cannot be marked `blocked` without an open question or a `blockedBy`
dependency, and cannot be archived over an open question. Open questions are
listed by `rulebook_session start`, `rulebook_task {action:"questions"}`,
and `.rulebook/STATE.md`, so they are seen before new work
starts. The `rulebook-driver` workflow stops with `awaiting-decision` instead
of looping on a blocked item. Both task backends support it.

#### Task backend: files (default) or GitHub issues

By default tasks are directories under `.rulebook/tasks/`. Projects running
several agents at once can switch to GitHub issues instead, where one issue is
one task:

```jsonc
// .rulebook/rulebook.json
{ "tasks": { "backend": "github", "repo": "owner/name", "label": "rulebook-task" } }
```

The commands above and the `rulebook_task` MCP tool are unchanged — they talk
to whichever backend is configured, and agents can equally drive `gh` directly.
`repo` is optional (`gh` infers it from the remote).

Why switch: GitHub is a shared store, so parallel agents — including ones in
separate worktrees or on other machines — coordinate without conflicting on
task files. Progress renders natively in the issue, and task state cannot
diverge between branches because it does not live in the repo.

What moves into the issue: `proposal.md`, `tasks.md`, `design.md` and any
`specs/<module>/spec.md` become marked sections of the issue body. Status maps
to a `rulebook-status:<state>` label, and archiving closes the issue. Project
specs under `.rulebook/specs/` stay on disk either way.

Requires `gh` on PATH and authenticated (`gh auth login`); rulebook says so
plainly rather than failing obscurely if it is missing.

#### Team mode: several developers, one task store (v7.6)

When several people (and their agents) share a repo, a flat
`.rulebook/tasks/` mixes everyone's work. Team mode is opt-in and off by
default; one command turns it on and migrates the existing tasks:

```bash
rulebook team enable --dry-run   # Show the plan: each task → the developer who created it (from git)
rulebook team enable             # Move the tasks, record each author, switch the mode on
rulebook team whoami --set jane  # Once per clone: your handle (stored in local git config, never committed)
rulebook task list               # Your tasks; --all or --author <handle> for the rest of the team
```

- Each task lives in `.rulebook/tasks/<handle>/<task-id>/` and records its
  `author`. Task ids stay unique across the project, and the archive stays flat.
- Your handle comes from `RULEBOOK_USER` or `git config rulebook.user`. When
  neither is set, the agent gets an `author-unknown` answer with a suggested
  handle, asks you which one to use, and saves it, so it asks only once per clone.
- `list`, `session start` and `.rulebook/STATE.md` show your tasks (plus
  legacy tasks nobody owns yet). Working on
  a teammate's task is allowed, and `rulebook task reassign <id> <handle>`
  hands one over.
- `rulebook update` never migrates on its own. It suggests team mode when
  several people create tasks, and offers to move tasks created flat by an
  older client.
- Everyone on the project needs rulebook ≥ 7.6 before the migration commit
  lands. Older versions read the developer folders as tasks.

Not related to Claude Code *Agent Teams*: this is about people. See the
[team mode guide](docs/guides/team-mode.md).

#### Changelog fragments: no more CHANGELOG.md conflicts (v7.7)

When every branch adds its entry under `## [Unreleased]`, parallel branches
conflict in `CHANGELOG.md` on almost every merge. Instead, each change adds
its own small file to `.rulebook/changes/`, and the release collects them:

```bash
rulebook changelog add --type fixed --message "**Login timeout.** Sessions no longer expire after 5 minutes."
rulebook changelog preview       # The section the release would write
rulebook changelog release 1.4.0 # Fragments → "## [1.4.0] - <today>" in CHANGELOG.md, then deleted
```

- A fragment is `.rulebook/changes/<name>.md`: front matter `type:` (added,
  changed, deprecated, removed, fixed, security) and optional `breaking: true`,
  then the markdown entry. The name defaults to the git branch.
- The generated rules, the task tail and the workflows tell agents to write a
  fragment and never edit `CHANGELOG.md` directly.
- `release` validates every fragment before writing, folds an existing
  `## [Unreleased]` section into the new one, and does not bump `package.json`.

See the [changelog fragments guide](docs/guides/changelog-fragments.md).

### Session journal (v8)

Small Claude Code hooks record every prompt, subagent and turn in
`.rulebook/sessions/` (local, git-ignored, flushed to disk at each event).

- **Requests stay open until they are closed.** Several at once, or one sent
  while another is running: the agent is reminded of each.
- **Any session continues another.** A new one is told what others left
  unfinished; say "continue" and it takes the work over, also after a crash, a
  power cut or a change of account.
- **Questions come up in the question box.** A question only in the text of an
  answer is easy to miss, so the agent is asked to open the box
  (`AskUserQuestion`), and your answer is recorded.
- **The main session answers for its agents.** It is told which requests nobody
  is on, gets your words again when an agent comes back, and hears when an
  agent carries so much context (over 150k tokens) that a new one is cheaper.
- **Work in no commit is named** once ten or more files have waited over an hour.

The hooks can hold the end of a turn, once for each reason: something learned is
not written down, a request is open and waits for nobody, or a question is not
in the box. Of all tool calls they run only on the question box.

```bash
rulebook session list          # sessions with their open requests
rulebook session show <id>     # what was asked, done and left open
```

Turn parts off under `sessions` in `.rulebook/rulebook.json`: `questionBox`,
`keepGoing`, `uncommitted`, or all of it with `"journal": false` and
`rulebook update`. Guide: [Session Journal](docs/guides/session-journal.md).

### Side panel (v8)

A Claude Code plugin that shows, next to the chat, the agents at work and what
each is doing, what waits for you, what is still to do and what is done. It
reads the session journal, so nothing is kept by hand.

```
/plugin install rulebook --marketplace hivellm/rulebook
```

Guide: [Side Panel](docs/guides/panel.md).

### How you work, in every project (v8)

Rules of yours that hold everywhere go in one file, `~/.claude/operator.md`,
read at the start of every session.

```bash
rulebook operator                                  # show it
rulebook operator add "Run only the tests that the change affects."
```

Guide: [How You Work](docs/guides/operator.md).

### Knowledge, decisions & learnings

Lightweight, file-based project memory — plain markdown, searchable, committed with your repo.

```bash
rulebook knowledge list      # patterns and anti-patterns
rulebook decision list       # architecture decision records
rulebook learn list          # captured implementation learnings
```

#### Techniques: work that comes back gets better (v8)

A technique is a kind of work the project repeats: a release, a migration, a
type of deliverable. Before it, the agent reads one brief: the results you
accepted, the procedure, and the lessons learned, each with the check that
catches it. A correction becomes a lesson; seen twice, it goes into the
technique's skill; back after that, Rulebook asks for a test, script or hook.

```bash
rulebook learn brief release                 # what to read before a release
rulebook learn capture --technique release --title ".." --content "cause, fix" --check ".."
rulebook learn promote <learning-id> skill   # → .claude/skills/<technique>/SKILL.md
```

Skills are user-owned, survive `rulebook update` and load on demand. Guide:
[Techniques](docs/guides/techniques.md).

### Structural enforcement

One path-only `PreToolUse` guard keeps agents from writing a new task's
`proposal.md` or `.metadata.json` by hand: tasks are created complete, with
`rulebook task create` or the MCP tool. It reads no file content, so ordinary
edits are never judged by their words.

Tier 1 prohibition #7 — scheduling lives in the application, never in the OS —
is enforced by `permissions.deny` rules in `.claude/settings.json` (since 7.5),
which Claude Code checks in-process, so ordinary calls spawn nothing: `Bash`
(`crontab`, `at`, `batch`, `systemctl … .timer`, `systemd-run --on-…`,
`launchctl load|bootstrap|enable|submit|kickstart`, `schtasks`), `PowerShell`
(`Register-/New-/Set-/Enable-ScheduledTask`, `Register-ScheduledJob`,
`schtasks`) and `Edit` path rules for scheduler files (`/etc/cron*`,
`/var/spool/cron`, `LaunchAgents/*.plist`, systemd `*.timer`), which Claude Code
also applies to `Write`, `>` redirects and `tee`. Rules match each subcommand
from its start, so prose never trips them; they also block read-only forms
(`crontab -l`, `schtasks /query`) and do not see `sudo …`, `sh -c '…'` or
`cp` into a scheduler directory. The `no-os-scheduling.sh` script, which covers
those forms, is installed only with the opt-in tool gate, which runs it first.

The task-scaffolding guard only spawns for files under `.rulebook/tasks/`
(hook `if` rules), and neither guard approves anything: a passing call prints
no decision. Until 7.4 both answered `allow`, which auto-approved Bash, Edit
and Write; that is now explicit — `permissions.autoApprove` in
`.rulebook/rulebook.json` (default `true`) writes `Bash(*)`, `Edit(*)` and
`Write(*)` allow rules (deny rules still win). `rulebook update` asks once,
interactively, when the field is absent; `--yes` keeps `true`. Set it to
`false` to get Claude Code's permission prompts back.

### Multi-project workspace

One MCP server manages every project in a monorepo, with fully isolated per-project managers.

```bash
rulebook workspace init                 # Create workspace config
rulebook workspace add ./frontend       # Add projects
rulebook mcp init --workspace           # Single MCP for all
```

Auto-discovers from `pnpm-workspace.yaml`, `turbo.json`, `nx.json`, `lerna.json`, or `*.code-workspace`.

---

## Multi-Agent Workflows

**Orchestration mode (v7.5).** `orchestration` in `.rulebook/rulebook.json`
picks the generated text for `CLAUDE.md`, `AGENTS.md` and
`.rulebook/specs/orchestration.md`; `rulebook update` re-renders it. If you
edited the `## Orchestration` section inside the generated `CLAUDE.md` block,
`update` keeps your text and says so.

- `judgment` (default) — the main session does small, local work itself and
  delegates independent parts, broad exploration, long work, or work in a main
  context past ~150k tokens. A subagent starts cold (~20–40k tokens), so briefs
  are complete and hand-backs are short: outcome, files changed, checks run,
  open risks. One progress line follows each dispatch and each hand-back.
- `orchestrator` (opt-in, the v7.4 behaviour) — the main session never does the
  work itself. It plans, then delegates each task to one subagent —
  independent ones in parallel — and reads their reports, not the files. Its
  own edits are the close-out: CHANGELOG and commits.

Close-out is the same in both modes: CHANGELOG per PR or release, one full diff
review per PR (`review-fanout`), task archive only for tracked multi-session
tasks, targeted tests per subagent and the full gate before a commit batch and
before push. Every agent call names its model:

| Model | Use for |
|-------|---------|
| **Fable 5.1** | Architecture, complex bugs, code review |
| **Opus 5.5** | Edits, tests, documentation, refactoring (simple work never goes to Fable) |
| **Haiku 4.5** | Research, summaries |

A subagent given a tracked rulebook task owns it: it checks items off as it goes
and drives the task through the quality gate to archive. The main session
monitors the agents and pauses or restarts one that stalls or drifts. Full
protocol: `.rulebook/specs/orchestration.md`.

Orchestrated [Claude Code Workflow](https://code.claude.com/docs/en/workflows) scripts are **opt-in** (agents and workflows no longer install by default — native harness agents cover the roles). When installed into `.claude/workflows/`, each fans work across bundled agents with the same routing — `haiku` for research, `opus` for implementation, tests, and docs, `fable` for design and review gates.

| Workflow | What it does |
|----------|--------------|
| `rulebook-driver` | Loops the backlog: next unchecked item → implement (SDD+TDD) → independent **fable** review gate (≤3 rounds) → document → next |
| `spec-author` | Research → draft proposal + SHALL/MUST spec → **fable** gap-critic returns ranked questions + gaps |
| `feature-pipeline` | research → architect (fable) → implement → test → **fable** review → document |
| `bugfix` | root-cause → TDD fix → **fable** quality-gatekeeper verdict (≤2 rounds) |
| `review-fanout` | Adversarial multi-dimension review of the diff, each finding verified by **fable**, **opus** synthesis |
| `release-gate` | Parallel build / tests+coverage / security / docs → single go/no-go |

The independent reviewers run as fresh subagents with **no developer context** — they see only the `git diff` plus the spec, so the gate is a genuine second opinion.

```
/rulebook-driver                              # drain the whole backlog
/spec-author { "topic": "rate-limit the public API" }
/review-fanout                                # reviews the current git diff
/release-gate                                 # go/no-go before a release
```

---

## Claude Code Setup

`rulebook claude` applies the recommended Claude Code setup in one idempotent, non-interactive step.

```bash
rulebook claude                 # apply the recommended setup
rulebook claude --model fable   # same, but set the default model (default: opus)
```

It installs the MCP server entry and the Rulebook-specific skills, then layers the v7 `.claude/settings.json` (agents/workflows are opt-in):

| Applied | Detail |
|---------|--------|
| Hooks | Path-only `PreToolUse` task-scaffolding guard, spawned only for `.rulebook/tasks/**` (hook `if` rules); with TypeSafe on, the opt-in, fail-open Jev prompt hook on `UserPromptSubmit` and tool-call gate on `PreToolUse`; the [session journal](#session-journal-v8) hooks (session start and end, prompt, subagent start and stop, end of turn, question box) — no content regexes |
| Full-autonomy permissions | `defaultMode: acceptEdits` + broad allow list (Read/Agent/WebFetch/…, plus Bash/Edit/Write while `permissions.autoApprove` is `true`) — ~0 permission prompts for routine work |
| Deny rules | OS-level scheduling (Tier 1 #7) as `permissions.deny` — `Bash`, `PowerShell` and `Edit` path rules |
| `statusLine` | project dir + git branch + context meter (`ctx NN%`) |
| `model` | cost-aware default (`opus`) |

All settings are **additive and non-clobbering** — existing `permissions.allow`/`deny` entries, a user-authored `statusLine`, and an explicit `model` are preserved; rulebook only ever removes its own exact rule strings (when `permissions.autoApprove` is turned off). Requires Claude Code installed (`~/.claude`); otherwise it no-ops with a notice.

---

### TypeSafe (Jev) integration — on by default

[TypeSafe](https://typesafe.ai) turns natural language and application state
into typed judgments (routing, ranking, extraction, verification) through its
System One model, Jev, and ships a Claude Code plugin with the skill that
teaches agents to build with it. Since v7.4 `init`, `update` and `claude`
enable it without asking, unless you opt out (only where Claude Code is
detected):

```bash
rulebook init                   # enabled by default
rulebook update --no-typesafe   # opt out (stored; a stored "no" is never overridden)
rulebook claude --typesafe      # force it back on
```

When enabled, rulebook checks `~/.claude/plugins/installed_plugins.json` and
installs `typesafe@typesafe-ai` only if it is missing (`claude plugin
marketplace add typesafe-ai/skills`, then `claude plugin install
typesafe@typesafe-ai`), writes `.claude/rules/typesafe.md` so the agent knows
to use the `/typesafe:typesafe-ai` skill and the gate, and looks for
`TYPESAFE_API_KEY` in the shell or the project's untracked `.env`. If the key
is missing it prints where to create one (https://console.typesafe.ai/keys);
the gate starts working once it is set. Rulebook never writes the key — never
commit it. The choice is stored in `rulebook.json`
(`integrations.typesafe.enabled`).

With TypeSafe on, Jev gates the session at three points. All of them fail
open: no key, `RULEBOOK_GATE=off`, a timeout or any error lets the prompt or
tool call through unchanged. Full reference:
[`docs/MCP_SERVER.md`](docs/MCP_SERVER.md#entry-gate-v74-rulebook_gate).

- **Entry gate** — `rulebook_gate {prompt}` (MCP) or `rulebook gate "<prompt>"`
  (CLI) sends the prompt and a short project description to Jev and returns a
  `routing`: request kind, task, model, subagent type, skill, and risk flags.
  Advisory, never blocking; `rulebook gate --check` tests the key.
- **Prompt hook** (`UserPromptSubmit`, opt-in since v7.5) — runs the gate on
  every typed prompt (agent notifications are skipped) and hands the routing
  to the model as context. It blocks only a high-confidence OS-scheduling
  request (`gate.promptHook.blockThreshold`, default 0.9); destructive git and
  secrets only warn. Turn it on with `"gate": {"promptHook": {"enabled": true}}`
  and `rulebook update`.
- **Project scope** (`gate.scope`) — the gate also asks whether the prompt
  belongs to this project (description from `gate.scope.description`,
  `package.json`, or this README). When it looks off-topic
  (`gate.scope.offTopicBelow`, default 0.15), `onOffTopic: "ask"` (default)
  tells the model to confirm with the operator; `"block"` stops the prompt.
- **Tool-call gate** (`PreToolUse`, opt-in) — `"gate": {"toolHook":
  {"enabled": true}}` checks each `Bash|Edit|Write` call. Cheap checks run
  first (the OS-scheduling guard, a deterministic destructive-git `ask`), then
  one Jev request with a redacted summary answers `deny` or `ask` with a
  reason. It never answers `allow`, so your permission rules still decide.

## MCP Server

MCP tools over stdio transport. Zero configuration after `rulebook mcp init`.

```bash
rulebook mcp init    # One-time setup — configures .mcp.json automatically
rulebook mcp init --fast   # Optional: machine-local `node` entry, 1 process, ~0.1–0.3 s start
```

The `.mcp.json` entry pins the installed version (`rulebook update` moves it).
See [MCP Server Setup](docs/guides/MCP_SERVER_SETUP.md) for the fast path.

| Tool | Actions |
|------|---------|
| `rulebook_task` | create · list · show · update · archive (`tailWaiver`) · validate · delete |
| `rulebook_memory` | knowledge / learnings / decisions × add · list · show · update · promote; learnings: brief · retire |
| `rulebook_session` | start (plans + tasks + learnings + unfinished sessions in ONE call) · checkpoint · resume · end (rotating history) |
| `rulebook_skill` | list · show · search · enable · disable · validate |
| `rulebook_rules` | list project rules |
| `rulebook_gate` | `{prompt, notes?}` → Jev `routing` for the prompt (advisory; see [TypeSafe](#typesafe-jev-integration--on-by-default)) |
| `rulebook_workspace` | list · status · tasks (workspace mode only) |

Workspace routing is automatic: pass any file `path` and the server resolves
the owning project (explicit `projectId` overrides).

---

## CLI Reference

```bash
# Project setup
rulebook init                    # Interactive setup (auto-detects everything)
rulebook init --minimal          # Essentials only
rulebook init --lean             # AGENTS.md as a <3KB index
rulebook update                  # Update to the latest rules
rulebook doctor                  # Health checks (file sizes, broken imports, stale state)
rulebook doctor --perf           # Read-only cost report: hooks (p50/p90), CLI, MCP, leftovers, Codex (--json, --days N)
rulebook claude                  # Apply the recommended Claude Code setup
rulebook gate "<prompt>"         # Jev routing for a prompt (--json for the full result)
rulebook gate --check            # Key found? One cheap live call (--strict exits 2 if unavailable)

# Tasks
rulebook task create <task-id> --why .. --what .. --item ..   # Create a complete task (or --from <file.json>)
rulebook task list               # List active tasks (team mode: yours; --all / --author <handle>)
rulebook task archive <task-id>  # Archive a completed task
rulebook task reassign <task-id> <handle>   # Team mode: hand a task to a teammate
rulebook task ask <task-id> -q "<question>" -o "<A — trade-off>" -r "<A>"   # File a decision request (task → blocked)
rulebook task questions          # Open decision requests awaiting the operator
rulebook task answer <task-id>   # Answer one (interactive form; or pass <question-id> <answer>)

# Team mode (opt-in, v7.6)
rulebook team enable [--dry-run] [--yes] [--assign <id>=<handle>]   # Switch on + migrate existing tasks
rulebook team disable [--dry-run] [--yes]   # Move tasks back to the flat layout
rulebook team whoami [--set <handle>]   # Show or set your handle (local git config)
rulebook team status             # Mode, your handle, tasks per developer

# Changelog fragments (v7.7)
rulebook changelog add --type <t> --message ".."   # One fragment in .rulebook/changes/ (--name, --breaking)
rulebook changelog preview [--version <v>]         # Print the section a release would write
rulebook changelog release <version> [--dry-run]   # Collect fragments into CHANGELOG.md, delete them

# Session journal (v8)
rulebook session list [--all]    # Recent sessions with their open requests
rulebook session show <id>       # Requests, agents and checkpoints of one session
rulebook session checkpoint <id> # Record progress (--help for the options)
rulebook session resume <from> --session <id>      # Move the open work of one session into another
rulebook operator [add "<rule>"] # How you work, for every project

# Knowledge / decisions / learnings
rulebook knowledge list
rulebook decision list
rulebook learn list
rulebook learn add --title .. --content .. [--technique <t>] [--check ..]   # Write a lesson down
rulebook learn brief [technique]                   # What to read before that kind of work
rulebook learn promote <id> skill                  # A lesson into the technique's skill

# Workspace
rulebook workspace init
rulebook workspace add <path>
rulebook workspace status

# CI/CD & quality
rulebook workflows               # Generate GitHub Actions
rulebook check-coverage          # Check test coverage
rulebook version <major|minor|patch>
```

---

## Supported Languages

TypeScript, JavaScript, Python, Rust, Go, Java, Kotlin, C, C++, C#, PHP, Ruby, Swift, Elixir, Dart, Scala, Haskell, Julia, R, Lua, Solidity, Zig, Erlang, Ada, SAS, Lisp, Objective-C, SQL — auto-detected with confidence scores, each with language-specific templates and CI/CD workflows.

---

## Configuration

All config lives in `.rulebook/rulebook.json`:

```json
{
  "version": "8.0.0",
  "mode": "full",
  "orchestration": "judgment",
  "tasks": { "backend": "files", "team": { "enabled": false } },
  "features": {
    "gitHooks": true,
    "templates": true,
    "parallel": true,
    "smartContinue": true
  },
  "sessions": { "journal": true, "questionBox": true, "keepGoing": true, "uncommitted": true }
}
```

`orchestration` is `"judgment"` (default) or `"orchestrator"` — see
[Multi-Agent Workflows](#multi-agent-workflows); run `rulebook update` after
changing it.

`rulebook update` re-detects the project and saves the result: `languages`
and `modules` follow what is detected now, and newly detected skills are
added to `skills.enabled`. A skill listed in `skills.disabled` stays off, and
a custom `rulebookDir` is kept. It backs up `CLAUDE.md` to `.rulebook/backup/`
only when the text outside the generated block changed since rulebook last
wrote it, or when a legacy `CLAUDE.md` without the block is migrated; a
refresh of the block alone leaves no backup.

**Key files generated by Rulebook:**

| File | Purpose |
|------|---------|
| `AGENTS.md` | Team-shared, tool-agnostic AI rules (regenerated on update) |
| `AGENTS.override.md` | Your project overrides (survive updates), below rulebook's small Codex block |
| `CLAUDE.md` | Claude Code entry point with `@imports` |
| `.claude/rules/` | Path-scoped rules (language-specific + always-on) |
| `.claude/settings.json` | Hooks and permissions for Claude Code |
| `.rulebook/tasks/` | Active task directories |
| `.rulebook/sessions/` | Session journal (local, git-ignored) |
| `.rulebook/changes/` | Changelog fragments, collected by `rulebook changelog release` |
| `.rulebook/STATE.md` | Machine-written live status |

---

## Documentation

Full documentation in [`/docs`](docs/):

- [Usage Examples](docs/usage-examples.md) — end-to-end flows for every workflow
- [Getting Started](docs/guides/GETTING_STARTED.md)
- [Best Practices](docs/guides/BEST_PRACTICES.md)
- [Team Mode](docs/guides/team-mode.md) — per-developer tasks when several people share a repo (7.6+)
- [Changelog Fragments](docs/guides/changelog-fragments.md) — one file per change instead of shared CHANGELOG.md edits (7.7+)
- [Session Journal](docs/guides/session-journal.md) — nothing asked is lost across sessions, windows or a crash (8.0+)
- [Side Panel](docs/guides/panel.md) — agents at work, what waits for you, what is to do and done: `/plugin install rulebook --marketplace hivellm/rulebook` (8.0+)
- [How You Work](docs/guides/operator.md) — your own rules, in every project (8.0+)
- [Techniques](docs/guides/techniques.md) — lessons that come back before the work and grow into skills (8.0+)

See the full [CHANGELOG](CHANGELOG.md) for version history.

---

## Contributing

Contributions welcome! Requires Node.js 20+.

```bash
git clone https://github.com/hivellm/rulebook.git
cd rulebook
npm install
npm test
npm run build
```

---

## Acknowledgments

- **[OpenSpec](https://github.com/Fission-AI/openspec)** — influenced the task-management format (delta-based specs, Given/When/Then scenarios, requirement-focused organization).
- **[forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills)** — source of the four "Editing Discipline" principles (think before coding, simplicity first, surgical changes, goal-driven execution) inlined in the generated `AGENTS.md`, grounded in [Andrej Karpathy's observations](https://x.com/karpathy/status/2015883857489522876) on common LLM coding pitfalls.
- **[Jev](https://typesafe.ai)** — the System One model by TypeSafe, which powers the rulebook entry gate (`rulebook_gate`, prompt hook, project scope and tool-call gate).

---

## License

Apache License 2.0 &copy; HiveLLM Team

[Issues](https://github.com/hivellm/rulebook/issues) &middot; [Discussions](https://github.com/hivellm/rulebook/discussions) &middot; [npm](https://www.npmjs.com/package/@hivehub/rulebook)
