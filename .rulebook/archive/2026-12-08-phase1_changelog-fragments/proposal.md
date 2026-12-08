# Proposal: phase1_changelog-fragments

## Why
Issue #33 (Oswaldo): every PR adds its entry under ## [Unreleased] in the shared CHANGELOG.md, so parallel branches by different people/agents conflict there on almost every merge (~300 commits, 12 authors, 10 merge-main commits in 30 days), and a wrong resolution silently drops entries.

## What Changes
Changesets/towncrier model: each change writes its own fragment file under .rulebook/changes/; `rulebook changelog` adds, previews and, at release, collects fragments into a new CHANGELOG.md version section and deletes them. Generated rules and workflows tell agents to write a fragment and never edit CHANGELOG.md directly. Ship as 7.7.0.

## Impact
- Affected specs: templates/core/orchestration.md, task tail
- Affected code: src/core/changelog/* (new), src/cli/commands/changelog.ts (new), src/index.ts, src/core/state/config-manager.ts, src/core/tasks/task-manager.ts, templates/*
- Breaking change: NO
- User benefit: No more CHANGELOG.md merge conflicts between parallel branches (closes #33)
