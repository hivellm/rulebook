# A session started by a script answers with its last message: never hold it
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: A new kind of hold is tried on a claude -p session: its last message must still be the result
Cause: agents call claude -p with --agent; the hook took the brief for a rule of the operator and would have held the end of the turn, so the caller would read 'lesson written' instead of the result. Fix: turnOrigin sdk in the transcript marks the session as a program: no signal, no hold.