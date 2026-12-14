---
description: Run the project's checks (rika.config.json) on the changed files, or on every file with "all"
argument-hint: [all | <check name>]
---

Run the project's checks with the Bash tool (if `rika` is not found, use `node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs"` in its place):

- no argument: `rika check --changed` (the files changed since the last commit)
- `all`: `rika check --all`
- a check's name: `rika check --all --only "<name>"`

The argument: `$ARGUMENTS`. Report one line per check; for a failure, the failing lines with `path:line`. When a check
failed because of a change made in this session, offer to fix it.
