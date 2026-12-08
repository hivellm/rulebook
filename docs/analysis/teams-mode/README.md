# Team Mode — Per-Author Tasks for Shared Projects

**Date**: 2026-12-08
**Branch**: `feat/teams-mode`
**Scope**: An optional mode for projects where several developers (and their
agents) share one `.rulebook/tasks/` store. Today every task lands in one flat
folder with no author, so a team's backlog mixes everyone's work.
**Verdict**: Feasible as an **opt-in, default-off** mode (minor release, 7.6.0).
Tasks move to `tasks/<handle>/<task-id>/`. Each task's `.metadata.json` gets an
`author` field. The handle is resolved locally (env → `git config
rulebook.user` → derived from git identity → ask) and never stored in the
committed `rulebook.json`. One command, `rulebook team enable`, switches the
mode on and migrates the existing tasks, with a dry-run plan first.
`rulebook update` only *suggests* the mode; it never migrates on its own.

The hard part is not the folder move. It is the **six consumers that read
`.rulebook/tasks/` one level deep** (F-003, F-007). Without changes, they turn
every developer folder into a fake `pending` task. That includes **older
Rulebook versions on a teammate's machine** (F-022), so the whole team must
upgrade before the mode is enabled.

## Files

| File | Theme | Findings |
|---|---|---|
| [01-current-task-store.md](01-current-task-store.md) | How tasks are stored today | F-001..F-006 |
| [02-consumers-blast-radius.md](02-consumers-blast-radius.md) | Who reads tasks and what breaks | F-007..F-010 |
| [03-identity.md](03-identity.md) | Who is the author: git, env or ask | F-011..F-014 |
| [04-config-enable-update.md](04-config-enable-update.md) | Config, `team enable`, `rulebook update` | F-015..F-018, F-022 |
| [05-design-and-decisions.md](05-design-and-decisions.md) | Proposed design and open decisions | F-019..F-021, F-023 |
| [06-execution-plan.md](06-execution-plan.md) | Phased implementation | — |

## Executive summary

- **No notion of author exists today.** Tasks live in `.rulebook/tasks/<id>/`
  and nothing in `src/` reads git identity (F-001, F-002).
- **Biggest risk: fake tasks.** `listTasks`, `listTaskSummaries` (the prompt
  gate), `README.md`, `STATE.md` and `session start` treat *every* subfolder as
  a task, even one without `proposal.md` (F-003).
- **Merge-conflict hotspot.** The committed `tasks/README.md` is rewritten on
  every create/update/archive/ask/answer, with project-wide counts. With
  several developers it conflicts constantly (F-004).
- **Identity is local, never committed.** `git config rulebook.user <handle>`
  is per-clone, creates no file and is never pushed (F-012).
- **MCP cannot prompt.** When the agent writes without an identity, the tool
  answers with an instruction, and the agent asks the developer (F-013).
- **Migration is a command, not a side effect.** `rulebook team enable`
  prints a plan (task → handle, inferred from `git log`), moves folders and
  tags `author`. `rulebook update` only hints (F-017, F-018).
- **Version skew.** An old client reading the nested layout shows every handle
  folder as a task. The mode records a minimum version, and `enable` warns
  (F-022).
- **Pre-existing bug found.** `deleteTask` joins an unvalidated `taskId` into
  `rmSync(..., {recursive:true})`, so path traversal is possible. Fix it before
  nesting adds another path segment (F-023).

## Open decisions (need the owner)

See [05-design-and-decisions.md](05-design-and-decisions.md#open-decisions).
Six choices, each with a recommendation. The biggest are the command name
(`team` vs. a name that does not collide with Claude Code Agent Teams) and the
author assigned to existing tasks during migration.
