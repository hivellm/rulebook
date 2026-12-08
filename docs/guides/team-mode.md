# Team Mode — Using Rulebook in a Team

Team mode keeps each developer's Rulebook tasks apart when several people
(and their AI agents) work in one repository. It needs Rulebook **7.6.0 or
later** and is **off by default**: until you enable it, nothing changes.

> "Team" here means **people sharing a repo**. It has nothing to do with
> Claude Code **Agent Teams** (several agents in one session), which Rulebook
> also supports under its own settings.

## What it solves

Without team mode every task lands in one flat folder,
`.rulebook/tasks/<task-id>/`, with no author. In a shared repo that means:

- your session lists a teammate's task as "active", and your agent may pick
  it up;
- `rulebook task list` mixes everyone's backlog;
- nobody can tell from the files who owns a task.

With team mode on:

| | Before | Team mode |
|---|---|---|
| Task folder | `.rulebook/tasks/<task-id>/` | `.rulebook/tasks/<handle>/<task-id>/` |
| Author | none | `author` in the task's `.metadata.json` |
| Default list | every task | **your** tasks; `--all` for everyone's |
| Archive | `.rulebook/archive/<date>-<task-id>/` | unchanged (flat); the author travels in the metadata |

A **handle** is your short name in the repo, such as `jane-doe`: lowercase
letters, digits and `-`, up to 39 characters, starting with a letter or digit.
`archive`, `readme` and names that look like task ids (`phase3_...`) are not
allowed.

Task ids stay unique across the whole project, and phase numbers are one
shared sequence, so `phase7_x` means the same task to everyone.

## Rollout order (read this first)

Older Rulebook versions do not understand the new layout. A teammate still on
7.5 sees every handle folder (`tasks/jane-doe/`) as a fake pending task, and
their agent keeps creating tasks in the old flat place. So the order matters:

1. **Everyone upgrades to 7.6.0 or later** (`rulebook update` in each clone)
   before the migration commit lands.
2. **One person enables the mode** and pushes the result as **one commit**
   (the "migration commit").
3. **Everyone merges or rebases their open branches** onto the migration
   commit, then runs `rulebook team whoami --set <handle>` once.

## Enable (one person, once)

Commit your work under `.rulebook/tasks/` first: `enable` refuses to
run while that folder has uncommitted changes, and lists the files
(`--dry-run` only warns about them).

`enable` needs your handle. If none is set, it asks in a terminal (suggesting
one from your git `user.name`) and saves the answer; in a script it stops and
prints the `rulebook team whoami --set <handle>` command to run first.

Preview the plan. Nothing is moved:

```bash
rulebook team enable --dry-run
```

The plan is a table of each existing task, the handle it will move to and
where that handle came from, first match wins:

1. `--assign` (below);
2. the author recorded in the task's metadata (`author`, else `createdBy`).
   A task moved back by `rulebook team disable` keeps it, so enabling again
   returns every task to its owner;
3. the git author who created the task's `proposal.md`. When that author is
   you (same git `user.name` or `user.email`), your handle is used, not a
   slug of your name;
4. whoever runs the command (tasks git cannot attribute, e.g. never committed).

An old task whose folder name has no `phase<N>_` prefix and looks like a
handle (e.g. `cleanup`) is flagged; it moves in the same run. If anything in
the plan cannot move safely (a bad handle, an id that already exists in a
handle folder, a task or folder named like a target handle — compared
ignoring case, since Windows and macOS treat `Bob` and `bob` as one
folder), the plan lists the problems and nothing moves. Fix any wrong guess
with `--assign`:

```bash
rulebook team enable --assign phase3_add-auth=jane-doe --assign phase4_cache=ravi
```

Apply it. It asks for confirmation; add `--yes` to skip it (without a
terminal and without `--yes` it prints the plan and exits with an error,
moving nothing):

```bash
rulebook team enable
```

This moves each task with `git mv` (history is kept; a task git does not track,
or a project that is not a git repository, gets a plain rename), writes
`author` into each task's metadata and turns the mode on in
`.rulebook/rulebook.json`, keeping the rest of `tasks` (such as `backend`):

```jsonc
"tasks": {
  "team": { "enabled": true, "minVersion": "7.6.0" }
}
```

`minVersion` records the oldest Rulebook that understands the layout. Commit
everything as one commit and push it. Running `enable` again once the mode is
on and no flat task is left does nothing ("nothing to migrate").

## Set your handle (every developer, once per clone)

```bash
rulebook team whoami              # shows the handle Rulebook resolves for you
rulebook team whoami --set jane-doe
```

`--set` saves the handle in your **local** git config (`rulebook.user`). It
is never committed, so each person keeps their own.

Rulebook looks for your handle in this order:

1. the `RULEBOOK_USER` environment variable (useful for CI and containers);
2. `git config rulebook.user`;
3. a suggestion made from your git `user.name` ("Jane Doe" → `jane-doe`),
   which you are asked to confirm — it is never used silently;
4. otherwise, it asks.

If your agent tries to create or change a task before you have a handle, the
Rulebook tool answers `author-unknown` with a suggested handle. The agent
asks you which handle to use, runs `rulebook team whoami --set <handle>` and
tries again. This happens once per clone.

## Daily use

```bash
rulebook task list                     # your tasks
rulebook task list --all               # everyone's, with an author column
rulebook task list --author ravi       # one teammate's
rulebook team status                   # mode, your handle, tasks per handle
```

"Your tasks" also include legacy flat tasks nobody owns (no recorded
author): they are unassigned work, so everyone sees them. The CLI shows `-`
in their Author column and the MCP list marks them `unassigned: true`.

Through the MCP tool, `rulebook_task {action:"list"}` shows your tasks too.
Agents ask for everyone's (`author:"all"`) only when you ask them to. Until
you set a handle, the list shows everyone's tasks with a hint to set one.

Your session start and `.rulebook/STATE.md` list your tasks and the
unassigned legacy ones (the active task is your first in-progress one) and
only count your teammates'. There is no committed tasks index
(`.rulebook/tasks/README.md`) any more: it was rewritten on every task change
and caused merge conflicts. `rulebook update` deletes an old generated one, and
the managed `.gitignore` block ignores it in case a teammate's older version
writes it again.

New tasks always go into your own folder, `.rulebook/tasks/<your-handle>/`.
Everything else (create, validate, update, archive) works as before.

A top-level folder of `.rulebook/tasks/` that holds `proposal.md`,
`tasks.md` or `.metadata.json` is always a task (a legacy flat one), never a
handle folder, even without a `phase<N>_` prefix, so a pre-prefix task merged
in from an old branch stays a task.

If a merge leaves the same task id in more than one folder, reads pick one
(yours first), but `delete`, `archive` and `reassign` refuse and list every
copy: keep one copy by hand, then retry.

## Picking up a teammate's task

You may work on a teammate's task: commands and tools find it by id, wherever
it lives, and the MCP response names its `owner` so the agent knows whose it
is. Neither you nor your agent creates new tasks in someone else's folder.

To hand a task over for good, move it:

```bash
rulebook task reassign phase4_cache jane-doe
```

This moves the folder to the new handle and records the new `author` in the
task's metadata, keeping `createdBy` and appending `{ from, to, at }` to a
`reassigned` history. Commit it like any other change. It only works with
team mode on.

## Keeping the layout clean

`rulebook update` never migrates on its own:

- **Mode off, several people creating tasks** — it prints a one-line hint
  that `rulebook team enable` exists. After `rulebook team disable` the mode is
  recorded as off (`"enabled": false`) and the hint never shows again.
- **Mode on, flat tasks found** (for example, created by someone still on an
  old version) — it lists them and offers to move them to their inferred
  author (same plan as `enable`). `rulebook update --yes` moves them without
  asking; without a terminal and without `--yes` it only lists them. Like
  `enable`, it moves nothing while `.rulebook/tasks/` has uncommitted changes
  (it lists them).

## Disable

```bash
rulebook team disable --dry-run   # preview
rulebook team disable             # asks first; --yes skips the question
```

Moves every task back to `.rulebook/tasks/<task-id>/` and turns the mode off.
Like `enable`, it refuses while `.rulebook/tasks/` has uncommitted changes.
If any task cannot move back (the same id in two handle folders, an id that
already exists flat, or an id without a `phase<N>_` prefix), it lists them and
moves nothing. Commit the result as one commit, and have teammates merge or
rebase open branches after it, as with enabling.

## GitHub Issues backend

With `tasks.backend: "github"`, tasks are GitHub issues, so there are no
folders to move. The author is the issue's author, and "my tasks" are the
issues you opened (`gh`'s `--author @me`).

## See also

- Design and findings: [`docs/analysis/teams-mode/`](../analysis/teams-mode/README.md)
- Task format and agent rules: `.rulebook/specs/rulebook.md` in your project
