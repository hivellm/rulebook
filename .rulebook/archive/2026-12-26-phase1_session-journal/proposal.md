# Proposal: phase1_session-journal

## Why
Operators drive one session conversationally with many requests, parallel subagents and several windows. Requests get forgotten, agents leave no record, and moving to a new session needs a manual handoff. After a crash or power cut nothing says what was open.

## What Changes
A crash-safe session journal (.rulebook/sessions/<id>.jsonl) written by non-blocking Claude Code hooks: every prompt is a tracked request, every subagent and turn is recorded, open requests are re-injected, and a new session can take over an unfinished one through rulebook_session checkpoint/resume. Released as 8.0.0.

## Impact
- Affected specs: none
- Affected code: src/core/sessions, src/cli/commands/hook.ts, claude-settings-manager.ts, v7-tools.ts
- Breaking change: rulebook update installs prompt/turn hooks by default
- User benefit: no request is lost across parallel work, sessions or a power cut
