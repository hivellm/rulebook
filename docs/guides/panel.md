# The side panel

A panel beside the chat that shows, for the session you are in:

- **Waiting for you:** the questions only you can answer.
- **Agents:** each one at work, what it is doing now, for how long, and whether it
  has done nothing for ten minutes.
- **Under way:** the requests an agent is on, with its name.
- **To do:** what you asked for and nobody is on yet. Your own requests come first, in
  your own words until the agent gives them a short title.
- **Done last,** and how many of all requests are done.

It needs no list kept by hand: agents come from Claude Code, the rest from the
[session journal](session-journal.md). A request that waits is always visible, so one
that was forgotten can be seen.

## Install

In a terminal session of Claude Code:

```
/plugin install rulebook --marketplace hivellm/rulebook
```

or from a shell:

```bash
claude plugin marketplace add hivellm/rulebook
claude plugin install rulebook@hivehub
```

The panel opens by itself in every new session; `/panel` opens it again. It works in
the terminal, in the desktop app and in the VS Code extension. The labels follow the
language of your computer (English and Portuguese so far).

## What the agent writes

Titles and the line under an agent are the agent's part, in your language:

```
rulebook_session {action:"checkpoint", session, show:["r3: Cover of the report", "docs: writes the guide"]}
rulebook session checkpoint <id> --show "r3: Cover of the report"
```

The panel reads `.rulebook/sessions/<session-id>.todo.json`, which is written again at
every prompt, checkpoint and end of a turn. A panel or script of your own can read it too.
