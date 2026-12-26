# A finished order looks undone when its result was buried and never asked about again
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: An operator says 'I had ordered this': find the order in the prompts, then whether the work exists, before calling it lost; count how many prompts pass before each open request is named
Cause: the new manual was finished and its link sent at 12:00 among other subjects; the old one stayed official until a yes nobody asked for again, the account changed, and the open request sat in the middle of 59, where the list (2 oldest, 3 newest) never named it. Six hours later the operator said the order was lost. Fix: the older open requests take turns in the reminder, a request closes when the operator has seen the result, and what waits for a yes is registered with wait.