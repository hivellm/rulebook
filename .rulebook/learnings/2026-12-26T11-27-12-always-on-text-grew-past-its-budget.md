# Always-on text grew past its budget
**Source**: manual
**Date**: 2026-12-26
**Technique**: templates
**Check**: npx vitest run tests/context-budget.test.ts tests/v7-budgets.test.ts
**Proven**: yes
Every line in templates/core/claude-md.md is paid in every session of every project. Tighten the text first; move the ceiling only with a new measurement and its line in the test comment.