## 1. Implementation
- [x] 1.1 Fragment format + store: .rulebook/changes/<name>.md with front matter type (added|changed|deprecated|removed|fixed|security), optional breaking; managed .gitignore block keeps .rulebook/changes/ committed
- [x] 1.2 rulebook changelog add|preview|release <version>: release merges an existing ## [Unreleased] section plus fragments into ## [<version>] - <date>, Keep-a-Changelog group order, deletes the fragments; idempotent and safe on an empty set
- [x] 1.3 Generated rules, specs, task mandatory tail and claude-workflows (rulebook-driver, feature-pipeline, release-gate) say: write a fragment, never edit CHANGELOG.md; budget tests green
- [x] 1.4 This repo: normalize the 7.6.0/7.5.0 Unreleased headings, dogfood a fragment for this change, release 7.7.0 with the new command, bump package version, docs/README/guide

## 2. Tail (docs + tests — check or waive with tailWaiver)
- [x] 2.1 Update or create documentation covering the implementation
- [x] 2.2 Write tests covering the new behavior
- [x] 2.3 Run tests and confirm they pass
