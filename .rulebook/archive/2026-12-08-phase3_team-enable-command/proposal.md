# Proposal: phase3_team-enable-command

## Why
Teams need one explicit, reviewable step to switch the mode on and migrate existing flat tasks; update must never move tasks by surprise (F-015..F-018, F-022).

## What Changes
Add rulebook team enable|disable|whoami|status, a plan/apply migration inferring authors from git, task list --all/--author, task reassign.

## Impact
- Affected specs: docs/analysis/teams-mode/
- Affected code: src/cli/commands/team.ts (new), src/cli/commands/task.ts, src/index.ts, src/core/tasks/*
- Breaking change: NO
- User benefit: One command turns team mode on and migrates the backlog
