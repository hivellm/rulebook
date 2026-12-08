# 01 — How Tasks Are Stored Today

All line references are to `src/core/tasks/task-manager.ts` unless noted.

## F-001 — One flat folder, one directory per task id

**Evidence**: `tasksPath`/`archivePath` built in the constructor (313-317);
`getTaskPath = join(tasksPath, taskId)` (339-341); `listTasks` (555-589) and
`loadTask` (600-612) iterate and join one level. Each task holds
`proposal.md`, `tasks.md`, `specs/`, `.metadata.json` (`status`, `createdAt`,
`updatedAt`, optional `questions`/`blockedBy`), and optionally `design.md`.
Ids must match `PHASE_PREFIX_REGEX = /^phase\d+[a-z]?_/` (44); only the prefix
is enforced.
**Impact**: high — every task path in the codebase is `tasks/<id>`.
**Confidence**: high.

## F-002 — No author field, no git identity anywhere

**Evidence**: `RulebookTask` (46-59) has no `author`; the metadata written on
create (395) holds only status and timestamps. A search of `src/` for
`user.name`, `user.email`, `git config`, `assignee`, `owner` finds nothing
task-related (only project-level `author` in `docs-generator.ts` and skill
metadata).
**Impact**: high — the feature starts from zero.
**Confidence**: high.

## F-003 — Every subfolder of `tasks/` is loaded as a task

**Evidence**: `listTasks` (563-569) calls `loadTask` for each directory except
`archive`. `loadTask` (604-606, 623-630) only checks the folder exists and
returns a `pending` task even without `proposal.md`. `listTaskSummaries`
(992-1008), used by the prompt gate (`src/core/typesafe/gate.ts:762-775`),
does the same.
**Impact**: critical. A folder `tasks/alice/` would show up as a task named
"alice" in the gate, the README (`unphased` group, 450-452), `STATE.md` and
`session start`.
**Confidence**: high.

## F-004 — The generated `tasks/README.md` is a merge-conflict hotspot

**Evidence**: `updateReadme` (434-513) rewrites the file with project-wide
totals. It is called from create (426), archive (772), status update (800),
ask (830), answer (863) and delete (968). `tasks/` is committed
(`config-manager.ts:30`). `STATE.md`/`PLANS.md` are local (ignored by
`/.rulebook/*`), so they do not conflict.
**Impact**: high with two or more developers — any operation by anyone
changes the counts.
**Confidence**: high.

## F-005 — Archive is one flat folder `archive/<date>-<id>`, duplicates refused

**Evidence**: archive target built at 755; an existing target raises
"Archive ... already exists" (753-765). `.metadata.json` moves with the folder
(`renameSync`, 769), so an `author` field written there survives archiving.
Older archive entries lack the phase prefix (e.g. `2025-11-18-test-archive-task`).
**Impact**: medium.
**Confidence**: high.

## F-006 — Id uniqueness is checked only at the target path

**Evidence**: `createTask` (379-382) tests `existsSync(tasks/<id>)` only.
**Impact**: high under per-author folders. Two developers could each create
`phase1_auth`. Then `show/update/archive phase1_auth` is ambiguous, and
archiving the second one on the same day collides (F-005).
**Confidence**: high.
