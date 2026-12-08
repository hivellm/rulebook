# 06 — Execution Plan

Target: **7.6.0**, opt-in. With the mode off, every existing test passes
unchanged; that is the regression floor for every phase.

Phase order is dependency order. Phases 3 and 4 can run in parallel once
phase 2 lands.

## Phase 0 — `phase0_task-path-safety` (patch, can ship as 7.5.1)

1. One `resolveTaskDir()` in `TaskManager`: validates the id, asserts the
   resolved path stays under `tasksPath`. Every method that joins a task path
   uses it (F-023).
2. Regression test: `deleteTask('../specs')` throws and deletes nothing.
3. Fix `config --feature x --disable` not passing `options.disable` (F-015).

## Phase 1 — `phase1_team-identity-layout`

1. `src/core/tasks/identity.ts`: resolution order (F-012), handle validation
   (F-014), per-process cache, `author-unknown` error shape (F-013).
2. Config type `tasks.team` in `src/types.ts`; read via the same path as
   `resolveTaskBackend`; per-operation check instead of start-up only (F-008).
3. `TaskManager` in team mode: two-level reads with legacy detection,
   `findTaskDir`, project-wide id check on create (F-003, F-006),
   `author`/`createdBy` in metadata and in `RulebookTask`/`TaskSummary`.
4. `listTaskSummaries` (gate) reads two levels without spawning git (F-011).
5. Tests (fixtures inside the project, F-021): no fake tasks from handle
   folders; duplicate id across handles refused; mixed legacy + nested
   layout; mode off = current output byte for byte.

## Phase 2 — `phase2_team-enable-command`

1. `rulebook team enable|disable|whoami|status` (command shape in
   [05](05-design-and-decisions.md#commands-proposed)).
2. Migration planner + applier on the `v6-cleanup` plan/apply pattern (F-016):
   git-creator inference (F-017), `--assign`, `--dry-run`, `git mv` when
   tracked, dirty-tree guard.
3. Config write spreads `config.tasks` (F-015); stores `minVersion` (F-022).
4. `rulebook task list --all/--author`, `rulebook task reassign`.
5. Tests: plan output for a fixture repo with two git authors; idempotent
   second run; `disable` round-trip; refusal on dirty tree.

## Phase 3 — `phase3_team-consumers`

1. MCP `rulebook_task`: optional `author` param (`me`/`all`/handle) for `list`;
   `session start` and `STATE.md` show my tasks (F-009). Check
   `v7-budgets` headroom first (F-020).
2. Per-handle `README.md`; static root README (F-004).
3. F-007 consumers: `plans.ts`, `index.ts` blockers commands (route through the
   backend), VS Code extension (`rulebook-client.ts`, `dashboard-provider.ts`).
4. GitHub backend: `author` from the issue, "mine" = `--author @me`.
5. `rulebook update`: the hint and the legacy-stray offer (F-018).

## Phase 4 — `phase4_team-docs-release`

1. Team-mode variant of the task rules in `templates/core/rulebook.md`,
   `templates/core/agents-lean.md`, `templates/skills/core/rulebook/SKILL.md`,
   `rulebook-driver.js`, `spec-author.js`: identity at session start, ask on
   `author-unknown`, use my folder, `--all` only on request.
2. Guard test with a nested path (F-010).
3. `docs/` guide "Using Rulebook in a team": enable, upgrade everyone first
   (F-022), merge open branches after the migration commit (F-017).
4. CHANGELOG 7.6.0; full quality gate.

## Validation before phase 2 is called done

- Test F-017's hypothesis: a branch that edits `tasks/<id>/tasks.md`, merged
  after the migration commit, with `git merge` using default rename
  detection. Record the result in this file.

## Non-goals

- Permissions or access control between developers (git is the boundary).
- Assigning tasks to *other* people at creation (only `reassign` after the
  fact).
- Any automatic migration during `update`.
- Changing archive history.
