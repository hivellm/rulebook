# 03 — Who Is the Author

## F-011 — Identity must stay off the hot path

**Evidence**: the only external processes spawned today are `gh`
(`github-backend.ts:59-91`) and `git log` in `plans.ts`. The per-prompt gate
(`gate.ts:762-775`) runs on a tight budget.
**Impact**: high if done wrong. Resolve identity only on writes and on the
"my tasks" filter, and cache it for the life of the MCP process. Never spawn
`git` from the gate.
**Confidence**: high.

## F-012 — Identity belongs in local git config, never in `rulebook.json`

**Evidence**: `rulebook.json` is committed (`config-manager.ts:31`), so a
handle stored there would be the same for every clone.
**Recommended resolution order** (first hit wins):

1. `RULEBOOK_USER` environment variable (CI, containers, agents).
2. `git config --get rulebook.user`: per-clone, creates no file, never pushed.
3. A suggestion derived from `git config user.name` (slugified, e.g.
   "Jane Doe" → `jane-doe`). It is shown for confirmation, never used silently.
4. Ask.

The confirmed answer is saved with `git config rulebook.user <handle>`.
**Confidence**: high on the location; the order is a recommendation.

## F-013 — Only the CLI can ask; the MCP path guides the agent instead

**Evidence**: the interactive-prompt pattern (inquirer + non-TTY guard) is in
`task.ts:502-510` and `update.ts:247-282`. MCP tools cannot prompt.
**Proposal**: when the mode is on and no handle resolves, MCP writes fail
with a structured error:
`{ error: "author-unknown", suggested: "<slug from user.name or null>",
fix: "rulebook team whoami --set <handle>" }`.
The generated rules then tell the agent: *"Ask the developer which handle to
use (offer `suggested`), run the fix command, retry."* This gives the
behaviour the owner asked for: the LLM asks the developer or reads git, and
the answer persists, so it asks only once per clone.
**Confidence**: high.

## F-014 — Rules for a handle used as a folder name

- A lowercase slug: `^[a-z0-9][a-z0-9-]{0,38}$`. Windows and macOS file
  systems are case-insensitive, so `Jane` and `jane` must not both exist.
- It must **not** match `PHASE_PREFIX_REGEX`. That rule tells a handle folder
  apart from a legacy flat task folder (`tasks/phase3_x/`) during a mixed
  layout.
- Reserved: `archive`, `readme`.
- Never the full email. A handle is enough, and it keeps personal data in the
  repo to a minimum.

**Confidence**: high.
