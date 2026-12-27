# agents that live long are where the tokens go
**Source**: manual
**Date**: 2026-12-27
**Technique**: observe-sessions
**Check**: tests/session-journal.test.ts 'says when an agent is so full that a new one is cheaper'; sum message.usage of the transcripts, main and subagents apart
Measured 2026-12-26 over 9 h of one session: agents 68 %, main session 32 %, holds of Rulebook 1 %. Each agent averaged 200k tokens of context and grew to 366k, read again on every step. Fix: past 150k the main session is told to give the next step to a new agent with a short brief. The observer pays too: two thirds of its own cost were notices of its watchers, so watch only for what needs an answer.