# 1. Session journal is written by default-on hooks that never block

**Status**: proposed
**Date**: 2026-12-26
**Related Tasks**: phase1_session-journal

## Context

v6 forced handoffs with a blocking Stop hook and was retired (docs/analysis/session-auto-cleanup F-003); v7 kept the default install free of prompt and turn hooks. Operators still lost requests across parallel agents, sessions and account changes, because recording depended on the model remembering to do it.

## Decision

8.0 installs one recording hook on SessionStart, UserPromptSubmit, SubagentStart, SubagentStop, Stop and SessionEnd. It appends to one file per session, flushes at each event, never blocks and never runs per tool call. The model only closes requests and adds state through rulebook_session checkpoint/resume.

## Alternatives Considered

- Guidance only: rejected, it is what already failed
- Blocking the end of a turn until a checkpoint is written: rejected, that was v6
- Reading Claude Code transcripts: rejected as the source, the format is undocumented; only the path is kept

## Consequences

About 0.15-0.2 s per prompt and per turn on Windows, half of it Node start-up. Prompt text is stored locally. A turn that ends with work half done closes its request unless the model adds what is left.
