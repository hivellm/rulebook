# A hold that ignores what the operator typed: test it with several requests open
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: A test of a rule about the last prompt has at least two open prompts before it
**Proven**: yes
Cause: the end of a turn clears auto on every open prompt when more than one is pending, so code after the turn event cannot find the typed prompt by auto. Fix: read view.lastPrompt.