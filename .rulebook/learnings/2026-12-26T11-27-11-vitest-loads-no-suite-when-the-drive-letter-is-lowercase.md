# Vitest loads no suite when the drive letter is lowercase
**Source**: manual
**Date**: 2026-12-26
**Technique**: tests
**Check**: Set-Location F:\HiveLLM\Rulebook before npx vitest run; the summary lists over 80 test files
**Proven**: yes
Symptom: every suite fails to load when vitest starts in f:\HiveLLM\Rulebook. Cause: module paths differ in drive-letter case. Fix: start it from F:\HiveLLM\Rulebook in PowerShell, with C:\Program Files\Git\bin first in PATH, otherwise the statusline tests pick the WSL bash. Windows only.