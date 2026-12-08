# Proposal: phase7_drop-tasks-readme

## Why
The generated .rulebook/tasks/README.md is rewritten and committed on every task change, so developers working in parallel hit merge conflicts on it, and nothing reads it (requested by Oswaldo).

## What Changes
Stop generating the tasks index (root and per handle), delete existing generated ones on rulebook update, ignore the file in the managed gitignore block.

## Impact
- Affected specs: none
- Affected code: src/core/tasks/*, src/cli/commands/update.ts, src/core/state/config-manager.ts
- Breaking change: NO
- User benefit: No more merge conflicts on the tasks index
