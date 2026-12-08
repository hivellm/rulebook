# 05 — Proposed Design and Open Decisions

## F-019 — "teams" already means something else in this codebase

**Evidence**: Claude Code **Agent Teams** support: `teamsEnv` and
`multi-agent-teams` in `claude-settings-manager.ts:95-96, 591-593`,
`claude-mcp.ts:246-270`, `init.ts:544-546`, and the VS Code extension reads
`~/.claude/teams` (`rulebook-client.ts:230+`).
**Impact**: confusing docs and CLI messages ("teams" = agents or people?).
**Confidence**: high.

## F-020 — MCP schema budget

**Evidence**: `tests/v7-budgets.test.ts:22` (8 tools) and `:36` (6,260 bytes of
schema).
**Recommendation**: no new MCP tool. Add one optional parameter to
`rulebook_task` (`author`, with `"me"` and `"all"` as values). Measure the
remaining headroom before adding it.
**Confidence**: high on the limit; the headroom is not measured yet.

## F-021 — Test fixtures vs. the owner's no-temp-dir rule

**Evidence**: the existing suites create fixtures under `os.tmpdir()`
(`tests/task-manager.test.ts:25`). The owner's global rule (2026-11-30)
forbids creating temporary directories outside the project.
**Recommendation**: new team-mode tests build their fixtures inside the
project, under a gitignored folder (e.g. `tests/.fixtures-run/<suite>/`),
cleaned in `afterAll`. Existing suites are untouched in this work.
**Confidence**: high that it needs a decision.

## F-023 — Pre-existing: `deleteTask` accepts an unvalidated id

**Evidence**: `deleteTask` (`task-manager.ts:956-965`) runs
`rmSync(join(tasksPath, taskId), { recursive: true, force: true })` without
calling `validateTaskId` (346). The MCP `delete` action passes `taskId`
straight through. An id such as `../specs` would delete outside the task
store.
**Impact**: high (destructive). Nesting adds a second path segment (the
handle), so every id- and handle-based join needs validation anyway.
**Recommendation**: phase 1 adds one `resolveTaskDir()` that validates the id
and the handle and asserts that the resolved path stays under `tasksPath`.
Every method goes through it. Ship the `deleteTask` fix as a separate patch
commit so it can go to 7.5.x.
**Confidence**: high (read in code; not exploited in a test yet).

## Recommended design

| Area | Design |
|---|---|
| Config | `tasks.team: { enabled, minVersion }` in `rulebook.json` (committed). Default off → current behaviour, byte for byte. |
| Identity | `RULEBOOK_USER` → `git config rulebook.user` → suggestion from `user.name` → ask. Cached per process (F-011..F-014). |
| Layout | `tasks/<handle>/<task-id>/`. `author` and `createdBy` in `.metadata.json`. |
| Archive | Stays flat, `archive/<date>-<id>/`. `author` travels in the metadata (F-005). Fewer paths change; history is not rewritten. |
| Id uniqueness | Still project-wide: `create` checks every handle folder (F-006). Phase numbers stay a shared sequence, so `phase7_x` means one thing to the whole team. |
| Lookup | `findTaskDir(id)`: own folder first, then others, then legacy flat. One resolver used everywhere (F-023). |
| Reading | `listTasks`/`listTaskSummaries` go two levels deep in team mode. At the top level, a folder matching the phase prefix = legacy task; anything else = handle folder. |
| Default views | `list`, `session start` and `STATE.md` show **my** tasks; `--all` / `author:"all"` shows everyone's with an author column (F-009). |
| README | Per handle: `tasks/<handle>/README.md`. The root README has only a static link list, no counts, so it stops conflicting (F-004). |
| Working on a teammate's task | Allowed, with a note in the response (`"owner": "<handle>"`). Moving ownership = `rulebook task reassign <id> <handle>` (folder move + metadata history). |
| GitHub backend | No folders. `author` comes from the issue author (`gh --json author`); "my tasks" = `--author @me` (F-018 note: `github-backend.ts:32-45`). |
| LLM guidance | Team-mode variant of the task rules: resolve identity at session start, ask on `author-unknown`, never create in another handle's folder, use `--all` only when asked. |

## Commands (proposed)

```
rulebook team enable  [--dry-run] [--yes] [--assign <id>=<handle> ...]
rulebook team disable [--dry-run]          # moves tasks back to flat; refuses on id clash
rulebook team whoami  [--set <handle>]
rulebook team status                       # mode, my handle, tasks per handle, legacy strays
rulebook task list    [--all] [--author <handle>]
rulebook task reassign <id> <handle>
```

`enable` flow:
1. Check the git working tree for `.rulebook/tasks/`. With uncommitted changes
   there, stop and say which files.
2. Resolve my handle (ask if needed, save to git config).
3. Build the plan: each flat task → inferred handle (F-017). Print a table.
4. Confirm (TTY) or require `--yes`.
5. `git mv` when the folder is tracked (keeps history), otherwise
   `renameSync`. Write `author` to each task's metadata. Write
   `tasks.team` to the config. Regenerate the READMEs.
6. Print next steps: commit as one commit, every teammate runs `rulebook update`
   (≥ minVersion), then `rulebook team whoami --set`.

## Open decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | Name of the mode / command | `team` (accept the overlap with Agent Teams, explain it in the docs) / `authors` / `tasks.layout: per-author` | `team` for the command, `tasks.team` in config. Every doc line says "people, not Agent Teams". |
| D2 | Author of existing tasks on migration | (a) whoever runs enable / (b) git creator / (c) explicit only | (b) with (a) as fallback, (c) overrides |
| D3 | Archive layout | flat + metadata / `archive/<handle>/` | flat + metadata |
| D4 | Phase numbering | shared sequence / per handle | shared (ids stay unique and meaningful) |
| D5 | Editing a teammate's task | allow with a note / block without `--force` | allow with a note |
| D6 | Test fixtures location (F-021) | inside project, gitignored / ask an exception to the rule | inside project, gitignored |
