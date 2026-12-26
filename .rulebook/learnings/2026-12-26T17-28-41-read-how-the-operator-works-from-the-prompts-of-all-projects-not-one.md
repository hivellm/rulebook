# Read how the operator works from the prompts of all projects, not one
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: New signal words: run learningSignal over the real prompts and read a sample of each class before installing; leave no extract on disk
**Proven**: yes
Cause: a standing rule taught in one project stays in that project and account, so it is taught again in 4 to 6 others, and no single journal shows the repetition. Fix: read the operator's prompts of every account and project folder together, count a rule only when seen in several projects, and put it in ~/.claude/operator.md. A signal regexp must be run over those real prompts before it is installed: 'nunca foi enviado' is a report, not a rule, and no invented test phrase showed it.