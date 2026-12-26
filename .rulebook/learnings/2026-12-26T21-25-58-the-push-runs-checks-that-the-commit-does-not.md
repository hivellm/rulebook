# The push runs checks that the commit does not
**Source**: manual
**Date**: 2026-12-26
**Technique**: tests
**Check**: Before saying that a push is ready: npm run build, npm test, npm run test:coverage, npm run test:plugin, prettier --check on src and tests, and the codespell command of .github/workflows/codespell.yml
**Proven**: yes
Cause: a new kind of test file (plugin/tests) was committed after the partial tests only; Vitest collects every *.test.* of the repository, and the push stopped on it. Codespell runs only in the CI and flagged Portuguese words in src. Fix: exclude plugin/** in vitest.config.ts, run it with npm run test:plugin, mark foreign words with codespell:ignore on their line.