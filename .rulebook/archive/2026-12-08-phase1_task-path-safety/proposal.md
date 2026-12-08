# Proposal: phase1_task-path-safety

## Why
deleteTask joins an unvalidated taskId into rmSync(recursive); the MCP delete action passes any string, so an id like ../specs deletes outside the task store (F-023). Team mode adds a handle path segment, so all task path joins need one validated resolver first.

## What Changes
Add a single resolveTaskDir() in TaskManager that validates the id and asserts the path stays under tasksPath; route every id-based join through it. Fix config --feature --disable not forwarding options.disable (F-015).

## Impact
- Affected specs: none
- Affected code: src/core/tasks/task-manager.ts, src/index.ts
- Breaking change: NO
- User benefit: Closes a destructive path traversal in task delete
