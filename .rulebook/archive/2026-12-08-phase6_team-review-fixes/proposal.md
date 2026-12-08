# Proposal: phase6_team-review-fixes

## Why
Independent review of feat/teams-mode found two merge blockers (re-enable reassigns tasks to the wrong author; VS Code regex drops legacy tasks in team mode) plus regressions and edge cases that can misplace or hide tasks.

## What Changes
Fix the confirmed review findings in team-migration, task-manager, identity, team command and the VS Code client, with regression tests for each.

## Impact
- Affected specs: docs/analysis/teams-mode/
- Affected code: src/core/tasks/*, src/cli/commands/team.ts, vscode-extension/src/services/rulebook-client.ts, tests/*
- Breaking change: NO
- User benefit: Team mode never misplaces or hides a task
