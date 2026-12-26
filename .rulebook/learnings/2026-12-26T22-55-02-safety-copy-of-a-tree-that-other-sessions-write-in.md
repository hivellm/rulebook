# Safety copy of a tree that other sessions write in
**Source**: manual
**Date**: 2026-12-26
**Technique**: observe-sessions
**Check**: ls-tree of the copy against git ls-files -o -m; git status the same before and after
**Proven**: yes
A session put off its commit for 12 hours, and an agent of it then lost a file that was in no commit. A copy inside git touches neither files, index nor branch: GIT_INDEX_FILE=<git dir>/x.index git read-tree HEAD; the same with git add -A and git write-tree; git commit-tree -p HEAD; git update-ref refs/backup/<name>. In Git Bash, git cat-file -e ref:.path reports files as missing (path conversion of a leading dot): compare with git ls-tree -r --name-only.