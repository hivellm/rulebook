<!-- RULEBOOK:START -->
# Rulebook Task Management

Spec-driven task tracking for multi-session work. Managed via the `rulebook` MCP
tools (`rulebook_task`) or the CLI (`rulebook task <cmd>`) — never create task
directories by hand.

## When to use

- ✅ New features, breaking changes, architecture or performance/security work
- ❌ Small bug fixes, typos, formatting, non-breaking dependency updates — no
  task ceremony needed

## Structure

```
.rulebook/tasks/<task-id>/        # task-id: phase<N>_<kebab-name>  (e.g. phase1_add-auth)
├── proposal.md                   # Why (≥20 chars) + What Changes + Impact
├── tasks.md                      # ONLY `- [ ]` / `- [x]` checklist items
├── design.md                     # optional technical design
└── specs/<module>/spec.md        # requirements (SHALL/MUST + Given/When/Then)
```

Never create README.md, PROCESS.md, or any other file in a task directory.
In team mode (below) the task folder is `.rulebook/tasks/<handle>/<task-id>/`;
to find any task's folder, look under `.rulebook/tasks/**/<task-id>/`.

## Team mode (people sharing one repo — not Claude Code Agent Teams)

Applies only when `.rulebook/rulebook.json` has `tasks.team.enabled: true`.

- Each developer's tasks live in `.rulebook/tasks/<handle>/<task-id>/`. Task
  ids stay unique project-wide and phase numbers are one shared sequence. The
  archive stays flat (`.rulebook/archive/<date>-<task-id>/`).
- `list` shows your tasks. Use `author:"all"` (CLI `--all`) only when the
  developer asks for everyone's tasks.
- A write that answers `{error:"author-unknown", suggested, fix}`: ask the
  developer which handle to use (offer `suggested`), run the `fix` command
  (`rulebook team whoami --set <handle>`), retry. Never pick a handle silently.
- Never create a task in another handle's folder. Working on a teammate's task
  is allowed (the response carries `owner`); moving it is
  `rulebook task reassign <id> <handle>`.

## tasks.md rules

- Checklist items only — no essays. Mark `[x]` as each item completes.
- Order expresses dependencies: never start an item whose prerequisites are
  incomplete; independent items may run in any order or in parallel.
- No deferred items: implement, or explain concretely why impossible. To hand
  work off, create a follow-up task BEFORE archiving — no orphan items.
- Tasks scaffold a docs + tests tail: check the items, or archive with a
  one-line `tailWaiver` stating why they don't apply (doc-only, covered
  refactor, tooling).

## Decide or ask — never stall silently

A task blocked "for lack of definition" with the question buried in a long reply
is the failure mode this section prevents.

1. **Decide yourself** when the choice is reversible, inside the spec, and a
   competent engineer would not escalate it. Record it (`rulebook_memory
   {kind:"decision"}` if it shapes architecture; otherwise a line in design.md).
2. **Ask explicitly** when you cannot: `rulebook_task {action:"ask", taskId,
   question, options:["A — trade-off", "B — trade-off"], recommended:"A",
   blocks:"<checklist item>"}` (CLI: `rulebook task ask <id> -q ... -o ... -r ...`).
   That marks the task `blocked`, stores the question, and returns an
   `operatorPrompt` — show it to the operator as a form (AskUserQuestion in
   Claude Code) and stop working on that item. Move to an unblocked item or end.
3. **Never** set `status:"blocked"` without an open question or a `blockedBy`
   dependency — the update is refused. Never archive over an open question.
4. The operator answers with `rulebook_task {action:"answer", taskId,
   questionId, answer}` or `rulebook task answer <id>` (interactive). The task
   returns to `in-progress`; resume the blocked item. Open questions are listed
   in `rulebook_session start`, `rulebook_task {action:"questions"}` and
   `STATE.md` — check them before starting new work.

## Sessions

What was asked, which agents ran and what is open is kept per session in
`.rulebook/sessions/` (local, not committed). A task says what the work is; the
journal says where a session stopped. See `orchestration.md` section 8.

## Recurring requests become skills

Context is limited and sessions rotate, so a procedure worked out once is lost
unless it is stored where the harness reloads it: a skill.

1. Did the operator ask for this before? Check `rulebook_session start`
   (`skillCandidates`) and `rulebook_memory {kind:"learning", action:"list"}`.
2. Done it once? Capture the procedure as a learning — exact commands, files,
   how to verify — with `rulebook_memory {kind:"learning", action:"add", title,
   content}`. Capturing the **same title** again bumps its count instead of
   duplicating it.
3. Seen 2+ times? Promote: `rulebook_memory {kind:"learning", action:"promote",
   id, target:"skill"}` writes `.claude/skills/<slug>/SKILL.md` (user-owned,
   survives `rulebook update`). Tighten it into when-to-use / steps / verify.
   Next time, load the skill instead of re-deriving the work.

## Spec format

```markdown
## ADDED Requirements            # or MODIFIED / REMOVED / RENAMED
### Requirement: <Name>
The system SHALL/MUST <do something>.

#### Scenario: <Name>            # exactly 4 hashtags
Given <context>
When <action>
Then <outcome>
```

## Workflow

1. `rulebook_task {action:"create", taskId, why, what, items, impact}` (or
   `rulebook task create <task-id> --why .. --what .. --item ..`) BEFORE coding —
   the task is created complete (proposal.md + numbered tasks.md) in one call
2. Add spec deltas (`specs/<module>/spec.md`) when the change has requirements
3. `rulebook_task {action:"validate"}` — fix format errors before starting
4. Implement item by item; run type-check + lint after each significant change
5. `rulebook_task {action:"update"}` to move status: pending → in-progress → completed
6. `rulebook_task {action:"archive"}` — applies spec deltas to `/.rulebook/specs/`
   and moves the task to `.rulebook/archive/YYYY-MM-DD-<task-id>/`

## Changelog fragments

Never edit `CHANGELOG.md` directly: every branch would edit the same lines.
Each user-visible change adds one file, `.rulebook/changes/<name>.md`:

```markdown
---
type: fixed        # added | changed | deprecated | removed | fixed | security
breaking: false    # optional
---
- **Short title.** What changed for the user.
```

`rulebook changelog add --type <t> --message "<markdown>"` writes it (name
defaults to the git branch). At release, `rulebook changelog release <version>`
collects every fragment into `## [<version>] - <date>` and deletes them.

## CLI quick reference

```bash
rulebook task list | show <id> | validate <id> [--strict]
rulebook task create <id> --why .. --what .. --item .. [--item ..] [--from <file.json>]
rulebook task update <id> --status <s> | --progress <n>
rulebook task archive <id> [--yes]
rulebook task list [--all] [--author <handle>]   # team mode
rulebook team whoami [--set <handle>] | status   # team mode
rulebook changelog add --type <t> [--name <n>] [--breaking] --message ".."
rulebook changelog preview [--version <v>] | release <version> [--dry-run]
```
<!-- RULEBOOK:END -->
