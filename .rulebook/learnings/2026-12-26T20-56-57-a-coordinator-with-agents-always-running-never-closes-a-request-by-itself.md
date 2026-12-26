# A coordinator with agents always running never closes a request by itself
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: Count the open requests of each active session once a day; over 15 is a leak or nobody clearing
Cause: the end of a turn returns early while an agent runs, so 82 of 97 requests stayed open in one window, answered questions and stops too. Fix: questions about where or whether close at the turn's end; a checkpoint with more than 15 open names eight to clear.