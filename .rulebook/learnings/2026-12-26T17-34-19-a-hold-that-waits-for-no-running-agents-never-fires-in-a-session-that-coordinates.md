# A hold that waits for no running agents never fires in a session that coordinates
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: A new hook condition: replay it over the real journals and count how often it can be true, per kind of session, before calling it installed
Cause: the hold for unwritten learning was skipped while agents ran; a coordinating session ended 135 of 135 turns with agents at work, so it could owe forever. Fix: with agents running, hold once the debt is old (8 prompts or a compaction).