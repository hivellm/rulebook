# a suggested prompt in a journal reads like the operator's yes
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: Before saying the operator allowed something, find it as a request event or as a user message in the transcript; tests/session-journal.test.ts 'keeps nothing of an agent that never started'
**Proven**: yes
Cause: Claude Code fires SubagentStop for calls of its own (a summary, the next prompt it suggests), with no SubagentStart; the hook stored their text as an agent's result, and I took one for the operator's permission. Fix: the hook keeps only results of agents that started; in older journals an agent-done whose id has no agent event is nobody's word.