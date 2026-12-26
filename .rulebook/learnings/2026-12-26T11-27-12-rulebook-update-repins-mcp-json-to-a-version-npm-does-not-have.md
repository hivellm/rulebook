# rulebook update repins .mcp.json to a version npm does not have
**Source**: manual
**Date**: 2026-12-26
**Technique**: update-other-project
**Check**: git diff .mcp.json .gitignore in the project after rulebook update; npm view @hivehub/rulebook version equals the pin
**Proven**: yes
An unpublished local build writes its own version into the npx entry, which then cannot start on a machine without it. Fix while the version is unpublished: put the previous pin back after the update.