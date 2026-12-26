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

## Techniques: work that comes back gets better

A technique is a kind of work this project repeats: a stage (`migration`,
`release`), a procedure, a deliverable. Its lessons live in `.rulebook/learnings/`
(committed) and climb one step each time they return:

| Seen | Where it lives | Who applies it |
|---|---|---|
| once | a lesson with its `check` | whoever reads the brief |
| 2+ | the technique's skill, `.claude/skills/<technique>/SKILL.md` | whoever loads the skill |
| again after that | a test, script or hook | the machine |

All calls are `rulebook_memory {kind:"learning", ...}`; the CLI is `rulebook learn`.

1. **Before the work**: `action:"brief", technique`. It returns the skill, the
   accepted references and the lessons not in the skill yet. Start from the
   closest reference, not from scratch or from the nearest script. Without
   `technique` it lists the names: reuse one instead of inventing a synonym, and
   name a new one with the word the operator uses for that work. A prompt that
   says the name brings the checks along by itself (session journal hook).
2. **A lesson** is recorded when the operator corrects a result, when a cause was
   hard to find, or when the same request comes back. In the same turn as the
   fix: `action:"add"` with `title` (what goes wrong, in one line), `content`
   (symptom, cause, fix, where it does not apply, the evidence), `technique`,
   `check` (concrete: a command, a measure with its limit, what to look at) and
   `proven:true` only when the fix was seen working. An unproven cause is written
   as a hypothesis. Not a lesson: what the code, a test or git already says.
3. **It returns**: `add` with the **same title** counts it and replaces the text,
   so write the whole lesson again, better.
4. **At 2+**: `action:"promote", id, target:"skill"` adds a line to the
   technique's skill (user-owned, survives `rulebook update`). Work that line
   into the step it changes and delete it: a skill is a procedure, not a diary.
   Without a technique, the learning becomes a skill of its own.
5. **It returned although the skill teaches it**: words are not holding it. Turn
   the check into a test, script or hook, or change the technique; then promote
   again. Two failures of the same kind mean the method is wrong, not the try.
6. **The operator accepted a result**: `add` with `reference:true`: the path or
   commit, what made it good, the numbers to match. Only what the operator
   accepted, never your own judgement of it.
7. **It no longer holds**: `action:"retire", id, content` with the reason. A brief
   with more than 15 open lessons needs merging, promoting and retiring.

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
