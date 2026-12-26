# A shipped template was edited without its catalogue
**Source**: manual
**Date**: 2026-12-26
**Seen**: 2 times (last 2026-12-26)
**Technique**: templates
**Check**: After committing the template and rebuilding: npx vitest run tests/update-legacy-cleanup.test.ts
**Proven**: yes
The legacy catalogue holds the hashes of every shipped template, so that update can tell the project's edits from ours. scripts/build-legacy-catalogue.mjs reads the templates from the commit (HEAD), not from the folder: run before the commit it changes the json and still misses the edit. Order: commit the template, npm run build:catalogue, commit the json.