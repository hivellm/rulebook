# Proposal: phase2_team-identity-layout

## Why
Teams sharing one .rulebook/tasks store mix everyone's tasks with no author (F-001..F-006, F-009). Per-author layout needs identity resolution and two-level reads without creating fake tasks from handle folders.

## What Changes
Add tasks.team config, identity module (RULEBOOK_USER -> git config rulebook.user -> suggestion from user.name -> author-unknown error), per-author layout tasks/<handle>/<id>/ with author in metadata, project-wide id uniqueness, legacy flat task detection. Mode off = current behaviour byte for byte.

## Impact
- Affected specs: docs/analysis/teams-mode/
- Affected code: src/types.ts, src/core/tasks/*
- Breaking change: NO
- User benefit: Each task records its author and lives in its author folder
