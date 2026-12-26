---
name: templates
description: Change a file under templates/ in this repository (generated CLAUDE.md, AGENTS.md, specs, agents, skills, hooks) and ship it. Read before editing one.
---
# templates

This procedure improves with use. Work a line of Lessons into the step it changes, then delete the line.

## Steps

1. `rulebook learn brief templates`: lessons not written here yet.
2. Edit the template. Text in `templates/core/claude-md.md` is paid in every session of every project: shorten something for what you add.
3. `npm run build`, then `npx vitest run tests/context-budget.test.ts tests/v7-budgets.test.ts`. Move a ceiling only with the new measurement in its comment.
4. `node dist/index.js update --yes` refreshes this repository's own generated files.
5. Commit, then `npm run build:catalogue` and commit the json too. The script reads the templates from the commit, not from the folder.
6. `npx vitest run tests/update-legacy-cleanup.test.ts` passes only after step 5.

## Lessons
