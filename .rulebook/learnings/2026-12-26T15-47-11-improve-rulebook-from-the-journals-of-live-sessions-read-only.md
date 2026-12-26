# Improve Rulebook from the journals of live sessions, read only
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: Every change made from an observation names the session and time it was seen in, and is measured on that same journal before installing
**Proven**: yes
Other sessions may be under another account: ListAgents is empty, yet their journals grow. Read .rulebook/sessions/*.jsonl of each project (file time tells which are live), then the transcript named in the start event: hook_additional_context entries show what the agent really received and how long it was. Subagents have their own transcripts under <session>/subagents. Four defects of 2026-12-26 were visible only there: kept facts past the hook limit, a request made twice when the agent restated it, a subagent given the session's open work at its compaction, corrections the word list missed. Before and after: load the installed and the built module and run both over the same real journal and prompts.