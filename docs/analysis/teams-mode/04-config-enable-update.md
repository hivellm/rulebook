# 04 — Config, `team enable`, and `rulebook update`

## F-015 — Today's config surface cannot express the mode safely

**Evidence**:
- `config --set` writes top-level keys only (`src/cli/commands/misc.ts:385-397`).
- `updateConfig` merges only the top level (`config-manager.ts:298-304`), so
  saving `{ tasks: { teams } }` would wipe `tasks.backend`.
- `RULEBOOK_CONFIG_KEYS` (`update.ts:69`) uses `satisfies
  Record<keyof RulebookConfig, true>`. A new **top-level** key must be listed
  there, or the compiler fails. A nested `tasks.team` needs no change there
  (`tasks` is already carried over).
- Pre-existing bug: `index.ts:158-164` does not pass `options.disable`, so
  `config --feature x --disable` does not disable anything.

**Conclusion**: use a dedicated command that spreads `config.tasks`, and nest
the setting under `tasks` (precedent: `tasks.backend`, `types.ts:215-219`):

```jsonc
"tasks": {
  "backend": "files",
  "team": { "enabled": true, "minVersion": "7.6.0" }
}
```

**Confidence**: high.

## F-016 — The building blocks for moving folders exist

**Evidence**: atomic same-volume `renameSync` (`task-manager.ts:419, 769`);
metadata updates already merge and keep `questions`/`blockedBy` (785-797).
`v6-cleanup.ts` has a plan-then-apply pattern (`planV6Cleanup` 189,
`applyV6Cleanup` 395) that the migration can copy.
**Impact**: the migration is `tasks/<id>` → `tasks/<handle>/<id>`, plus
`author` in the metadata, with no loss of open questions.
**Confidence**: high.

## F-017 — Author of existing tasks: infer from git, confirm, allow override

**Options**: (a) everything goes to whoever runs `enable`; (b) the creator of
`<task>/proposal.md` from
`git log --diff-filter=A --format=%an -- .rulebook/tasks/<id>/proposal.md`,
slugified; (c) explicit `--assign <id>=<handle>`.
**Recommendation**: (b), falling back to (a) for untracked tasks, with (c)
overriding both. The plan is printed before anything moves.
**Hypothesis, not validated**: git rename detection lets a teammate who edited
`tasks/<id>/tasks.md` on an old branch merge cleanly after the move. This must
be tested before the docs promise it. Until then, the docs say "merge open
branches, or rebase them, after the migration commit".
**Confidence**: medium.

## F-018 — `rulebook update` should hint, never migrate

**Evidence**: the update flow (`updateSingleProject`, `update.ts:167`) already
asks once and remembers the answer for `permissions.autoApprove`
(`update.ts:573-601`, `init.ts:428`). `--yes` or a non-TTY keeps the default.

**Proposed behaviour**:

| State found by `update` | Action |
|---|---|
| Mode off, `git shortlog` shows ≥2 authors under `.rulebook/tasks/` | Print one line: *"Several people create tasks here; `rulebook team enable` keeps them apart."* Never asks again once declined (stored as `tasks.team.enabled: false`). |
| Mode on, flat legacy tasks present (created by an older client) | List them and offer to move them (same code as `enable`); `--yes` moves them to the inferred author. |
| Mode on, clean | Nothing. |

The only migration path is `rulebook team enable`, so there is never a
surprise mass move during a routine update.
**Confidence**: high on the pattern; the shortlog heuristic is a
recommendation.

## F-022 — Version skew: old clients misread the nested layout

**Evidence**: F-003 also applies to every **released** version up to 7.5.0.
A teammate still on 7.5.0 sees `tasks/alice/` as a pending task named
"alice", and their agent creates new tasks flat.
**Impact**: high in practice. Team members upgrade at different times.
**Mitigation**:
- `enable` stores `tasks.team.minVersion` and prints *"Everyone on this
  project needs rulebook ≥ 7.6.0 before you commit this."*
- New clients read legacy flat tasks without errors (mixed layout, F-014),
  and `update` offers to move them (F-018).
- Old clients cannot be fixed retroactively. This is documented, not coded.

**Confidence**: high.
