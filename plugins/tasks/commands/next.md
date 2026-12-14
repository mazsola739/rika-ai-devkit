---
description: Take the next free task from the board and start on it
argument-hint: [task id]
---

Take a task with the Bash tool: `rika task take $ARGUMENTS --as <your current branch name>` (if `rika` is not found,
use `node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs"` in its place). It prints the task. Tell the user which task you took
and your plan in a few lines, then start. When it is done, run `rika task done <id> --summary "<what was done>"`.
If no task is free, say so.
