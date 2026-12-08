## 1. Implementation
- [x] 1.1 rulebook team enable [--dry-run] [--yes] [--assign id=handle]: dirty-tree guard, resolve my handle, plan table (git creator inference, fallback to runner), git mv when tracked else rename, author in metadata, write tasks.team preserving tasks.*, print next steps incl. minVersion
- [x] 1.2 rulebook team disable (moves back flat, refuses on clash), whoami [--set], status
- [x] 1.3 rulebook task list --all/--author <handle>; rulebook task reassign <id> <handle>
- [x] 1.4 Tests: plan for a fixture repo with two git authors, idempotent rerun, disable round-trip, dirty-tree refusal
- [x] 1.5 rulebook update: hint when 2+ git authors created tasks and mode off; offer to move legacy strays when mode on (reuses the enable planner)

## 2. Tail (docs + tests — check or waive with tailWaiver)
- [x] 2.1 Update or create documentation covering the implementation
- [x] 2.2 Write tests covering the new behavior
- [x] 2.3 Run tests and confirm they pass
