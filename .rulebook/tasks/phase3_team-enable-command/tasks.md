## 1. Implementation
- [ ] 1.1 rulebook team enable [--dry-run] [--yes] [--assign id=handle]: dirty-tree guard, resolve my handle, plan table (git creator inference, fallback to runner), git mv when tracked else rename, author in metadata, write tasks.team preserving tasks.*, print next steps incl. minVersion
- [ ] 1.2 rulebook team disable (moves back flat, refuses on clash), whoami [--set], status
- [ ] 1.3 rulebook task list --all/--author <handle>; rulebook task reassign <id> <handle>
- [ ] 1.4 Tests: plan for a fixture repo with two git authors, idempotent rerun, disable round-trip, dirty-tree refusal

## 2. Tail (docs + tests — check or waive with tailWaiver)
- [ ] 2.1 Update or create documentation covering the implementation
- [ ] 2.2 Write tests covering the new behavior
- [ ] 2.3 Run tests and confirm they pass
