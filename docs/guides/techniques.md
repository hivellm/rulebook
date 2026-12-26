# Techniques

Rulebook 8.0.0 and later help a project get better at the work it repeats. A
**technique** is a kind of work: a release, a data migration, painting a model,
answering a type of ticket. Each has its lessons, the results you accepted and,
in time, its own skill.

## What it solves

- The same mistake is corrected again in every session.
- Lessons are written down and nobody reads them at the right moment.
- New work starts from scratch instead of from the last good result.
- A skill is written once and never improves.

## How it works

1. **Before the work** the agent reads the brief of that technique, and only that
   one: the skill, the results you accepted and the open lessons, each with the
   check that catches it.
2. **You correct a result.** The agent fixes it and records the lesson: cause,
   fix and the check for next time. A fix not yet seen working is marked as not
   proven.
3. **It happens again.** The count goes up, and at two the lesson goes into the
   technique's skill.
4. **It happens although the skill teaches it.** Rulebook says so: the check has
   to become a test, a script or a hook.
5. **You accept a result.** It becomes the reference the next one starts from.

At session start the agent is told which techniques the project has. When your
prompt names one ("prepare the release"), its checks and references come along
with the prompt, once per session and again after compaction. The same happens
when the agent notes work in a checkpoint or takes over another session: you say
"go on", its own note says what kind of work that is. Name techniques
with the words you use when you ask for that work. Both come from the
[session journal](session-journal.md) hook; without it, the names are in
`rulebook_session {action:"start"}` and the agent has to ask for the brief.

### Without being asked

You should not have to say "write this down". When a prompt reads as a correction
("the wing came out stiff", "ja falei") or as an accepted result ("ficou
excelente"), the agent is told so together with the prompt, and asked again until
it answers with `checkpoint` `learned:["r3: what, file"]`. The file has to exist: "an
agent will write it" stays due. "Nothing new, because …" is an answer too. Work that
goes by without such words counts as well: after a compaction, or eight prompts, with
nothing written down the agent is asked what the finished requests taught.
`rulebook session show <id>` lists what was learned and what is still due.

The words are a rough filter in Portuguese and English: they decide when to
remind, not what is true. The agent judges.

### Nothing is lost when a session closes

- **Before the last message.** When a turn ends with something learned not written
  down, the hook holds it once and names what is missing. While agents run it waits
  until the debt is old (eight prompts or a compaction): the last correction has no
  outcome yet, but a session that coordinates always has agents at work. The agent writes it down, says why there is nothing new, or says that the work goes on.
  It is not held again for the same debt.
- **When the window closes anyway** (crash, change of account), the next session of the
  project is told, and `resume` hands the debt over by name, with the transcript.

An agent that is sent to do something in a technique gets its lessons at the start
too, and is asked to report what it learned.

### Lessons the project already keeps

A project with its own folder of lessons goes on writing there. Name the places in
`.rulebook/rulebook.json`:

```json
{
  "learning": {
    "lessons": ["Docs/Lessons"],
    "update": ["Docs/Rules", "Docs/Manual"],
    "consolidate": ["Docs/Manual", "Shared"],
    "words": { "painting": ["pintura", "textura"], "skin": ["pele"] },
    "remind": true
  }
}
```

- `lessons`: folders with one markdown file per lesson. Techniques come from
  `technique` or `stages` (front matter, or JSON in a leading comment) and from the
  first word of the file name; the sections **Cause**, **Fix** and **Check** are used
  when they are there.
- `update`: named to the agent as the places a lesson may have to change.
- `consolidate`: files or folders where lessons are gathered for others: a manual, a
  submodule that shares the method. Once ten lessons were committed after the last
  commit there, the agent is told at the start of a session, after a compaction and when
  it writes the next lesson, to give the gathering to an agent. Any commit there counts
  as gathered. Pushing stays with you.
- `words`: other words for a technique, in the language you type. A name that is no
  technique is a subject: `skin` gathers the lessons with "skin" in their title. Leave out words that also
  mean something common: `pelos` (hairs) is "by the" in Portuguese, and brought the
  hair lessons to a prompt about something else.
- `remind`: `false` turns the reminders and the hold off.

What depends on the agent: judging what a correction teaches, reading the brief when the
prompt does not name the technique, and writing a useful check. Rulebook counts, sorts and brings back; it does not judge
whether a lesson is right.

## Commands

```bash
rulebook learn brief                       # the techniques of this project
rulebook learn brief release               # what to read before a release
rulebook learn capture --technique release \
  --title "Lockfile left behind" \
  --content "Bumping package.json alone fails npm ci. Run npm install after it." \
  --check "npm ci in a clean clone passes" --proven
rulebook learn capture --technique release --reference \
  --title "8.0.0" --content "commit db8dd9f: one commit, changelog first"
rulebook learn promote <id> skill          # into .claude/skills/release/SKILL.md
rulebook learn retire <id> --reason "npm 12 updates the lockfile itself"
```

The MCP equivalent is `rulebook_memory {kind:"learning"}` with `add`, `brief`,
`list`, `show`, `promote` and `retire`.

## Where it lives

`.rulebook/learnings/`, one markdown file and one metadata file per lesson,
committed with the repository. Learnings from earlier versions keep working;
capture one again with `--technique` to place it. Retired lessons stay on disk
and leave every brief.
