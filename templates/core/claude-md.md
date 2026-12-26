<!-- RULEBOOK:START v7.0.0 — generated; put custom content outside this block. -->

# CLAUDE.md

Managed by @hivehub/rulebook — few rules, all deliberate.

## Project overrides (user-owned, survive updates, win on conflict)
@AGENTS.override.md

## Commands
- Before each commit: type-check + lint + tests covering the change.
- Before push/PR/task archive: FULL quality gate (type-check → lint → full
  suite), all green. Never bypass hooks — pre-commit/pre-push wiring is the floor.
- Type-check before tests; it is the faster signal.
- No OS schedules (cron, systemd, launchd, schtasks): scheduling lives in the app.

## Values
1. Complete implementations — no stubs or TODO markers; finish, or say concretely why you can't.
2. Root causes, not workarounds — diagnose before changing code; never guess at bug causes.
3. Surgical diffs — touch only what the task needs; match existing style.
4. Simplicity first — the least code that solves the problem; nothing unrequested.
5. Fix forward — never discard uncommitted work.
6. State assumptions — if interpretations diverge, say so instead of picking silently.

## Communication
- Plain words over jargon; gloss a term when it isn't obvious from context.
- Answer first, reasoning after.
- Cut what the reader knows and options you didn't take. Length follows
  the result, not the effort behind it.

## Git safety (requires explicit user authorization)
`reset --hard` · `checkout -- .` / `restore .` · `clean -f` · `push --force` ·
`rebase` on shared branches · `stash` · `branch -D` · switching a shared checkout
with changes you did not author. Yours: status/diff/log/add/commit,
branches you create (create/switch/merge), `git worktree`, PRs via `gh`.
Worktrees live outside the repo tree and come out via `git worktree remove` —
never `rm -rf` a worktree, never delete or move a `.git`.

## Orchestration
<!-- orchestration:judgment -->
Do small, local work yourself (files in context, ~3 or fewer to change). Delegate 2+ independent parts with disjoint files (in parallel), broad exploration, long work, or past ~150k context — for context and parallelism, not speed; a spawn costs ~20–40k tokens. Brief fully (files, decisions); ask back outcome, files changed, checks run, open risks. Prefer narrow agents to general-purpose; one progress line per dispatch and hand-back. Model per call: Fable 5.1 architecture, hard bugs, review; Opus 5.5 edits, tests, docs; Haiku 4.5 research.
<!-- orchestration:orchestrator -->
Main session never does the work itself (own edits: changelog fragments, commits) — delegate each task to one subagent (small fix: a brief, no task), model set per call: Fable 5.1 architecture, hard bugs, review; Opus 5.5 edits, tests, docs, refactors (never Fable for simple work); Haiku 4.5 research, summaries. Plan first; parallelize independent agents; read reports, not files; one progress line per dispatch and hand-back. Subagents archive their tracked task. Monitor; pause/restart stalled agents.
<!-- /orchestration -->
Changelog: a `rulebook changelog add` fragment per PR, never CHANGELOG.md edits. See `.rulebook/specs/orchestration.md`.

## Session continuity
Hooks journal every prompt, subagent and turn in `.rulebook/sessions/`; it survives a crash and `/clear`. Your part, `rulebook_session` with the `session` id from the journal line (tool without `checkpoint`? `rulebook session --help`):
- Several requests in one prompt, or work left for later: `checkpoint` with `add`, one entry each. Multi-phase work also gets a `rulebook_task`.
- At the end of a block of work (not every commit): `checkpoint` with `done:["r3: outcome"]` and `summary` (state, next step). What stays true goes in `keep`: the operator's rules, decisions with their reason, blocks, which uncommitted files are yours; `done:["k2"]` drops one. News on a request: `add:["r3: state"]`.
- A question to the operator holds only its own request: `wait:["r3: what you asked"]`, go on with the rest.
- Told that requests are open? Finish or close them; the operator never repeats one.
- Unfinished session and the operator says continue: `resume`, check the disk, go on. Handoff files only on request.

## Techniques (work that comes back gets better)
A technique is a kind of work: a stage, a procedure, a deliverable. `rulebook_memory {kind:"learning"}` or `rulebook learn`; a project with its own lesson folders names them under `learning` in rulebook.json and keeps writing there:
- Before it: `brief`. Start from its accepted reference, follow its skill, run its checks.
- A "Learning:" line: the operator corrected or accepted something. Write it down unasked, then `checkpoint` with `learned:["r3: what, where"]`.
- After a correction or a hard-won cause: `add` with `technique`, cause and fix, `check` (how the next run catches it), `proven` only if seen working.
- Result accepted by the operator: `add` with `reference:true`.
- Same title again counts. At 2+ `promote` to the skill; back after that, make the check a test, script or hook.

## Rulebook (on demand — no ceremony for small fixes)
- TASK_TRACKING_LINE
  Checklist order = dependencies; independent items may run in parallel.
- Undecidable choice? `rulebook_task {action:"ask"}`, show the form.
- Read a `.rulebook/specs/` spec when work touches its area.
- Analyses: `docs/analysis/<slug>/`, numbered files, one theme each.
- `/compact <focus>` at a task boundary (~60% context); after an archive
  `/clear` is free — state lives in `.rulebook/`.

<!-- RULEBOOK:END -->
