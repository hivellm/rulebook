# Proposal: phase5_team-docs-release

## Why
The generated rules tell the LLM the flat task path; in team mode it must resolve identity, ask the developer on author-unknown and work in its own folder (F-007, F-010, F-013).

## What Changes
Team-mode guidance in templates, nested-path guard test, user guide, CHANGELOG 7.6.0, full quality gate.

## Impact
- Affected specs: docs/analysis/teams-mode/
- Affected code: templates/*, docs/*, CHANGELOG.md, package.json
- Breaking change: NO
- User benefit: Agents follow team mode correctly
