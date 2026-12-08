# 02 — Who Reads Tasks, and What Breaks

## F-007 — Six consumers bypass `TaskBackend` and hardcode one folder level

**Evidence**:
- `src/cli/commands/plans.ts:155-176` (`rulebook continue`): hardcodes
  `.rulebook/tasks`, reads `*/tasks.md` one level deep, ignores `rulebookDir`.
- `src/index.ts:284-290` and `:336-342` (`task blockers`, `task blocked-by`):
  build `new TaskManager` directly and ignore the GitHub backend.
- `vscode-extension/src/services/rulebook-client.ts:118-159, 335` and
  `vscode-extension/src/providers/dashboard-provider.ts:77` (builds
  `.rulebook/tasks/${taskId}/tasks.md` into a command string).
- Templates that tell the model the path:
  `templates/claude-workflows/rulebook-driver.js:345`,
  `templates/claude-workflows/spec-author.js:82`,
  `templates/core/agents-lean.md:25,49`, `templates/core/rulebook.md:17`,
  `templates/skills/core/rulebook/SKILL.md:30`.

**Impact**: high. Here tasks either vanish without a warning (one-level reads
skip nested folders) or the model is pointed at the wrong path.
**Confidence**: high.

## F-008 — The MCP server picks the backend once, at start-up

**Evidence**: `src/mcp/rulebook-server.ts:298` and
`src/core/workspace/project-worker.ts:66` (both hardcode `.rulebook`).
**Impact**: medium. Enabling the mode mid-session needs either an MCP restart
or a per-operation layout check (a cheap `rulebook.json` read already happens
in `resolveTaskBackend`, 1026-1044).
**Confidence**: high.

## F-009 — `list`, `session start` and `STATE.md` do not filter by author

**Evidence**: `src/mcp/tools/v7-tools.ts:177-205` (`list`) and `:529-550`
(`session start`); `STATE.md` picks the first `in-progress` task of the whole
project (`task-manager.ts:887-890`).
**Impact**: high. This is the confusion the user reports. A developer's
session shows a teammate's task as "active", and the agent may pick it up.
**Confidence**: high.

## F-010 — The scaffolding guard already covers nested paths

**Evidence**: `templates/hooks/protect-task-scaffolding.sh` uses
`case *.rulebook/tasks/*/proposal.md`. In a bash `case`, `*` also matches
`/`. The Claude permission rules in `claude-settings-manager.ts:176-179` use
`**`.
**Impact**: positive, no change needed.
**Confidence**: medium-high. Add a test with `tasks/<handle>/<id>/proposal.md`
to lock it in.
