# Session Journal

Rulebook 8.0.0 and later record what each agent session was asked, which
subagents it ran and where it stopped. A new session continues from there: no
handoff file, no repeating the request.

## What it solves

- Requests sent one after another in a long conversation get lost.
- Subagents run in parallel and leave no record of what they were doing.
- Changing session, window or account means writing a handoff by hand.
- A crash or a power cut leaves nothing that says what was open.

## How it works

`rulebook init` and `rulebook update` install one small hook on seven Claude Code
events. The hook writes to `.rulebook/sessions/<session-id>.jsonl`, one file per
session, so parallel sessions never write the same file.

| Event | What is recorded |
|---|---|
| `SessionStart` | start, process id, transcript path |
| `UserPromptSubmit` | the prompt, as request `r1`, `r2`, … |
| `SubagentStart` / `SubagentStop` | the agent and its final report; not what Claude Code reports there of its own, such as the next prompt it suggests |
| `PostToolUse`, of the question box only | what you answered in it |
| `Stop` | the last message of the turn |
| `SessionEnd` | how the session ended |

Every event is flushed to disk before the work goes on. A line cut short by a
power cut is skipped and does not damage the others. The hook never blocks a
prompt or an agent, and of all tool calls runs only on the question box. It holds the end of a turn,
once for each reason, when [something learned is not written
down](techniques.md#nothing-is-lost-when-a-session-closes) or, with nothing running, [a
request is open that waits for nobody](operator.md#going-on-without-being-told). It takes about
0.15–0.35 s per event on Windows, a good part of it Node's own start-up.

### When a request closes

- **By itself**: it was the only one pending and its turn ended with no agent
  running. Ordinary questions need no bookkeeping and add no context.
- **By name**: requests that overlapped stay open. The agent is reminded of them
  on every prompt until it closes each one with an outcome.

A turn that ends normally with the work half done also closes its request. The
agent is told to add what is left as a new request (`add`); that part depends on
the agent, not on the hook.

### News on a request

`add:["r3: chest rebuilt, paint missing"]` on an open `r3` records where it stands
instead of making a second request. Your own words stay as they were; reminders and
`resume` show the newer text. A second `r3: …` in the same call, or one on a closed
request, is a new request.

### When a request waits for you

An approval or a choice that only you can give is not unfinished work. The agent
marks it with `wait:["r3: push to main?"]`: the request stays open past the end of
the turn, is shown as waiting for you, and moves along with `resume`. `done` closes it.
A question that belongs to no request goes in without an id: `wait:["delete the old files?"]`.

Work can also wait for another session: `wait:["r3: session render: builds the engine"]`.
The turn may end, you are not asked anything, and the news (`add:["r3: it is built"]`)
makes it open work again.

### Who is on what

An agent whose description starts with the id of a request (`r3: new layout`), or that
is named in its news (`add:["r3: agent layout does it"]`), has that request. While agents
are at work, the main session cannot end its turn with

- an agent that came back and nothing said about its request since: it gets your words
  again, to hold the result against them and look at it;
- a request older than five minutes that nobody is on: it is given to an agent, closed,
  or you are told what it waits for. Asked once per request.

`sessions.keepGoing: false` in rulebook.json turns this off.

An agent that lives long reads its whole conversation again on every step. When one comes
back with more than 150k tokens of it, the main session is told to give the next step to a
new agent with a short brief.

### Questions come up in the question box

A question at the end of a long message is easy to overlook, and the session waits for
hours. So a turn that ends with a question, or with a request that waits for your answer
(`wait`), is held once for that question: the agent puts it in the question box of Claude
Code (AskUserQuestion), several in one box, its recommendation first. Your answer is
recorded like a prompt and comes back after a compaction. Agents cannot open the box; they
hand the question to the main session. `sessions.questionBox: false` turns this off.

### Work that is in no commit

Every 45 minutes at most, the session is told when ten or more files were changed over
an hour ago and are in no commit: it commits what is tested, before the next step.
`sessions.uncommitted: false` turns it off.

### What stays valid

`summary` says where the work stands and is replaced by the next one. `keep` is
for what the next session must know and cannot see on disk: your rules, a
decision and its reason, a block, which uncommitted files belong to this work.
Kept facts (`k1`, `k2`, …) come back after compaction and move to the session
that resumes; `done:["k2"]` drops one. Above 20 the agent is asked to drop what no
longer holds, and when all of them together are too long the longest are cut
(`rulebook session show <id>` has them whole).

### Continuing in another session

A new session is told which sessions of the project left work open. Say
"continue" and the agent takes the work over:

```
rulebook_session {action:"resume", session:"<this one>", from:"<the other>"}
```

Open requests and interrupted agents move to the new session, and the old one is
no longer offered. The answer also has the checkpoints, the agent reports, the
last message and the transcript path.

| State | Meaning |
|---|---|
| `active` | its process is running (possibly in another window) |
| `ended` | closed normally, `/clear` included |
| `interrupted` | the process is gone without closing: crash, power cut, killed |

A window that no longer works after a change of account still counts as `active`
while it is open. Tell the agent that the window is abandoned and it can resume it.

## Commands

```bash
rulebook session list          # last 14 days, with open requests (--all for every session)
rulebook session show <id>     # requests, agents, checkpoints and last message

# For agents without the rulebook_session tool, or with one older than 8.0.0:
rulebook session checkpoint <id> --add "…" --done "r3: outcome" --wait "r4: question" --summary "state, next step"
rulebook session checkpoint <id> --json < file.json   # {"add":[],"done":[],"wait":[],"keep":[],"summary":""}
rulebook session resume <other id> --session <this id>
```

| `rulebook_session` action | Parameters |
|---|---|
| `start` | — (the answer lists `unfinishedSessions`) |
| `checkpoint` | `session`, and any of `add`, `done` (`"r3: outcome"`), `wait` (`"r4: question"`), `keep`, `learned` (`"r3: what, where"`), `summary` |
| `resume` | `session`, `from` |
| `end` | `summary` (saved to `PLANS.md`) |

## Privacy

The journal has the text of your prompts and of the agents' answers, up to 4,000
characters each. It stays on your machine: rulebook's `.gitignore` block ignores
the folder. Common credential shapes (keys, tokens, passwords in assignments) are
masked before writing, but personal data is not. Nothing is deleted
automatically; the files can be deleted at any time.

## Turning it off

```json
{ "sessions": { "journal": false } }
```

in `.rulebook/rulebook.json`, then `rulebook update` removes the hooks.
`checkpoint` and `resume` keep working when called.

## Limits

- The hooks are for Claude Code. In other tools the agent can call `checkpoint`
  itself, with any short label as `session`.
- Hooks need an installed `@hivehub/rulebook` 8.0.0 or later, in the project or
  globally. With `npx` alone, `rulebook update` warns that they were not installed.
- After a power cut, what happened since the last event is not in the journal.
  The transcript usually has it, and the files on disk always win.
- A session that was already open when the hooks were installed has no record of
  earlier requests. Its next prompt tells the agent to register them.
- The journal does not travel between machines.
### The same conversation under a new id

Reopening a conversation in another account, or forking it, gives it a new session id.
The hook reads in the transcript which session it was copied from. Once that window is
closed, its open requests, kept facts and unwritten lessons move to the copy, without
`resume`. When you went on in the old window, both keep their own work.

