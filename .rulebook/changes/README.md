# Changelog fragments

Never edit `CHANGELOG.md` directly. Each user-visible change adds one file here,
`<name>.md` (kebab-case, e.g. the branch name), so parallel branches never edit
the same lines:

```markdown
---
type: fixed        # added | changed | deprecated | removed | fixed | security
breaking: false    # optional
---
- **Short title.** What changed for the user.
```

The body is markdown, inserted verbatim under its group.

- `rulebook changelog add --type <t> [--name <n>] [--breaking] --message ".."`
  writes a fragment (the name defaults to the current git branch).
- `rulebook changelog preview [--version <v>]` prints the section a release
  would write.
- `rulebook changelog release <version>` collects every fragment into
  `## [<version>] - <date>` in `CHANGELOG.md` and deletes them. It does not
  bump `package.json`.

This README is not a fragment; the release ignores it. Guide:
`docs/guides/changelog-fragments.md`.
