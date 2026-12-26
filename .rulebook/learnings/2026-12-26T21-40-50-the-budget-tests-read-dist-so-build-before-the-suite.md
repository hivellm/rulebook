# The budget tests read dist, so build before the suite
**Source**: manual
**Date**: 2026-12-26
**Technique**: tests
**Check**: After a change in src/mcp or a tool description: npm run build && npm test
**Proven**: yes
Symptom: the suite passed, a commit followed, and the next run failed on v7-budgets (7445 of 7430 bytes) with no change there. Cause: the MCP budget test starts the built server, and dist was older than the source. Fix: npm run build before npm test, as the push hook does.