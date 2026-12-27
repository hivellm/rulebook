# Vitest 4 ignored the limit on parallel tests and timing tests failed on push
**Source**: manual
**Date**: 2026-12-27
**Technique**: tests
**Check**: The suite's output has no DEPRECATED line; a new time limit is at least five times the slowest sample seen on a quiet machine
**Proven**: yes
Cause: poolOptions was removed in Vitest 4, which only prints DEPRECATED, so the suite took every core; a 100 ms limit then failed while other sessions used the machine. Fix: maxWorkers at the top level, and time limits that tell the fault from noise (1 s against a server that would hang for 60 s), with retries.