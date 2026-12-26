## 1. Implementation
- [x] 1.1 Journal core: append-only fsynced events, fold to a session view, session state (active/ended/interrupted), resume that moves open requests
- [x] 1.2 Hook event `session` (SessionStart, UserPromptSubmit, SubagentStart, SubagentStop, Stop, SessionEnd): fail-open, never blocks
- [x] 1.3 Settings wiring in init/update/claude, on by default, off with sessions.journal=false; doctor names the hook
- [x] 1.4 MCP rulebook_session checkpoint and resume, start lists unfinished sessions; CLI `rulebook session list|show`
- [x] 1.5 Agent guidance: CLAUDE.md, AGENTS.md and orchestration spec templates; guide and README
- [x] 1.6 Tests, live check against this repository, version 8.0.0 and changelog

## 2. Tail (docs + tests — check or waive with tailWaiver)
- [x] 2.1 Update or create documentation covering the implementation (user-visible change: a `rulebook changelog add` fragment, never CHANGELOG.md edits)
- [x] 2.2 Write tests covering the new behavior
- [x] 2.3 Run tests and confirm they pass
