---
name: rika
description: The rika command for this project - project overview, file map with exports, checks, servers, worktrees, tasks. Use before exploring an unfamiliar folder, before starting a dev server, and to run the project's checks.
---

`rika` is on the PATH while a rika plugin is on (if not: `node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs"`). Its output is
short on purpose; prefer it to reading many files.

| Command | Use it for |
|---|---|
| `rika context` | the project overview: commands, docs, git state, other agents, tasks |
| `rika map <folder>` | one line per file with its exports; cheaper than opening the files |
| `rika check --changed` | the project's checks on the files changed since the last commit |
| `rika check --only <name>` | one check (add `--all` for every file) |
| `rika server ensure <name>` | start a dev server unless it already runs (maybe started by another agent), wait, print its address |
| `rika server stop <name>` / `rika server log <name>` | stop it / read its output |
| `rika work start <name>` | a git worktree and branch of your own, with its own ports |
| `rika task take --as <name>` | take the next free task; `rika task --help` for the rest |
| `rika test` / `rika test --failed` | run the tests, print only the failures with place and reason / the last run again |
| `rika note "<text>" [--task <id>]` | leave a short note for the next session (what you found, what is left) |
| `rika doctor` | when something does not work: what is not set up |
| `rika ui` | the web page for people (run it in the background) |

The settings are in `rika.config.json` at the repository root: `commands`, `checks`, `servers`, `skip`.
Never start a second copy of a dev server with its own command: `rika server ensure` reuses the running one.
