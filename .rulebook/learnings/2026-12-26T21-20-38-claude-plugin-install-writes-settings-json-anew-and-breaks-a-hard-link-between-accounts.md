# claude plugin install writes settings.json anew and breaks a hard link between accounts
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: stat -c %h of each account's settings.json after any claude plugin or config command: the same count and inode
**Proven**: yes
Cause: the accounts share one settings.json by hard links; the CLI replaces the file, so the account in use got its own copy. Fix: write the new content into the shared file in place, compare, link the account again.