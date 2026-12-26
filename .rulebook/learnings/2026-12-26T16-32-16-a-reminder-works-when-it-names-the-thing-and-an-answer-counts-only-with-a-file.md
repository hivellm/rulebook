# A reminder works when it names the thing, and an answer counts only with a file
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: For every new reminder text, trace in the transcripts what the agent did in the two minutes after it
**Proven**: yes
Measured 2026-12-26 on live sessions: "r47 reads as a correction" was acted on within about a minute; "8 prompts since anything was written down" was passed over 8 times of 8 in UzEngine; "agent legs writes the lesson" closed a debt with nothing written. Fix: name the request or the result it finished, ask at the end of a block and once before the last message, refuse an answer that names no existing file. To ask a session under another account: rulebook session checkpoint <its id> --add "question ... answer with --done"; the answer came in 4 minutes.