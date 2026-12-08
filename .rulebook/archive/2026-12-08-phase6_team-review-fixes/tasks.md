## 1. Implementation
- [x] 1.1 Migration honours an existing metadata author/createdBy (source "metadata") before git inference; re-enable after disable restores the original owner
- [x] 1.2 VS Code rulebook-client PHASE_PREFIX regex fixed (phased+) with a unit test of the task-dir listing
- [x] 1.3 resolveTaskDir accepts ids with inner ".." (phase1_v1..2-upgrade) again; still refuses ".", "..", trailing dots, separators, NUL, absolute
- [x] 1.4 Destructive ops (delete/archive/move/reassign) refuse an id that exists in more than one folder and list the copies
- [x] 1.5 Case-insensitive handle/task name comparisons in migration; assignments map without prototype keys
- [x] 1.6 Folders holding proposal.md/tasks.md are never treated as handle folders; legacy unowned tasks stay visible in the "mine" view
- [x] 1.7 Git author equal to the local user.name maps to my handle; update --yes refuses with a dirty tasks tree; identity cache invalidates on .git/config change and caches misses briefly; migrated tasks get createdBy, reassign records history

## 2. Tail (docs + tests — check or waive with tailWaiver)
- [x] 2.1 Update or create documentation covering the implementation
- [x] 2.2 Write tests covering the new behavior
- [x] 2.3 Run tests and confirm they pass
