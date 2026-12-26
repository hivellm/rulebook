# The operator takes a request for lost when they cannot see that it waits
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: Each project's panel has a list of what waits; the brief of an agent quotes the operator's words whole
Cause: a request waited 3.5 hours in the queue of a coordinator; the side panel showed only running agents, and one detail of the order was never written into the note the agent worked from. A correction given in another window could reach that session only at its next typed prompt. Fix: <id>.todo.json beside the journal holds what is open, for a panel; requests put in from another window are told at the next activity.