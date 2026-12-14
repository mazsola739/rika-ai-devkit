---
description: Start a piece of work in a git worktree and branch of its own, with its own ports
argument-hint: <short-name>
---

Run `rika work start $ARGUMENTS` with the Bash tool (if `rika` is not found, use
`node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs"` in its place). It prints the new folder: work there from now on (its paths,
its servers via `rika server ensure`). Tell the user the folder, the branch and the port offset.
