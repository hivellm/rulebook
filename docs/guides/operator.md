# How you work, in every project

Rulebook 8.0.0 and later read one file of yours at the start of every Claude Code
session, whatever the project and the account: `~/.claude/operator.md`.

## What it solves

You say "answer in Portuguese", "commit on main", "do not ask, decide" in one
project. The agent writes it down there, and in the next project you say it again.

## What goes in

Rules that hold wherever you work: language, when to commit, who pushes, how much to
test, when to ask. One line each. What holds in one project stays in the rules of that
project, and wins where the two differ.

```bash
rulebook operator                              # show it
rulebook operator add "commit on main, no branch unless I ask"
```

You can also edit the file. The first 3,000 characters are read; comments and
headings are left out.

When a prompt reads as a standing rule ("always", "never", "from now on"), the agent is
asked to write it where it holds: here or in the project.

A session that is already open gets the file again with your next prompt after it changed.

## Going on without being told

When a turn ends, nothing runs in the background, and a request of yours is still open
and waits for nobody, the [session journal](session-journal.md) hook holds the turn
once for that request and names it. The agent goes on, closes it, or marks what only
you can answer. A session paused on purpose (a pause, a handoff, a change of account) is
not held. Turn it off for a project with `"sessions": {"keepGoing": false}` in
`.rulebook/rulebook.json`.

## Limits

- It needs the session journal hooks, installed by `rulebook init` and `rulebook update`.
- Agents that do not run Claude Code hooks (Codex, for one) do not get the file.
- It is text for the agent, not a lock. What must never happen belongs in a hook or in
  the permissions of Claude Code.
