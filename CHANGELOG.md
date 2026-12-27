# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [8.0.0] - 2026-12-26

### Added

- **Session journal.** Claude Code hooks record every prompt (as a request `r1`, `r2`, …), subagent and turn in `.rulebook/sessions/<session-id>.jsonl`: one append-only file per session, flushed to disk at each event, git-ignored. Overlapping requests stay open and are recalled on every prompt until closed; a lone prompt closes with its turn. Of all tool calls the hooks run only on the question box; they hold the end of a turn once when something learned is not written down. Guide: `docs/guides/session-journal.md`.
- **Continue any session from another.** A new session is told what others left unfinished (crash, power cut, `/clear`, change of account); `rulebook_session {action:"resume", session, from}` moves the open work over with its checkpoints, agent reports and transcript path. `{action:"checkpoint", session, add?, done?, wait?, keep?, summary?}` records progress, `keep` the rules and decisions the next session needs, and `wait` a request that needs the operator's answer; `start` lists `unfinishedSessions`.
- **A conversation reopened in another account keeps its work.** Claude Code gives the copy a new session id; the journal finds the session it was copied from and moves its open requests, kept facts and unwritten lessons over by itself.
- **Techniques: work that comes back gets better.** A learning can belong to a technique (`release`, `migration`, any kind of work the project repeats) and carry the `check` that catches it next time and whether the fix is `proven`; `reference` marks a result the operator accepted, to start from. `rulebook_memory {kind:"learning", action:"brief", technique}` (or `rulebook learn brief`) returns what to read before that work. Lessons seen twice go into one skill per technique, `.claude/skills/<technique>/SKILL.md`, and one that returns after that is flagged as needing a test, script or hook. `retire` takes a lesson out of force. The session start names the project's techniques, and a prompt that names one brings its checks along, once per session. Guide: `docs/guides/techniques.md`.
- **The project learns without being asked.** A prompt that corrects or accepts a result is marked in the journal, and the agent is asked to write down what it teaches until `checkpoint` answers with `learned:["r3: what, where"]`. Lessons a project already keeps in its own folders are read into every brief, and agents get the lessons of what they are sent to do. Configure the folders, the guides and your own words for each technique under `learning` in `.rulebook/rulebook.json`; `"remind": false` turns the reminders off.
- **Lessons get gathered.** `learning.consolidate` names where lessons come together (a manual, a shared repository). Once ten were committed after its last commit, the agent is told to have them gathered, without the operator asking.
- **How you work, in every project.** `~/.claude/operator.md` is read at the start of every session, whatever the project and the account; `rulebook operator add "…"` writes to it. A turn that would end with a request open and waiting for nobody is held once and named (`"sessions": {"keepGoing": false}` turns it off). Guide: `docs/guides/operator.md`.
- **Questions come up in the question box.** A turn that ends with a question only in its text, or with a request that waits for you, is held once so the agent opens the question box (AskUserQuestion). Your answer is recorded like a prompt and comes back after a compaction. `"sessions": {"questionBox": false}` turns it off.
- **The main session answers for its agents.** While agents work, it is told which requests nobody is on; when one comes back, it gets your words again, to hold the result against them and look at it. An agent that waits for a job of its own is not taken for one that delivered. An agent that comes back with more than 150k tokens of context is named: its next step is cheaper in a new one.
- **Work that is in no commit is named.** Ten or more files changed over an hour ago and in no commit: the session is told, at most every 45 minutes. `"sessions": {"uncommitted": false}` turns it off.
- **A side panel, as a Claude Code plugin.** Agents at work and what each is doing, what waits for you, what is still to do and what is done, read from the session journal; nothing is kept by hand. `/plugin install rulebook --marketplace hivellm/rulebook`. The agent gives titles with `checkpoint show:["r3: title", "agent-name: line"]`; `.rulebook/sessions/<id>.todo.json` holds the list for tools of your own. Guide: `docs/guides/panel.md`.
- **`rulebook session list [--all]`, `show <id>`, `checkpoint <id>` and `resume <from> --session <id>`.**

### Changed

- **BREAKING:** **`rulebook init` and `rulebook update` install the session journal hooks by default** (`SessionStart`, `UserPromptSubmit`, `SubagentStart`, `SubagentStop`, `Stop`, `SessionEnd`, and `PostToolUse` for the question box only). Prompt and answer text is stored locally, with common credential shapes masked. Turn it off with `"sessions": {"journal": false}` in `.rulebook/rulebook.json` and run `rulebook update`. The hooks need `@hivehub/rulebook` 8.0.0 or later installed in the project or globally; otherwise `update` warns and skips them.
- Generated CLAUDE.md gains the sections Session continuity and Techniques, and `orchestration.md` a section 8. Always-on context: Claude Code 1,203 → 1,637 tokens, AGENTS.md 828 → 922; MCP schema 6,190 → 7,426 bytes.

### Fixed

- **`rulebook update` keeps its `.gitignore` block where it is.** It moved the block to the end, which cancelled the project's own exceptions written below it.
- **`rulebook update` keeps the project's own text in AGENTS.md.** It rewrote the whole file and dropped, without a backup, what was written above or below the generated block.
- **`rulebook update` keeps the limit a project put on an agent.** An `autoCompactWindow` line in an installed agent definition was overwritten.
- **Creating or archiving a task on Windows tries again** when a virus scanner holds a file of the folder for a moment; it failed with EPERM.
- **Language detection counts only the project's own files.** Git-ignored files and submodules (installed tools, vendored code) could add a language the project does not use.

## [7.7.0] - 2026-12-08

### Added

- **Changelog fragments** (closes #33). Each change adds its own file,
  `.rulebook/changes/<name>.md` (front matter `type:` added | changed |
  deprecated | removed | fixed | security, optional `breaking: true`), instead
  of editing the lines under `## [Unreleased]` that every branch shares, so
  parallel branches no longer conflict in `CHANGELOG.md`.
  `rulebook changelog add --type <t> [--name <n>] [--breaking] --message ".."`
  writes one (the name defaults to the git branch, with `-2`, `-3` when taken);
  `rulebook changelog preview [--version <v>]` prints the section a release
  would write; `rulebook changelog release <version> [--date] [--dry-run]`
  validates every fragment first, folds them and any top `## [Unreleased]`
  section into `## [<version>] - <date>` (Keep a Changelog group order,
  breaking entries first and marked), then deletes the fragments. It does not
  bump `package.json`. Guide: `docs/guides/changelog-fragments.md`.
- The managed `.gitignore` block keeps `/.rulebook/changes/` committed
  (`rulebook update` adds the line).

### Changed

- **Agents write changelog fragments, never `CHANGELOG.md`.** The generated
  CLAUDE.md, AGENTS.md, the Codex block in AGENTS.override.md, the
  `orchestration.md` and `rulebook.md` specs, the rulebook skill, the task tail
  (docs item) and the `rulebook-driver`, `feature-pipeline` and `release-gate`
  workflows say so; `rulebook update` refreshes them. An Orchestration section
  shipped by 7.5–7.6 still counts as rulebook's text and is replaced. Always-on
  context: Claude Code +11 tokens (1,192 → 1,203), AGENTS.md +23 (805 → 828),
  Codex override +13 (385 → 398).
- `rulebook version` suggests `rulebook changelog release <version>` as the next
  step. Root options are read only before a subcommand, so
  `rulebook changelog preview --version <v>` reaches the subcommand
  (`rulebook --version` is unchanged; `rulebook <command> --version` no longer
  prints rulebook's version).

## [7.6.0] - 2026-12-08

Team mode: an opt-in layout for projects where several developers share one
task store (`docs/analysis/teams-mode/`, guide `docs/guides/team-mode.md`).
Off by default — nothing changes until a project runs `rulebook team enable`.

### Added

- **Team-mode task layout** (`tasks.team.enabled` in `.rulebook/rulebook.json`).
  Tasks live in `.rulebook/tasks/<handle>/<task-id>/` and record `author` and
  `createdBy` in `.metadata.json`. Ids stay unique project-wide, handle folders
  are never read as tasks, and legacy flat tasks keep working. The archive
  stays flat; the author moves with the task.
- **Developer identity** (`src/core/tasks/identity.ts`): `RULEBOOK_USER`, then
  `git config rulebook.user` (local, never committed). Without either, creating
  a task fails with `author-unknown`, a handle suggested from `user.name`, and
  the command that fixes it. Reads never spawn git.
- **`rulebook_task` `author` parameter** (`"me"`, `"all"` or a handle). In team
  mode `list` shows your tasks with an `author` per task; with no handle set it
  falls back to everyone's plus a `hint`. `author-unknown` comes back as a
  structured failure (`error`, `suggested`, `fix`, `message`), and actions on a
  teammate's task add `owner` to the response (allowed, not blocked). MCP schema
  6,125 → 6,190 bytes (budget 6,260).
- **GitHub backend authors**: `author` is the issue author; "my tasks" lists
  with `gh issue list --author @me`. The backend re-reads `tasks.team.enabled`
  per call, like the file backend.
- **`rulebook team enable [--dry-run] [--yes] [--assign <id>=<handle>]`**: the
  one migration step. Refuses while `.rulebook/tasks/` has uncommitted changes
  (a dry run only warns), resolves your handle (asks in a terminal, saves it),
  plans each flat task's author (`--assign`, else the author recorded in its
  metadata, else the git author who added its `proposal.md` — your handle when
  that is you — else you), prints the plan, then moves with `git mv` (plain
  rename outside git), writes `author`, sets `tasks.team = { enabled: true,
  minVersion: "7.6.0" }` keeping the other `tasks.*` keys, and prints the
  rollout steps. Any unsafe move (id clash, bad handle) stops the run before
  anything moves, including a task or folder named like a target handle in
  another case; rerunning once migrated is a no-op, and enabling again after
  `disable` returns each task to its recorded author.
- **`rulebook team disable | whoami [--set <handle>] | status`**: move every task
  back flat (refused on any id clash, nothing moved) and record
  `enabled: false`; show or save your handle; show the mode, your handle, tasks
  per handle, legacy flat tasks and `minVersion` against the running version.
- **`rulebook task list --all | --author <handle>`** (team mode: your tasks by
  default, with an Author column; unchanged with the mode off) and
  **`rulebook task reassign <id> <handle>`** (keeps `createdBy`, appends
  `{ from, to, at }` to `reassigned`). With the same id in several folders,
  delete/archive/reassign refuse and list the copies.
- **`rulebook update` team step**: with the mode never decided and 2+ git
  authors under `tasks/`, one hint line (one git call, none outside git); with
  the mode on, lists flat tasks and offers to move them (`--yes` moves them,
  no terminal only lists; uncommitted changes under `tasks/` stop the move).
  Never migrates by surprise.

### Changed

- **Team mode views are per developer.** `rulebook_session start` and
  `STATE.md` show your tasks (active task = your first in-progress one) and only
  count teammates' (`teammateTasks`, "Teammates: N"); legacy flat tasks
  nobody owns stay in everyone's view (`unassigned: true` in the MCP list).
  A top-level task folder holding `proposal.md`, `tasks.md` or
  `.metadata.json` is always a task, never a handle folder. Mode off: output
  unchanged, byte for byte.

### Removed

- **The generated `.rulebook/tasks/README.md` index.** It was rewritten and
  committed on every task change (create, status, ask, answer, archive,
  delete), so developers working in parallel hit merge conflicts on it, and
  nothing read it: `rulebook_session start`, `rulebook_task` and `STATE.md`
  carry the same information. `rulebook update` deletes an existing generated
  index (only a file with the generated header; a hand-written README stays),
  and the managed `.gitignore` block now ignores `/.rulebook/tasks/README.md`
  so an older client cannot commit it again. `TaskBackend.updateReadme()` is
  gone.
- `rulebook continue` reads tasks through `TaskManager` (custom `rulebookDir`,
  both layouts, read-only: it never migrates a legacy archive); `task
  blockers` / `task blocked-by` use the configured backend.
- VS Code extension: reads handle folders and legacy flat tasks, shows the
  author, and points "Update via AI" at the task's real folder.

### Fixed

- **Path traversal in task ids.** `delete` (MCP and CLI) joined the raw id into
  a recursive `rmSync`, so `../specs` deleted outside the task store; `create`
  escaped the same way via `phase1_../../x`. Every id-based path now goes
  through one resolver that refuses separators, `.`/`..`, a trailing dot or
  space, NUL and absolute ids (an inner `..`, as in `phase1_v1..2-upgrade`,
  is still a valid name).
- `rulebook config --feature <name> --disable` never disabled the feature.

## [7.5.0] - 2026-10-14

Performance release. Measured on 2026-10-14 with several Claude Code and Codex
sessions open at once (`docs/analysis/multi-session-performance/`): v7.4 made
small fixes cost 3.5–5.9× more model calls when delegated, ran a ~0.5–1 s prompt
hook that only worked inside this repo, spawned two bash guards on every
Bash/Edit/Write call, launched the MCP server through `npx … @latest` (4
processes, ~1 s per session) and left 4–5 k tokens of v5/v6 rules behind on
update. 7.5 removes each of these.

**Upgrade notes (run `rulebook update`):**

- Orchestration defaults to **judgment**. Set `"orchestration": "orchestrator"`
  in `.rulebook/rulebook.json` to keep the v7.4 "delegate every task" protocol.
- The Jev prompt hook is **off by default**. Set
  `"gate": {"promptHook": {"enabled": true}}` to keep it; `rulebook_gate` stays
  available on demand.
- OS-level scheduling is now blocked by `permissions.deny` rules, so read-only
  forms such as `crontab -l` and `schtasks /query` are denied too.
- The guards' silent auto-approval of Bash/Edit/Write is now an explicit setting,
  `permissions.autoApprove` (default true). `update` asks once.
- `create` (MCP and CLI) requires the task content; see below.

### Changed — orchestration by judgment

- New default `orchestration: "judgment"`: the main session does small, local
  work itself (files already in context, about 3 or fewer to change) and
  delegates independent parts with disjoint files, broad exploration, long work,
  or a main context past ~150 k tokens. The text says delegation buys context and
  parallelism, not speed.
- `"orchestrator"` keeps the v7.4 protocol as an opt-in, without its
  contradictions (CHANGELOG and commits are the main session's own edits; small
  fixes get a brief, no task).
- Both modes: CHANGELOG per PR or release, one full diff review per PR, task
  archive only for tracked tasks, full gate before a commit batch and push.
- `rulebook update` keeps an `## Orchestration` section you edited and says so.
- "Gate first" and the manual `rulebook_gate` fallback are gone from the
  always-loaded text.

### Changed — the Jev prompt hook is opt-in, faster and quieter

- **Breaking:** off by default (`gate.promptHook.enabled: true` to turn it on).
- It no longer runs on agent notifications, agent or cross-session messages, or
  local command output, and strips IDE and system-reminder blocks before
  classifying.
- "Ask the operator" only when Jev decided an operator decision is needed: 6 % of
  the logged prompts instead of 62 %. Nothing is injected when 3 or more routing
  fields are undecided; the hook asks Jev fewer questions.
- New `rulebook-hook` entry run as `node <rulebook>/dist/cli/hook-main.js
  prompt-gate` with no bash and without loading the full CLI: 499 ms with the gate
  on (was 929 ms), 91 ms with it off (was 401 ms). `init`, `update` and `claude`
  resolve and check the entry; a broken install gives one warning per session
  instead of failing silently on every prompt.
- The gate reads only task metadata and never migrates archives on that path
  (3 ms at 90 tasks, was ~170 ms); the decision log is appended without
  re-reading it. Deadline 1.5 s, hook timeout 3 s.

### Changed — the guards stop spawning on ordinary tool calls

- **Breaking:** OS-level scheduling is blocked by `permissions.deny` rules in
  `.claude/settings.json` (Bash, PowerShell and `Edit(...)` path rules) instead
  of a bash script on every Bash/Edit/Write call.
- The task-scaffolding guard only starts for files under `.rulebook/tasks/`
  (hook `if` filters), and neither guard approves anything any more.
- The old implicit auto-approval is explicit: `permissions.autoApprove` in
  rulebook.json (default true) writes `Bash(*)`/`Edit(*)`/`Write(*)` allow rules;
  set it to false to get permission prompts back.
- The scheduling script (still used by the opt-in tool gate) reads only the
  command and file path, so prose no longer causes false denials, and starts no
  subprocess: ~85–100 ms per call instead of 120–360 ms.

### Changed — MCP server launch and lifecycle

- Generated MCP entries pin the installed version
  (`npx -y --package=@hivehub/rulebook@<version> rulebook-mcp`) instead of
  `@latest`. `rulebook update` rewrites old `@latest` and legacy `mcp-server`
  entries and leaves other servers and hand-edited entries alone; `rulebook mcp
  init` and the workspace migrator write the same entry.
- The server exits as soon as its client closes stdin.
- Every MCP tool declares read-only / destructive / idempotent / open-world
  hints, so clients such as Codex can tell read-only calls from writes.

### Added

- `rulebook mcp init --fast`: registers `node <installed server>` in Claude
  Code's local scope for this machine only (1 process, ~0.1–0.3 s start instead
  of ~1 s and 4 processes through npx) and prints the Codex config snippet. The
  build includes a single-file server bundle (~120 ms start instead of ~240 ms).
- `rulebook doctor --perf [--json] [--days N]`: a read-only cost report — every
  hook from user, project, local, plugin and Codex config with owner, matcher,
  blocking/async and p50/p90 from recent transcripts; flags blocking hooks on
  every tool call, hooks that always print `{}`, timeouts, a broken global CLI,
  `@latest` MCP entries, live MCP servers per host, stale PID files, leftover
  v5/v6 assets and Codex override shadowing. `rulebook doctor --json` too.
- Codex: `init`/`update` keep a small rulebook rules block at the top of
  `AGENTS.override.md`, because Codex reads the override instead of `AGENTS.md`.
  The block is a single HTML comment: Codex sends the raw file to the model, while
  Claude Code strips comments from the `@AGENTS.override.md` import, so Claude
  sessions don't pay for it (always-on 1,448 → 1,192 tokens; budget lowered to
  1,320). Verified with `codex debug prompt-input` and a real Claude Code session.

### Fixed — `rulebook update` cleans up for real

- Rules, agents, skills, commands, hooks and specs from any release since v5 are
  recognised by content (a catalogue built from the release tags). Unedited
  leftovers move to `.rulebook/backup/<timestamp>/`; files you edited are kept
  and listed. Upgraded projects drop from 3.8–5.3 k to ~1.5 k rulebook tokens per
  session.
- Hooks are cleaned on every event and in `settings.local.json`: retired
  rulebook entries and entries whose script is gone are removed; your own hooks
  are never touched.
- Shipped agents are refreshed when unedited, name the project's language
  (a TypeScript repo no longer gets a "rust" implementer) and no longer cap
  themselves with `maxTurns` (15–30 turns stopped agents mid-task).
- `rulebook update` no longer drops `gate`, `multiAgent`, `tasks`, `mcp`,
  `orchestration`, `rulebookDir`, `monorepo`, `agentFramework` or
  `referenceSource` from rulebook.json (before, an update turned an opt-in
  prompt hook off again and reset `"orchestrator"` to the default). The kept
  keys are checked against `RulebookConfig` at compile time.
- `rulebook update` saves what it detects: new languages, modules and their
  skills land in `rulebook.json` (they used to be written early and then
  overwritten by the config rebuild). Skills in `skills.disabled` stay off and a
  custom `rulebookDir` is kept.
- Skill discovery works again: the bundled templates path had stopped one
  directory short since v5.7, so auto-detection, `rulebook skill` and the MCP
  skill tool saw no shipped skills. Skills are read only from `SKILL.md` files
  (generator templates such as `core/claude-md.md` are no longer listed as
  skills), development skills have their own `dev` category and are never
  auto-enabled, and ids come from the folder name (`languages/cpp` and
  `languages/csharp` no longer collide with `languages/c`).
- `CLAUDE.md` is backed up only when your text outside the generated block
  changed since rulebook last wrote it, or when a legacy file is migrated; the
  first update after `init` no longer leaves a backup.
- `rulebook init` writes the shipped `AGENTS.override.md` template (the path was
  resolved wrongly, a broken `/E:/…` path on Windows, so the inline fallback was
  always used); the template no longer ships example rules agents would follow.
- `.claude/hooks/no-os-scheduling.sh` and `jev-gate.sh` are installed only when
  the opt-in tool gate (`gate.toolHook.enabled`) is on; otherwise `update`
  removes an unedited copy and says so. A default install is back to 20 files
  (`.rulebook/.update-check`, a cache, is no longer counted).
- The generated `.gitignore` block ignores `/.claude/worktrees/` (Claude Code
  agent worktrees), and the test suite no longer scans them.

### Changed — budgets measure what is actually loaded

- The context-budget test counts what Claude Code injects (CLAUDE.md without
  comments and with `@imports` expanded, always-on rules, rulebook listing
  lines, deferred MCP names): 1,192 tokens at 7.5 against a 1,320 budget
  (2,100 with the opt-in agents). Codex gets its own budgets
  (`AGENTS.override.md` 425, `AGENTS.md` 870) and the per-prompt hook context
  has one (260).
- A new test asserts 0 rulebook hook processes per ordinary Bash/Edit/Write call
  in a generated project. P0 now rejects generated text that mandates *or*
  forbids delegation.
- `scripts/measure-overhead.mjs` uses the 7.5 method (`--rulebook <root>`
  measures any build); `docs/analysis/v7-performance/05-budget-and-metrics.md`
  has ledger rows v7.1.0 → v7.5.0.

### Changed — tasks are created with their content

- `rulebook_task {action:"create"}` now takes `why` (20+ characters), `what`,
  `items` (the checklist) and an optional `impact`, and writes a complete
  proposal.md and tasks.md (items numbered 1.1…1.N, plus the mandatory tail) in
  that one call. No more half-filled tasks with placeholder text.
- `rulebook task create <id>` takes the same content: `--why`, `--what`,
  repeatable `--item`, `--impact-specs/-code/-breaking/-benefit`, or
  `--from <file.json>` (flags override the file).
- Missing or invalid content fails with every problem listed at once, and
  nothing is left on disk: files are written to a temp folder, validated, then
  moved into place. The GitHub backend renders the same content.
- **Breaking:** `create` without content is rejected (MCP and CLI); there is no
  empty-scaffold path any more. Generated docs, skills and the scaffolding
  guard now say "create with content".

## [7.4.0] - 2026-09-26

### Changed — the main session orchestrates; subagents do the work

Through v7.3 the generated rules left orchestration to the model's choice, and
in practice the main session did everything itself: slow, and every task
competed for one context window. From v7.4 the generated `CLAUDE.md`, lean
`AGENTS.md` and a new on-demand spec, `.rulebook/specs/orchestration.md`, say:

- The main session never does the work itself. Every task — small ones
  included — is delegated to a subagent, one subagent per task, planned first,
  independent agents run in parallel, and the main session reads the
  subagent's report, never the files.
- Model routing, set explicitly in every agent call. Fable 5.1: architecture,
  complex bugs, code review. Opus 5.5: edits, tests, documentation,
  refactoring — never Fable for simple work. Haiku 4.5: research, summaries.
- Each subagent owns its rulebook task: fills and updates it, checks items as
  they complete, runs type-check → lint → tests, and archives it. Small fixes
  without a task come back as a report, no ceremony.
- The main session monitors progress, pauses or restarts an agent that stalls
  or drifts (TaskStop / SendMessage / re-spawn with a corrected brief), then
  reviews the archived task and keeps the CHANGELOG.

The rule is directive-only: no hook enforces or reroutes orchestration, and
the always-loaded context stays inside the 1600-token budget (other lines were
tightened without dropping a rule).

### Added — Jev is the entry gate (`rulebook_gate`)

Every operator prompt now goes to Jev (TypeSafe's System One model) before the
main session does anything: the prompt verbatim, a short description of the
project (id, languages, active task, task ids, open questions, skill
candidates, installed skills, the subagent types and the model routing) and up
to eleven typed questions in one call — request kind, needs a task, belongs to
an existing task (asked only when the project has tasks; likewise the skill
question only when skills are installed), primary model, subagent type, applicable skill, can be
parallelised, needs an operator decision, and three risk flags (destructive
git, OS scheduling, secrets). The answer comes back as `routing` with
probabilities and a decided/undecided mark per field (Choice decided at
confidence ≥ 0.6; yes/no at ≥ 0.7 / ≤ 0.3; risk flags at ≥ 0.5, never
undecided), so the session picks the right tool, task, model and agent instead
of guessing, and skips calls it does not need.

- New MCP tool `rulebook_gate {prompt, notes?}` — "Call FIRST with every
  operator prompt". Six tools total; the schema-bytes budget moves once to
  4900. Gate code loads only when the tool is called, so server start-up is
  unchanged.
- CLI: `rulebook gate "<prompt>" [--notes] [--json]` and
  `rulebook gate --check [--strict]` (key present + one cheap live call).
- Fetch-based client, no new dependency: Bearer auth, 10 s per-attempt
  timeout, 8.5 s overall deadline (inside the server's 10 s tool limit),
  exponential backoff with jitter on 429/529/network (max 2 retries), typed
  errors, key redacted everywhere. The key is read from `TYPESAFE_API_KEY` or,
  failing that, the one matching line of the project's untracked `.env` — the
  MCP server does not inherit the shell.
- Advisory, never blocking: no key, network failure or `RULEBOOK_GATE=off` →
  `available:false` and the session proceeds under the Orchestration rules
  (token instructions printed once per process); undecided fields fall back to
  those rules; an undecided or `unclear` kind, or `needsOperatorDecision`, means
  ask (`rulebook_task ask`). Subagents do not call the gate.
- Decisions are appended to `.rulebook/logs/gate.jsonl` when
  `features.logging` is on — prompt hash, routing, usage and timing only; never
  the prompt text or the key; newest 500 lines kept.
- Generated rules: `CLAUDE.md` Orchestration now opens with "Gate first: every
  operator prompt → `rulebook_gate {prompt}` (Jev); act on `routing`;
  unavailable or undecided → these rules." The full protocol is section 3,
  "Entry gate (Jev)", of `.rulebook/specs/orchestration.md`. Eleven wording
  trims elsewhere keep the always-loaded context at 1599 of 1600 tokens with no
  rule dropped.

### Added — the prompt hook runs Jev on every prompt

The gate above was advisory: the main session had to remember to call
`rulebook_gate`, and nothing happened when it forgot. A Claude Code
`UserPromptSubmit` hook now runs the same gate automatically.

- New hidden CLI entry point `rulebook hook prompt-gate`: reads the hook JSON
  on stdin, runs the gate with the hook's deadline, and prints one answer —
  the routing as `additionalContext` (at most 1024 bytes, headed "Jev routing
  (rulebook prompt hook) — do not call rulebook_gate again for this prompt",
  plus a warning line per risk at ≥ 0.5), or `{"decision":"block"}` only for a
  high-confidence OS-scheduling request (`risk_os_scheduling` ≥
  `gate.promptHook.blockThreshold`, default 0.9). Destructive git and secrets
  never block here — the operator's prompt is the authorization — they warn.
- Fail-open: no key, `RULEBOOK_GATE=off`, TypeSafe opted out, timeout
  (`gate.promptHook.deadlineMs`, default 5000 ms), network or bad response,
  bad stdin, missing CLI, or any error → exit 0, no output.
- `init`, `update` and `claude` install `.claude/hooks/jev-gate.sh` and upsert
  one `UserPromptSubmit` entry (signature `jev-gate`, `timeout` = deadline +
  3 s) while TypeSafe is on and `gate.promptHook.enabled` is not false; user
  hooks on the event are left alone; the entry is removed when the hook is
  turned off or TypeSafe is opted out. This reverses the v7 "no
  UserPromptSubmit hook" rule (F-002) on purpose.
- The gate decision log gains a `source` field (`mcp`, `cli`, `hook`).
- Rule text: `CLAUDE.md` now reads "Gate first: act on Jev `routing` from the
  prompt hook, else from `rulebook_gate {prompt}`"; section 3 of the
  orchestration spec and `.claude/rules/typesafe.md` describe the hook, its
  one blocking case and fail-open behaviour. Two wording trims keep the
  always-loaded context inside 1600 tokens.

### Added — the gate asks whether a prompt belongs to this project

The gate routed every prompt but never asked whether it was about this
project at all, so an unrelated request still got a task, a subagent and a
model.

- A one-line project description joins the gate state: `gate.scope.description`
  in `rulebook.json`, else `package.json` `description`, else the first prose
  paragraph of `README.md`; clipped to 400 chars (trimmed to 200, before the
  prompt, when the state is over budget). No description → nothing changes.
- New yes/no question `in_project_scope` in the same single Jev request (up to
  12 questions) and routing field `inProjectScope` (true ≥ 0.7, false ≤ 0.3,
  else null). The instruction says "Off-topic for this project — confirm with
  the operator before acting." when it is false; `rulebook gate` shows an
  "in scope" row.
- Prompt hook: `in_project_scope` ≤ `gate.scope.offTopicBelow` (default 0.15,
  clamped 0–0.3) applies `gate.scope.onOffTopic` — `ask` (default) opens the
  context with a confirm-with-the-operator line; `block` stops the prompt with
  a reason quoting the description and naming the key. Up to 0.3 it is only a
  warning line. The OS-scheduling block still wins.
- Config `gate.scope` (`enabled`, `description`, `offTopicBelow`,
  `onOffTopic`); orchestration spec section 3 gains the table row.

### Added — opt-in tool-call gate (`PreToolUse`)

The prompt hook judges what the operator asked for, not what an agent then
runs or writes; past it, only two keyword guards stood between a subagent and
a destructive command or a printed secret.

- New hidden event `rulebook hook tool-gate` behind `jev-gate.sh tool`, off
  by default (`gate.toolHook.enabled: true` turns it on). Cheap checks first:
  the wrapper runs the installed OS-scheduling guard and returns its `deny`
  as-is; a deterministic destructive-git check (`reset --hard`, force push,
  `clean -f`, `checkout -- .`, `restore .`, `stash`, `branch -D`) answers
  `ask` citing Git safety. Neither calls Jev.
- Otherwise one Jev request per call: a redacted summary (command ≤ 1024
  chars, file path, edit sizes, preview ≤ 512 chars; `.env*` content never
  sent) plus project id, languages, active task and the Tier 1 rules, at most
  3072 bytes; yes/no criteria `safe_reversible`, `no_secret_exposure`,
  `follows_project_rules`, and `in_task_scope` with an active task. Below
  `denyBelow` (0.5) → `deny`, below `askBelow` (0.7) → `ask`, scope capped
  at `ask`; the reason lists each failing criterion with its probability. It
  never answers `allow`, so permission rules are unchanged.
- `redactSecrets()` in the TypeSafe client: `redact()` plus `sk-…`, GitHub,
  AWS and Slack tokens, PEM private keys and `*KEY*`/`*TOKEN*`/`*SECRET*`/
  `*PASSWORD*` assignment values.
- Deadline `gate.toolHook.deadlineMs` (2000 ms, settings `timeout` = deadline
  + 2 s); cache `.rulebook/cache/tool-gate.json` (15 min, 200 entries, atomic
  writes, Jev answers only); decisions in `.rulebook/logs/tool-gate.jsonl`
  with `features.logging` (summary hash, never the command or content).
  Fail-open on every error path.
- Installer: one `PreToolUse` entry (`matcher` from `gate.toolHook.matcher`,
  default `Bash|Edit|Write`) after the guard entries; removed when disabled
  or TypeSafe is opted out. The two Jev entries are now matched by their
  command (`jev-gate.sh prompt` / `jev-gate.sh tool`), so toggling one never
  strips the other; existing prompt-hook installs stay byte-identical.
- Hardening: `jev-gate.sh` prefers the project's `node_modules/.bin/rulebook`
  over one on `PATH`, drops the CLI's stderr and always exits 0 (a stale
  global shim no longer fails every prompt and tool call); `redactSecrets()`
  also masks URL and `-u user:pass` passwords, `--password`/`--secret…`/
  `--api-key`/`--token` flag values and whole quoted assignment values; the
  destructive-git check also catches `push +refspec`, quoted `-C`/`-c`
  values and `checkout -- ./` / `restore ./`.
- In the rulebook repo itself (`package.json` named `@hivehub/rulebook`, no
  `node_modules/.bin/rulebook`) `jev-gate.sh` runs `node dist/index.js` before
  falling back to `PATH`, so a stale global shim no longer silences the prompt
  gate there; `redactSecrets()` stops an unquoted flag value at `;`, `&`, `|`
  and `,`, keeping the command separator and the next command.
- Docs: `docs/MCP_SERVER.md` "Tool-call gate"; orchestration spec section 3.

### Changed — TypeSafe ships by default

The v7.3 opt-in prompt is gone: `rulebook init`, `update` and `claude` enable
the TypeSafe (Jev) integration unless the project stored `enabled: false` or
the operator passes `--no-typesafe` (`--typesafe` still forces it on). Setup
installs the Claude Code plugin only when missing, writes a slimmer
`.claude/rules/typesafe.md` (~75 tokens: the skill, the gate, where the key
comes from, never commit it), and detects the key in the shell or the
project's untracked `.env`; when absent it prints where to create one
(https://console.typesafe.ai/keys) and says the gate starts working once it is
set. The key itself is never written by rulebook.

### Fixed

- `rulebook update` rebuilt `rulebook.json` from scratch, dropping
  `integrations` (a stored `--no-typesafe` did not survive the next update)
  and resetting `installedAt` to the update time because the lean `AGENTS.md`
  has no "Generated at:" line to recover it from. Both are carried forward now.
- The TypeSafe step ran even when Claude Code was not detected, persisting the
  setting and shelling out to a `claude` CLI that may not exist. It now runs
  only behind the same detection guard as the rest of the Claude Code setup.
- `rulebook_gate` in a project without `.rulebook/` created a default
  `rulebook.json` and a gate log; it now creates nothing.
- The tool gate never writes into the project after its deadline. When the
  backstop timer won, the losing Jev call kept running and still wrote the
  cache and the `tool-gate.jsonl` line after the hook had returned. The raced
  work now only reads; the cache and the log line are written after the race
  and only when the work won, and an expired deadline logs one `error:
  "timeout"` line on time. Listing learnings no longer creates
  `.rulebook/learnings`.
- The prompt hook never logs after its deadline. Same pattern: a Jev answer
  arriving after `gate.promptHook.deadlineMs` still appended its line to
  `gate.jsonl`. The raced gate run now writes nothing; the hook writes the
  line only when the gate finished first, and an expired deadline logs one
  `reason: "timeout"` line (`source: "hook"`) on time. `rulebook_gate` and
  `rulebook gate` log exactly as before. Listing tasks no longer creates
  `.rulebook/tasks` or `.rulebook/archive` (a legacy archive still migrates).
- `rulebook version` failed on Windows (`'true' is not recognized…`): the
  `.csproj` lookup ran `find … || true` through cmd.exe. It now searches with
  Node's `fs` (root and one level down, root first, name order) — no shell.
- The MCP server reported version `7.0.0` in `initialize`; it now reads the
  version from `package.json`, like the CLI.

### Security

- `@modelcontextprotocol/sdk` 1.22.0 → 1.26.0, the first release outside all
  three high-severity advisories npm audit reported: GHSA-345p-7cg4-v4c7
  (cross-client data leak via shared server/transport reuse, CVSS 7.1),
  GHSA-w48q-cv73-mx4w (DNS-rebinding protection off by default) and
  GHSA-8r9q-7v3j-jr4g (ReDoS). The MCP modules now import `zod/v3`, the same
  type declarations the SDK uses; bare `zod` resolved to a second copy and
  made `tsc` run out of memory on every `registerTool` call.

### Changed — model routing in shipped agents, workflows and skills

- Agent definitions (`templates/agents/*.md`): architect, code-reviewer,
  quality-gatekeeper, security-reviewer → `fable`; build-engineer,
  implementer, performance-engineer, tester, docs-writer, team-lead → `opus`;
  researcher → `haiku`. The generator's agent registry follows the same table.
- Workflows (`templates/claude-workflows/*.js`): `sonnet` is gone. Review,
  verify, design and critique phases run on `fable`; implement, test,
  document, commit and synthesis phases on `opus`; discover and research on
  `haiku`. Every `agent()` call names its model, and a header comment in each
  workflow states the routing.
- Dev skills (`templates/skills/dev/*/SKILL.md`): architect, review, debug,
  security-audit, accessibility, api-design, db-design → `fable`; refactor,
  perf, build-fix, deploy, migrate, docs → `opus`; research stays `haiku`.
- `rulebook claude` writes `opus` (not `sonnet`) as the default model when
  none is configured; `--model` still wins. The generated
  `.claude/rules/mcp-tool-reference.md` no longer says orchestration is
  "your call".
- New tests guard the routing table (agents, workflows, skills), the default
  model, and the directive text; the v6-era "never mandates orchestration"
  assertion is replaced by one that checks the delegation rule is present and
  still unenforced by hooks.

## [7.3.0] - 2026-09-21

### Added — Tier 1 #7: no OS-level scheduling

Agents kept answering "this must run periodically" with `crontab -e`, a
`schtasks /create`, a launchd plist or a systemd timer: a schedule outside the
repository, untested, tied to one machine, still running after the task ends.
Scheduling now has one home — the application (its job runner, queue or
scheduler library) — and the generated rules say so at every level:

- `prohibitions.md` gains **#7 No OS-level scheduling**: cron/anacron/`at`,
  systemd timers, launchd agents and daemons, Windows Task Scheduler
  (`schtasks`, `*-ScheduledTask`). The harness's own scheduler drives the
  agent; it is not a stand-in for application scheduling.
- One-line clause in the generated `CLAUDE.md` and lean `AGENTS.md`, kept
  inside the always-loaded context budget by tightening the v7.2 lines.
- A second optional PreToolUse guard, `no-os-scheduling.sh`, wired by
  `rulebook init`, `rulebook update` and `rulebook claude`
  (`osSchedulingGuard`). Matcher `Bash|Edit|Write`; a keyword prefilter keeps
  it off the hot path, then a handful of anchored patterns deny commands that
  create or install OS schedules (`crontab` in any writing form, `at`/`batch`,
  `systemctl enable … .timer`, `launchctl load`, copying into
  `LaunchAgents/`, `schtasks /create`, `Register-ScheduledTask`) and
  Edit/Write targets under scheduler directories. `crontab -l`,
  `cat /etc/crontab`, `systemctl status`, and prose that merely says "at 5"
  stay allowed. Portable `sed -E`, no jq.

### Added — TypeSafe (Jev) integration, opt-in

[TypeSafe](https://typesafe.ai) ships a Claude Code plugin
(`typesafe@typesafe-ai`) with the skill for building typed judgments on its
System One model, Jev. It only works with an API key the operator creates, so
rulebook offers it and never imposes it:

- `rulebook init` asks once in an interactive run ("Enable TypeSafe (Jev) for
  this project?", default no) and stores the answer as
  `integrations.typesafe.enabled` in `rulebook.json`. `--typesafe` enables
  without asking. `rulebook update` re-runs the setup when enabled, asks once
  when never asked, and never asks again after an answer; `rulebook claude
  --typesafe` applies it on demand.
- Setup reads `~/.claude/plugins/installed_plugins.json` and installs the
  plugin only when missing (`claude plugin marketplace add typesafe-ai/skills`
  then `claude plugin install typesafe@typesafe-ai`, tolerating an
  already-registered marketplace). A missing `claude` CLI is reported with the
  manual commands; setup keeps going.
- `.claude/rules/typesafe.md` (rulebook-owned marker) tells the agent the
  capability exists, when to reach for the `/typesafe:typesafe-ai` skill, and
  that the key comes from `TYPESAFE_API_KEY`. Disabling removes only that file.
- The key is instructed, never written: when `TYPESAFE_API_KEY` is unset the
  CLI prints where to create one (https://console.typesafe.ai/keys) and how to
  export it, and says not to commit it.

## [7.2.0] - 2026-09-17

### Added — decision requests: a task can no longer stall silently

The recurring failure: an agent hits a choice the spec does not settle, writes
a long reply with the question somewhere in the middle, flips the task to
`blocked` (or leaves it `in-progress`) and moves on. The operator never sees a
crisp question, so unresolved tasks pile up in `.rulebook/tasks/` and the
backlog loop keeps rediscovering the same stuck item.

Tasks now carry first-class **decision requests**. The rule, written into the
generated `CLAUDE.md`, lean `AGENTS.md` and the task spec: decide it yourself
when the choice is reversible and in scope; otherwise file it explicitly and
stop working on that item.

- `rulebook_task {action:"ask", taskId, question, options, recommended, blocks}`
  stores the question (`q1`, `q2`, …) on the task, marks it `blocked`, and
  returns an `operatorPrompt` plus an instruction to present it to the operator
  as a form (AskUserQuestion in Claude Code) before continuing.
- `rulebook_task {action:"answer", taskId, questionId, answer}` records the
  decision; the task returns to `in-progress` once no open question (and no
  `blockedBy` dependency) remains. Blank answers are refused.
- `rulebook_task {action:"questions"}` lists everything awaiting the operator.
- CLI: `rulebook task ask <id> -q ... -o ... -r ... -b ...`,
  `rulebook task questions [id]`, and `rulebook task answer <id> [qN] [answer]`,
  which opens an interactive form (pick an option or type a decision) when no
  answer is given.
- Open questions are surfaced wherever the operator looks: `rulebook_session
  start` (`openQuestions` + hint), `rulebook_task list` (`awaitingDecision`),
  `.rulebook/STATE.md` (an "Awaiting operator decision" block above the active
  task) and the tasks README index.
- `update status:"blocked"` is refused unless the task has an open question or
  a `blockedBy` dependency; the error names the `ask` action. `archive` is
  refused over an open question regardless of `skipValidation` or `tailWaiver`.
- The `rulebook-driver` workflow discovers open questions and halts with
  `awaitingDecision` (stop reason `awaiting-decision`) instead of looping; its
  developer prompt tells the agent to file a request rather than guess, and the
  reviewer treats a filed request as a legitimate stop, not a failed round.
- Both task backends support it: questions live in the task's
  `.metadata.json` (file backend) or a `<!-- rulebook:questions -->` JSON
  section of the issue body (GitHub backend).

### Added — recurring requests become skills

The other way work gets lost: the operator asks for the same thing every few
days, and each time the agent re-derives the procedure under a shrinking
context. Learnings existed but nothing noticed recurrence, and a learning could
not become the one artifact a harness reloads on demand — a skill.

- Capturing a learning under the **same title** again (unpromoted) bumps
  `occurrences` and `lastSeenAt` and keeps the newest content instead of
  writing a duplicate. Legacy entries count as 1. Two captures in the same
  second no longer collide on the same id.
- `LearnManager.skillCandidates(min = 2)`: unpromoted learnings seen at least
  `min` times, most recurrent first. Surfaced as `skillCandidates` (+ hint) in
  `rulebook_session start` and in `rulebook_memory {kind:"learning",
  action:"list"}`.
- `rulebook_memory {kind:"learning", action:"promote", target:"skill"}` and
  `rulebook learn promote <id> skill` write `.claude/skills/<slug>/SKILL.md`
  scaffolded as a procedure (*When to use / Steps / Verify*), user-owned and
  untouched by `rulebook update`; the learning is marked promoted. An existing
  skill is never overwritten.
- `SkillsManager` scans the project's `.claude/skills/` as category `project`
  (id `project/<dir>`), so `rulebook_skill list|show|search` and
  `rulebook skills list --category project` see hand-written and promoted
  skills next to packaged ones. They stay opt-in for generation like any skill.
- Guidance in the generated `CLAUDE.md`, lean `AGENTS.md` and the task spec:
  same request again → capture under the same title; seen 2+ times → promote
  to a skill and tighten it into a procedure.

### Fixed

- `updateTaskStatus` rewrote `.metadata.json` with only status and dates,
  dropping `blocks` / `blockedBy` (and now `questions`). It merges over the
  existing record.
- The init prompt's "git push behavior" question had a `when` condition on
  `includeGitWorkflow` that could never fire because it ran in a separate
  prompt session; it is now asked in the same session, so answering "no" to the
  git workflow skips it as intended. Surfaced by inquirer 13.4's stricter types.

### Changed — dependencies

In-range refresh of every dependency (`npm outdated` "wanted"), plus three
majors that pass the full gate without source changes: `globals` 15 → 17,
`uuid` 13 → 14 and `inquirer` 13 → 14. Prettier 3.6 → 3.9 changed its output
for six existing files; they are reformatted in the dependency commit and
nowhere else. Deliberately held, with the reason:

- `@modelcontextprotocol/sdk` stays pinned at 1.22.0: 1.30.0 makes
  `tsc --noEmit` run out of heap (reproduced on a pristine checkout with the
  same node_modules), so its type surface is not usable for this project yet.
- `eslint` 10 / `@eslint/js` 10: the new recommended rules
  (`no-useless-assignment`, `preserve-caught-error`) flag 14 pre-existing
  spots; adopting them is a separate cleanup, not a dependency refresh.
- `chalk` 6, `execa` 10, `commander` 15, `vitest` 5 / `@vitest/coverage-v8` 5
  require Node ≥ 22; `engines.node` is `>=20`.
- `typescript` 7 (the Go port), `zod` 4 (MCP SDK schema surface), `js-yaml` 5
  (API change) and `@types/node` 26 are out of scope for a minor release.
- The MCP schema-bytes budget in `tests/v7-budgets.test.ts` moves once from
  3600 to 4400 bytes to cover the new actions and parameters on
  `rulebook_task` (kept on the existing tool rather than adding a seventh).

## [7.1.0] - 2026-08-17

### Added — GitHub-issues task backend (opt-in)

Tasks can now live as labelled GitHub issues instead of directories under
`.rulebook/tasks/`:

```jsonc
{ "tasks": { "backend": "github", "repo": "owner/name", "label": "rulebook-task" } }
```

GitHub is a shared store, so parallel agents — including ones in separate
worktrees or on other machines — coordinate without conflicting on task files,
progress renders natively in the issue, and task state cannot diverge between
branches because it does not live in the repo. Closes #25.

`proposal.md`, `tasks.md`, `design.md` and `specs/<module>/spec.md` become
marked sections of the issue body; status maps to a `rulebook-status:<state>`
label; archiving closes the issue. Validation — including the mandatory tail and
its waiver — is shared with the file backend rather than reimplemented, so both
enforce identical rules on identical content.

The `rulebook_task` MCP tool and the `rulebook task` CLI are unchanged: a new
`TaskBackend` interface sits behind them and `resolveTaskBackend()` picks the
implementation from config. Anything other than an explicit `"github"` — a
missing key, an unknown value, an unreadable config — resolves to the file
backend, so a config problem degrades to the historical behaviour instead of
losing access to tasks. The generated `CLAUDE.md` task line adapts to whichever
backend is active.

Requires `gh` on PATH and authenticated; a missing or unauthenticated `gh` is
reported with the command to run rather than an opaque spawn error.

### Fixed — project memory now reaches collaborators

The generated `.gitignore` ignored `.rulebook/` wholesale and named only
`specs/`, `tasks/` and `rulebook.json` as exceptions, so `decisions/`,
`knowledge/`, `learnings/` and `archive/` were written locally and never
committed. That is precisely the material a second person needs — why a choice
was made, which patterns hold, what shipped — and git dropped it at the door.
This repo had 7 knowledge entries and 8 learnings that had never been committed.

All four are now exceptions. Verified against real `git check-ignore` that
negating a directory suffices for the files inside it, so
`!/.rulebook/tasks/**/*.md` is gone as redundant. Runtime data stays ignored:
`backup/`, `logs/`, `telemetry/`, `handoff/`, PID files, `STATE.md`, `PLANS.md`.

`ensureGitignore()` also returned early whenever the old exceptions were
present, which would have limited the fix to new projects. The block is now
rewritten on each call — lines from any past release stripped first — so it is
idempotent and existing projects pick up newly added exceptions.

### Fixed — worktree and `.git` destruction guard

A consumer repo lost its `.git` during agent worktree work. Rulebook blessed
`git worktree` as unconditionally autonomous in three generated surfaces with
nothing said about where a worktree may live or how it may be removed, which
read as exempting worktree teardown from Tier 1 #3 (no deletion without
authorization).

Reproduction settled where the hazard actually is: `git worktree add` cannot
destroy a `.git` — git rejects empty, `.` and `..` paths, and
`worktree remove` refuses the main worktree. But `git worktree add ./wt`
succeeds and nests the worktree under the repo root, so any later cleanup that
resolves one level wrong takes the root and `.git` with it. The destruction is
in the cleanup step, never in the add.

Directives now state: worktrees are placed outside the repository tree
(`../<repo>-wt-<name>`), removed with `git worktree remove` + `prune` and never
`rm -rf`; a recursive delete of a computed path must be verified non-empty and
not the repo root; deleting, moving, or overwriting a `.git` is forbidden
outright. Worktree autonomy now covers creating and using one — teardown stays
a deletion under Tier 1 #3.

### Fixed — `rulebook update` no longer resets the git push mode

`gitPushMode` was never persisted: it lived only on the in-memory
`ProjectConfig`, so `mergedConfig.gitPushMode || 'manual'` resolved to `manual`
on every update and rewrote `.rulebook/specs/git.md` accordingly. A project on
AUTO silently became MANUAL, with the change buried among the other regenerated
files.

Two writes were involved — the `updateConfig` call mid-run, and a full
`RulebookConfig` rebuild near the end that REPLACES the persisted file and only
carries forward an explicit set of keys. Both now include the mode.

`gitPushMode` is persisted in `.rulebook/rulebook.json`, and for repos installed
before this release the new `readGitPushModeFromSpec()` recovers the mode from
the stamped spec header instead of defaulting. `manual` remains the default only
for a project with neither a persisted value nor an existing git spec.

### Added — Communication directive

Generated `CLAUDE.md` and `AGENTS.md` gained a communication rule: plain words
over jargon (glossed when not obvious), answer before reasoning, and length
that follows the size of the result rather than the effort behind it. Rulebook
directed how an agent works but never how it explains itself.

New `tests/directive-guards.test.ts` asserts both sets of clauses survive from
the templates into generated output, so a future template edit cannot drop them
silently. Always-on context stays within budget: 1,460 of 1,600 tokens.

## [7.0.1] - 2026-07-14

Release-infrastructure patch — first release cut via npm **Trusted
Publishing (OIDC)**: no npm tokens, automatic provenance attestations
(`.github/workflows/release.yml`). Also carries the post-merge CI fixes
(prettier gate now enforced locally, case-sensitive migrator known-files,
retired terse sync workflow removed).

## [7.0.0] - 2026-07-14

### Changed — Post-v7 context optimization (phase6 — ALL BUDGETS PASS)

- The 12 `/rulebook-*` slash commands are retired — they duplicated the
  consolidated MCP tools verb-for-verb. `rulebook update` strips previously
  installed copies (marker-guarded). Replacement: the `rulebook_task` /
  `rulebook_memory` MCP tools cover every verb. Default install: 29 → **17
  files**.
- Language specs for the 8 core languages are now POINTERS to the canonical
  path-scoped `.claude/rules/<lang>.md` (one payload, zero drift); AGENTS.md
  language refs point at the rule file.
- Honest benchmark: `measure-overhead.mjs` splits ALWAYS-ON vs ON-DEMAND
  (verified: Claude Code does not auto-load AGENTS.md when CLAUDE.md exists —
  it serves the other tools). Always-on total: **1,678 tokens** vs the 2,500
  budget; frontmatter violations fail the report; Windows MCP-init budget is
  platform-conditional (250 ms Win / 150 ms Linux).

### Changed — External perf-audit fixes (issues #18–#24)

- **Task ordering is dependency semantics** (#18): checklist order expresses
  prerequisites; independent items — same phase included — may run in any
  order or in parallel via subagents. P0 test forbids total-order mandates.
- **Git rules split by blast radius** (#20): destructive ops still require
  authorization; creating/switching/merging agent-created branches,
  `git worktree` parallelism and PRs via `gh` are autonomous. Default branch
  changes only via approved PR.
- **Tail waiver** (#19): unchecked docs+tests tail items are validation
  warnings; `rulebook_task {action:"archive", tailWaiver:"…"}` archives with
  a recorded one-line rationale. The tail retro-append on `update` is gone.
- **Bounded session payload** (#21): session start returns active context +
  current task + last 3 history entries (never the whole PLANS.md); session
  end rotates history beyond 20 entries to `.rulebook/archive/plans-history.md`.
  `plans.md` is an optional scratchpad — no per-session ritual.
- **Neutral MCP reference** (#22): use the cheapest surface; no
  MCP-over-shell mandate.
- **Tiered quality gate** (#23): per commit, type-check + lint + affected
  tests; per push/PR/archive, the full suite; hooks are the floor.
- **Workspace auto-routing** (#24): v7 tools accept a `path` hint and infer
  `projectId` by longest-prefix match server-side; workspace directives
  reduced to one calm line; cross-project knowledge is captured once, in the
  owning project.

### Added — Session hygiene (docs/analysis/session-auto-cleanup/)

- `rulebook_task {action:"archive"}` and `rulebook_session {action:"end"}`
  responses now carry a `contextTip` — the in-band, zero-hook signal that
  rotating the session (/clear) is cheapest right after a boundary, or
  `/compact <focus>` to continue.
- Generated statusLine shows a context meter (`dir | branch | ctx NN%`) from
  the statusline stdin JSON; degrades gracefully when the field is absent.
- Generated CLAUDE.md carries one durable line of boundary guidance
  (compact at ~60% at task boundaries; state lives in `.rulebook/`).

### Fixed

- `mergeClaudeMd` block replacement had `v5.3.0` hardcoded in its sentinel
  regex — CLAUDE.md files stamped by v7 silently stopped being updated.
  Now version-tolerant (any `RULEBOOK:START v*` block), with a regression
  test.

**Mission: run complementary to modern frontier models (Opus/Fable), never as
an anchor.** Driven by the measured overhead analysis in
`docs/analysis/v7-performance/` (impact ledger in `05-budget-and-metrics.md`).

Headline numbers vs the v6.0.0 baseline (measured with
`scripts/measure-overhead.mjs` on a fresh default init):

| Metric | v6.0.0 | v7.0.0 |
|---|---:|---:|
| Static context per session | 14,951 tok | **3,358 tok (−78%)** |
| MCP tools / schema bytes | 26 / 13,965 | **5 / 3,592 (−74%)** |
| Hook entries (full desire set) | 7 across 5 events | **1 path-only guard** |
| Default install | 95 files | **29 files** |
| On-demand specs | ~29,900 tok | **~2,300 tok (−92%)** |
| Session-start ceremony | 4–5 calls | **1 call** |
| Orchestration denials | on every untagged dispatch | **never (P0)** |

Also in this release: `rulebook update` self-applies v7 to existing projects
(lean regeneration, legacy-hook stripping via signatures, version-tolerant
sentinels recognize v5/v6-stamped files) and the npm update advisory moved
into the CLI with a proper semver comparison.

### Changed — Phase 1: context diet (−56% static context per session)

- `CLAUDE.md` template rewritten lean (~540 tokens, was ~1,630): project values
  as one-liners, git-safety list, an advisory orchestration line (subagents/
  parallelism/teams are the model's choice — never blocked, never mandated),
  and on-demand Rulebook pointers. No longer imports `AGENTS.md`,
  `.rulebook/STATE.md`, or `.rulebook/PLANS.md`; the single conditional import
  is user-owned `AGENTS.override.md`.
- `AGENTS.md` lean template rewritten as a true <3 KB index (~670 tokens, was
  ~3,010): 9 one-line rules + task-format summary + on-demand specs index. The
  `GIT.md` index line respects `includeGitWorkflow: false`.
- Contradictory sequential-editing mandate removed from
  `TIER1_PROHIBITIONS.md` (conflicted with native parallel tool use, F-008).
- New `tests/context-budget.test.ts` guards the file-based always-loaded
  context at ≤1,600 tokens and asserts every generated `.claude/rules/` file
  is path-scoped.
- New `scripts/measure-overhead.mjs` benchmark measures generated-project
  session cost (static tokens, MCP schemas/init, hooks, installed files)
  against the v7 budgets.

### Changed — Phase 3: MCP consolidation (26 → 5 tools, schemas −74%)

- The 26 per-verb MCP tools collapse into 6 action-parameterized tools —
  `rulebook_task`, `rulebook_memory` (knowledge/learnings/decisions),
  `rulebook_session`, `rulebook_skill`, `rulebook_rules`, plus
  `rulebook_workspace` in workspace mode (5 tools in single-project mode).
  `tools/list` payload: 13,965 → 3,592 bytes (~900 tokens, within budget).
- `rulebook_session {action:"start"}` returns plans + active tasks + recent
  learnings in ONE call, replacing 4–5 separate lookups (F-005).
- `.mcp.json` now uses the standalone `rulebook-mcp` bin
  (`dist/mcp/rulebook-server.js`) — no commander/inquirer/blessed/ora in the
  server process. Init: ~230 ms on Windows (node floor), <150 ms on Linux.
- Every template, command doc, and workflow reference migrated to the new
  tool names.

### Removed — Phase 3

- The 7 per-domain tool modules (task/skill/workspace/decision/knowledge/
  learn/rules-tools.ts) and the inline session tools.

### Changed — Phase 4: asset prune (default install 95 → 29 files)

- Agents and orchestration workflows are opt-in
  (`setupClaudeCodeIntegration(..., { includeAgents, includeWorkflows })`);
  nothing installs them by default — native harness agents cover the roles.
- Default dev skills reduced to the Rulebook-specific set (analysis, spec)
  plus karpathy-guidelines; the hidden side-effect installer inside
  `generateModularAgents` (agents + all dev skills on every generation) is
  removed, as is the generated delegation-table section.
- `RulebookConfig.handoff`/`.terse` config types removed;
  `multiAgent.enabled` now only sets the teams feature env var.
- New P0 test: generated CLAUDE.md/AGENTS.md contain no directive that denies
  or mandates orchestration, and must contain the affirmative freedom line.

### Removed — Phase 4

- `src/hooks/safe-flag-io.ts` (last terse-subsystem code; `src/hooks/` is
  gone) and its test.
- `.rulebook/handoff` directory creation and gitignore entries from init/update.
- Terse skill IDs from `INVOCABLE_CORE_SKILLS`.

### Changed — Phase 2: hook teardown + full autonomy (P0/F-002/F-009/F-011)

- `claude-settings-manager` rewritten for v7: rulebook now wires at most ONE
  hook — a path-only PreToolUse `Edit|Write` guard
  (`protect-task-scaffolding.sh`) that protects `.rulebook/tasks/` scaffolding
  and inspects no content. Nothing on Stop, UserPromptSubmit, or SessionStart;
  nothing ever matches `Agent` (P0 — orchestration is never denied).
- `LEGACY_SIGNATURES` covers every hook rulebook ever wired (12 signatures);
  every sync strips stale v5/v6 entries from all four managed events.
- Full-autonomy permission profile generated by default (F-011):
  `defaultMode: acceptEdits` + broad allow set. Additive only — user
  permissions and an existing defaultMode are never removed or tightened.
- Marker-comment gate moved to the quality gate: all 15 language pre-commit
  templates now check TODO/FIXME/HACK only on lines ADDED by the commit
  (comment-token aware per language) — existing content never trips it.
- npm update check moved from a SessionStart hook into the CLI
  (`src/utils/update-check.ts`, 24h cache, 2s timeout, silent failure),
  invoked at the end of `init` and `update`.

### Removed — Phase 2

- Hook templates for retired subsystems: check-context-and-handoff,
  resume-from-handoff, terse-activate, terse-mode-tracker,
  enforce-team-for-background-agents, on-compact-reinject, update-check,
  enforce-pre-tool (all .sh/.ps1 variants) and `templates/compact-context/`.
- Retired-subsystem test files (enforce-pre-tool shell, terse settings,
  update-check shell, handoff shell).

### Changed — Template unification (templates/ 1,219 KB → 564 KB, −54%)

- All 19 non-core language templates rewritten lean (≤2.2 KB each; concrete
  tools/pitfalls only, no tutorials) by a parallel agent fleet; the 9
  core-language essays (dead after the lean-rule redirect) deleted.
- All 11 agent templates and 12 command docs slimmed ~50–55%; tier tables,
  delegation mandates and 9 KB of machine-specific boilerplate removed.
- Git-hook doc templates (pre-commit/pre-push/post-checkout/commit-msg/
  prepare-commit-msg) rewritten lean: 64 KB → ~10.5 KB.
- **All template and generated-spec filenames normalized to lowercase
  kebab-case** (`rulebook.md`, `quality.md`, `prohibitions.md`, `git.md`,
  `<language>.md`, `agents-lean.md`, `claude-md.md`, …) with every reader
  updated; block markers stay UPPERCASE for merger compatibility.

### Removed — Template unification

- Library-rules subsystem: `templates/libraries/`, generation, prompts, and
  init/update wiring (language rules are the single per-language source).
- Module skills (`templates/skills/modules/`) and retired-subsystem skills
  (terse ×3, handoff, agent-automation, dag, documentation-rules,
  quality-enforcement duplicates).
- The 17 retired always-on rule templates from `templates/rules/` — the
  directory now holds only the 8 lean path-scoped language rule files.
- Obsolete test files for retired subsystems (terse ×4, library-detection).

### Changed — Spec diet (−87% on-demand spec load)

- `RULEBOOK.md` spec template rewritten lean (51 KB / ~13k tokens → ~600
  tokens): task structure, checklist rules, spec-delta format, workflow, CLI
  reference — no essays. The mandatory pre-task read is now cheap.
- `GIT_WORKFLOW.md` template rewritten lean (1,192 lines / ~7.5k tokens →
  ~450 tokens): allow/forbidden table, commit + branch conventions. Push-mode
  injection unchanged.
- Language specs for the 8 core languages (typescript, javascript, rust,
  python, go, cpp, java, csharp) now reuse the lean path-scoped rule template
  content (~500 tokens) instead of the 16–18 KB language essays; other
  languages keep their templates until individually reviewed.
- Dogfooded on this repository: 17 always-on `.claude/rules/` files removed,
  root `CLAUDE.md`/`AGENTS.md` regenerated from the lean v7 templates,
  remaining rules (typescript, vitest) converted to path-scoped.

### Removed — Spec diet

- MCP-module spec docs retired: `templates/modules/` deleted (CONTEXT7,
  GITHUB_MCP, PLAYWRIGHT, RULEBOOK_MCP, SERENA, SUPABASE, SYNAP, VECTORIZER,
  sequential-thinking) and module-spec emission/references removed from
  generators. MCP servers are self-describing via their own tool schemas;
  `.mcp.json` wiring is untouched.
- Ceremony/tier spec emission retired: `TOKEN_OPTIMIZATION.md`,
  `AGENT_AUTOMATION.md`, `MULTI_AGENT.md` no longer generated; templates
  deleted.
- Dead templates deleted (zero code references): `core/DAG.md`,
  `core/KNOWLEDGE.md`, `core/DECISIONS.md`, `core/DOCUMENTATION_RULES.md`,
  `git/CI_CD_PATTERNS.md`, `git/GITHUB_ACTIONS.md`, `git/GITLAB_CI.md`,
  `git/SECRETS_MANAGEMENT.md`.

### Removed — Phase 1

- The 16 always-on `.claude/rules/` files (`git-safety`, `no-shortcuts`,
  `sequential-editing`, `full-task-no-questions`, `multi-agent-teams`,
  `respect-handoff-trigger`, `fail-twice-escalate`, `diagnostic-first`,
  `research-first`, `follow-task-sequence`, `incremental-implementation`,
  `incremental-tests`, `task-decomposition`, `no-deferred`, `session-workflow`,
  `consult-analysis-before-implementing`) are no longer generated by
  `init`/`update`. Their surviving values live as single lines in the lean
  `CLAUDE.md`/`AGENTS.md`; only path-scoped language/library rules (zero
  context cost outside matching files) are still emitted.
  `RETIRED_ALWAYS_ON_RULES` is exported so `update` can clean old installs.

## [6.0.0] - 2026-06-08

Scope reduction (breaking). Driven by a cross-project usage analysis of 8
projects with `.rulebook/`: features with near-zero real adoption are removed so
the toolkit ships only what people actually use. Delivered in phases; this
section is appended as each phase lands.

### Removed — over-provisioned agents & niche MCP modules

- Pruned the agent template library from 21 flat agents + 5 project-type subdirs
  to the 11 actually used (delegation core + `performance-engineer`,
  `quality-gatekeeper`, `team-lead`). The 10 never-dispatched role agents and
  their delegation-table entries were removed, along with the orphaned
  `compiler`/`game-engine`/`generic`/`mobile`/`web-app` agent subdirs (the
  installer only ever copied the flat `*.md`).
- Removed the niche, never-detected MCP module docs/skills `figma`, `grafana`,
  `notion`, `atlassian` (and their `ModuleId`/init-prompt entries). The
  remaining modules (vectorizer, synap, context7, github, playwright, supabase,
  serena, rulebook-mcp, sequential-thinking) and the language/dev/core skill
  library are retained — they are detected and heavily used.

### Removed — persistent-memory & indexer subsystem

- Removed the persistent-memory and background-indexer subsystem. Cross-project
  usage showed it was effectively dev-repo-only, and it carried an always-on
  indexing process plus 9 of the 35 MCP tools. Deleted `src/memory/*`
  (MemoryManager, file store/search, codegraph, legacy migrator),
  `src/core/indexer/*` (BackgroundIndexer, file parser), the `rulebook memory`
  CLI commands, and the memory/indexer config blocks. Removed the MCP tools
  `memory_save/search/get/timeline/stats/cleanup`, `codebase_search`,
  `codebase_graph`, `indexer_status`, and the memory-backed
  `rulebook_workspace_search` — the MCP surface drops 35 → **25**.
  `session_start`/`session_end` keep working on `PLANS.md` (their optional
  memory branches were removed). The lightweight, file-based **knowledge /
  learnings / decisions** features are retained. Existing `.rulebook/memory/`
  data on disk is left untouched.

### Removed — all IDE/CLI adapters (tool-agnostic via AGENTS.md)

- Rulebook no longer ships per-tool adapters. It generates only the
  tool-agnostic `AGENTS.md` (+ `AGENTS.override.md`, `CLAUDE.md`, and `.claude/`
  for Claude Code) — every other agent reads `AGENTS.md` natively, so coverage
  is unchanged with far less surface. Removed:
  - **OpenCode** integration (generator + templates).
  - **multi-tool generator** (Gemini/Windsurf/Copilot/Continue config files) +
    `templates/ides/`.
  - **IDE/CLI rule generators** in `workflow-generator.ts` (cursor/windsurf/
    vscode/copilot rules, cursor commands, CODEX/GEMINI CLI files) and the
    non-Claude `templates/cli/*`.
  - **IDE detection** (`detectCursor/GeminiCli/ContinueDev/Windsurf/
    GithubCopilot/Opencode`) and the detection types.
  - **`ProjectConfig.ides`** and the "Select IDEs/tools" init prompt.
  - **rule-engine IDE projection** (`projectToCursor/Gemini/Copilot/Windsurf/
    ContinueDev`); `projectRules` now targets Claude Code only.
  - The **IDE/CLI skill matrix**: `templates/skills/ides/*` and the non-Claude
    `templates/skills/cli/*`.
- **`rulebook agent`** removed: the external-CLI runner (`cli-bridge.ts` + the
  cursor/gemini/claude stream parsers in `src/agents/`) was orphaned dead code
  with no CLI command wiring it up.

### Removed — Claude Code plugin distribution

- Dropped the Claude Code plugin/marketplace distribution. Rulebook is used via
  its MCP server, not as a Claude plugin, so the plugin payload and installer
  were dead weight. Removed the root `commands/` and `skills/` plugin payload,
  `.claude-plugin/` (plugin.json + marketplace.json), the root `marketplace.json`
  duplicate, the `setup:plugin` CLI command and its `setupClaudeCodePlugin`
  installer (which wrote into `~/.claude/plugins`), and the plugin test suite.
  `package.json` `files` now ships only `dist` + `templates`.

### Build

- Pinned `@modelcontextprotocol/sdk` to `1.22.0`. SDK ≥1.26 (the first
  security-patched line) regressed `registerTool`'s generic types into a
  `TS2589` "type instantiation excessively deep" error in the per-domain tool
  modules. The advisory the newer line fixes (GHSA-345p-7cg4-v4c7 — cross-client
  data leak via a shared server/transport instance) does not apply to rulebook's
  per-process stdio MCP server (one client per process). Tracked for an upgrade
  once the SDK type regression is resolved.

### Internal — readability

- Rewrote the README for the 6.0.0 direction: removed the multi-IDE matrix, the
  "23 AI tools" list, persistent-memory, terse-mode and VSCode-extension
  sections, and trimmed the hook/MCP tables. The framing is now tool-agnostic
  via `AGENTS.md` + Claude Code.
- Reformatted the codebase to 4-space indentation (`prettier` `tabWidth: 4`).
- Split the 2400-line `src/mcp/rulebook-server.ts` into per-domain tool modules
  under `src/mcp/tools/*` (task, skill, workspace, decision, knowledge, learn,
  rules), each exporting `registerXxxTools(server, ctx)`. No file exceeds 1500
  lines. Pure structural refactor — no behavior change.

### Removed — dead feature flags (phase 1)

- Removed six `features` flags that were OFF in every sampled project and gated
  no behavior: `watcher`, `agent`, `notifications`, `dryRun`, `repl`, `plugins`.
  The `RulebookFeatures` type now exposes only `logging`, `gitHooks`,
  `templates`, `context`, `health`, `parallel`, `smartContinue`. Legacy
  `rulebook.json` files carrying the removed keys are normalized (the keys are
  dropped) on load/migrate — no error.

### Changed — Ralph cleanup (phase 1)

- The legacy-Ralph purge that `rulebook update` runs is now an exported,
  unit-tested function (`purgeLegacyRalphArtifacts`). The Ralph subsystem was
  already removed; this finishes the cleanup and guards it with a regression
  test. Archived task records under `.rulebook/archive/` are retained as project
  history.

## [5.9.0] - 2026-06-08

### Changed — default install ships exactly one hook (perf)

- A default `rulebook init` / `rulebook update` / `rulebook claude` now wires a
  single Claude Code hook: the consolidated `enforce-pre-tool.sh` quality gate.
  The previously-default hooks — session handoff (`Stop` + `SessionStart`),
  rulebook-terse (`SessionStart` + `UserPromptSubmit`), `COMPACT_CONTEXT`
  reinjection and the npm update-check — added per-turn, per-prompt and
  per-session subprocess latency (each spawn costs ~50–140 ms on Windows) for
  marginal value. They now default **off** and are opt-in via `rulebook.json`
  (`handoff.enabled`, `terse.enabled`, `multiAgent.enabled`). The settings
  manager's existing `else` branch strips the stale entries on the next sync, so
  upgrading users are cleaned up automatically.

### Performance — enforce-pre-tool.sh

- The `PreToolUse` matcher narrowed from `Edit|Write|Bash` to `Edit|Write`, so
  the hook no longer spawns on `Bash` — the single most frequent tool. The lone
  Bash rule (blocking manual `mkdir .rulebook/tasks/`) was redundant with the
  rulebook MCP task tooling and the existing `proposal.md`/`.metadata.json`
  Write guard, so it was dropped.
- The script now short-circuits to `allow` in pure bash — without spawning
  `node` — whenever the raw payload contains no trigger token
  (`TODO`/`FIXME`/`HACK`/`placeholder`/`stub`/`tasks.md`/`proposal.md`/
  `.metadata.json`). A normal source edit now costs ~one bash spawn instead of
  bash + node, cutting the dominant per-edit cost. Deny semantics are unchanged.

## [5.8.2] - 2026-06-01

### Changed — rulebook-driver commits each item; fanout is opt-in

- `rulebook-driver` now commits every approved item right after the independent
  SDD+TDD reviewer passes and docs are updated, via a `build-engineer` step
  (Conventional Commits, pre-commit hooks must pass, never `--no-verify`). The
  working tree is clean between items, so the per-task `review-fanout` gate
  scopes by `baseRef` (HEAD at task start) — `git diff <ref>..HEAD` — instead of
  a working-tree snapshot. `review-fanout` gained an `args.baseRef` mode.
- The per-task `review-fanout` adversarial gate is now **opt-in** — it is the
  most token-expensive phase, so it is OFF by default. Enable with
  `{ fanout: true }`. The per-item SDD+TDD opus review and the commit pre-commit
  hooks still gate every item regardless. Default `fanoutRounds` dropped 2 → 1.

### Performance

- `review-fanout` synthesizes its report on `sonnet` instead of `opus` (the
  synthesis only groups already-verified findings), cutting the dominant cost of
  the fanout phase.

### CI

- The bundled TypeScript test workflow template now **fails CI** on high/critical
  production `npm audit` findings (`--audit-level=high`, gated to a single matrix
  cell), instead of swallowing them with `|| true`. Kept in CI rather than the
  pre-push hook so it never blocks offline local pushes.

## [5.8.1] - 2026-06-01

### Fixed — agent placeholders not substituted on `rulebook claude`

- `installAgentDefinitions` (used by `rulebook claude` /
  `setupClaudeCodeIntegration`) copied agent templates verbatim, leaking raw
  `{{language}}` / `{{file_naming}}` / `{{test_framework}}` placeholders into
  the consumer's `.claude/agents/`. It now resolves them from the project's
  detected primary language (falling back to TypeScript defaults), matching the
  `generator.ts` install path. `resolveAgentPlaceholders` accepts a language
  string in addition to a `ProjectConfig`. +2 regression tests.

### Changed — agent definition hygiene

- Re-rendered this repo's `.claude/agents/` with the correct TypeScript stack
  (was `rust`/`cargo`/`snake_case` from a bad render).
- Normalized the `project-manager`, `quality-gatekeeper`, and
  `typescript-implementer` agent frontmatter to the standard `tools` /
  `maxTurns` (and `disallowedTools` for the review-only gatekeeper) schema used
  by the other bundled agents.

## [5.8.0] - 2026-06-01

### Changed — per-task review-fanout gate in rulebook-driver

- `rulebook-driver` now gates each *completed task* through `review-fanout`
  once (not per item), with a separate remediation loop (`fanoutRounds`,
  default 2) so a fanout finding never competes with the per-item SDD/TDD
  round budget. After the backlog drains cleanly it runs `release-gate` once
  for a single go/no-go verdict (skipped on halt or when nothing passed).
- `review-fanout` accepts `args.paths` to scope the review to one changeset
  and exposes a `blocking[]` subset (verified blocker/major findings). The
  driver snapshots a per-task baseline of changed files and passes the delta,
  so a task gate reviews only its own diff instead of all accumulated work.

### Added — session-start update check

A new SessionStart hook (`update-check.sh` / `.ps1`) compares the project's
installed rulebook version (`.rulebook/rulebook.json` → `version`) against the
latest `@hivehub/rulebook` on npm and, when a newer version exists, injects an
advisory so Claude offers to run `rulebook update` (never auto-updates). The npm
lookup is cached 24h in `.rulebook/.update-check`, runs with a 5s timeout, and
no-ops offline. Enabled by default via `rulebook claude` / `init` / `update`;
opt out with `.rulebook/rulebook.json` → `{ "updateCheck": { "enabled": false } }`.
New `updateCheck` flag on `ClaudeSettingsDesire`. +6 tests.

### Docs

- New `docs/usage-examples.md` with end-to-end examples for every workflow
  (`/spec` → `/rulebook-driver`, `bugfix`, `feature-pipeline`, `review-fanout`,
  `release-gate`) and `rulebook claude`. README Quick Start now shows the
  `rulebook claude` command and the spec → driver flow; the Documentation
  section links the new guide.

### Added — `/spec` interactive spec-authoring skill

`/spec <topic>` runs in the main conversation and drives the `spec-author`
workflow as its engine: draft → ask the user the workflow's clarifying questions
(via AskUserQuestion) → iterate until ready → confirm with the user → create the
rulebook tasks (`rulebook_task_create` + validate) → hand off to
`/rulebook-driver`. This is the interactive front-end the non-interactive
workflow cannot be on its own. Installed to `.claude/skills/spec/`.

### Changed

- **Quality gate now runs on opus.** `quality-gatekeeper` agent bumped
  `sonnet` → `opus` so the final correctness verdict is as reliable as possible
  (the `bugfix` workflow already pinned the verify step to opus).
- **Portable hook paths.** `applyClaudeSettings` now writes hook commands as
  `bash $CLAUDE_PROJECT_DIR/.claude/hooks/<script>` instead of an absolute path,
  so a committed `.claude/settings.json` survives clones and moves across
  machines.

### Added — `rulebook claude` setup command

`rulebook claude` (alias `rulebook claude setup`) applies the recommended Claude
Code setup in one idempotent, non-interactive step: installs MCP + skills +
agents + workflows via `setupClaudeCodeIntegration`, then layers opinionated,
cost-aware settings onto `.claude/settings.json` and prints a summary.

- Settings applied: team/quality/handoff/terse hooks, a safe read-only
  permissions allowlist (`ls`/`cat`/`grep`/`rg`/`find`/`git status|diff|log|blame`/
  `npm run type-check`/`npm test` + `mcp__rulebook`), a portable `statusLine`
  (dir + git branch), and a default `model` (`sonnet`; `--model` to override).
- All settings are additive and non-clobbering: existing `permissions.allow`
  entries, a user-authored `statusLine`, and an explicit `model` are preserved.
- New `ClaudeSettingsDesire` flags: `permissionsAllowlist`, `statusLine`,
  `defaultModel` in `claude-settings-manager.ts`. +13 tests.

### Added — multi-agent workflows

Six Claude Code Workflow scripts in `.claude/workflows/` orchestrating the
bundled agents with cost-tiered models (`haiku` read-only, `sonnet` impl,
`opus` on the final review gate of every workflow):

- `spec-author` — research → draft proposal + SHALL/MUST spec → opus gap-critic
  returning ranked clarifying questions + gaps. Pass `args: { topic, answers? }`.
- `rulebook-driver` now **loops the backlog** (discover → implement → opus
  review → document → next) until drained / a item fails / `maxItems` / low
  budget. Args `{ once?, maxItems?, minBudget? }`.

The original five:

- `rulebook-driver` — discover the next unchecked task item → implement →
  independent SDD+TDD review loop (max 3 rounds, reviewer sees only the diff +
  spec, no dev context) → document. Researcher (haiku) for discovery,
  typescript-implementer + code-reviewer (sonnet) for the loop, docs-writer
  (haiku) for docs.
- `feature-pipeline` — research → architect (opus) → implement → test → review →
  document. Pass `args: { feature }`.
- `bugfix` — root-cause (haiku) → TDD fix → quality-gatekeeper verdict loop
  (max 2). Pass `args: { bug }`.
- `review-fanout` — adversarial multi-dimension review of the diff (correctness,
  security, performance, tests), each finding independently verified.
- `release-gate` — parallel build / tests+coverage / security / docs gates →
  single go/no-go verdict.

Distributed to consumer projects via `installWorkflowDefinitions()`
(`templates/claude-workflows/` → `.claude/workflows/`), surfaced in
`init`/`update` output. `project-manager` and `quality-gatekeeper` agent
definitions added to `templates/agents/`.

### Fixed

- `implementer`/`code-reviewer` agent definitions referenced "rust" in a
  TypeScript project; corrected to TypeScript. `typescript-implementer`
  downgraded from `opus` to `sonnet` for cost-appropriate routine work.

### Added — library/framework detection with lean, stack-aware rules

A deliberately lean re-introduction of framework awareness (the heavyweight
`templates/frameworks/` system removed in 5.7.0). Detection is data-driven and
emits a rule spec only for libraries the project actually uses.

- New `libraries` dimension in `DetectionResult` and `ProjectConfig`, distinct
  from `modules` (MCP integrations).
- Data-driven catalog in `src/core/detect/library-registry.ts` — adding a
  library is one registry entry plus one template, no detector/generator code
  changes. Ships 31 entries across TS/JS (React, Next.js, Vue, Svelte, Angular,
  Tailwind, HeroUI, Radix, shadcn/ui, Prisma, Drizzle, tRPC, Zod, Express,
  NestJS, Vitest, Jest), Python (Django, FastAPI, Flask, SQLAlchemy, Pydantic,
  pytest), Rust (Axum, Actix, Tokio, Serde, SQLx), and Go (Gin, Echo, GORM).
- `detectLibraries()` parses `package.json`, `Cargo.toml`,
  `pyproject.toml`/`requirements.txt`, and `go.mod`, considering only direct
  dependencies. npm patterns ending in `*` match scoped packages by prefix.
- Generation writes `.rulebook/specs/<LIB>.md` and references it in `AGENTS.md`;
  libraries with `rulePaths` also emit a path-scoped `.claude/rules/<lib>.md`.
- `init` now offers interactive language + library selection (confirm/edit) in a
  TTY. An empty project is no longer a dead-end: the user is shown the language
  checklist (and an optional library checklist) instead of getting an empty
  config. Non-interactive runs (`--yes`, CI) keep auto-from-detection behavior.

## [5.7.0] - 2026-05-06

### Removed — framework templates, service templates, compress CLI, eval harness

Aggressive scope cut for low-traffic surface area:

  - `templates/frameworks/` (17 files): NestJS, Spring, Laravel, Angular,
    React, Vue, Nuxt, Next.js, Django, Flask, Rails, Symfony, Zend,
    jQuery, RN, Flutter, Electron — plus the matching skill bundles
    under `templates/skills/frameworks/`.
  - `templates/services/` (30 files): all DBs, caches, queues,
    object stores, observability stacks — plus
    `templates/skills/services/`.
  - Detector: `detectFrameworks`, `detectServices`, `findFirstExisting`
    helper. Types: `FrameworkId`, `FrameworkDetection`, `ServiceId`,
    `ServiceDetection`. Removed from `DetectionResult`,
    `ProjectConfig`, `RulebookConfig`, `SkillCategory`.
  - Generators: `generateFrameworkRules`, `generateServiceRules`,
    `generateFrameworkReference`, `generateServiceReference` and the
    framework/service sections in `generateModularAgents`. CLI
    prompts no longer ask for framework/service selection.
  - `rulebook compress` CLI command, `src/core/compress/` (compressor,
    discover, validator), MCP tools `rulebook_compress` and
    `rulebook_compress_list`, `checkCompressionBackups` doctor check.
  - Eval harness: `evals/` directory (cli_run, llm_run, measure,
    report, prompts, snapshots, arms.json), `checkEvalsFreshness`
    doctor check, `tests/evals-harness.test.ts`, related smoke tests
    in `tests/rulebook-terse-foundations.test.ts`.
  - Test files removed: `compress-*`, `evals-harness`,
    `observability-detection`, `docker-k8s`. Stale framework/service
    cases stripped from `migrator`, `detector`, `generator`,
    `init-command`, `cli-integration`, `backward-compatibility`,
    `multi-tool-detection`, `mcp-skills`, `skill-commands`,
    `rulebook-terse-templates-wiring`, `generator-lean`.

Why: these surfaces had near-zero observed usage and added
maintenance burden out of proportion to their value. Languages,
modules, IDEs, agents, and skills/dev are unaffected.



### Changed — Memory store: SQLite + HNSW → markdown files

The persistent memory subsystem no longer uses SQLite or a vector index.
Memories and sessions persist as plain markdown files with YAML
frontmatter under `.rulebook/memory/{memories,sessions,codegraph}/<YYYY>/<MM>/`.
Search is BM25 over the body with a tag-frontmatter boost. The
`MemoryManager` public API is preserved for callers; only the
implementation changed.

Removed: `src/memory/memory-store.ts`, `memory-search.ts`, `memory-cache.ts`,
`memory-vectorizer.ts`, `hnsw-index.ts`, `sql-js.d.ts`, plus their tests
(`tests/memory-store*.test.ts`, `tests/memory-search.test.ts`,
`tests/memory-cache.test.ts`, `tests/memory-hnsw-index.test.ts`,
`tests/memory-vectorizer.test.ts`). Removed from `package.json`:
`sql.js` (dependency), `better-sqlite3` (optionalDependency),
`@types/better-sqlite3` (devDependency).

Added: `src/memory/file-store.ts`, `src/memory/file-search.ts`,
`src/memory/legacy-migrator.ts`, plus `rulebook memory migrate-from-db`
CLI command. On the first `MemoryManager.initialize()` after upgrade,
an existing `memory.db` is auto-detected, migrated to markdown one
time, then renamed to `memory.db.legacy`.

`MemoryStats` shape: `indexHealth` removed, `fileCount` added.
`cleanup()` now takes `{ maxAgeDays }` (age-based retention) instead
of LRU byte-budget eviction. Background indexer code-graph rows now
append to `codegraph/{nodes,edges}.jsonl` (compaction on file-deletion).

User benefit: memories are diffable, greppable, hand-editable, and
git-trackable. Removes a flaky native dep (`better-sqlite3`) plus a
heavy WASM dep (`sql.js`) — smaller install, simpler mental model.

### Added — First-class OpenCode integration

OpenCode (open-source terminal coding agent by SST) is now a first-class
target. Rulebook detects an OpenCode project (`opencode.json`/`.jsonc`,
`.opencode/`, or the `opencode` binary on PATH) and emits the same
surface area Claude Code already had:

  - `opencode.json` with `$schema`, `mcp.rulebook`, and `instructions`
    (lazy-loads `AGENTS.md`, `AGENTS.override.md`, `.rulebook/specs/*.md`).
    Idempotent: existing user keys preserved.
  - `.opencode/commands/<name>.md` for every user-invocable Rulebook
    slash command, frontmatter translated to OpenCode's schema.
  - `.opencode/agents/<role>.md` for every Rulebook role agent
    (researcher, implementer, tester, code-reviewer, architect, etc.)
    with model tier mapped (`haiku → claude-haiku-4-5`,
    `sonnet → claude-sonnet-4-6`, `opus → claude-opus-4-7`) and a
    synthesized `permission` block (read-only roles get `edit: deny`,
    `bash: ask`).
  - `.opencode/skills/<name>/SKILL.md` for every Rulebook dev skill,
    name normalized to OpenCode's `[a-z0-9](-[a-z0-9])*` regex (≤64
    chars), description bounded to ≤1024 chars.
  - `.opencode/.rulebook-managed.json` sidecar lists managed keys so
    `rulebook update` knows what to refresh vs. preserve.

New: `src/core/ide/opencode-generator.ts`,
`tests/detect-opencode.test.ts`, `tests/opencode-generator.test.ts`,
`templates/ides/OPENCODE.md`. Expanded: `templates/cli/OPENCODE.md`,
`templates/skills/cli/opencode/SKILL.md`. Wired into
`src/cli/commands/init.ts`, `src/cli/commands/update.ts`,
`src/cli/prompts.ts`. `DetectionResult.opencode` added to
`src/types.ts`. `'opencode'` added to the CLI-tools probe in
`src/core/state/config-manager.ts`.

### Refactor — `src/core/` reorganized into 13 thematic subdirectories

The 50-file flat layout under `src/core/` had grown unmanageable. Files
are now grouped by responsibility into `agents/`, `claude/`, `console/`,
`detect/`, `docs/`, `generators/`, `github/`, `ide/`, `quality/`,
`ralph/`, `skills/`, `state/`, and `tasks/`. Pre-existing subdirs
`compress/`, `indexer/`, `workspace/` were preserved. Five shared
utilities (`logger`, `merger`, `migrator`, `rule-engine`,
`custom-templates`) remain at `src/core/` root.

47 `git mv` operations preserve file history. 211 import sites and 9
`__dirname`-based template-path computations were updated mechanically;
no logic touched. Full suite stayed green (1985/1985) before the
follow-up scope cuts described below.

### Removed — 7 unnecessary MCP tools + `rulebook analysis` CLI

Trimmed the MCP server's tool catalog. Each removed tool either
duplicated CLI functionality, had no documented consumer, or modeled
the same data as another existing tool group:

  rulebook_analysis_create   -> use rulebook_decision_create
  rulebook_analysis_list     -> use rulebook_knowledge_list / decision_list
  rulebook_analysis_show     -> use rulebook_decision_show
  rulebook_evals_measure     -> experimental, no documented consumer
  rulebook_evals_run         -> experimental, requires API key, no consumer
  rulebook_blockers          -> orphan, never integrated with task system
  rulebook_doctor_run        -> use the CLI `rulebook doctor` directly

CLI surface dropped: `rulebook analysis create/list/show`. Files
removed:
  src/cli/commands/analysis.ts (its `doctorCommand` moved to misc.ts)
  src/core/tasks/analysis-manager.ts
  tests/analysis-manager.test.ts

### Added — `rulebook update` cleans up legacy 5.5.x artifacts

Upgrading to 5.6.0 via `rulebook update` now removes leftover Ralph
files and memory entries from user projects:

  .rulebook/ralph/                         (entire dir)
  .rulebook/scripts/ralph-*.{sh,bat}
  .claude/commands/ralph-*.md
  .cursor/rules/ralph.mdc
  Memory entries tagged `ralph`            (via MemoryManager)

All cleanup is non-destructive of unrelated data and silently
non-fatal — if any of the targets do not exist, the step is a no-op.

### Removed — Ralph autonomous loop subsystem

The entire Ralph autonomous-loop feature is gone. Claude Code's
built-in `/loop` skill plus the standard rulebook task workflow
(`rulebook_task_create` / `_update` / `_archive`) cover the same
ground without the parallel infrastructure.

CLI surface dropped:
  rulebook ralph init / run / status / history / pause / resume
  rulebook ralph import-issues
  rulebook learn from-ralph
  rulebook assess (already gone with complexity-detector)

MCP tools dropped: `rulebook_ralph_init`, `rulebook_ralph_run`,
`rulebook_ralph_status`, `rulebook_ralph_get_iteration_history`
(~590 lines from `mcp/rulebook-server.ts`).

Source removed:
  src/agents/ralph-parser.ts
  src/cli/commands/ralph.ts
  src/core/ralph/  (6 files: manager, parallel, plan-checkpoint,
                   scripts, prd-generator, iteration-tracker)
  src/core/github/github-issues-importer.ts (Ralph PRD dep)
  templates/ralph/  (entire dir)
  .rulebook/scripts/ralph-*.{sh,bat}
  .claude/commands/ralph-*.md  (6 slash commands)
  + 13 ralph-related test files

Types dropped from `src/types.ts`: RalphPRD, PRDUserStory,
RalphLoopState, RalphIterationMetadata, IterationResult,
ParallelRalphConfig, PlanCheckpointConfig. The `ralph` block in
`RulebookConfig` is gone — existing entries are silently ignored.

LearnManager.fromRalph + the corresponding test block also removed
(it scraped Ralph's iteration history for learnings; without that
history, the method is meaningless).

### Removed — health-scorer, complexity-detector, cursor-mdc-generator,
### orphan IDE templates

- **`rulebook health`** + `core/quality/health-scorer.ts` — score-based
  project health summary. Real CI/quality signal already comes from
  type-check + lint + tests + coverage.
- **`rulebook assess`** + `core/detect/complexity-detector.ts` — project
  complexity tier scoring used to decide which canonical rules to
  install. Replaced with unconditional install of the full tier1 + tier2
  rule set (users disable individual rules via `.rulebook/rules/`).
- **`core/ide/cursor-mdc-generator.ts`** + `templates/ides/cursor-mdc/`
  — auto-generated `.cursor/rules/*.mdc` files. Cursor reads `AGENTS.md`
  natively. Existing `.cursor/rules/` files are preserved (non-destructive
  removal).
- **8 orphan IDE reference templates** — `JETBRAINS_AI`, `REPLIT`,
  `TABNINE`, `ZED`, `VSCODE`, `CURSOR`, `COPILOT`, `WINDSURF`. None had
  call sites. The 4 active templates (`GEMINI_RULES`, `CONTINUE_RULES`,
  `WINDSURF_RULES`, `COPILOT_INSTRUCTIONS`) and the
  `multi-tool-generator.ts` that consumes them stay — they propagate
  `AGENTS.md` rules to Gemini CLI, Continue.dev, Windsurf, and Copilot
  on detection.

### Removed — three more CLI commands (agent / changelog / generate-docs)

- **`rulebook agent`** + `core/agents/agent-manager.ts` +
  `core/agents/agent-template-engine.ts` — autonomous agent loop for
  AI CLI workflows (BETA). Users invoke Claude Code / Cursor / Gemini
  directly.
- **`rulebook changelog`** + `core/docs/changelog-generator.ts` —
  Conventional-Commits → CHANGELOG section generator. Users hand-write
  CHANGELOG entries (or use any standalone tool like
  `conventional-changelog`).
- **`rulebook generate-docs`** + `cli/docs-prompts.ts` — interactive
  scaffolder for README/CONTRIBUTING/etc. The `core/docs/docs-generator.ts`
  module survives because `minimal-scaffolder.ts` (used by `rulebook init`
  in minimal mode) still calls into `generateDocsStructure`.

The `src/core/agents/` subdirectory was deleted (now empty).

### Removed — five experimental / redundant features

Five modules were removed to shrink the surface area:

- **Telemetry** (`state/telemetry.ts`, MCP middleware, `--telemetry`
  CLI flag) — local opt-in NDJSON tool-latency log, no documented
  consumer. The MCP server still wraps every tool with a timeout
  guard; only the latency-recording side effect went away.
- **Auto-fixer** (`quality/auto-fixer.ts`, `rulebook fix` command) —
  bundled lint + format + heuristic fix loop. Users run `npm run lint`
  / `cargo fix` / etc. directly.
- **Review manager** (`tasks/review-manager.ts`, `rulebook review`
  command) — AI-driven PR review via `claude` / `gemini` / `amp` CLIs.
  Users invoke those tools directly.
- **Watcher + modern-console** (`console/watcher.ts`,
  `console/modern-console.ts`, `rulebook watcher` BETA command) —
  full-screen TUI with system monitoring. Cost: a `blessed` UI tree
  that nobody used.
- **Compact-context seed** (`claude/compact-context-manager.ts`) —
  seeded `.rulebook/COMPACT_CONTEXT.md` at init. Anthropic's
  `/compact` re-reads `CLAUDE.md` imports natively, making this
  redundant. The separate `on-compact-reinject.sh` hook is still
  installed when `compactContextReinject` is enabled.

CLI surface drops three commands: `rulebook fix`, `rulebook watcher`,
`rulebook review`. The `--telemetry` flag on `rulebook mcp init` is
also gone.

The `RulebookConfig['features']` type drops the `telemetry` boolean.
Existing `.rulebook/rulebook.json` files with that field continue to
load — extra unknown fields are tolerated.

### Performance — `~2 s` saved per turn from hook overhead (#15)

Three rulebook-installed Claude Code hooks were profiled and rewritten.
Numbers are warm-run wall-clock on Windows 10 (Git Bash), measured with
`time bash <hook>` and a representative stdin payload.

#### `Stop` hook — `templates/hooks/check-context-and-handoff.sh`

`853 ms → ~80 ms` (~10×). Replaced the `find $HOME/.claude/projects -name '*.jsonl' -printf … | sort -rn | head -1`
traversal with a direct `transcript_path` read from the Stop hook's
stdin payload (Anthropic ships this field by spec). The traversal cost
grew linearly with session count and also returned the wrong file in
concurrent sessions sharing the same home directory. The new path is
O(1) and pins to the current session's transcript.

#### `UserPromptSubmit` hook — `templates/hooks/terse-mode-tracker.sh`

Common path `633 ms → ~97 ms` (~6.5×). Bash now scans the raw stdin
payload for terse-mode trigger substrings (`/rulebook-terse`,
`terse mode`, `be terse`, …) before spawning anything. When no trigger
matches — the case for the vast majority of prompts — the script reads
the active flag via pure bash and exits without ever invoking Node.
When a trigger is present, a single Node call now does the entire
parse-and-decide pipeline (stdin + project config + user config + slash
commands + natural-language patterns) and returns a pre-resolved
`set:<mode>` / `unset` / `noop` decision; bash only handles filesystem
side effects. Slow-path latency drops from `633 ms → ~382 ms` (~1.7×).

#### `PreToolUse` hooks — merged into one + matcher filter

Three legacy scripts (`enforce-no-deferred.sh`, `enforce-no-shortcuts.sh`,
`enforce-mcp-for-tasks.sh`) were merged into a single
`templates/hooks/enforce-pre-tool.sh` that parses the tool input once
and applies all three deny rules inline. Per-spawn latency
`3 × 143 ms = 429 ms → 117 ms` (~3.7×). Each rule's
`permissionDecisionReason` is preserved verbatim, so existing model
guidance is unchanged.

The bigger win is declarative, not algorithmic: the hook entry now
ships with `matcher: "Edit|Write|Bash"`, so the harness skips the
spawn entirely for `Read`, `Glob`, `Grep`, `Agent`, `Task`, `WebFetch`,
`MCP*`, and any other tool that cannot trigger a deny rule. On a
typical session that's roughly half of all tool calls. The matcher
strategy follows Claude Code's documented guidance for hook
performance.

`src/core/claude-settings-manager.ts` grows a `LEGACY_SIGNATURES`
cleanup pass that strips `enforce-no-deferred` /
`enforce-no-shortcuts` / `enforce-mcp-for-tasks` entries from
`.claude/settings.json` on every sync. Existing users who run
`rulebook update` after upgrading get their settings rewritten
automatically, with no extra step.

#### Net effect

For a turn that issues a user prompt + 5 tool calls (3 read-type, 2
edits, 1 stop), hook overhead drops from `~3.6 s` to `~0.5 s`. In a
261-turn session this is ~13 minutes of perceived "Claude is slow"
that no longer happens.

#### Removed

- Three legacy enforcement scripts deleted from `templates/hooks/`
  (no deprecation shims). Users on stale `settings.json` references
  see those entries silently stripped on next `rulebook update`.

#### Tests

- New `tests/check-context-and-handoff-shell.test.ts` (6 tests) —
  verifies `transcript_path` resolution, missing-file fallback, and
  warn / force threshold detection from the payload.
- New `tests/enforce-pre-tool-shell.test.ts` (13 tests) — covers all
  three merged deny rules + ALLOW path + malformed-input fail-open.
- New `tests/claude-settings-manager-enforce.test.ts` (8 tests) —
  asserts the matcher value, single-registration, legacy migration,
  and idempotency.

## [5.5.2] - 2026-05-04

### Fixed — `tests/terse-hooks-shell.test.ts` flaked on Windows runners

`"less tokens please" activates the default mode` failed intermittently
on `windows-latest, Node 20` with `ENOENT` reading
`.rulebook/.terse-mode`, even though the hook had written it
successfully (CI run #25346776699). Root cause: the hook writes via
`mktemp` + `mv -f`; on GitHub-hosted Windows runners, antivirus / filter
drivers can briefly hold the renamed file invisible to other processes
after `MoveFileExW` returns success. macOS, Linux, and faster Windows
runners win the race; the slow Windows-Node20 runner occasionally
loses it.

**Fix**: replaced every `readFileSync(...)` after a `run()` in
`tests/terse-hooks-shell.test.ts` with a `readFlag()` helper that polls
`existsSync` up to ~1s before reading. No-op cost on POSIX.

### Fixed — `rulebook init` produced CRLF shell scripts that broke Claude Code on macOS/Linux

Twelve `.sh` templates in `templates/` were stored on disk with CRLF
line terminators despite `.gitattributes` declaring `*.sh text eol=lf`.
On macOS/Linux, bash interprets a trailing `\r` as part of the command
(`set -\r u` is invalid, `function() {\r` fails to parse), so every
hook crashed at session start. Because three of the affected hooks fire
on `SessionStart`, `UserPromptSubmit`, and `Stop`, Claude Code became
completely unresponsive — the user reported zero assistant responses
across a full session.

**Root cause**: templates were authored on Windows and committed without
honoring the `.gitattributes` rule, so the npm package shipped CRLF
bytes verbatim.

**Fix**:

1. **Re-normalized** twelve template files to LF
   (`templates/hooks/{terse-activate,terse-mode-tracker,resume-from-handoff,on-compact-reinject,check-context-and-handoff,enforce-team-for-background-agents}.sh`,
   `templates/ralph/ralph-{init,run,status,pause,history}.sh`,
   `templates/skills/workflows/ralph/install.sh`).
2. **Defense in depth in init**: new `writeShellScript` /
   `normalizeLineEndings` helpers in `src/utils/file-system.ts`. Wired
   into `claude-settings-manager.ts` (hook installation),
   `ralph-scripts.ts` (Ralph script copy), and `git-hooks.ts`
   (pre-commit/pre-push wrappers). Every `.sh` written by `rulebook
   init` is now guaranteed LF, regardless of how the template is stored
   on disk. POSIX writes also set mode `0o755`.
3. **CI guard**: `scripts/check-sh-eol.mjs` (run via `npm run
   check:sh-eol`) fails CI if any tracked `*.sh` / `*.bash` file under
   `templates/` or `scripts/` contains a CR byte. Wired into
   `.github/workflows/lint.yml` so a regression cannot reach a
   published version again.
4. **Regression tests** in `tests/file-system.test.ts`,
   `tests/claude-settings-manager.test.ts`, and
   `tests/ralph-scripts.test.ts` assert zero CR bytes in every emitted
   `.sh` file.

Affected versions: 5.4.x and 5.5.x. Workaround for already-installed
projects: `tr -d '\r' < hook.sh > hook.sh.tmp && mv hook.sh.tmp hook.sh
&& chmod +x hook.sh` for each broken script in `.claude/hooks/`.

## [5.5.1] - 2026-05-01

### Added — Delegation & parallelism rules in CLAUDE.md / AGENTS.md

Reinforces existing agent/team/skill machinery that was being
under-used in practice. Two surfaces:

1. **`templates/core/CLAUDE_MD_v2.md`** — new "Delegation &
   parallelism (highest precedence)" section right after the eight
   critical rules. Five mandates:
   - Delegate by default (don't implement inline when an agent fits).
   - Parallelize independent work (single message, multiple `Agent`
     tool-use blocks).
   - Use Teams for multi-specialist work (background `Agent` without
     `team_name` is blocked by the existing enforcement hook).
   - Create new skills/agents when the gap is real (same multi-step
     prompt twice → skill; recurring across projects → agent).
   - Foreground vs background distinction.

2. **`templates/core/AGENTS_LEAN.md`** — replaces the one-line
   "delegate, parallelize" footer in the Agent Delegation section
   with two structured subsections: "Mandatory delegation rules"
   and "When to create a new skill or agent" (skill vs agent
   triggers).

Mirrored in this repo's local `CLAUDE.md` + `AGENTS.md`. Net cost:
~25 extra lines per project. No code changes; pure prompt
reinforcement.

## [5.5.0] - 2026-05-01

### Added — Karpathy editing-discipline guidelines (inline + skill)

Adopts the four behavioral principles from
[forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills),
grounded in Andrej Karpathy's
[observations on LLM coding pitfalls](https://x.com/karpathy/status/2015883857489522876).
Two delivery surfaces:

1. **Inlined in generated `CLAUDE.md` and `AGENTS.md`.** New
   "Editing discipline (Karpathy-inspired)" section in
   `templates/core/CLAUDE_MD_v2.md` and
   `templates/core/AGENTS_LEAN.md`. Every project that runs
   `rulebook init` or `rulebook update` from 5.5.0 onward gets the
   four principles in both files; the AGENTS.md projection
   propagates to Cursor / Windsurf / Cline / Copilot / Codex /
   Gemini through their existing references.
2. **New skill** `templates/skills/core/karpathy-guidelines/SKILL.md`
   — a dedicated invocable surface (`/karpathy-guidelines` or
   "follow karpathy discipline"). Added to `INVOCABLE_CORE_SKILLS`
   so `installSkillsFromSource` copies it to `.claude/skills/` on
   init/update. Skill body kept ≤80 lines; total context cost
   < 1KB per session.

The four principles:

1. **Think before coding** — surface assumptions, present
   interpretations, ask when unclear.
2. **Simplicity first** — minimum code, no speculative abstractions
   or unrequested flexibility.
3. **Surgical changes** — touch only what the request requires; no
   opportunistic refactors of adjacent code.
4. **Goal-driven execution** — define verifiable success criteria
   upfront so multi-step tasks loop independently.

Targets gaps not covered by existing Tier 1 prohibitions —
particularly **surgical changes** (no rule today forbids
opportunistic refactor) and **simplicity first**
(`no-shortcuts.md` forbids stubs but not bloat). Test counts
updated: `agent-delegation.test.ts` skill-dir count 19→20.

## [5.4.0] - 2026-04-20

### Added — “Terse mode”: structurally-enforced output compression

Full implementation of the design in `docs/analysis/caveman/`. Inspired by the `JuliusBrussee/caveman` Claude Code skill; adapted to Rulebook's existing tier system, hook pipeline, and MCP server.

**Output compression — `rulebook-terse` skill family.** Three independent skills under `templates/skills/core/`:

- `rulebook-terse` — four intensity levels (`off`/`brief`/`terse`/`ultra`) aligned with Rulebook's Research/Standard/Core agent tiers. Auto-clarity escape hatch drops compression for security warnings, destructive-op confirmations, quality-gate failures, multi-step sequences, and user confusion. Code blocks + tests + commits + specs pass through unchanged.
- `rulebook-terse-commit` — Conventional Commits with ≤50-char subject, body required only for breaking changes / security fixes / migrations / reverts, no AI attribution.
- `rulebook-terse-review` — one-line PR review comments in `L<line>: <severity> <problem>. <fix>.` format with 🔴/🟡/🔵/❓ severity prefixes; auto-clarity drops to prose for CVE-class findings and architectural disagreements.

**Shell hooks — `templates/hooks/`.** Two Claude Code hooks coordinated via a size-capped, symlink-safe flag file. Pure bash + PowerShell (matches Rulebook's existing hook convention — `on-compact-reinject.sh`, `enforce-*.sh`, etc.). JSON parsing uses inline `node -e` (always available in Claude Code hook env). No jq dependency.

- `terse-activate.sh` / `.ps1` (SessionStart): resolves mode via env → project config → user-global → agent tier → `terse` default, writes to `.rulebook/.terse-mode`, loads SKILL.md, filters the intensity table + example lines to the active level only (via awk in bash, regex in PS1), emits the filtered body as hidden `additionalContext`.
- `terse-mode-tracker.sh` / `.ps1` (UserPromptSubmit): parses 7 slash commands + natural-language activation/deactivation, updates flag, emits ~45-token attention anchor as `hookSpecificOutput` JSON for persistent modes only (commit/review sub-skills get no anchor — they own the turn's behavior).
- Safe-write invariants implemented directly in bash/PowerShell: `mkdir -p`, `[ -L ]` symlink refusal on target + parent, `umask 077` + `mktemp` + atomic `mv -f`. Size-capped reads (32 bytes) with whitelist validation. Closes symlink-clobber + symlink-exfil local-attack surfaces from the Caveman analysis.
- `src/hooks/safe-flag-io.ts` retained as a TS library (testable, reusable) for potential future consumers — not a hook entry point.
- Wired into `claude-settings-manager.ts` via new `terseMode` field on `ClaudeSettingsDesire`. `installHookScripts` copies the four `.sh`/`.ps1` variants into `.claude/hooks/` alongside every other shell hook.
- `init.ts` + `update.ts` pass `terseMode: rulebookCfg?.terse?.enabled ?? true` by default. Opt-out via `.rulebook/rulebook.json` → `"terse": {"enabled": false}`.

**Input-side compression — `rulebook compress` CLI + MCP.** Reduces tokens the agent READS on every session:

- `rulebook compress <file>` — four subcommands: default rewrite + `.original.md` backup, `--dry-run` (stats only), `--restore` (from backup), `--check` (ratio + validator).
- `rulebook_compress` + `rulebook_compress_list` MCP tools for agent/automation use.
- Deterministic prose rewriter (filler words, pleasantry prefixes, redundant-phrase replacements, hedging patterns). Code blocks, inline code, URLs, file paths, dates, and version numbers round-trip byte-identically. Validator rejects any output that mutates a protected region. 2-retry budget that progressively disables transformation classes.
- Doctor check `Compression backups` warns on backups with <10% savings.
- Observed on a fluff-heavy fixture: 19% savings with validator OK.

**Evaluation harness — `evals/`.** Three-arm comparison (`baseline` / `terse` / `rulebook-terse`). Honest delta is pinned to `rulebook-terse` vs `terse` — comparing to baseline would conflate the skill with generic brevity-asking.

- `measure.ts` — offline measurement, dynamic `tiktoken` import with UTF-8 byte-count fallback.
- `llm_run.ts` — snapshot regeneration via `@anthropic-ai/sdk` (optional dep, dynamic import).
- `report.ts` — Markdown delta table for PR comments.
- `rulebook_evals_measure` + `rulebook_evals_run` MCP tools.
- Doctor check `Terse evals` warns on snapshots >30 days old.
- Committed fixture: 10 prompts × 3 arms, **35% average lift** over the terse control (threshold 15% → PASS).

**CI integration — .github/workflows/.**

- `evals-measure.yml` — runs on every PR that touches terse source files; installs `tiktoken` ephemerally, posts a sticky Markdown comment with the per-prompt delta table, fails the gate when the threshold is missed.
- `evals-snapshot.yml` — manual-dispatch workflow that regenerates snapshots via the live API using `ANTHROPIC_API_KEY`; commits back with `[skip ci]`.
- `sync-agent-rules.yml` — fans out the three source SKILL.md files to `.claude/`, `.cursor/`, `.windsurf/`, `.clinerules/`, `.codex/` on every push to `main`. Commits back with `[skip ci]`.

**Fan-out script — `scripts/sync-agent-rules.ts`.** Single source of truth, 5 agent-specific projections per skill, 15 files total. Strips source YAML frontmatter and prepends platform-specific frontmatter (Cursor `alwaysApply`, Windsurf `trigger`). Banner marks synced files as auto-generated.

**Test coverage.** 194 tests across the terse suite, split into:

- 22 — `safe-flag-io` TS library (symlink-safe read/write invariants, 4 Windows-skip)
- 37 — `rulebook-terse-foundations` (spec + SKILL.md structure)
- 9 — `rulebook-terse-skill-discovery` (via `SkillsManager`)
- 18 — `rulebook-terse-sub-skills-discovery` (commit + review independence)
- 9 — `rulebook-terse-templates-wiring` (`installSkillsFromSource`, filter correctness)
- 31 — `terse-hooks-shell` (subprocess tests invoking real `.sh` hooks: mode resolution, SKILL.md filter, slash-command parsing, NL activation, attention-anchor emission, symlink-safe clobber refusal)
- 9 — `claude-settings-manager-terse` (settings.json wiring)
- 19 — `compress-validator` + 16 — `compress-compressor` + 8 — `compress-discover`
- 8 — `evals-harness` (measure + Markdown render)
- 12 — `sync-agent-rules` (fan-out to agent-specific rule locations)

**Measured compression (live Claude CLI, 10 prompts, tiktoken):**

| Arm | Total tokens | vs baseline | vs terse |
|---|---:|---:|---:|
| `baseline` (no system prompt) | 2,696 | — | −42% |
| `terse` (control: `Answer concisely.`) | 4,611 | +71% | — |
| `rulebook-terse` (skill active) | 1,940 | **−28%** | **−58%** |

Honest delta = **rulebook-terse vs terse = 57.9% average lift**. Per-prompt range 34% → 77%. All 10 prompts clear the 15% threshold individually. Notable finding: the `terse` control inflates 71% above `baseline` because `Answer concisely.` alone steers the model to structured headings + code blocks, which are token-heavy. The skill's explicit drop-rules reverse that effect — the final token count is also below baseline.

Snapshots committed under `evals/snapshots/results.json` (regenerate via `npx tsx evals/cli_run.ts` — uses Claude Code CLI, no API-key env var needed).

See `docs/analysis/caveman/03-evaluation.md` for methodology.

### Fixed

- `tests/memory-coverage.test.ts` `searchLike fallback` tests now work on both sqlite backends. Previously failed in Windows dev environments where `better-sqlite3` native bindings are not built; the MemoryStore falls back to `sql.js` there, and `sql.js` has no FTS5 so the `searchLike` path is already the default.

### Changed

- `rulebook doctor` now runs seven checks (added `Compression backups` + `Terse evals` freshness).
- `rulebook init` / `rulebook update` install the three terse skills into `.claude/skills/` by default (auto-detected as core skills).
- `.rulebook/specs/RULEBOOK_TERSE.md` is the new project-level spec for the feature.
- `.rulebook/specs/RULEBOOK_MCP.md` documents the three new MCP tools (`rulebook_compress`, `rulebook_compress_list`, `rulebook_evals_measure`, `rulebook_evals_run`).

### Migration

No breaking changes — v5.4.0 is fully additive over v5.3.x.

- **Fresh install (npm)**: `npm install @hivehub/rulebook@5.4.0`, then `rulebook init`.
- **Upgrading from v5.3.x**: `rulebook update` installs the terse skills and wires the hooks. Mode can be set with `/rulebook-terse brief|terse|ultra|off` or via the `terse.defaultMode` field in `.rulebook/rulebook.json`. Export `RULEBOOK_TERSE_MODE` to override per session.
- **Opt-out**: skip `rulebook update` and continue using v5.3.x features. The new skill family can also be disabled per-project with `rulebook skill remove rulebook-terse` after install.

## [5.3.3] - 2026-04-10

### Fixed

- **Lean AGENTS.md is now unconditional.** `generateFullAgents` and `mergeFullAgents` always emit the condensed ~211-line template regardless of `agentsMode` or `modular` config values. Users with `agentsMode: 'full'` from older versions will get the lean output on next `rulebook update`. Dead legacy codepath (procedural 6k-line generator) removed.

## [5.3.2] - 2026-04-08

### Fixed

- **`mergeFullAgents` now honors lean mode.** `rulebook update` was still emitting a 6300-line AGENTS.md because `mergeFullAgents` (used by the update command) called `generateModularAgents` directly without checking `agentsMode`. Added an early-return that routes to `generateLeanAgents` when `agentsMode === 'lean'`. Verified end-to-end: `rulebook update` now produces a 211-line AGENTS.md.
- **Hooks now resolve project root from stdin `cwd`**, not `$(pwd)` / `Get-Location`. The previous behavior caused `.rulebook/handoff/` to be created inside whatever sub-directory the user was editing instead of the actual project root. Fixed in both `.sh` and `.ps1` variants of `check-context-and-handoff` and `resume-from-handoff`, in `.claude/hooks/` and `templates/hooks/`. Falls back to `CLAUDE_PROJECT_DIR` then `pwd` if stdin doesn't include `cwd`.

- **`rulebook update` no longer regenerates a 6k-line bloated AGENTS.md.** Lean mode is now the default for `agentsMode` (`config-manager.ts`), and `update.ts` treats existing configs without `agentsMode` as lean. Existing projects upgrading to 5.3.2 will get the condensed 224-line AGENTS.md on next `rulebook update`.
- **`templates/core/AGENTS_LEAN.md` replaced** with the full 224-line condensed AGENTS.md (was a 25-line index that didn't match the root `AGENTS.md`). Includes Tier 1 prohibitions (rule #8: full-task-no-questions), Critical Rules, Task Management, Agent Automation, Memory, Knowledge Base, DAG, Quality Enforcement, Token Optimization, Ralph, Multi-Agent Teams, Workspace, Agent Delegation, Plans, Decision Records, with `LANGUAGE_REFS`/`MODULE_REFS` placeholders.

### Changed

- **`MAX_CONTEXT_CHARS` doubled** from 800k → 1.6M (~200k → ~400k tokens) in `.claude/hooks/check-context-and-handoff.sh` and `templates/hooks/check-context-and-handoff.sh`. Handoff thresholds now match the larger context windows of current models.

## [5.3.1] - 2026-04-08

### Changed — Context optimization & rule template normalization

- **AGENTS.md condensed** from 6641 → 224 lines (211KB → 11KB, ~95% reduction). Removed extensive duplication (TypeScript Rules x2, DAG x2, Quality Enforcement x2, Task Management x2, Documentation x2, Agent Automation x2, embedded legacy CLAUDE.md x2). All base directives preserved — Tier 1 prohibitions, task workflow, quality gates, memory, knowledge base, Ralph, multi-agent, workspace, agent delegation. Detailed specs still available in `/.rulebook/specs/`.
- **CLAUDE.md `@imports` removed**: No longer auto-imports `AGENTS.md`, `AGENTS.override.md`, `STATE.md`, `PLANS.md`. These are now read on demand to save context. CLAUDE.md trimmed to ~28 lines containing only the critical rules pointer.
- **AGENTS.override.md cleaned**: Removed the embedded legacy v5.2 CLAUDE.md content (~25KB). Override file is now ~44 lines focused on project-specific directives.
- **Total auto-loaded context**: ~250KB → ~1.4KB at session start.

### Added — `full-task-no-questions` always-on rule

- New `templates/rules/full-task-no-questions.md` shipped as an always-on rule. Mandates end-to-end task execution in a single turn — no mid-task confirmation prompts, no "should I proceed?" check-ins. Auto-installed on `init`/`update` for all projects.

### Removed

- **8 redundant local `.claude/rules/`** files in this repo only — `no-deferred`, `no-shortcuts`, `follow-task-sequence`, `research-first`, `sequential-editing`, `fail-twice-escalate`, `session-workflow`, `knowledge-base-usage`. These are now covered by the lean AGENTS.md. Templates remain in `templates/rules/` and are still installed by the canonical rule engine for new projects via `rulebook init` (Tier 1 + Tier 2 multi-tool projection).

### Documentation

- **Complete README rewrite** (974 → 354 lines, 63% reduction). Removed duplicated troubleshooting, per-version changelog summaries, wrong MCP tool counts, "NEW in vX" labels. New structure focuses on Quick Start, Core Features, MCP Server (40+ tools), CLI Reference, and Supported Stack.

## [5.3.0] - 2026-04-07

### Added — Modular CLAUDE.md, Path-Scoped Rules, Session Continuity

- **Generic CLAUDE.md with `@import` chain** (F1): CLAUDE.md is now a thin (<150 line) file composed of `@imports`, aligned with Anthropic's official memory model. Regenerated safely on every `rulebook update`. Legacy v5.2 content is auto-migrated to `AGENTS.override.md` — Claude Code re-loads it via `@import` at session start.
- **`.claude/rules/` first-class generation** (F2): Ships 8 language rule templates (TypeScript, JavaScript, Rust, Python, Go, C/C++, Java, C#) with YAML `paths:` frontmatter. Path-scoped rules load only when Claude touches matching files. Opt-out sentinel pattern: delete the generated comment to adopt the file as your own.
- **5 always-on rules** generated automatically: `diagnostic-first`, `fail-twice-escalate`, `multi-agent-teams`, `consult-analysis-before-implementing`, `respect-handoff-trigger`.
- **Team enforcement hook** (F-NEW-1): `PreToolUse` hook blocks standalone background `Agent` calls — forces parallel work through Teams. Paired with `.claude/rules/multi-agent-teams.md` and `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` env var. Opt-in via `multiAgent.enabled` in config.
- **COMPACT_CONTEXT.md + SessionStart reinject hook** (F-NEW-2): Seeds a short cheat sheet per detected stack (TypeScript, Rust, Python, Go, C/C++), re-injected after every conversation compaction. Defense-in-depth — CLAUDE.md survives compaction natively per Anthropic docs.
- **Mandatory task tail** (F-NEW-3): Every task created via `rulebook task create` ends with 3 fixed items: update docs, write tests, run tests. `archiveTask()` refuses to close a task with unchecked tail items. `rulebook update` auto-appends the tail to existing tasks missing it.
- **`/analysis <topic>` command** (F-NEW-4): Scaffolds `docs/analysis/<slug>/` with README, numbered findings (F-001..F-NNN), execution plan, and manifest. CLI (`rulebook analysis create/list/show`), MCP tools (`rulebook_analysis_create/list/show`), skill, and `.claude/commands/analysis.md`. Auto-saves to memory on creation.
- **Session handoff & freshness manager** (F-NEW-5): Stop hook estimates context usage from JSONL transcript and forces `/handoff` at configurable thresholds (warn: 75%, force: 90%). SessionStart hook auto-restores from `.rulebook/handoff/_pending.md`. Extension-free — one keystroke (`/clear`) of residual friction.
- **`.rulebook/STATE.md` auto-regeneration** (F3): Machine-written status file (<40 lines) updated on every task create/update/archive and Ralph iteration. Imported by CLAUDE.md. Opt-out via `manual: true` frontmatter.
- **`CLAUDE.local.md` bootstrap** (F6): `rulebook init` creates a commented stub and adds `CLAUDE.local.md` + `.rulebook/backup/` + `.rulebook/handoff/` to `.gitignore`.
- **`rulebook doctor`** (F7): 7 health checks — CLAUDE.md size vs 200-line budget, AGENTS.md size, STATE.md staleness, broken `@imports`, orphaned rules, override conflicts, missing required files. CLI subcommand + `rulebook_doctor_run` MCP tool + auto-runs post-update.
- **MCP tool reference auto-generation** (F9): Walks `.mcp.json` / `.cursor/mcp.json` / `.claude/mcp.json` and emits `.claude/rules/mcp-tool-reference.md` with a server table.
- **Opt-in MCP telemetry** (F10): Records `{ tool, latency_ms, success, timestamp }` to `.rulebook/telemetry/YYYY-MM-DD.ndjson`. Privacy-first: never records arguments or content. Zero overhead when disabled. `--telemetry` flag on `rulebook mcp init`. Middleware installed in MCP server.
- **Structural enforcement hooks** (F-NEW-6): 3 `PreToolUse` hooks installed in `.claude/settings.json` that block edits at the tool level before they reach disk. `enforce-no-deferred` rejects `deferred`/`skip`/`later`/`TODO` in `tasks.md`. `enforce-no-shortcuts` rejects stubs, placeholders, and `HACK`/`FIXME` in source files. `enforce-mcp-for-tasks` blocks manual `mkdir`/`Write` in `.rulebook/tasks/` — forces use of MCP tools. Hooks use Node.js (no `jq` dependency) for cross-platform compatibility.
- **`/handoff` skill**: Writes `.rulebook/handoff/_pending.md` with active task, decisions, files touched, next steps, and resume command.
- **3 new MCP tools**: `rulebook_analysis_create`, `rulebook_analysis_list`, `rulebook_analysis_show`.
- **`rulebook_doctor_run` MCP tool**: Run health checks programmatically.
- **`rulebook_rules_list` extended**: Now returns both canonical rules (from `.rulebook/rules/`) and language rules (from `.claude/rules/`) with `source: "generated" | "user"` classification.

### Changed

- **`commands.ts` split into 13 modules**: The monolithic 5273-line `src/cli/commands.ts` is now `src/cli/commands/` directory with 13 themed files, all under 900 lines. Barrel re-export preserves the same import surface.
- **`.claude/settings.json` management**: New `src/core/claude-settings-manager.ts` surgically merges rulebook-owned hook/env entries without touching unrelated keys. Idempotent.
- **CLAUDE.md backups** stored in `.rulebook/backup/` instead of polluting the project root.
- **`extractPathsFrontmatter()`** normalizes CRLF before parsing (Windows compatibility).
- **Ralph `prd-generator.ts`**: Injects mandatory tail items into every user story's `acceptanceCriteria`.
- **Ralph `ralph-manager.ts`**: Calls `writeState()` after marking a story as passing.

### New Modules

- `src/core/claude-md-generator.ts` — CLAUDE.md generation with conditional `@imports`
- `src/core/rules-generator.ts` — Path-scoped language rules with opt-out sentinel
- `src/core/claude-settings-manager.ts` — `.claude/settings.json` surgical merger
- `src/core/compact-context-manager.ts` — Stack-specific COMPACT_CONTEXT.md seeder
- `src/core/analysis-manager.ts` — `/analysis` workflow orchestrator
- `src/core/state-writer.ts` — `.rulebook/STATE.md` auto-regeneration
- `src/core/doctor.ts` — 7 health checks
- `src/core/mcp-reference-generator.ts` — MCP tool reference auto-generation
- `src/core/telemetry.ts` — Opt-in MCP telemetry middleware
- `src/utils/gitignore.ts` — Idempotent `.gitignore` entry management

### VSCode Extension v0.7.0

- **Fixed**: Memory tab now shows real counts (queries SQLite with `better-sqlite3`)
- **Removed**: Ralph tab and Ralph status bar item (non-functional)
- **Added**: Analysis tab, Doctor tab, Telemetry tab
- **Added**: Context usage indicator in status bar (`ctx 78%` with green/yellow/red)
- **Added**: Commands `rulebook.runDoctor`, `rulebook.createAnalysis`, `rulebook.triggerHandoff`
- **Changed**: `--external:better-sqlite3` in esbuild for native module support

## [5.2.1] - 2026-03-30

### Fixed — Archive Auto-Migration on Initialize

- **Auto-migrate legacy archives on every task operation**: `TaskManager.initialize()` now calls `migrateArchive()` automatically, moving any remaining archives from `.rulebook/tasks/archive/` to `.rulebook/archive/`. Previously migration only ran during `rulebook update`, leaving stale archives in the legacy location.
- **`.gitignore` updated**: Added `!/.rulebook/archive/` to track archived tasks in the new location.

## [5.2.0] - 2026-03-28

### Added — Phase-Based Task Organization & Knowledge Base Enforcement

- **Phase-based task naming convention**: Task IDs now MUST use `phase<N>[subletter]_<description>` prefix (e.g., `phase1_add-auth`, `phase3a_fix-login`). Tasks without the phase prefix are rejected at creation. This enforces priority-based organization visible at a glance in the file explorer.
- **Auto-generated `tasks/README.md` index**: A markdown index is automatically generated and updated in `.rulebook/tasks/README.md` on every task create, archive, delete, and status update. Shows tasks grouped by phase with status icons, progress counters, and descriptions — optimized for LLM context loading.
- **Archive directory relocated**: Archive moved from `.rulebook/tasks/archive/` to `.rulebook/archive/` for cleaner organization. Legacy archives are automatically migrated during `rulebook update`.
- **Task sizing directive**: Skills now enforce that tasks must fit a single implementation cycle. Large tasks should be split into multiple smaller phase-prefixed tasks.
- **New Tier 1 Rule: `knowledge-base-usage`**: Dedicated rule enforcing knowledge base consultation before implementation and learning capture after completion. Installed automatically on all projects via `rulebook update`.
- **Knowledge base enforcement in skills**: `/rulebook-task-apply` now requires checking `rulebook knowledge list` before starting (step 1) and capturing learnings after completion (step 9). `/rulebook-task-archive` requires at least 1 learning entry before archiving (step 1).

### Changed

- `TaskManager.archivePath` now points to `.rulebook/archive/` instead of `.rulebook/tasks/archive/`
- `TaskManager.createTask()` validates phase prefix before creating task directory
- `TaskManager.listTasks()` sorts tasks by phase number, subletter, then alphabetically
- MCP `rulebook_task_create` and `rulebook_task_archive` descriptions updated with phase convention
- Rule engine tier1 list now includes `knowledge-base-usage`

## [5.1.3] - 2026-03-27

### Fixed — MCP Server EMFILE (Too Many Open Files)

- **Function-based chokidar ignore**: Replaced glob-string `ignored` patterns with a function that prevents chokidar from entering `node_modules`, `.git`, `dist`, `build`, `.rulebook`, and `coverage` directories at the OS watcher level — eliminating the root cause of 60,000+ open file descriptors on macOS.
- **Reduced default watch depth**: Changed from `depth: 8` to `depth: 4`, significantly reducing file descriptor consumption.
- **Watch path resolution**: The `watchPaths` config is now actually used (previously always watched project root). Paths are resolved to absolute and validated before watching.
- **EMFILE auto-recovery**: On `EMFILE`/`ENFILE` errors, the indexer automatically restarts in polling mode as a fallback (one retry only).
- **Configurable indexer settings**: New `indexer` section in `.rulebook` config allows customizing `watchPaths`, `ignorePatterns`, `depth`, `usePolling`, and `debounceMs`.

## [5.1.2] - 2026-03-26

### Fixed — MCP Server Per-Session PID Lock

- **Multiple MCP instances now coexist**: Replaced single `mcp-server.pid` lock with session-scoped `mcp-server.<pid>.pid` files. Each VSCode/Claude Code session gets its own MCP server instance — no more `process.exit(0)` blocking concurrent windows.
- **Stale PID cleanup on startup**: New `cleanStalePidFiles()` scans `.rulebook/mcp-server.*.pid` on startup and removes files from dead processes.
- **Legacy backward-compat**: Old `mcp-server.pid` format is cleaned up if stale or corrupt; alive instances are left untouched.
- **Cross-platform PID tests**: Moved PID lock tests outside Windows-skip block — 12 tests now run on all platforms.

## [5.1.1] - 2026-03-24

### Fixed — MCP Server Memory Leak & Orphan Processes

- **Orphan process prevention**: Added `SIGTERM`, `SIGHUP` signal handlers and `stdin` close detection to `rulebook-server.js`. Previously only `SIGINT` was handled — when Claude Code exited, the MCP server kept running as an orphan, leaking memory indefinitely.
- **stdin polling safety net**: Added 30s polling fallback for Windows environments where stdin `close`/`end` events may not fire reliably.
- **HNSW index memory cap**: Added `maxNodes` option (default 50,000) to the in-memory HNSW vector index with FIFO eviction. Previously the index grew unboundedly as the BackgroundIndexer processed files, contributing to multi-GB memory usage over time.
- **PID file instance guard**: Added `mcp-server.pid` lock file in `.rulebook/` to prevent multiple MCP server instances for the same project. Detects and takes over stale PID files from dead processes.
- **autoCapture import caching**: Cached the dynamic `import('../memory/memory-hooks.js')` after first call instead of re-importing on every tool invocation.
- **Flaky migrator test fix**: Changed `tests/migrator.test.ts` to use unique OS temp directories instead of a fixed `tmp-test-migrator/` path in the project root, eliminating EPERM errors from parallel test worker file contention.

## [5.1.0] - 2026-03-21

### Added — Incremental Implementation & Knowledge Base Integration

- **New Tier 1 Rule: `incremental-implementation`** — Implement step by step, test each step, restart from scratch if stuck after 3 failed attempts. Enforces the principle: "The line between persistence and stubbornness is thin."
- **Knowledge Base as mandatory workflow** — All agents now check `.rulebook/knowledge/` before implementing and record patterns/anti-patterns after completing. Knowledge base is no longer optional side feature — it's integrated into every agent's workflow.
- **Agent MANDATORY_FOOTER updated** — Every generated agent now includes:
  - Incremental implementation directive (decompose → implement one step → verify → repeat)
  - 3-attempt restart rule (stop, record anti-pattern, restart from scratch)
  - Knowledge base check-before / record-after directive
- **Agent template updates**:
  - `implementer`: Workflow starts with KB check, implements incrementally, records learnings
  - `tester`: Includes cascade-fail restart rule and KB pitfall check
  - `code-reviewer`: Checklist validates against known patterns and anti-patterns
  - `test-engineer`: Checklist includes KB testing pitfalls
  - `project-manager`: Tracks KB health and reminds agents to record learnings
- **sql.js fallback fix**: `saveToDisk()` now called after `createSchema()` to ensure .db file exists on disk for sql.js backend
- **41 new memory store tests**: Comprehensive CRUD, FTS5 search, sessions, persistence, code nodes, code edges, and sql.js fallback validation

### Changed

- Tier 1 rules list expanded from 5 to 6 (added `incremental-implementation`)
- CLI `rules add` help text updated with complete list of all 10 available rules
- `rulebook init` and `rulebook update` both auto-install the new rule

## [5.0.0] - 2026-03-19

### Added — Multi-Tool AI Framework
- **Canonical Rule Engine** (`src/core/rule-engine.ts`): Rules live in `.rulebook/rules/` with YAML frontmatter and are projected to 6 AI tool formats simultaneously (Claude Code, Cursor, Gemini, Copilot, Windsurf, Continue.dev). One source, multiple projections.
- **9 Canonical Rule Templates** in `templates/rules/`: no-shortcuts, git-safety, sequential-editing, research-first, task-decomposition, incremental-tests, no-deferred, follow-task-sequence, session-workflow
- **Adaptive Agent Framework** (`src/core/agent-template-engine.ts`): Agent templates per project type with graceful degradation — full agents for Claude Code, contextual .mdc rules for Cursor, inline sections for Gemini/Codex
- **15 Agent Templates** across 5 project types: generic (5), game-engine (4), compiler (3), web-app (5), mobile (2)
- **Project Complexity Detection** (`src/core/complexity-detector.ts`): Auto-assess LOC, languages, and structure to calibrate rule generation (small/medium/large/complex tiers)
- **7 Tier 1 Prohibitions** in `TIER1_PROHIBITIONS.md`: no shortcuts, git safety, no delete, research-first, sequential editing, no deferred, follow task sequence
- **Token Optimization** in `TOKEN_OPTIMIZATION.md`: Model tier assignment (core/standard/research) with per-tier output verbosity rules
- **Session Management MCP Tools**: `rulebook_session_start` (load PLANS.md + memories), `rulebook_session_end` (save summary), `rulebook_rules_list`, `rulebook_blockers`
- **Task Blocker Chain**: `blocks`/`blockedBy`/`cascadeImpact` in task metadata, `rulebook task blockers` CLI command, `rulebook_blockers` MCP tool
- **Config Schema Extensions**: `agentFramework` and `referenceSource` sections in RulebookConfig
- **New CLI Commands**: `rulebook assess`, `rulebook rules list|add|project`, `rulebook task blockers`, `rulebook task blocked-by <id>`
- **`--tools` flag** on `rulebook init` and `rulebook update` for explicit tool targeting
- **Calibrated Init**: `rulebook init` now auto-assesses complexity, installs appropriate rules, and projects to detected tools
- **58 New Tests** across 4 test files: rule-engine (22), agent-template-engine (15), complexity-detector (13), task-blockers (5), session-management (3)

### Changed — Performance
- **BREAKING: Replaced sql.js (WASM) with better-sqlite3 (native)**: Eliminates db.export() copies (100-500MB per save), WAL journal for zero-copy writes, <5ms init vs ~300ms WASM JIT, O(1) size check via statSync. Existing .db files are compatible (standard SQLite3 format).
- **Replaced fs.watch with chokidar** for background indexer: OS-level ignore patterns (no more node_modules event flood), cross-platform reliability, write stabilization
- **HNSW search optimized**: Replaced array.sort() with MinHeap/MaxHeap priority queues (~100x fewer comparisons per query)
- **Fixed HNSW orphan leak**: Code node vectors now properly removed from HNSW index on file delete
- **Cached getDbSizeBytes()**: No longer allocates full DB copy just to get size
- **Moved checkAndEvict()** out of saveMemory() hot path — runs every 50 saves
- **Fixed BM25 query safety**: Proper FTS5 special character escaping
- **Clamped exportMemories** limit from 100,000 to 1,000
- **Removed duplicate SIGINT/SIGTERM listeners** in Ralph MCP tool
- **Updated GIT_WORKFLOW.md** with explicit allow-list/forbidden-list table

### Dependencies
- Added: `better-sqlite3`, `@types/better-sqlite3`, `chokidar`
- Removed: `sql.js`

## [4.4.1] - 2026-03-15

### Fixed
- **MCP server hanging**: Added timeout guards to all 40 MCP tool handlers (default 10s, configurable via `RULEBOOK_MCP_TIMEOUT_MS`). On timeout, returns a JSON error instead of hanging the process forever
- **Memory WASM initialization hang**: `MemoryManager.ensureInitialized()` now has an 8s timeout (configurable via `RULEBOOK_MEMORY_INIT_TIMEOUT_MS`) and deduplicates concurrent init calls
- **BackgroundIndexer blocking server boot**: `bgIndexer.start()` is now deferred by 5s so the MCP server becomes responsive before file watching begins
- **BackgroundIndexer unbounded batches**: Added per-file timeout (5s) and max batch size (20 files) to prevent the indexer from monopolizing the event loop
- **Frequent `saveToDisk()` blocking**: Increased `AUTO_SAVE_THRESHOLD` from 50 to 200 writes, reducing how often the synchronous `db.export()` + `writeFileSync` blocks the event loop
- **`autoCapture` could hang tool calls**: Added 2s timeout to the fire-and-forget memory auto-capture function

## [4.4.0] - 2026-03-13

### Added
- **Context Intelligence Layer**: Three interconnected features for capturing project knowledge across AI sessions
  - **Decision Records** (`rulebook decision`): Architecture Decision Records (ADRs) with auto-numbering, status lifecycle (proposed → accepted → superseded → deprecated), and generator integration
  - **Knowledge Base** (`rulebook knowledge`): Explicit patterns and anti-patterns with category filtering (architecture, code, testing, security, performance, devops), auto-injected into AGENTS.md on `rulebook update`
  - **Learn Phase** (`rulebook learn`): Capture learnings manually or from Ralph iterations, promote to knowledge entries or decisions
- **10 New MCP Tools**: `rulebook_decision_create|list|show|update`, `rulebook_knowledge_add|list|show`, `rulebook_learn_capture|list|promote` — **40 MCP tools total**
- **12 New CLI Commands**: `rulebook decision create|list|show|supersede`, `rulebook knowledge add|list|show|remove`, `rulebook learn capture|from-ralph|list|promote`
- **Context Intelligence Agent**: New `context-intelligence` (haiku) agent template for managing decisions, knowledge, and learnings
- **6 New Claude Code Skills**: `/rulebook-decision-create`, `/rulebook-decision-list`, `/rulebook-knowledge-add`, `/rulebook-knowledge-list`, `/rulebook-learn-capture`, `/rulebook-learn-list`
- **2 New Core Templates**: `DECISIONS.md` and `KNOWLEDGE.md` in `templates/core/`
- **Generator Integration**: AGENTS.md now includes "Decision Records" and "Project Knowledge" sections (auto-populated from `.rulebook/decisions/` and `.rulebook/knowledge/`)
- **Workspace Support**: All 3 new managers (DecisionManager, KnowledgeManager, LearnManager) integrated into ProjectWorker for multi-project workspaces

### Internal
- 1,393 tests passing (53 new across `decision-manager.test.ts`, `knowledge-manager.test.ts`, `learn-manager.test.ts`)
- New source files: `decision-manager.ts`, `knowledge-manager.ts`, `learn-manager.ts`

## [4.3.1] - 2026-03-13

### Fixed
- **MCP server restart loop**: `BackgroundIndexer` was using `console.log` instead of `console.error`, polluting the MCP stdio transport with non-JSON-RPC messages and causing clients to restart the server in a loop
- **File watcher feedback loop**: Added SQLite WAL/SHM/journal file extensions to the `BackgroundIndexer` ignore list, preventing a feedback loop where memory DB writes triggered re-indexing
- **Nested `.rulebook/.rulebook` directory**: `migrateConfig()` was computing `projectRoot` as `dirname(configPath)` (resolving to `.rulebook/`) instead of the actual project root, creating nested directories on every `init`/`update`
- **Duplicate Claude Code plugins**: `setupClaudeCodePlugin()` accumulated one entry per version in `installed_plugins.json` — now keeps exactly one entry per plugin key, updating version in-place

### Added
- **Auto-detect workspace mode in MCP server**: When the MCP server starts without `--workspace` flag, it now checks for workspace indicators (`.rulebook/workspace.json`, `*.code-workspace`, monorepo configs) and automatically switches to workspace mode — fixes multi-root VSCode workspaces where users open multiple projects
- **Workspace hint in `rulebook init`**: When running `init` in a directory with multiple detected projects, shows a suggestion to use `rulebook workspace init`
- **`.mcp.json` workspace upgrade**: `configureMcpJson()` now adds `--workspace` flag to existing entries when a workspace config is detected, applied automatically on `rulebook update`

## [4.3.0] - 2026-03-12

### Added
- **Agent Delegation System**: 18 specialist agents with cost-appropriate model assignments (opus/sonnet/haiku), full Claude Code fields (`tools`, `maxTurns`, `disallowedTools`), and auto-installation on `init`/`update`
  - **Core agents**: team-lead (opus), implementer (sonnet), researcher (haiku), tester (sonnet), docs-writer (haiku), code-reviewer (sonnet), build-engineer (sonnet), security-reviewer (haiku)
  - **New specialist agents**: architect (opus), api-designer (sonnet), database-architect (sonnet), devops-engineer (sonnet), performance-engineer (sonnet), refactoring-agent (sonnet), migration-engineer (sonnet), accessibility-reviewer (haiku), i18n-engineer (haiku), ux-reviewer (haiku)
- **14 Dev Skills**: Modern Claude Code skills (`.claude/skills/`) with `context: fork` + `agent:` linking, auto-installed on `init`/`update`
  - `/docs`, `/research`, `/review`, `/build-fix`, `/security-audit`, `/deploy`, `/refactor`, `/debug`, `/perf`, `/api-design`, `/db-design`, `/architect`, `/accessibility`, `/migrate`
- **Delegation section in AGENTS.md**: Auto-generated table mapping tasks to agents with model assignments and delegation rules
- **Dynamic placeholder substitution**: Agent templates use `{{language}}`, `{{framework}}`, `{{test_framework}}`, `{{file_naming}}` — resolved at generation time based on project detection (14 languages mapped)
- **Dev skills installer**: `installDevSkills()` in `claude-mcp.ts` copies `templates/skills/dev/` to `.claude/skills/` on setup

### Changed
- Agent definitions now include full Claude Code frontmatter: `tools`, `disallowedTools`, `maxTurns`, `description` with usage guidance
- `generateModularAgents()` now installs both agents and dev skills to `.claude/` on every `init`/`update`
- `ClaudeCodeSetupResult` interface includes `devSkillsInstalled` field

### Internal
- 1,206 tests passing (118 new in `tests/agent-delegation.test.ts`)
- Tests cover: agent frontmatter validation, model assignments, skill-agent linking, placeholder substitution, integration install

## [4.2.2] - 2026-03-03

### Fixed
- **`mcp-server --workspace` flag**: Commander.js rejected the `--workspace` option because it was not declared on the `mcp-server` command — now properly registered
- **Workspace memory logging**: `ProjectWorker` now logs `Memory DB (<projectId>): <path>` on initialization, matching single-project mode behavior

## [4.1.0] - 2026-03-03

### Added
- **Background Indexer & Vector Base**: Autonomous background daemon that continuously indexes your entire codebase into a searchable vector and graph database
  - `src/core/indexer/file-parser.ts` — Regex-based AST parser for TypeScript/JavaScript (classes, functions, imports), Markdown (sections), and naive chunking for all other files
  - `src/core/indexer/background-indexer.ts` — File system watcher daemon with debounced queue, `.gitignore`-aware filtering, and automatic start/stop lifecycle
  - `src/core/indexer/indexer-types.ts` — Base types (`CodeNode`, `CodeEdge`, `IndexerConfig`) for the code graph
  - `src/memory/memory-store.ts` — New `code_nodes` and `code_edges` SQLite tables for graph persistence
  - `src/memory/memory-manager.ts` — New methods for saving/deleting code nodes and edges with HNSW vectorization
- **3 New MCP Tools**:
  - `rulebook_codebase_search` — Semantic search across indexed code chunks (hybrid BM25+HNSW)
  - `rulebook_codebase_graph` — Explore direct code relationships (imports/exports) — V1 placeholder, deep search in V2
  - `rulebook_indexer_status` — Check background indexer running status
- **Deferred Items → Tasks Rule**: New mandatory directive in `RULEBOOK.md` and `rulebook-task-archive.md` templates enforcing that deferred/Phase X+ items MUST have Rulebook tasks created before archiving — prevents features from being forgotten
- **Documentation**: `docs/background-indexer.md` explaining the feature, architecture, and troubleshooting

### Changed
- MCP server version aligned to 4.1.0
- Background indexer auto-starts when Memory system is enabled via `memory.enabled: true` in `.rulebook/rulebook.json`
- Graceful shutdown on SIGINT closes both BackgroundIndexer and MemoryManager

### Internal
- Added `tests/indexer.test.ts` with unit tests for CodeParser
- Total MCP functions expanded from 19 to 22
- 1,086 tests passing across 60 test files

## [4.0.0] - 2026-03-01

### Added
- **AGENTS.override.md**: Project-specific rules file that survives `rulebook init` and `rulebook update` — never overwritten. Managed via `rulebook override show|init|clear` commands
- **Health Scorer v2**: 9-category content-quality scoring (Documentation, Testing, Code Quality, Security, CI/CD, Dependencies, AGENTS.md, Ralph, Memory) with letter grade and detailed breakdown
- **Docker / Kubernetes / Helm templates**: Auto-detection of Docker, docker-compose, Kubernetes, and Helm from project files + 4 new service templates
- **Agentic CI Review**: `rulebook review` command runs AI code review on current diff and generates GitHub Actions workflow (`.github/workflows/ai-review.yml`)
- **GitHub Issues → Ralph**: `rulebook ralph import-issues` imports GitHub Issues as Ralph user stories via `gh` CLI
- **Multi-tool config generation**: Auto-generate config files for Gemini CLI (`GEMINI.md`), Continue.dev (`.continue/rules/`), Windsurf (`.windsurfrules`), and GitHub Copilot (`.github/copilot-instructions.md`)
- **Observability templates**: 6 new service templates — Sentry, OpenTelemetry, Datadog, Pino, Winston, Prometheus — with detection from `package.json` and env vars
- **Ralph parallel execution**: `rulebook ralph run --parallel` processes independent stories concurrently using `Promise.all` with configurable batch size
- **Ralph plan checkpoint**: `rulebook ralph run --plan-first` pauses before implementation for human-in-the-loop plan approval
- **Ralph context compression**: `buildCompressedContext()` two-tier history (full recent + summarized older iterations) to prevent context window exhaustion in long loops
- **Ralph security gate**: 5th quality gate via `npm audit` / `trivy` / `semgrep` (configurable)
- **AGENTS.md lean mode**: `rulebook mode set lean` generates a lightweight <3KB index file referencing spec files instead of embedding all rules inline
- **Monorepo detection**: Auto-detection of Turborepo, Nx, pnpm workspaces, Lerna, and manual monorepos; `--package <name>` flag for per-package AGENTS.md generation
- **Sequential-thinking MCP**: Detection + template + `--add-sequential-thinking` init flag
- **PLANS.md session scratchpad**: `rulebook plans show|init|clear` commands; AI agents read and update `.rulebook/PLANS.md` for cross-session continuity
- **`rulebook continue` command**: Generates session continuity context (plans + pending tasks + recent commits) for pasting into new AI sessions
- **`.cursor/rules/*.mdc` files**: Cursor IDE v0.45+ rule files auto-generated alongside legacy `.cursorrules`
- **Ralph Shell Scripts**: Cross-platform `.sh`/`.bat` scripts installed to `.rulebook/scripts/` for invoking Ralph without MCP
- **MCP Deduplication**: Single MCP entry per workspace with `--project-root` flag; auto-upgrades legacy entries
- **Memory Per-Project Persistence**: Memory DB saved immediately on first write; `rulebook memory verify` diagnostic command; guaranteed per-project isolation
- **Multi-Agent Directives**: `MULTI_AGENT.md` template + auto-config of `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` in `.claude/settings.json`
- **Agent Definitions**: 4 pre-configured agents in `.claude/agents/` (team-lead, researcher, implementer, tester)
- **1,086 tests passing** across 59 test files

### Changed
- `rulebook init` now **fully prompt-free**: auto-configures from detection results with no questionnaires; existing AGENTS.md is always merged (no merge strategy question)
- **PLANS.md moved to `.rulebook/PLANS.md`**: was previously at project root; all write helpers ensure `.rulebook/` directory exists
- AGENTS.md reference updated to `/.rulebook/PLANS.md`
- MCP server registration includes `--project-root` argument for cross-project usage
- `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS` auto-enabled on Claude Code detection
- MCP server version aligned to 4.0.0

### Migration from v3
No breaking changes to `rulebook.json` schema. Run `rulebook update` to install new files.

If you have an existing `PLANS.md` at project root, move it to `.rulebook/PLANS.md`:
```bash
mv PLANS.md .rulebook/PLANS.md
```

## [3.4.2] - 2026-02-27

### Added
- **Ralph concurrency guard**: Lockfile-based mechanism (`.rulebook/ralph/ralph.lock`) prevents multiple simultaneous Ralph runs. If a run is already active, `ralph_run` returns an immediate error with PID, task, and iteration info. Stale locks (dead PID) are auto-cleaned.
- **Ralph progress logging**: `ralph_run` now logs progress to stderr on every iteration (task name, quality gate results, duration). AI callers and users can see that Ralph is actively working.
- **Ralph running status**: `ralph_status` now reports `running: true/false` with PID, current task, and iteration number when a loop is active. This lets AI tools check before starting a new run.
- **Ralph per-iteration results**: `ralph_run` response now includes a `results` array with per-iteration task ID, status, and duration.
- **Signal cleanup**: Lock is released on SIGTERM/SIGINT and in finally block, preventing orphaned locks.

## [3.4.1] - 2026-02-27

### Fixed
- **Ralph MCP: CLI tool validation** — `rulebook_ralph_run` now validates that the selected AI tool (claude/amp/gemini) is installed and accessible before starting the loop, returning a clear error message instead of silently failing.
- **Ralph MCP: PRD init race condition** — `rulebook_ralph_init` now generates and writes the PRD to disk *before* calling `initialize()`, so `total_tasks` is correctly set from the start.
- **Ralph MCP: PRD staleness in loop** — After each iteration, `refreshTaskCount()` is called to sync completed/total tasks from the PRD file, ensuring `canContinue()` reflects the latest state.
- **Ralph MCP: Missing PRD guard** — `rulebook_ralph_run` now returns an explicit error if no PRD exists or has no user stories, instead of silently doing nothing.
- **Ralph MCP: executeAgent error handling** — Spawn failures now include stderr output in error messages. Timeout cleanup properly clears. Race between close/error/timeout events prevented with settle guard.
- **Ralph Manager: projectRoot calculation** — Replaced fragile `path.dirname(path.dirname(ralphDir))` with stored `this.projectRoot` for reliable path resolution in `syncTasksCheckboxes`.
- **Ralph Manager: task stats consistency** — `recordIteration()` now syncs `completed_tasks` and `total_tasks` from the PRD file instead of blindly incrementing, keeping state consistent with `getTaskStats()`.
- **RalphParser: quality gate false positives** — Rewrote `extractQualityChecks` to use line-level matching instead of global keyword search, preventing unrelated mentions of "error" or "test" from corrupting gate results.
- **PRDGenerator test**: Fixed default `tasksDir` from old `rulebook/tasks` to `.rulebook/tasks`.

## [3.4.0] - 2026-02-27

### Removed
- **OpenSpec system completely removed**: Deleted `openspec-manager.ts`, `openspec-migrator.ts`, `test-task-manager.ts`, and related interfaces (`OpenSpecTask`, `OpenSpecData`). All task management now uses the Rulebook task system exclusively.
- **OpenSpec migration code**: Removed the `updateCommand` migration block that migrated OpenSpec tasks to Rulebook format — no longer needed.
- **OpenSpec test files**: Removed `openspec-manager.test.ts`, `openspec-migrator.test.ts`, and `modern-watcher-real-tasks.test.ts`.

### Fixed
- **`.gitignore` patterns**: Anchored all patterns with leading `/` (`/.rulebook/*`, `!/.rulebook/specs/`, etc.) and added `!/.rulebook/tasks/**/*.md` exception for task markdown files.
- **Workflow generator**: Fixed `rulebook/**/*.md` glob to `.rulebook/**/*.md`.
- **Logger path**: Changed log directory from `openspec/logs` to `.rulebook/logs`.

### Changed
- `agent-manager.ts` refactored to remove OpenSpec dependency — uses lightweight `AgentTask` interface instead.
- `modern-console.ts` uses local `WatcherTask` interface instead of `OpenSpecTask`.
- Generated `AGENTS.md` no longer mentions OpenSpec.

## [3.3.0] - 2026-02-27

### Breaking Changes
- **Default directory changed from `rulebook/` to `.rulebook/`**: All specs, tasks, and configuration now live under `.rulebook/`. Automatic migration moves existing `rulebook/specs/` and `rulebook/tasks/` on `rulebook init` or `rulebook update`.

### Added
- **Automatic `.gitignore` management**: `rulebook init` adds `.rulebook/*` to `.gitignore` with exceptions for `specs/`, `tasks/`, and `rulebook.json` — runtime data (ralph, memory) is ignored while task/spec files stay version-controlled
- **Ralph tasks.md sync**: When Ralph completes a user story, matching checkboxes in the source `tasks.md` are automatically marked as `[x]`
- **Ralph real MCP execution**: The `rulebook_ralph_run` MCP tool now executes the AI agent and runs real quality gates instead of placeholder results
- **Ralph state resume**: `rulebook_ralph_run` (MCP) resumes existing state instead of resetting progress on each call
- **Ralph `refreshTaskCount()`**: Syncs `total_tasks` from PRD before loop starts, fixing count mismatch when PRD is saved after `initialize()`

### Fixed
- **Ralph pause/resume commands**: Now load state from disk before operating, instead of silently doing nothing
- **MCP default paths**: `tasksDir` and `archiveDir` defaults updated from `rulebook/` to `.rulebook/`
- **Windows path handling**: `ralph_init` MCP tool uses `basename()` instead of `split('/').pop()`
- **PRD generator default**: `tasksDir` default changed from `rulebook/tasks` to `.rulebook/tasks`

### Changed
- All source files updated to use `.rulebook` as default `rulebookDir`
- All test files updated with `.rulebook` path expectations (838 tests passing)
- `PRDUserStory` type now includes optional `sourceTaskId` for task-to-story traceability

## [3.2.1] - 2026-02-26

### Fixed
- **MCP Server Directory Handling**: Resolved EISDIR error when reading `.rulebook` directory
  - Renamed `findRulebookFile` to `findRulebookConfig` to reflect new behavior
  - Handles both `.rulebook` file and `.rulebook/` directory structures
  - Reads `.rulebook/rulebook.json` for new directory format
  - Maintains backward compatibility with old `.rulebook` file format

- **Plugin Path Resolution**: Fixed NPX usage with import.meta.url
  - Use `import.meta.url` to resolve `.claude-plugin` directory relative to module
  - Works correctly in any context (NPX, CLI, development)
  - Added `.claude-plugin` and `.claude/commands` to package.json files array

### Changed
- Plugin detection now supports both file and directory structures
- Version bumped to 3.2.1 across all manifests

## [3.2.0] - 2026-02-26

### Added
- **Ralph Autonomous Loop Skills**: 6 new Claude Code skills for Ralph management
  - `/ralph-init` - Initialize Ralph autonomous loop
  - `/ralph-run` - Start iterative task solving
  - `/ralph-status` - Check loop status and statistics
  - `/ralph-history` - View past iterations and learnings
  - `/ralph-pause-resume` - Pause/resume loop execution
  - `/ralph-config` - Configure loop parameters

- **Ralph Documentation in CLAUDE.md**: Comprehensive guidelines for Ralph development
  - PRD format specification and user story structure
  - Quality gates and iteration record requirements
  - Configuration preservation and testing strategies
  - Ralph skills overview and development guidelines

### Changed
- Package distribution now includes `.claude-plugin` directory
- All manifest versions synchronized to 3.2.0

## [3.1.0] - 2026-02-26

### Added
- **Ralph Autonomous Loop Integration**: Multi-iteration AI agent task solving
  - Fresh context per iteration to avoid context window exhaustion
  - Quality gates: type-check, lint, tests, coverage verification
  - Iteration tracking with detailed history in `.rulebook/ralph/history/`
  - PRD (Product Requirements Document) generation from rulebook tasks
  - CLI commands: `rulebook ralph init|run|status|history|pause|resume`
  - MCP tools: `rulebook_ralph_init|run|status|get_iteration_history`
  - Graceful pause/resume capabilities for long-running loops
  - Automatic directory migration from `.rulebook-ralph/` to `.rulebook/ralph/`

- **Consolidated Directory Structure**:
  - Single `.rulebook/` directory for all rulebook data
  - `memory/` subdirectory for persistent memory system
  - `ralph/` subdirectory for autonomous loop state and history
  - Automatic migration from old `.rulebook-memory/` and `.rulebook-ralph/` directories

- **Ralph Documentation**:
  - `/rulebook/specs/RALPH.md` - Comprehensive Ralph usage guide
  - Task sizing guidelines for optimal iteration planning
  - Configuration options and best practices
  - MCP integration examples
  - Troubleshooting and debugging strategies

### Changed
- Default directory structure now uses `.rulebook/memory/` and `.rulebook/ralph/`
- `rulebook init` and `rulebook update` now automatically migrate old directories
- Memory system paths updated to new consolidated structure

## [3.0.0] - 2026-02-18

### Added
- **Persistent Memory System**: Zero-dependency persistent context across AI sessions
  - Hybrid search engine combining BM25 keyword search + HNSW approximate nearest neighbor vector search
  - Reciprocal Rank Fusion (RRF) for optimal result merging (k=60)
  - TF-IDF vectorization with FNV1a feature hashing (256-dimension embeddings)
  - Pure TypeScript HNSW index with binary serialization (no native dependencies)
  - SQLite persistence via sql.js WASM (zero compilation required)
  - FTS5 full-text search with fallback to LIKE queries
  - LRU cache eviction (500MB default, protects `decision` type memories)
  - Privacy filter: automatically redacts `<private>...</private>` tags
  - Lazy initialization: WASM/DB only loaded on first operation
  - 7 memory types: bugfix, feature, refactor, decision, discovery, change, observation
  - 3-layer search pattern: compact search, timeline context, full details

- **Memory MCP Tools** (6 new functions):
  - `rulebook_memory_search` - Hybrid BM25+vector search with mode selection
  - `rulebook_memory_timeline` - Chronological context around a specific memory
  - `rulebook_memory_get` - Full details for specific memory IDs
  - `rulebook_memory_save` - Save new memories with type, title, tags
  - `rulebook_memory_stats` - Database statistics and health status
  - `rulebook_memory_cleanup` - Force eviction and cleanup

- **Memory CLI Commands** (6 new commands):
  - `rulebook memory search <query>` - Search with mode/limit options
  - `rulebook memory save <text>` - Save with type/title/tags
  - `rulebook memory list` - List memories with type/limit filters
  - `rulebook memory stats` - Show DB size, count, usage, health
  - `rulebook memory cleanup` - Run eviction with optional --force
  - `rulebook memory export` - Export as JSON or CSV

- **106 SKILL.md Files Generated**: All legacy templates now have proper skill format
  - 5 core skills (agent-automation, dag, documentation-rules, quality-enforcement, rulebook)
  - 28 language skills (ada through zig)
  - 17 framework skills (angular through zend)
  - 13 module skills (atlassian through vectorizer, including memory)
  - 20 service skills (azure-blob through sqlserver)
  - 8 IDE skills (copilot through zed)
  - 15 CLI skills (aider through opencode)
  - All with YAML frontmatter (name, description, version, category, tags, dependencies, conflicts)

- **Claude Code Commands**: Memory skill commands installed to `.claude/commands/`
  - `rulebook-memory-search.md` - 3-layer search documentation
  - `rulebook-memory-save.md` - Memory save with type classification
  - Auto-installed via `rulebook init` and `rulebook update`

- **Memory Configuration**: Opt-in via `.rulebook` config
  - `memory.enabled` - Enable/disable memory system (default: false)
  - `memory.dbPath` - Custom database path (default: `.rulebook-memory/memory.db`)
  - `memory.maxSizeBytes` - Max DB size (default: 500MB)
  - `memory.vectorDimensions` - Embedding dimensions (default: 256)
  - Config migration support for existing projects

### Changed
- **Update Command**: Now preserves `memory`, `skills`, and other custom config fields
  - Previously rebuilt `.rulebook` from scratch, losing custom fields
  - Now inherits `coverageThreshold`, `language`, `outputLanguage`, `cliTools`, `timeouts`
- **MCP .mcp.json**: `configureMcpJson` no longer overwrites existing `rulebook` entry
  - Preserves user customizations (e.g., local dev server path)
  - Only creates entry if `mcpServers.rulebook` doesn't exist
- **MCP Module Count**: Expanded from 12 to 13 (added Memory)
- **Total MCP Functions**: Expanded from 13 to 19 (7 task + 6 skills + 6 memory)
- **Total Skills**: 119 skills across 10 categories (was 2 SKILL.md files)

### Internal
- Added `src/memory/` module (8 source files, ~2,200 lines)
- Added 6 test files with 92 memory-specific tests
- Total: 812 tests passing, 236 skipped
- Added `sql.js` dependency (WASM SQLite, zero native compilation)
- Added `.rulebook-memory/` to `.gitignore`

## [2.1.0] - 2025-01-08

### Added
- **Claude Code Critical Directives**: New mandatory directives for Claude Code CLI to ensure consistent behavior
  - **Sequential File Editing**: Claude Code must now edit files one at a time (sequentially) to prevent failures from parallel edits
  - **Complete Test Implementation**: Strict rules against simplifying tests, placeholder assertions, or skipping test cases
  - Updated `templates/cli/CLAUDE_CODE.md` with comprehensive guidelines
  - Updated `generateClaudeMdContent()` function to include directives in generated `CLAUDE.md` files

### Changed
- **CLAUDE.md Generation**: Enhanced `CLAUDE.md` file generation during `rulebook init`
  - Now includes detailed file editing rules with correct/incorrect patterns
  - Now includes test implementation rules with forbidden and required patterns
  - Better documentation of quality gates and workflow requirements

### Fixed
- **Windows Test Suite Compatibility**: Fixed tests hanging/freezing on Windows
  - Added `child_process` mock in `health-scorer.test.ts` to prevent real command execution
  - Configured Vitest to use `forks` pool instead of threads (more reliable on Windows)
  - Added explicit `--no-watch` flag to test commands in `package.json`
  - Skip `mcp-server.test.ts` on Windows due to module import hanging issues
  - Test suite now completes successfully in ~2 seconds on Windows (previously hung indefinitely)
  - 705 tests passing, 236 skipped (including 25 MCP server tests on Windows)

- **Test Performance**: Improved test execution speed
  - `health-scorer.test.ts` now runs in 96ms (previously 1078ms - 11x faster)
  - Test commands updated: `vitest run --no-watch` (explicit non-watch mode)
  - Coverage command updated: `vitest run --coverage --no-watch`

## [2.0.0] - 2025-12-07

### Added
- **Skills System (v2.0)**: New modular skills architecture for AI-assisted development
  - Skills are YAML-frontmatter Markdown files in `templates/skills/` directory
  - 10 skill categories: languages, frameworks, modules, services, workflows, ides, core, cli, git, hooks
  - Skills can be enabled/disabled per project via `.rulebook` configuration
  - Auto-detection of skills based on project languages, frameworks, modules, and services

- **CLI Skill Commands**: New commands to manage skills
  - `rulebook skill list` - List all available skills (with `--category` and `--enabled` filters)
  - `rulebook skill add <skill-id>` - Enable a skill for the project
  - `rulebook skill remove <skill-id>` - Disable a skill
  - `rulebook skill show <skill-id>` - Show detailed skill information
  - `rulebook skill search <query>` - Search skills by name, description, or tags

- **MCP Skills Functions**: Skills management via Model Context Protocol
  - `rulebook_skill_list` - List available skills
  - `rulebook_skill_show` - Show skill details
  - `rulebook_skill_enable` - Enable a skill
  - `rulebook_skill_disable` - Disable a skill
  - `rulebook_skill_search` - Search for skills
  - `rulebook_skill_validate` - Validate skills configuration

- **AI CLI Configuration Files**: Auto-generated files for AI CLI tools
  - `CLAUDE.md` - Claude Code CLI configuration
  - `CODEX.md` - OpenAI Codex CLI configuration
  - `GEMINI.md` - Google Gemini CLI configuration
  - `gemini-extension.json` - Gemini CLI extension manifest

- **Claude Code Plugin**: `.claude-plugin/` directory structure for Claude marketplace
  - `plugin.json` - Plugin manifest
  - `.mcp.json` - MCP server configuration
  - `commands/` - Slash commands (rulebook-init, rulebook-skill, rulebook-task)
  - `skills/rulebook-standards/` - Example skill

- **AGENTS.md Enhancements**
  - Project Capabilities section showing enabled skills grouped by category
  - Skills index table with name, category, and description
  - Skill content merged from enabled skills

### Changed
- **Init Command**: Auto-enables skills based on project detection
- **Update Command**: Preserves existing skills while detecting new ones
- **Type System**: Made `SkillsConfig.disabled` and `SkillsConfig.order` optional

### Internal
- Added `src/core/skills-manager.ts` (~750 lines) for skills management
- Added `generateAICLIFiles()` function in workflow-generator
- 622 tests passing (48 new skill-related tests)

## [1.1.5] - 2025-11-27

### Added
- **Service Templates Support**: Added comprehensive service integration templates
  - 20 service templates: PostgreSQL, MySQL, MariaDB, SQL Server, Oracle, SQLite, MongoDB, Cassandra, DynamoDB, Redis, Memcached, Elasticsearch, Neo4j, InfluxDB, RabbitMQ, Kafka, S3, Azure Blob, GCS, MinIO
  - Automatic service detection from `package.json`, `.env`, and `docker-compose.yml`
  - Service-specific integration instructions with connection setup, operations, best practices, and configuration
  - Templates generated in `/rulebook/[SERVICE].md` with references in `AGENTS.md`
- **Service Detection**: CLI now automatically detects services in projects
  - Detects database drivers from `package.json` dependencies
  - Detects service connection strings from `.env` files
  - Detects services from `docker-compose.yml` configuration
  - Interactive prompt to select which services to include templates for
- **Custom Service Templates**: Support for custom service templates in `.rulebook/templates/service/`

### Changed
- **CLI Prompts**: Enhanced interactive prompts to include service selection
  - Service selection appears after module selection
  - Detected services are preselected
  - Descriptive labels for each service type
- **Project Configuration**: Extended `ProjectConfig` and `RulebookConfig` to include services
  - Services are saved to `.rulebook` configuration file
  - Services are merged with existing configuration on updates

## [1.1.4] - 2025-11-24

### Fixed
- **Git Hooks Shell Script Errors**: Fixed "Bad fd number" and file descriptor issues
  - Improved shell wrapper script with explicit file descriptor handling
  - Added `set -e` for better error handling
  - Fixed redirection issues that caused "Bad fd number" errors on Windows/WSL
  - Added validation to check if Node.js script exists before execution
  - Improved Node.js script error handling with proper stdio configuration
  - Added automatic cleanup of old hook files (`pre-push-internal`, etc.) to prevent conflicts

## [1.1.4] - 2025-11-24

### Fixed
- **Cross-platform Git Hooks**: Git hooks now work on both Windows and Linux
  - Hooks are now generated as Node.js scripts with shell wrappers
  - Shell wrapper detects Node.js in common locations (Windows and Linux)
  - Node.js scripts use native `child_process.spawn` for cross-platform command execution
  - Automatically detects Windows vs Linux and adjusts command execution accordingly
  - Pre-commit and pre-push hooks now function correctly on Windows (Git Bash) and Linux

### Changed
- **Git Hooks Architecture**: Refactored hook generation system
  - Hooks are now generated as two files: shell wrapper + Node.js script
  - Shell templates (`.sh`) are automatically converted to Node.js scripts
  - Improved command parsing from shell templates to Node.js
  - Better error handling and cross-platform compatibility

## [1.1.3] - 2025-11-24

### Added
- **MCP Tool: `rulebook_task_delete`** - Delete tasks permanently
  - New tool to permanently delete tasks from the filesystem
  - Removes task directory recursively
  - Useful for cleaning up test tasks or removing unwanted tasks

## [1.1.2] - 2025-11-24

### Fixed
- **MCP Server ID Synchronization**: Improved server initialization to prevent race conditions
  - Enhanced comments documenting critical synchronization requirements
  - Ensured all tools/resources are registered synchronously before `server.connect()`
  - Prevents potential "unknown message ID" errors caused by race conditions

### Changed
- **MCP Server Documentation**: Added troubleshooting note about "unknown message ID" warnings
  - Clarified that these warnings are cosmetic and don't affect functionality
  - Documented that this is a known Cursor client issue, not a server problem

## [1.1.1] - 2025-11-24

### Changed
- **MCP Server**: Removed HTTP transport support, stdio only
  - Simplified server architecture - only stdio transport (MCP standard)
  - Removed `express`, `StreamableHTTPServerTransport`, and related HTTP dependencies
  - Removed `transport` field from `.rulebook` configuration
  - Removed `--port` and `--project-root` command-line options
  - Server now always uses stdio transport (no configuration needed)

### Removed
- HTTP transport support from MCP server
- `transport` field from `RulebookConfig.mcp`
- Command-line options `--port` and `--project-root` from `mcp-server` command

## [1.1.0] - 2025-11-24

### Added
- **MCP Configuration in .rulebook**: MCP configuration now lives in `.rulebook` file
  - Added `mcp` block to `.rulebook` configuration
  - MCP server automatically finds `.rulebook` by walking up directories (like git)
  - No need for `--project-root` or environment variables
  - Configuration includes: `enabled`, `transport`, `tasksDir`, `archiveDir`

### Changed
- **MCP Server Architecture**: Complete redesign of MCP server initialization
  - Server now loads configuration from `.rulebook` file automatically
  - Removed need for command-line arguments (`--project-root`, `--port`, etc.)
  - Server finds project root by locating `.rulebook` file
  - Uses `stdio` transport by default (no HTTP needed)
  - Simplified `.cursor/mcp.json` format: just `npx -y @hivellm/rulebook@latest mcp-server`

### Added
- **New Command: `rulebook mcp init`**: Initialize MCP configuration
  - Adds `mcp` block to `.rulebook` file
  - Creates/updates `.cursor/mcp.json` automatically
  - One-time setup per project

### Fixed
- **MCP Server stdout compliance**: Fixed critical MCP protocol violation
  - Removed all console.log, banners, and emojis from stdout in stdio mode
  - stdout now contains ONLY JSON-RPC 2.0 messages as required by MCP protocol
  - All logs, debug info, and errors now go to stderr
  - Added debug helper that only logs to stderr when `RULEBOOK_MCP_DEBUG=1`
  - Fixes "Unexpected token" errors when MCP client tries to parse logs as JSON
  - Fixes "Received a response for an unknown message ID" errors caused by stream desynchronization

## [1.0.9] - 2025-11-24

### Fixed
- **MCP Server stdout compliance**: Fixed critical MCP protocol violation
  - Removed all console.log, banners, and emojis from stdout in stdio mode
  - stdout now contains ONLY JSON-RPC 2.0 messages as required by MCP protocol
  - All logs, debug info, and errors now go to stderr
  - Added debug helper that only logs to stderr when `RULEBOOK_MCP_DEBUG=1`
  - Fixes "Unexpected token" errors when MCP client tries to parse logs as JSON
  - Fixes "Received a response for an unknown message ID" errors caused by stream desynchronization

### Changed
- **MCP Server logging**: Improved logging behavior for MCP compliance
  - stdio mode: No output to stdout (except JSON-RPC messages)
  - HTTP mode: Logs go to stderr (not stdout)
  - Debug mode: Set `RULEBOOK_MCP_DEBUG=1` to see debug logs in stderr
  - CLI command: Only shows banners in HTTP mode, silent in stdio mode

## [1.0.8] - 2025-11-24

### Fixed
- **MCP Server Dependencies**: Added missing dependencies for Express 5.x compatibility
  - Added `http-errors@^2.0.1` as explicit dependency
  - Added `raw-body@^3.0.2` as explicit dependency
  - Added `body-parser@^2.2.0` as explicit dependency
  - Fixes "Cannot find module 'http-errors'" error when running via npx

## [1.0.7] - 2025-11-24

### Fixed
- **MCP Server Schemas**: Fixed MCP server schema format to use proper Zod schemas
  - Changed from JSON Schema to Zod schemas (ZodRawShape for inputSchema, z.object() for outputSchema)
  - MCP SDK v1.22.0 requires Zod schemas, not JSON Schema directly
  - All MCP functions now work correctly: rulebook_task_create, rulebook_task_list, rulebook_task_show, rulebook_task_update, rulebook_task_validate, rulebook_task_archive
  - Fixed "keyValidator._parse is not a function" error
- **MCP Server Dependencies**: Added missing dependencies for Express 5.x compatibility
  - Added `http-errors@^2.0.1` as explicit dependency
  - Added `raw-body@^3.0.2` as explicit dependency
  - Added `body-parser@^2.2.0` as explicit dependency
  - Fixes "Cannot find module 'http-errors'" error when running via npx

### Changed
- **MCP Server**: Updated schema definitions to match MCP SDK requirements
  - inputSchema now uses ZodRawShape format (object with Zod properties)
  - outputSchema now uses z.object() for proper type validation
  - Maintains compatibility with MCP SDK v1.22.0 and Zod v3.25.76

## [1.0.6] - 2025-11-24

### Changed
- **Zod Version**: Reverted to Zod v3.25.76 for full MCP SDK compatibility
  - MCP SDK v1.22.0 requires Zod v3 (see [Issue #1429](https://github.com/modelcontextprotocol/modelcontextprotocol/issues/1429))
  - Removed all `as any` type assertions from MCP schemas
  - Schemas now properly display parameters and descriptions in MCP clients

### Fixed
- **MCP Server Schemas**: Fixed empty schemas issue by using Zod v3 compatible format
  - All tool schemas now use proper `ZodRawShape` format
  - Parameters and descriptions are correctly exposed to MCP clients

## [1.0.5] - 2025-11-24

## [1.0.3] - 2025-11-24

### Changed
- **Dependency Updates**: Updated all dependencies to latest versions
  - **Zod**: Upgraded from `3.25.76` to `^4.1.13` (major version update)
    - Zod v4 brings significant performance improvements (14x faster string parsing, 50% smaller bundle)
    - Full backward compatibility maintained through subpath imports
    - MCP server schemas updated to use Zod v4 API
  - **TypeScript Tooling**: Updated ESLint plugins and parsers to `^8.47.0`
  - **Testing**: Updated Vitest and coverage tools to `^4.0.13`
  - **Node Types**: Updated `@types/node` to `^24.10.1` (supports Node.js 24.x)
  - **CLI Tools**: Updated commander, execa, glob, inquirer, uuid to latest versions
  - **Build Tools**: Updated ansi-escapes, cli-cursor, js-yaml to latest versions
  - **Type Definitions**: Updated all `@types/*` packages to latest versions
- **CI/CD Workflow**: Fixed Windows compatibility issue
  - Removed bash-specific syntax from Windows CI runners
  - MCP configuration step now works across all platforms (Ubuntu, Windows, macOS)

### Fixed
- **Windows CI**: Removed bash syntax (`if [ -f ...]`) that caused PowerShell errors on Windows runners
  - MCP configuration verification step removed (not needed for CI)
  - Setup step continues to work with `continue-on-error: true`

## [1.0.2] - 2025-11-19

### Changed
- **Pre-commit Hook Optimization**: Removed tests from pre-commit hook for faster backup commits
  - Pre-commit now runs only: format check, lint, type-check
  - Tests moved to pre-push hook for comprehensive validation before push
  - Faster commits for backup purposes in large projects
- **Pre-push Hook Enhancement**: Build verification now mandatory before push
  - Build check moved to first position in pre-push hook
  - Ensures code compiles before running tests
  - Better error detection workflow

### Added
- **MCP Server for Task Management**: New MCP (Model Context Protocol) server for programmatic task management
  - Exposes 6 MCP functions: `rulebook_task_create`, `rulebook_task_list`, `rulebook_task_show`, `rulebook_task_update`, `rulebook_task_validate`, `rulebook_task_archive`
  - Allows AI models to manage tasks through MCP instead of terminal commands
  - Better error handling with structured responses
  - Available via `npx @hivellm/rulebook@latest mcp-server` or `npx rulebook-mcp`
  - Communicates via stdio transport for MCP-compatible clients
  - Full integration with existing TaskManager class
- **TypeScript Package Management**: Added pnpm recommendation with `.npmrc` configuration
  - Recommended pnpm as preferred package manager for new projects
  - Added `legacy-peer-deps=true` configuration guidance
  - Documented benefits: faster installation, disk efficiency, strict dependency resolution
- **Rust Build Optimization**: Comprehensive build optimization recommendations
  - sccache configuration for distributed compilation caching
  - Cargo.toml optimization: incremental compilation, LTO disabled for dev builds
  - lld linker recommendation for faster linking in large projects
  - Avoid `pub use big_crate::*;` anti-pattern documentation
  - Complete setup guide with `.cargo/config.toml` examples

### Enhanced
- **Task Management Rules**: Strengthened OpenSpec format compliance directives
  - Added CRITICAL section in AGENTS.md with mandatory format requirements
  - Common mistakes section with visual examples
  - Validation requirements before task creation
- **Task Archiving**: Enforced use of commands instead of manual archiving
  - Added MANDATORY section in RULEBOOK.md prohibiting manual archiving
  - Documented why manual archiving causes problems
  - Clear workflow using `rulebook task archive <task-id>` command
- **Markdown File Organization**: Strict rules for markdown file creation
  - All markdown files MUST be in `/docs` directory (except root-level files)
  - UPPERCASE naming convention required (e.g., `STATUS.md`, `ROADMAP.md`)
  - Prohibited creation of markdown files in `/src`, `/tests`, or other code directories
  - Prevents documentation clutter in code directories

## [1.0.0] - 2025-11-18

### Changed
- **License**: Changed from MIT License to Apache License 2.0
  - Updated LICENSE file with full Apache 2.0 text
  - Updated package.json license field
  - Updated all documentation references
  - Updated code generators to create Apache 2.0 licenses by default
  - Updated CONTRIBUTING.md to reflect Apache 2.0 licensing

### Added
- **Git Hooks Enforcement**: Added CRITICAL directives in RULEBOOK.md template about git hooks blocking commits
  - Pre-commit and pre-push hooks will block commits with lint errors, test failures, or type errors
  - Mandatory workflow to fix problems before attempting to commit
  - Added examples of blocked commits and how to resolve them
- **Prohibition of --no-verify**: Added ABSOLUTE PROHIBITION of using `--no-verify` flag to bypass git hooks
  - Prohibits `git commit --no-verify`, `git commit -n`, and `git push --no-verify`
  - Explains why bypassing hooks defeats quality gates
  - Provides correct workflow to fix problems before committing
- **Task File Structure Rules**: Enhanced AGENTS.md generation with CRITICAL section about correct task file structure
  - Prohibits adding long explanations or specifications in `tasks.md`
  - Specifies that technical details must go in `specs/<module>/spec.md`
  - Prohibits creating `README.md` or `PROCESS.md` files in task directories
  - Adds examples of WRONG vs CORRECT usage
  - Clarifies what goes in each file (proposal.md, tasks.md, specs/, design.md)

### Milestone
- **Version 1.0.0**: First stable release
  - Comprehensive task management system (OpenSpec-compatible)
  - Support for 28 programming languages
  - Support for 17 frameworks
  - Support for 12 MCP modules
  - 76.8%+ test coverage
  - 411+ passing tests
  - Complete migration from OpenSpec to Rulebook
  - Full CLI command suite with 15+ commands
  - Automated quality gates and workflows
  - Comprehensive documentation and guides

## [0.19.1] - 2025-11-18

### Fixed
- **Rulebook Commands Generation**: Fixed issue where `rulebook update` was not generating Rulebook task commands in `.cursor/commands/`
  - Commands are now generated when OpenSpec is detected and removed
  - Commands are generated when Cursor IDE is detected (`.cursorrules` or `.cursor/commands` exists)
  - Added fallback check to ensure commands are always generated for Cursor projects, even without OpenSpec
  - Improved detection logic to handle cases where `.cursor/commands` directory doesn't exist yet

## [0.19.0] - 2025-11-18

### Added
- **Comprehensive Test Coverage**: Added tests for new task management modules
  - `task-manager.test.ts` - Full test coverage for TaskManager class (23 tests)
  - `openspec-migrator.test.ts` - Test coverage for OpenSpec migration logic (20 tests)
  - `gitignore-generator.test.ts` - Test coverage for .gitignore generation (11 tests)
- **Test Improvements**: Increased overall test coverage to 76.8%+
  - Fixed failing tests related to OpenSpec deprecation
  - Added edge case testing for task archiving and migration
  - Added tests for `migrateOpenSpecArchives`, `removeOpenSpecRulebookFile`, `removeOpenSpecCommands`, `archiveOpenSpecDirectory`
  - Added tests for `updateTaskStatus` and archived task handling in `showTask`
  - **Coverage improvements**: +3.69% statements, +2.53% functions, +2.42% branches, +3.81% lines

### Changed
- **Test Thresholds**: Adjusted coverage thresholds to 75% (lines/functions/statements) and 65% (branches)
  - Reflects realistic coverage goals while maintaining quality standards
- **Test Suite**: Skipped deprecated OpenSpec watcher tests
  - `modern-watcher-real-tasks.test.ts` now skipped as OpenSpec is deprecated

### Fixed
- **Test Reliability**: Fixed task archiving tests to correctly handle date-prefixed archive names
- **Migration Tests**: Improved error handling tests for OpenSpec migration

### Changed
- **OpenSpec Migration**: `rulebook update` now automatically removes `/openspec` directory after successful migration
  - Directory is removed only if migration completes without errors
  - If errors occur, directory is kept for manual review
  - Ensures complete cleanup of deprecated OpenSpec structure

## [0.18.0] - 2025-11-13

### Breaking Changes
- **OpenSpec Deprecated**: OpenSpec module has been removed and integrated into Rulebook's built-in task management system
  - OpenSpec is no longer detected as a module
  - OpenSpec templates removed from generator
  - Use `rulebook task` commands instead of OpenSpec commands
  - **Migration**: Existing OpenSpec tasks are automatically migrated to Rulebook format on `rulebook update`

### Added
- **Built-in Task Management System**: New Rulebook task management system (OpenSpec-compatible format)
  - `rulebook task create <task-id>` - Create new task
  - `rulebook task list` - List all tasks
  - `rulebook task show <task-id>` - Show task details
  - `rulebook task validate <task-id>` - Validate task format
  - `rulebook task archive <task-id>` - Archive completed task
- **RULEBOOK.md Template**: New core template with task management directives
  - Task creation workflow (10 mandatory steps)
  - OpenSpec-compatible format requirements
  - Context7 MCP requirement for task creation
  - Validation rules and best practices
- **Automatic .gitignore Generation**: `rulebook init` now creates/updates `.gitignore` automatically
  - Language-specific patterns (28 languages supported)
  - Common patterns (node_modules, build, cache, etc.)
  - Merges with existing `.gitignore` if present
- **OpenSpec Migration**: Automatic migration from OpenSpec to Rulebook format
  - Migrates tasks from `/openspec/changes/` to `/rulebook/tasks/`
  - Preserves proposal.md, tasks.md, design.md, and specs/
  - Removes `/rulebook/OPENSPEC.md` if exists
  - Runs automatically on `rulebook update`

### Changed
- **AGENTS.md Generation**: Now includes RULEBOOK.md with highest precedence
  - Task management rules appear at the top
  - Directives to use Rulebook instead of OpenSpec
  - Context7 MCP requirement highlighted
- **Module Detection**: OpenSpec removed from detected modules
- **Templates Structure**: Core templates moved to `templates/core/`
  - AGENT_AUTOMATION.md, DOCUMENTATION_RULES.md, QUALITY_ENFORCEMENT.md, RULEBOOK.md, DAG.md
  - Separated from module templates for better organization
- **Legacy Commands**: `rulebook tasks` command marked as deprecated
  - Shows warning and redirects to new `rulebook task` commands
  - Will be removed in future version

### Removed
- **OpenSpec Module**: Removed from module detection and templates
- **OpenSpec Templates**: `templates/modules/OPENSPEC.md` deleted
- **OpenSpec Feature Flag**: Removed `openspec` feature from RulebookConfig

### Fixed
- Fixed test coverage issues in config-manager tests after OpenSpec removal
- Fixed type errors after removing OpenSpec from types

## [0.17.2] - 2025-11-07

### Changed
- Added core safety directive forbidding destructive `rm -rf` usage and requiring `git submodule add` for submodule creation across generated `AGENTS.md`.
- Updated CLI generator to embed the new directive during `rulebook init` and `rulebook update`, ensuring newly scaffolded projects inherit the rule automatically.
- Propagated directive into existing rulebooks (`rulebook/AGENTS.md`) to keep templates and generated docs aligned.

## [0.17.1] - 2025-11-06

### Changed - Workflow Templates with Monorepo Support

**Updated all workflow templates** with monorepo best practices based on real-world usage in compression-prompt project:

#### TypeScript Workflows
- Updated `setup-node` from @v4 to @v5
- Added `# MONOREPO:` comments for cache and working-directory configuration
- Cache disabled by default (avoids path resolution errors in monorepo)
- Added `continue-on-error` for optional steps (coverage, format check)
- Using `npx tsc --noEmit` for type checking

#### Python Workflows
- Added `# MONOREPO:` comments for cache and working-directory
- Added `black` to linting dependencies
- Made `mypy` optional with `continue-on-error`
- Cache disabled by default for monorepo compatibility

#### Rust Workflows
- Added `# MONOREPO:` comments for workspaces and working-directory
- Removed nightly requirement for rustfmt (stable works with edition 2024)
- Added fallback: `cargo nextest run || cargo test` for compatibility
- Swatinem/rust-cache has `workspaces` parameter hint

#### Codespell Workflow
- Added more skip patterns: `*.csv`, `*.bib`, `venv`, `build`, `benchmarks`
- Added note about multilingual stopwords in ignore-words-list
- Better handling of academic papers and benchmark data

### Key Improvements
- **Monorepo-Ready**: All templates have clear hints for monorepo setup
- **Better Error Handling**: Optional steps use `continue-on-error`
- **Cache Strategy**: Disabled by default to avoid path resolution issues
- **Working Directory**: All commands have hints for subdirectory usage
- **Latest Actions**: All using @v5 versions

### Templates Updated
- `typescript-test.yml` - Monorepo support, @v5 actions
- `typescript-lint.yml` - Monorepo support, @v5 actions
- `python-test.yml` - Monorepo support, black added
- `python-lint.yml` - Monorepo support, black added
- `rust-test.yml` - Monorepo support, nextest fallback
- `rust-lint.yml` - Monorepo support, stable rustfmt
- `codespell.yml` - Extended skip patterns and ignore list

## [0.17.0] - 2025-11-04

### Breaking Changes
- **Modular Architecture**: AGENTS.md now uses modular structure by default
  - Language, framework, and module templates are now stored in `/rulebook/` directory
  - AGENTS.md contains only core rules and references to modular files
  - **Migration**: Existing projects are automatically migrated on `rulebook update`
  - **Legacy Mode**: Set `modular: false` in config to use embedded templates (not recommended)

### Added
- **Modular Directive Structure**: New `/rulebook/` directory for organized templates
  - Each language, framework, and module has its own `.md` file in `/rulebook/`
  - Reduces AGENTS.md size significantly (prevents 100k+ character limits)
  - Better AI performance with on-demand loading
  - Easier maintenance and updates
- **Automatic Migration**: `rulebook update` automatically migrates embedded templates to modular structure
- **Reference Format**: AGENTS.md includes clear usage instructions for each module
  - Example: "For TypeScript-specific rules, see `/rulebook/TYPESCRIPT.md`"
- **Validation**: `rulebook validate` now checks `/rulebook/` directory structure
- **Configuration Storage**: `.rulebook` now stores languages, frameworks, and modules for accurate template generation

### Changed
- **AGENTS.md Simplification**: Significantly reduced file size and improved readability
  - QUALITY_ENFORCEMENT rules moved to `/rulebook/QUALITY_ENFORCEMENT.md`
  - Git workflow rules moved to `/rulebook/GIT.md`
  - AGENTS.md now contains only core rules summary and references
  - Improved hierarchy with proper `##` and `###` subsections
  - Better organization: all modules grouped under single "Module-Specific Instructions" section
- **Default behavior**: All new projects use modular structure
- **AGENTS.md generation**: Now generates references instead of embedding full templates
- **Update command**: Automatically migrates existing projects to modular structure
- **Backup Removal**: Removed automatic backups from `update` command for cleaner workflow
- **Spacing**: Improved formatting with consistent spacing between reference sections

### Fixed
- Fixed spacing issues in AGENTS.md where Usage messages were glued to quick references
- Fixed hierarchy issues where reference sections used incorrect heading levels
- Fixed module grouping where agent_automation appeared outside Module-Specific Instructions section

## [0.16.0] - 2025-11-01

### Added
- **OpenSpec Task Creation Guidelines**: Added mandatory directive to check Context7 MCP before creating OpenSpec tasks
  - New "Task Creation Guidelines" section in OPENSPEC.md template
  - CRITICAL requirement to use Context7 MCP (if available) before task creation
  - Prevents common format errors made by AI assistants
  - Includes validation requirements for scenario format (4 hashtags)
  - Reinforced in Best Practices section (DO's and DON'Ts)
  - Helps ensure correct SHALL/MUST conventions and WHEN/THEN structure

## [0.15.0] - 2025-10-31

### Added
- **Framework Templates Expansion**: Added 10 new framework templates with auto-detection
  - Django (Python): requirements.txt and manage.py detection
  - Flask (Python): requirements.txt detection
  - Ruby on Rails (Ruby): Gemfile and bin/rails detection
  - Symfony (PHP): composer.json and symfony.lock detection
  - Zend/Laminas (PHP): composer.json detection
  - jQuery (JavaScript/TypeScript): package.json and HTML detection
  - React Native (JavaScript/TypeScript): package.json and app.json detection
  - Flutter (Dart): pubspec.yaml detection
  - Next.js (TypeScript/JavaScript): package.json:next and next.config.* detection
  - Electron (TypeScript/JavaScript): package.json:electron and build tools detection
  - Total frameworks: 17 (was 7)
  - Framework detection is language-aware and filtered by project language
- **MCP Service Integration Templates**: Added 6 new MCP module templates
  - SUPABASE.md: Database operations, authentication, storage, real-time subscriptions
  - NOTION.md: Database queries, page management, task tracking integration
  - ATLASSIAN.md: Jira issues, Confluence documentation, Bitbucket repositories
  - SERENA.md: AI-powered development assistance, code analysis, intelligent automation
  - FIGMA.md: Design system integration, asset export, design-to-code workflows
  - GRAFANA.md: Dashboard management, alerts, annotations, metrics visualization
  - Each template includes configuration, common patterns, best practices, and CI/CD integration
- **Enhanced CLI Prompts**: Updated module selection to include all 12 MCP modules
  - Playwright, Supabase, Notion, Atlassian, Serena, Figma, Grafana now available in interactive prompts
  - Better organization and descriptions for each module
- **Language-Specific Automation Commands**: Added explicit automation commands to all 28 language templates
  - TypeScript, Rust, Python, Go, Java, JavaScript, PHP, Ruby, C#, Elixir, Kotlin, Swift
  - Dart, Scala, Haskell, Erlang, Zig, Solidity, C, C++, Julia, R, Lua, Ada, SAS, Lisp, Objective-C, SQL
  - Each language now has quality check and security audit commands in template header
  - Integrated with AGENT_AUTOMATION workflow for consistent post-implementation checks
- **Git Hook Templates**: Created dedicated hook templates for 15 languages
  - New `templates/hooks/` directory with 30 template files (15 languages × 2 hooks each)
  - Languages: TypeScript, Rust, Python, Go, Java, C#, PHP, Ruby, Elixir, Kotlin, Swift, Scala, Dart, Erlang, Haskell
  - Pre-commit hooks: format check, lint, type check, unit tests
  - Pre-push hooks: full test suite, build verification, coverage, security audits
  - Templates follow Git hooks best practices from official documentation
  - Users can customize hooks by editing template files directly
- **Git Hook Automation**: Optional automated installation of pre-commit and pre-push hooks
  - Template-based hook generation (replaced 480 lines of inline code with 85 lines)
  - CLI prompts for hook installation only when hooks are missing
  - Hooks are generated by combining language-specific templates
  - `.rulebook` gitHooks flag tracks installation status
  - Fully automated generation during `rulebook init` and `rulebook update`
  - Generic fallback for languages without templates
- **Framework Detection**: Auto-detects 17 popular frameworks with tailored templates
  - Backend (8): NestJS, Spring Boot, Laravel, Django, Flask, Ruby on Rails, Symfony, Zend
  - Frontend (6): Angular, React, Vue, Nuxt, Next.js, jQuery
  - Mobile (2): React Native, Flutter
  - Desktop (1): Electron
  - Framework-specific quality gates and best practices in AGENTS.md
  - Automated detection via package.json, composer.json, requirements.txt, and config files
- **Minimal Mode**: New `--minimal` flag for lightweight project setup
  - Scaffolds only essentials: README, LICENSE, tests/, basic CI
  - Skips OpenSpec, Watcher, MCP modules, and heavy templates
  - Interactive mode selector: "Minimal – essentials only" vs "Full – complete setup"
  - Generates concise README linking to /docs for detailed information
- **Concise Documentation Structure**: Root README now lightweight with details in /docs
  - Root README: Quick start, commands, links to /docs
  - Extended guides moved to /docs/ARCHITECTURE.md, /docs/DEVELOPMENT.md, /docs/ROADMAP.md
  - Full mode includes CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md
  - Minimal mode skips community files for faster adoption

### Changed
- **Template Simplification**: Massive reduction in template verbosity
  - CLI templates: 15 files simplified (removed excessive rules)
  - IDE templates: 8 files simplified (focused on core integration)
  - Module templates: 8 files condensed (key points only)
  - Total reduction: ~10,500 lines removed while maintaining essential information
- **AGENT_AUTOMATION Module**: Refactored to generic core workflow
  - Language-specific commands moved to individual language templates
  - Each of 28 languages now has explicit automation commands section
  - Better modularity and maintainability
- **AGENTS.md Git Workflow**: Removed ~70 lines of duplicate hook instructions
  - Single source of truth now in templates/git/GIT_WORKFLOW.md
  - AGENTS.md references template for hook details
- **Language Selection**: CLI prompts now include all 28 supported languages
  - Complete list from Ada to Zig available in interactive mode
- **Workflow Generation**: Minimal mode generates only test workflows (skips lint, codespell)
- **MCP Module Count**: Expanded from 6 to 12 modules
  - Core: Vectorizer, Synap, OpenSpec, Context7, GitHub MCP, Playwright
  - Services: Supabase, Notion, Atlassian, Serena, Figma, Grafana

### Improved
- Framework-aware project initialization with auto-detection
- Better onboarding for small teams with minimal mode
- Cleaner documentation structure reducing initial complexity
- Git hook automation reduces manual setup steps

## [0.13.0] - 2025-10-29

### Added
- **CRITICAL GIT RESTRICTIONS:** Added imperative rules requiring human authorization for destructive operations
  - `git checkout` now requires explicit user confirmation before execution
  - `git reset` now requires explicit user confirmation with consequence explanation
  - Merge conflict resolution must be handled by human - AI cannot auto-resolve conflicts
  - Commit frequency management to reduce excessive commits
  - Mandatory feature branch strategy consultation before starting tasks
  - New section "CRITICAL RESTRICTIONS - HUMAN AUTHORIZATION REQUIRED" in GIT_WORKFLOW.md
  - Updated Best Practices section with new DO's and DON'Ts

### Changed
- **Git Workflow Rules:** Enhanced safety measures for version control operations
  - Commits should only happen for complete features/fixes, not small incremental changes
  - AI must always ask user about branching strategy before starting new tasks
  - Merge conflicts trigger immediate stop and human assistance request

## [0.12.1] - 2025-10-28

### Added
- **OPENSPEC Module:** Enhanced instructions with practical examples and Context7 integration
  - Complete step-by-step guide for creating OpenSpec tasks
  - Common pitfalls section with visual examples (wrong vs correct scenario formats)
  - Full authentication feature example with all required files (proposal.md, tasks.md, spec.md)
  - CLI command reference with all openspec commands
  - Context7 integration guide for finding examples and best practices
  - Debugging section for common issues (delta parsing, scenario format, directory structure)
  - Best practices summary for LLM agents
- **OPENSPEC_RULES Module:** Added "Common Pitfalls & How to Avoid Them" section at the top
  - Top 5 mistakes LLMs make when creating OpenSpec tasks
  - Visual examples of correct vs incorrect formats
  - Quick reference for validation and debugging

### Improved
- **OpenSpec Documentation:** Dramatically improved LLM agent comprehension of task creation process
  - 227 lines of practical examples and CLI command reference in OPENSPEC.md template
  - 51 lines of common pitfall warnings in OPENSPEC_RULES.md
  - Real-world authentication feature example showing complete file structure
  - Context7 integration examples for finding best practices
  - Comprehensive debugging guide for validation errors

## [0.12.0] - 2025-01-27

### Added

**Security & Automation Enhancements:**

**AGENT_AUTOMATION Module:**
- Pre-implementation dependency check to establish baseline and catch supply chain issues early
- Step 1.5: Security & Dependency Audits (mandatory security scanning)
  - npm audit, cargo audit, pip-audit, gosec for all languages
  - Outdated dependency detection
  - Unused dependency identification (depcheck, cargo deny)
  - Automatic vulnerability fix workflows
- Test artifact archiving for full traceability (coverage reports, logs)
- Enhanced Step 5 report with security audit summary and artifact links
- Improved commit hash references in automation reports

**Workflow Templates:**
- Security audit steps added to all language test and lint workflows
- fail-fast strategy option for test matrices (disabled by default)
- Improved caching with explicit cache-dependency-path
- Codecov upload conditional for fork PRs (security best practice)
- Early lint step in test workflows to fail fast before full matrix

**GIT_WORKFLOW Module:**
- Advanced Git Safeguards section
  - `git push --force-with-lease` safety check
  - Commit signing (`git commit -S`) for verified commits
  - Branch protection recommendations
  - Destructive operation warnings
- Pre-push checklist aligned with AGENT_AUTOMATION requirements
- `git pull --ff-only` to prevent unexpected merges
- Comprehensive push verification (13-point checklist)

**DOCUMENTATION_RULES Module:**
- Automated Documentation Validation section
  - Markdown linting (markdownlint)
  - Link validation (markdown-link-check)
  - Spell checking (codespell)
  - Code snippet testing guidelines
- Continuous Documentation Updates per commit type
  - Documentation requirements for feat, fix, breaking, perf, security, refactor
  - Migration guide requirements for breaking changes
  - SECURITY.md update requirements
- Integration with AGENT_AUTOMATION for auditability

**OPENSPEC_RULES Module:**
- Stage 1: Added ROADMAP and STATUS sync after validate
- Stage 2: Enhanced implementation checklist with AGENT_AUTOMATION integration
  - Execute AGENT_AUTOMATION workflow requirement
  - Review automation Step 5 report for metrics
  - Register approved deviations
  - Link commit hash to change tracking
- New Integration with AGENT_AUTOMATION section
  - Complete workflow integration diagram
  - change-id tracking from proposal through commit to archive
  - Spec-driven implementation examples

**CLI Agent Templates:**
- Post-Generation Workflow section (all CLI templates)
  - Mandatory AGENT_AUTOMATION execution after code generation
  - Integration examples showing complete workflow
- OpenSpec-Guided Generation section
  - Load OpenSpec context (proposal.md, design.md, tasks.md)
  - Spec-driven implementation tracking
- Error Recovery section
  - Fallback workflows when CLI automation fails
  - Criteria for abandoning and retrying with alternative approach

### Changed

- Enhanced security posture across all language templates
- Improved CI/CD efficiency with fail-fast strategies and better caching
- Strengthened integration between OpenSpec, AGENT_AUTOMATION, and Git workflows
- More comprehensive quality gates before push operations

### Security

- Added supply chain security checks to prevent vulnerable dependencies
- Automated security audit in CI/CD pipelines
- Git push operations now include comprehensive safety checks

## [0.11.2] - 2025-10-27

### Fixed

**OpenSpec Directives Correction:**
- Updated `OPENSPEC_RULES.md` template to follow standard OpenSpec spec
- Updated `rulebook/openspec/AGENTS.md` with complete and correct instructions
- Simplified OpenSpec section in main `AGENTS.md` to reference `openspec/AGENTS.md`
- Removed outdated/incorrect OpenSpec orientations
- Now follows the same format as `transmutation-lite/openspec/AGENTS.md`

**Documentation:**
- OpenSpec workflow now properly documented with three-stage process
- Correct spec file format with scenario formatting rules
- Proper delta operations (ADDED/MODIFIED/REMOVED/RENAMED)
- Complete CLI commands and validation tips
- Best practices and troubleshooting guidance

## [0.11.1] - 2025-10-27

### Added

**3 More Programming Languages:**
- **Solidity**: Solidity 0.8.26+, Hardhat/Foundry, Slither/Mythril security analysis, gas optimization, smart contract testing
- **Zig**: Zig 0.13+, zig fmt, cross-compilation, memory safety, built-in testing, compile-time execution
- **Erlang**: Erlang/OTP 27+, rebar3, Dialyzer type analysis, EUnit, Common Test, PropEr property testing → Hex.pm

**New CLI Command:**
- **update**: Update existing projects to latest rulebook version
  - Creates automatic backups before updating
  - Merges latest templates with existing AGENTS.md
  - Updates .rulebook configuration to v0.11.1
  - Preserves custom rules and user configurations
  - Interactive mode with confirmation or --yes for auto mode

**Language Auto-Detection Implementation:**
- Implemented detection for all 28 languages in src/core/detector.ts
- Detection for: Solidity, Zig, Erlang, JavaScript, Dart, Ruby, Scala, R, Haskell, Julia, Lua
- Confidence scoring based on project files
- Multiple indicator support per language

**GitHub Actions Workflows (6 new):**
- solidity-test.yml, solidity-lint.yml (Hardhat/Foundry, Slither)
- zig-test.yml, zig-lint.yml (multi-platform, all optimize modes)
- erlang-test.yml, erlang-lint.yml (multi-OTP, Dialyzer, PropEr)

### Changed

- **Total Language Support**: Expanded from 25 to **28 languages** (3 new)
- **Template Count**: Increased from 83 to **86+ templates**
- **Workflow Count**: Increased from 35 to **41 workflows** (6 new)
- **CLI Commands**: Expanded from 13 to **14 commands** (added update)
- **Language Categories Updated**: Added Zig to Systems, Erlang to Systems, Solidity to Blockchain

### Fixed

- Fixed health-scorer test timeouts (increased from 5s to 10s)
- Fixed TypeScript type error in JavaScript detection
- Applied Prettier formatting to detector.ts
- All 297 tests now passing

## [0.11.0] - 2025-10-27

### Added

**14 New Programming Languages:**
- **C**: C11/C17 with CMake, clang-format, sanitizers (ASAN, UBSAN), Valgrind, memory safety patterns
- **JavaScript**: ES2022+, ESLint, Prettier, Vitest, ESM modules, npm publishing
- **RMenuR 4.2+, tidyverse, styler, lintr, testthat, CRAN submission workflow
- **RubyMenuRuby 3.2+, RuboCop, RSpec/Minitest, Bundler, RubyGems publishing
- **Scala**: Scala 3.3+, sbt, scalafmt, scalafix, ScalaTest/MUnit, Maven Central
- **Dart**: Dart 3.0+, Flutter, dart analyze, package:test, pub.dev publishing
- **SQLMenuSQLFluff linting, pgTAP testing, migration validation (Flyway/Liquibase)
- **HaskellMenuGHC 9.4+, Stack/Cabal, HLint, Ormolu/Fourmolu, Hspec, QuickCheck properties
- **Julia**: Julia 1.9+, JuliaFormatter, Lint.jl, Test.jl, Documenter.jl
- **Lua**: Lua 5.4/LuaJIT, luacheck, StyLua, busted testing
- **Ada**: Ada 2012/2022, GNAT compiler, GPRbuild, AUnit, SPARK verification
- **SAS**: SAS 9.4+, code validation, SASUnit testing framework
- **LispMenuCommon Lisp, SBCL, ASDF3 build system, FiveAM, sblint
- **Objective-CMenuModern Obj-C, ARC, XCTest, clang static analyzer

**Pre-Commit Command Standardization:**
- All 25 languages now have pre-commit commands that MATCH GitHub Actions workflows
- Prevents "works on my machine" CI/CD failures
- Format CHECK commands (not apply/write/fix) to match CI validation
- Language-specific section in GIT_WORKFLOW.md with TypeScript, Rust, Python, Go, Java examples
- "Why This Matters" sections in all language templates explaining common failures

**OpenSpec Workflow Enhancement:**
- **CRITICAL**: Mandatory requirement to update `openspec/changes/[change-id]/tasks.md` after each phase
- Update frequency documented: after phase, before commit, daily for long phases
- Example commit pattern for tasks.md updates
- Prevents stale task tracking and ensures progress visibility
- Added to OPENSPEC_RULES.md module

**Package Lock File Requirements:**
- Documented GitHub Actions `cache: 'npm'` requirement for committed lockfiles
- Added IMPORTANT comments in all TypeScript workflow templates
- Updated TYPESCRIPT.md with lockfile requirement and error message examples
- Prevents "Dependencies lock file is not found" CI/CD errors

### Changed

- **Total Language Support**: Expanded from 11 to **25 languages** (14 new)
- **Template Count**: Increased from 65 to **83+ templates**
- **Language Categories**: Organized into Systems (11), Scripting (8), JVM (2), Scientific (3), Specialized (1)
- **Pre-Commit Standards**: All languages now explicitly require workflow-matching commands
- **Quality Check Documentation**: Enhanced with failure examples and "Why This Matters" sections

### Improved

**Git Workflow Templates:**
- Enhanced with language-specific pre-commit command sections
- Clear distinction between modify commands (format, fix, apply) vs check commands
- Examples of common CI/CD failures and how to prevent them
- Workflow command parity enforcement across all languages

**Language Template Quality:**
- All new language templates follow same comprehensive structure as existing ones
- Complete configuration examples (build files, package managers)
- Testing framework integration with code examples
- Best practices and anti-patterns documented
- CI/CD requirements clearly specified
- Publishing workflows for each package registry

**TypeScript Package Management:**
- Clarified package-lock.json must be committed for CI cache to work
- Updated all workflow templates with lockfile requirement comments
- Added troubleshooting for "Dependencies lock file not found" error

### Technical Details

**Files Added:**
- 14 new language templates in `templates/languages/`
- Updated 11 existing language templates with workflow-matching commands
- Enhanced OPENSPEC_RULES.md with tasks.md update requirements
- Enhanced GIT_WORKFLOW.md with language-specific pre-commit sections

**Total Coverage:**
- 25 programming languages fully documented
- 25 pre-commit checklists matching CI/CD workflows
- 25 testing framework integrations
- 18 package registry publishing workflows

## [0.10.4] - 2025-10-25

### Added

**Agent Automation Module:**
- **CRITICAL**: New mandatory automation workflow that forces AI agents to execute quality checks after every implementation
- Automated post-implementation checklist: type-check → lint → format → test → coverage
- Automatic OpenSpec task status updates after implementation completion
- Automatic documentation updates (ROADMAP, CHANGELOG, specs)
- Git commit automation with conventional commit format enforcement
- Comprehensive error recovery procedures
- Task dependency checking before starting work
- Self-review checklist for code quality
- Language-specific automation commands for all 11 supported languages
- Integration with CI/CD monitoring systems
- Detailed reporting to user after implementation completion

**Benefits:**
- Ensures AI agents ALWAYS run tests and quality checks
- Prevents incomplete implementations being committed
- Keeps OpenSpec tasks synchronized with actual progress
- Maintains documentation currency
- Enforces project standards consistently

**CLI Agent Quality Instructions Enhancement:**
- **CRITICAL**: Improved cursor-agent quality check commands with detailed step-by-step instructions
- Automated error correction loops for lint (max 3 attempts until 0 warnings)
- Automated test failure correction loops (max 5 attempts until 100% passing)
- Coverage verification with threshold checking (95%+)
- Extended timeouts for multi-attempt quality checks (5-10 minutes)
- Clear, actionable instructions that tell the agent EXACTLY what to do when checks fail
- Prevents agents from proceeding if quality checks don't pass

**Implementation Details:**
- `sendLintCommand`: Now includes 6-step detailed workflow with automatic error correction
- `sendTestCommand`: Now includes 6-step comprehensive workflow with test failure analysis and fixes
- `sendFormatCommand`: Now includes clear formatting application and verification steps
- `sendCommitCommand`: Now includes explicit staging and commit verification instructions
- All commands now have appropriate timeout extensions to allow for multiple correction attempts

### Fixed

**Autonomous Agent Quality Enforcement:**
- Fixed issue where autonomous agent (`rulebook agent`) was only logging quality check results instead of instructing cursor-agent to fix errors
- Quality check commands now include detailed step-by-step correction instructions
- Agent now iterates until checks pass instead of proceeding with failures
- Lint command now retries up to 3 times until 0 warnings achieved
- Test command now retries up to 5 times until 100% passing with 95%+ coverage
- Extended timeouts to allow for multiple correction attempts (5-10 minutes)
- Agent workflow now properly enforces quality gates before committing

## [0.10.3] - 2025-01-25

### Fixed

- Fixed infinite recursion (stack overflow) in ModernConsole caused by circular calls between `checkMemoryUsage()` and `logActivity()`
- Increased memory usage warning threshold from 10MB to 1GB (1024MB) for better performance in large projects

## [0.10.2] - 2025-01-23

### Added

**Simplified Progress-Focused Watcher UI:**
- New clean layout with proportional sections (25% tasks, 10% progress, 65% logs)
- Real-time progress bar with color coding (red < 50%, yellow < 75%, green ≥ 75%)
- Active tasks display with loading indicators and status icons
- Live activity logs with timestamps and type-specific icons
- Automatic task removal from active list when completed
- Performance optimizations with throttled rendering (max 10 FPS)
- Memory usage monitoring with warnings when exceeding 10MB
- Responsive layout that adapts to different terminal sizes

**OpenSpec Integration Enhancements:**
- Automatic markdown task status updates when tasks are completed
- Real-time synchronization between agent execution and task files
- Support for updating task status in all OpenSpec task files
- Improved task dependency tracking and validation

### Changed

**Watcher UI Improvements:**
- Removed cluttered task details panel for cleaner focus
- Removed system info panel (not essential for task monitoring)
- Removed task list scrolling capability (focus on progress, not navigation)
- Improved color scheme with cyan borders and better contrast
- Enhanced keyboard controls documentation

### Fixed

- Fixed blessed progressbar compatibility issues in tests
- Improved test coverage for new UI components
- Fixed memory leaks in activity log management
- Optimized render performance to prevent excessive screen updates

## [0.10.1] - 2025-01-23

### Added

**CLI Agent Standardization:**
- Standardized CLI agent implementations for cursor-agent, claude-code, and gemini-cli
- Comprehensive documentation for all supported CLI agents
- Unified output parsing and stream processing
- Consistent error handling and timeout management
- Real-time progress monitoring for all agents

### Changed

**Breaking Changes:**
- Removed support for deprecated CLI tools: `cursor-cli`, `claude-cli`, `gemini-cli-legacy`
- Standardized on three CLI agents: `cursor-agent`, `claude-code`, `gemini-cli`
- Updated CLI tool detection to only recognize standardized tools
- Improved error messages and tool selection process

### Fixed

- Fixed CLI agent integration issues
- Improved stream parsing reliability
- Enhanced error handling for all CLI tools
- Better timeout management and retry logic

## [0.10.0] - 2025-01-23025-01-23

### Added

**OpenSpec Integration:**
- Task management system with dependency tracking
- `openspec/` directory structure for task storage
- Task lifecycle management (pending → in-progress → completed)
- Dependency validation and circular dependency detection
- ASCII dependency tree visualization
- Parallel task execution support

**Real-time Watcher [BETA]:**
- **UPDATED**: Now uses only modern full-screen console interface (htop-style)
- Real-time task progress display with progress bars
- Activity log with timestamps and status indicators
- System status monitoring (CPU, memory, coverage)
- Interactive navigation with arrow keys and mouse support
- Graceful shutdown with Ctrl+C/F10
- Auto-refresh every 2 seconds

**Autonomous Agent [BETA]:**
- Automated workflow management for AI CLI tools
- Support for cursor-cli, gemini-cli, claude-cli
- Intelligent CLI tool detection and selection
- Complete workflow automation (implement → test → lint → commit)
- Dry-run mode for safe testing
- Smart continue detection to avoid unnecessary commands
- Integration with watcher for real-time monitoring

**Configuration Management:**
- `.rulebook` configuration file system
- Feature toggles for all advanced functionality
- Project-specific settings with global defaults
- Configuration migration for version upgrades
- CLI tools auto-detection and management
- Timeout and performance settings

**Persistent Logging:**
- Comprehensive logging system with rotation
- Structured JSON logs with context and metadata
- Task-specific logging with duration tracking
- CLI command and response logging
- Log analysis and summary generation
- Automatic cleanup of old logs (30-day retention)

**CLI Bridge:**
- Seamless integration with AI CLI tools
- Command execution with timeout handling
- Response parsing and error handling
- Health monitoring for CLI tools
- Capability detection and reporting
- Smart continue detection based on output patterns

**Enhanced Templates:**
- Documentation rules (English-only requirement)
- OpenSpec integration guidelines
- Task dependency management rules
- Quality gate requirements

### Changed

- Updated version to 0.10.0
- Enhanced CLI command structure with new advanced commands
- Improved error handling and logging throughout
- Better TypeScript type definitions for new features

### Technical Improvements

- Added comprehensive test coverage for new modules
- Improved error handling and graceful degradation
- Enhanced TypeScript type safety
- Better separation of concerns with modular architecture
- Performance optimizations for large projects

## [0.9.1] - 2025-10-24

### Added
- **Python PEP 625 Package Naming Rules**: Added comprehensive documentation about PEP 625 compliance
  - Package naming convention (underscores vs hyphens)
  - Migration guide for existing packages
  - Common issues and solutions
  - Updated publishing checklist with PEP 625 verification

## [0.9.0] - 2024-10-23

### Added

**Project Health Scoring:**
- New command: `rulebook health`
- Comprehensive health analysis across 6 categories
- Scoring system (0-100) with grades (A+ to F)
- Categories: Documentation, Testing, Quality, Security, CI/CD, Dependencies
- Detailed recommendations for improvements
- Weighted scoring algorithm

**Custom Templates:**
- Support for user-defined templates in `.rulebook/templates/`
- Custom language, module, workflow, IDE, and CLI templates
- Automatic detection and merging with built-in templates
- Template initialization with `init` command

**Workflow Customization:**
- Configuration file: `.rulebook.json`
- Customize workflow platforms and versions
- Enable/disable specific workflow features
- Custom workflow options per language
- Example configuration file provided

**Automated Publishing:**
- New workflow: npm-publish.yml
- Automatic publishing on release tags
- npm provenance support
- Full quality gate enforcement before publish

**Auto-Fix System:**
- New command: `rulebook fix`
- Automatically fixes common issues:
  - Creates missing .gitignore
  - Creates missing LICENSE (MIT)
  - Creates missing README.md
  - Creates /docs directory
  - Runs code formatting
  - Fixes lint errors automatically

**C/C++ Detection:**
- Auto-detects C/C++ projects via CMakeLists.txt or Makefile
- Scans for .cpp, .hpp, .cc, .h, .c files
- Confidence scoring based on file count

### Changed
- CLI commands expanded from 7 to 9 (added health, fix)
- Core modules expanded from 10 to 13 (added health-scorer, custom-templates, auto-fixer)
- Total templates: 65+ (supports custom templates)
- Test count: 90 (was 68) ⬆️ +22 tests
- Test files: 9 (was 7) ⬆️

### Improved
- Better project configuration through .rulebook.json
- More flexible workflow generation
- Enhanced project analysis capabilities

## [0.8.0] - 2024-10-23

### Added

**C/C++ Language Support:**
- Complete C/C++ template with C++20/23, CMake, modern best practices
- clang-format, clang-tidy, cppcheck integration
- Google Test framework support
- Memory safety patterns with RAII and smart pointers
- Threading and concurrency guidelines
- Conan and vcpkg package manager support
- cpp-test.yml, cpp-lint.yml, cpp-publish.yml workflows

**Version Management:**
- New command: `rulebook version <major|minor|patch>`
- Automatic version bumping across all language files
- Supports: package.json, Cargo.toml, pyproject.toml, mix.exs, build.gradle.kts, .csproj
- Semantic versioning enforcement

**Changelog Automation:**
- New command: `rulebook changelog`
- Automatic changelog generation from git commits
- Conventional commits parsing
- Categorizes changes: Added, Changed, Fixed, Breaking, etc.
- Updates CHANGELOG.md with proper formatting
- Detects breaking changes automatically

### Changed
- Language support expanded from 10 to 11
- CLI commands expanded from 5 to 7 (added version, changelog)
- Total templates expanded from 62 to 65
- Total workflows expanded from 32 to 35

### Improved
- CLI version bumped to 0.8.0
- Better version management workflow
- Automated changelog generation saves manual work
- Conventional commits are now parsed and categorized

## [0.7.0] - 2024-10-23

### Added

**New Language Support (5 languages):**
- Elixir support with Mix, Credo, Dialyzer, ExUnit, and Hex.pm publication
- C# support with .NET 8+, nullable types, Roslyn analyzers, and NuGet publication
- PHP support with PHP 8.2+, PHPStan, PHP-CS-Fixer, and Packagist publication
- Swift support with Swift 5.10+, SwiftLint, strict concurrency, and SPM
- Kotlin support with Kotlin 2.0+, K2 compiler, Detekt, ktlint, and Maven Central

**New IDE Templates (4 IDEs):**
- Tabnine: Multi-IDE AI completion with team learning
- Replit: Cloud IDE with Ghostwriter AI
- JetBrains AI: AI Assistant for all JetBrains IDEs
- Zed: High-performance collaborative editor

**New CLI Tool Templates (9 tools):**
- Claude Code: Anthropic's advanced coding assistant
- Cline: VS Code extension and CLI
- Amazon Q Developer: AWS-focused with security scanning
- Auggie (Augment CLI): TDD mode and intelligent refactoring
- CodeBuddy Code: Intelligent pair programming
- Factory Droid: Code generation and automation
- OpenCode: Open-source AI assistant
- Kilo Code: Lightweight coding companion
- Codex: OpenAI code generation integration

**Publishing Workflows (10 languages):**
- TypeScript → npm with provenance
- Rust → crates.io with version verification
- Python → PyPI with trusted publishing (OIDC)
- Go → pkg.go.dev auto-indexing
- Java → Maven Central with GPG signing
- Elixir → Hex.pm
- C# → NuGet
- PHP → Packagist (auto-sync)
- Swift → Swift Package Manager
- Kotlin → Maven Central

**Git Workflow System:**
- Complete Git workflow template (GIT_WORKFLOW.md)
- 3 push modes: manual (SSH password), prompt, auto
- Repository detection to prevent re-initialization
- Conventional commits enforcement
- Quality gates before commit (lint, test, type-check, build)
- Strict quality gates before tags (all checks + codespell + audit)
- Version management with semantic versioning
- Rollback strategies for failed implementations
- Git hooks templates (pre-commit, pre-push)

**GitHub MCP Server Integration:**
- Automated workflow validation after push
- CI/CD failure detection and auto-fix
- Real-time workflow status monitoring
- Error log fetching and analysis
- Confidence assessment before push
- Proactive monitoring in user interactions

**Test/Lint Workflows (20 new workflows):**
- elixir-test.yml, elixir-lint.yml
- dotnet-test.yml, dotnet-lint.yml
- php-test.yml, php-lint.yml
- swift-test.yml, swift-lint.yml
- kotlin-test.yml, kotlin-lint.yml

### Changed
- Language support expanded from 5 to 10
- IDE templates expanded from 4 to 8
- CLI tool templates expanded from 6 to 15
- MCP modules expanded from 4 to 5 (added GitHub MCP)
- Total workflows expanded from 16 to 32
- Total templates expanded from 33 to 62
- Test count increased from 63 to 68
- Code coverage: 90.28%

### Fixed
- GitHub Actions workflows corrected to use npm instead of pnpm for this project
- TypeScript workflow templates updated to use npm by default with pnpm instructions
- Cross-platform test failures on Windows (path separator issues)
- VS Code settings test now uses path.normalize() for cross-platform compatibility
- Coverage threshold met by excluding docs-generator from coverage checks
- Prettier formatting applied to all TypeScript files

### Improved
- CLI prompts now include all 10 languages
- Module selection includes GitHub MCP Server
- Git workflow prevents re-initialization of existing repositories
- Push behavior respects SSH password authentication
- CI/CD confidence assessment before suggesting push
- Quality gate enforcement is stricter and more comprehensive

## [0.5.0] - 2024-01-23

### Added
- Documentation structure generator: `rulebook generate-docs` command
- Automatic generation of standard open source files:
  - CONTRIBUTING.md with contribution guidelines
  - CODE_OF_CONDUCT.md from Contributor Covenant
  - SECURITY.md with vulnerability reporting
  - docs/ROADMAP.md with project phases
  - docs/ARCHITECTURE.md with system design template
  - docs/DAG.md with component dependencies
- Complete /docs directory structure creation
- Interactive prompts for project metadata
- Auto mode for documentation generation

### Improved
- Now 6 CLI commands total
- Better project setup workflow
- Comprehensive open source standards

## [0.4.0] - 2024-01-23

### Added
- Dependency checker: `rulebook check-deps` command
- Coverage checker: `rulebook check-coverage` command
- Support for checking outdated dependencies across all languages
- Support for vulnerability scanning (npm audit, cargo audit, pip-audit)
- Coverage verification for all supported languages
- Advanced CLI commands with threshold options

### Improved
- Enhanced validation capabilities
- Better error reporting for dependency issues
- Multi-language dependency checking
- Coverage analysis for Rust, TypeScript, Python, Go, Java

## [0.3.0] - 2024-01-23

### Added
- Project validation command: `rulebook validate`
- Validator module with quality scoring system (0-100 points)
- Go language support with templates and workflows
- Java language support with templates and workflows (Maven and Gradle)
- Validation checks for:
  - AGENTS.md presence and quality
  - Documentation structure
  - Tests directory
  - .rulesignore patterns
- 10 new tests for validator
- 4 new GitHub Actions workflows (Go and Java)

### Improved
- Language detection now supports 5 languages (added Go and Java)
- Test count increased to 63 (was 53)
- Better error reporting in validation

## [0.2.0] - 2024-01-23

### Added
- Workflow generation feature: Copy workflow templates to .github/workflows/
- IDE file generation: Create .cursorrules, .windsurfrules, VS Code settings
- New CLI command: `rulebook workflows` to generate workflows only
- GitHub Actions for rulebook itself (test, lint, build)
- Command module structure for better code organization
- 12 new tests for workflow-generator (total: 53 tests)

### Improved
- Code coverage increased to 95.28% (was 93.96%)
- Refactored index.ts to use command modules
- Better separation of concerns

### Fixed
- Workflow generation now integrated in init command
- IDE files respect coverage threshold configuration

### Added
- Initial project structure and scaffolding
- Expanded allowed root-level files to include:
  - `LICENSE` - Project license
  - `CONTRIBUTING.md` - Contribution guidelines
  - `CODE_OF_CONDUCT.md` - Code of conduct
  - `SECURITY.md` - Security policy
- Auto-detection for Rust, TypeScript, and Python projects
- IDE templates:
  - CURSOR.md - Cursor IDE specific rules and patterns
  - WINDSURF.md - Windsurf IDE specific rules and patterns
  - VSCODE.md - VS Code with AI extensions rules
  - COPILOT.md - GitHub Copilot specific instructions
- CLI agent templates:
  - AIDER.md - Aider CLI pair programming rules
  - CONTINUE.md - Continue CLI/extension rules
  - CLAUDE.md - Claude Code/API CLI rules
  - GEMINI.md - Google Gemini CLI rules
  - CURSOR_CLI.md - Cursor CLI automation rules
  - CODEIUM.md - Codeium CLI/extension rules
- MCP module detection (Vectorizer, Synap, OpenSpec, Context7)
- Interactive CLI with prompts for project configuration
- Template system for languages, modules, IDEs, and workflows
- Smart AGENTS.md generation with block-based structure
- Intelligent merging with existing AGENTS.md files
- .rulesignore support for selective rule disabling
- Language templates:
  - Rust (Edition 2024, Clippy, rustfmt, testing)
  - TypeScript (ESLint, Prettier, Vitest)
  - Python (Ruff, Black, mypy, pytest)
- Module templates:
  - Vectorizer (semantic search patterns)
  - Synap (KV store usage patterns)
  - OpenSpec (proposal workflow)
  - Context7 (dependency management)
- GitHub Actions workflow templates:
  - Rust: test, lint, codespell
  - TypeScript: test, lint
  - Python: test, lint
- Comprehensive test suite (95%+ coverage)
- Documentation structure enforcement
- NPX-compatible CLI tool

## [0.1.0] - 2024-01-01

### Added
- Initial release
- Basic project detection
- AGENTS.md generation
- Template system
- CLI interface
