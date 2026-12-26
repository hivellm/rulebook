# A conversation reopened in another account is a new session id with an empty journal
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: After an account change compare the open requests of the old and the new journal; the old one must be empty
Cause: Claude Code copies the transcript under a new id (forkedFrom on each line, SessionStart source resume), so after both account changes of 2026-12-26 the open requests and kept facts stayed in the old journal; the old window closed 5 seconds after the new one opened, so a check at the start alone would miss it. Fix: read forkedFrom from the head of the transcript, take over at the start or at the next prompt once the old one is closed.