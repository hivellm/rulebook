## 1. Implementation
- [x] 1.1 src/types.ts: tasks.team { enabled, minVersion } config type
- [x] 1.2 src/core/tasks/identity.ts: resolution order, handle validation (lowercase slug, not phase-prefixed, not archive/readme), per-process cache, author-unknown error shape
- [x] 1.3 TaskManager team mode: two-level reads with legacy detection, findTaskDir (own, others, legacy), project-wide id check on create, author/createdBy in metadata and RulebookTask/TaskSummary
- [x] 1.4 listTaskSummaries (gate) reads two levels without spawning git
- [x] 1.5 Tests with fixtures inside the project (gitignored tests/.fixtures-run/): no fake tasks, duplicate id refused, mixed layout, mode off unchanged

## 2. Tail (docs + tests — check or waive with tailWaiver)
- [x] 2.1 Update or create documentation covering the implementation
- [x] 2.2 Write tests covering the new behavior
- [x] 2.3 Run tests and confirm they pass
