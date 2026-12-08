# Changelog Fragments

Rulebook 7.7.0 and later keep changelog entries out of the shared
`CHANGELOG.md` until release time. Each change adds its own small file to
`.rulebook/changes/`; `rulebook changelog release <version>` collects them
into a new version section and deletes them.

## What it solves

When every pull request adds its entry under `## [Unreleased]`, two branches
that touch unrelated code still edit the same lines of the same file. The
second one to merge hits a conflict in `CHANGELOG.md`, and resolving it by
hand the wrong way (keeping one side) silently drops an entry.

With fragments, no two branches touch the same file, so the conflict cannot
happen. This is the model used by changesets and towncrier.

## The fragment format

One file per change: `.rulebook/changes/<name>.md`.

```markdown
---
type: fixed        # added | changed | deprecated | removed | fixed | security
breaking: false    # optional
---
- **Login timeout.** Sessions no longer expire after 5 minutes.
```

- `type` (required) picks the Keep a Changelog group: Added, Changed,
  Deprecated, Removed, Fixed or Security.
- `breaking: true` (optional) lists the entry first in its group and prefixes
  it with `**BREAKING:**` (unless the text already says BREAKING).
- The body is markdown — one or more bullets or paragraphs — inserted
  verbatim under its group.
- `<name>` is kebab-case: lowercase letters, digits and single hyphens
  (`fix-login-timeout`). Names are unique; `readme` is reserved.
- `.rulebook/changes/README.md` may explain the format to humans; the release
  ignores it, along with any file that does not end in `.md`.

Write fragments by hand or with the CLI. Agents in a rulebook project are told
to write a fragment and never to edit `CHANGELOG.md` directly.

## Commands

### `rulebook changelog add`

```bash
rulebook changelog add --type fixed --message "**Login timeout.** Sessions no longer expire."
rulebook changelog add --type removed --breaking --name drop-v1-api --message "Removed the v1 API."
```

- `--type` and `--message` are required without a terminal; in a terminal
  the command asks for what is missing.
- `--name` defaults to the current git branch, slugified
  (`feat/login-timeout` → `feat-login-timeout`), with `-2`, `-3`, … when that
  name is taken. An explicit `--name` that already exists is refused.
- A one-paragraph message that is not a list item becomes a single bullet.
- It prints the path of the new file.

On Windows, a `.cmd` launcher (seen with `npx`) can cut a multi-line
`--message` to its first line. For a multi-line entry, run `add` with the
first line and then edit the file it prints.

### `rulebook changelog preview [--version <v>]`

Prints the section `release` would write — under `## [Unreleased]`, or under
`## [<v>] - <today>` with `--version`. It writes nothing and exits 0.

### `rulebook changelog release <version> [--date YYYY-MM-DD] [--dry-run]`

1. Validates every fragment first. A missing or unknown `type`, a bad
   `breaking` value, an unknown front matter key or an empty body stops the
   release with an error naming each bad file; nothing is written.
2. Builds `## [<version>] - <date>` (date: today, or `--date`) with the groups
   in Keep a Changelog order. Within a group, breaking fragments come first;
   fragments are ordered by file name, so every machine produces the same
   text.
3. If `CHANGELOG.md` starts its version list with `## [Unreleased]` (the
   heading may carry a suffix, such as `## [Unreleased] — 7.6.0`), its content
   is folded in: free text before the first `###` stays at the top, and its
   `### Group` blocks merge with the fragment groups. That heading is
   replaced. Without one, the new section goes before the first `## [`
   heading; a missing `CHANGELOG.md` is created with the standard header.
4. Writes `CHANGELOG.md`, then deletes the consumed fragments.

It refuses a version that is already in the file. With no fragments and no
`[Unreleased]` content it prints "Nothing to release", exits 0 and writes
nothing, so running it twice is safe. `--dry-run` prints the section and
changes nothing.

`release` does **not** bump the version in `package.json` (or any other
manifest). A typical release:

```bash
rulebook changelog preview --version 1.4.0   # Review the entries
rulebook changelog release 1.4.0             # Write CHANGELOG.md, delete the fragments
npm version 1.4.0 --no-git-tag-version       # Bump the package yourself
git add -A && git commit -m "chore(release): 1.4.0"
```

## Adopting it in an existing project

1. Run `rulebook update` (7.7.0+). It adds `!/.rulebook/changes/` to the
   managed `.gitignore` block so fragments are committed, and refreshes the
   generated rules and workflows.
2. Leave the existing `CHANGELOG.md` alone. An open `## [Unreleased]` section
   is collected together with the fragments at the next release.
3. From then on, each branch writes a fragment instead of editing
   `CHANGELOG.md`.
