# a question that stands only in the text waits for hours
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: tests/session-journal.test.ts 'the question box'; in a journal, a wait event is followed by an answers event
Cause: sessions ended turns with the approval they needed as the last sentence, or in a wait entry the operator never sees; the operator overlooked it and had to complain twice, and this session did the same with the push. Fix: the end of the turn is held once per question for the question box (AskUserQuestion), and the answer is kept in the journal.