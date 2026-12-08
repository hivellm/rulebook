# Proposal: phase4_team-consumers

## Why
Six consumers read .rulebook/tasks one level deep and list/session start/STATE.md show everyone's tasks, which is the confusion teams report (F-004, F-007..F-009, F-018).

## What Changes
Make MCP, STATE.md, READMEs, plans, blockers commands, VS Code extension, GitHub backend and update aware of team mode.

## Impact
- Affected specs: docs/analysis/teams-mode/
- Affected code: src/mcp/tools/v7-tools.ts, src/core/state/*, src/cli/commands/plans.ts, src/cli/commands/update.ts, src/index.ts, vscode-extension/src/*, src/core/tasks/github-backend.ts
- Breaking change: NO
- User benefit: Each developer sees and works on their own tasks by default
