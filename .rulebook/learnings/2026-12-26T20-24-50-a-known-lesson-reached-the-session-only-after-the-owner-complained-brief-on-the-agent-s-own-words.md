# A known lesson reached the session only after the owner complained: brief on the agent's own words
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: For each correction of the operator: did a brief event of that technique come before it in the journal?
Cause: lessons came along only when the operator's prompt named the technique, but the operator says 'go on' or 'where are my models'; the kind of work stood in the agent's own checkpoint and in the requests taken over. Fix: checkpoint and resume return the lessons their texts name (briefWork).