---
description: Open the rika web page - servers, checks, task board, agents, overview
---

Start the page with the Bash tool, in the background (`run_in_background`), from the repository root:
`rika ui --no-open` (if `rika` is not found: `node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs" ui --no-open`).

Its first output line holds the address (http://localhost:1337, or the next free port). Give the user that address,
and open it in a browser pane if one is available. Do not wait for the command to end: it serves until stopped.
