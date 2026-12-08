---
name: "Rulebook Task Management"
description: "Spec-driven task management for features and breaking changes with OpenSpec-compatible format"
version: "1.0.0"
category: "core"
author: "Rulebook"
tags: ["task-management", "openspec", "spec-driven", "workflow"]
dependencies: []
conflicts: []
---

# Rulebook Task Management

Use Rulebook's task system for spec-driven development. Create a task BEFORE implementing any feature, breaking change, architecture change, or performance/security work. Skip it for bug fixes, typos, and non-breaking dependency updates.

## Workflow

1. Create the task with its content in one call: `rulebook_task {action:"create", taskId, why, what, items, impact}`
   via MCP, or `rulebook task create <task-id> --why .. --what .. --item ..` — proposal.md and tasks.md are written complete
2. Add spec deltas (`specs/<module>/spec.md`) when the change has requirements
3. Validate: `rulebook task validate <task-id>`
4. Implement, checking off `tasks.md` items in order
5. Archive when done: `rulebook task archive <task-id>`

Prefer the MCP tools (`rulebook_task/list/show/validate/archive`) when the MCP server is enabled. Never create task directories by hand.

## Structure

```
.rulebook/tasks/<task-id>/
├── proposal.md         # Why and what changes
├── tasks.md            # Checklist only — no explanations
├── design.md           # Technical design (optional)
└── specs/<module>/spec.md
```

## Team mode (people sharing one repo — not Claude Code Agent Teams)

Only when `.rulebook/rulebook.json` has `tasks.team.enabled: true`:

- Tasks live in `.rulebook/tasks/<handle>/<task-id>/` (find one with `.rulebook/tasks/**/<task-id>/`). Ids stay unique project-wide; the archive stays flat.
- `list` shows your tasks; use `author:"all"` (CLI `--all`) only when the developer asks for everyone's.
- On `{error:"author-unknown", suggested, fix}`: ask the developer which handle to use (offer `suggested`), run `rulebook team whoami --set <handle>`, retry.
- Never create a task in another handle's folder. Working on a teammate's task is fine (the response carries `owner`); `rulebook task reassign <id> <handle>` moves it.

## Changelog fragments

Never edit `CHANGELOG.md` directly. Each user-visible change adds one file, `.rulebook/changes/<name>.md`, with front matter `type:` (added | changed | deprecated | removed | fixed | security) and optional `breaking: true`, then the markdown entry. `rulebook changelog add --type <t> --message "<markdown>"` writes it; `rulebook changelog release <version>` collects all fragments into CHANGELOG.md at release time.

## Formats

`proposal.md`: `## Why` + `## What Changes` + `## Impact` (affected specs/code, breaking Y/N).

`tasks.md`: numbered phases with `- [ ] 1.1 <simple item>` entries only.

Spec deltas (`specs/<module>/spec.md`):

```markdown
## ADDED Requirements

### Requirement: <Name>
The system SHALL <do something>.

#### Scenario: <Name>
Given <context>
When <action>
Then <expected result>
```

Use `## ADDED` / `## MODIFIED` / `## REMOVED` headers; scenarios use 4 hashtags.

See `.rulebook/specs/rulebook.md` for the full format reference.
