# Commands

`rika` is `bun run rika` in a project that has the package, and plain `rika` for an agent while a plugin is on.
Output is short on purpose: an agent reads it. A failing command exits with a non-zero code.

## Overview

| Command | What it does |
|---|---|
| `rika context` | the project overview an agent gets at session start: name, commands, docs and the sections of big pages, git state, other live agent sessions, conflicts, notes, open tasks |
| `rika map <folder\|file>…` | one line per file with its exported names (TypeScript, JavaScript, Rust); cheaper than opening the files. Skips `node_modules`, `dist`, `build`, `coverage`, `target` and the `skip` folders |
| `rika doctor` | Node or Bun and git versions, the repository, the config, the pre-commit hook, the shared state folder, the test command. `FAIL` lines exit 1 |

## Checks and tests

| Command | What it does |
|---|---|
| `rika check` | the checks on the staged files: what the pre-commit runs. Rewriting checks (`fix`) restage their files |
| `rika check --changed` | on the files changed since the last commit, without the rewriting checks |
| `rika check --all` | on every file, without the rewriting checks |
| `rika check --only <name>` | one check (with `--all` on every file) |
| `rika check --no-cache` | run checks even if they passed on these same files (by default they are skipped and print `ok (cached)`) |
| `rika test` | run the tests; print the counts and only the failures, each with its place (`file:line`) and reason |
| `rika test --failed` | the last run again, without running |

`rika test` reads the failures of bun test, Jest, Vitest, Go, cargo and pytest. If it finds no test names, it
prints the end of the output instead.

## Requests and tunnels

| Command | What it does |
|---|---|
| `rika todo` | the open requests |
| `rika todo add "<request>"`, `done <n>`, `drop <n>` | note, close or give up one |
| `rika todo said [n]` | your last messages word for word (kept while the `rika-todo` plugin is on) |
| `rika tunnel [port]` | a public address for what listens on the port (without one: a running server of the config) |
| `rika tunnel stop [port]` | close it, or every tunnel |

## Servers

| Command | What it does |
|---|---|
| `rika server` / `server list` | the servers of the config: running or not, address, who started them |
| `rika server ensure <name>` | start it unless it already runs, wait until its ports answer (60 s at most), print the address |
| `rika server stop <name>` | stop it and the processes on its ports |
| `rika server log <name>` | its output |

## Worktrees and merging

| Command | What it does |
|---|---|
| `rika work start <name>` | a worktree `../<repo>.<name>` on a new branch `work/<name>`, with the next port offset |
| `rika work list` | the worktrees, their branches and port offsets |
| `rika work conflicts` | which branches would conflict at the merge, and in which files (nothing is touched) |
| `rika work merge <name> [--no-checks]` | check, then merge `work/<name>` into the base branch; refuses uncommitted work and conflicts |
| `rika work done <name>` | remove the worktree (only when everything in it is committed) |

## Agents, notes, tasks

| Command | What it does |
|---|---|
| `rika team` | the live agent sessions, their branches and claimed files; the worktrees; conflicts |
| `rika team release <path>…` | free files a gone session claimed |
| `rika note "<text>" [--task <id>]` | leave a handoff note; with `--task` it goes into the task's notes too |
| `rika note` | the notes, newest first |
| `rika task list [--status S] [--all]` | open tasks, one line each (`--all`: the archive too) |
| `rika task view <id>` | one task in full |
| `rika task add --title T [--priority high\|medium\|low] [--label L]… [--desc D] [--ac TEXT]…` | a new task (`--ac`: acceptance criteria) |
| `rika task edit <id> [--title] [--status] [--priority] [--desc] [--ac]… [--check N,N] [--notes] [--summary]` | change a task; `--check` ticks acceptance criteria |
| `rika task take [<id>] --as <name> [--branch B]` | the given task or the next free one of the highest priority: In Progress, assigned to you |
| `rika task done <id> [--summary TEXT]` | finish it |
| `rika task archive [<id>…]` | move the given tasks, or every Done one, to the archive |

Task ids can be written as `3` or `TASK-003`. Statuses: To Do, In Progress, Done.

## The rest

| Command | What it does |
|---|---|
| `rika init` | add the kit's files to the project; never overwrites (see [Getting started](getting-started.md)) |
| `rika ui [--port <n>] [--no-open]` | the web page, on http://localhost:1337 or the next free port |
| `rika mcp` | an MCP server on stdin/stdout with the commands as tools (see [MCP](mcp.md)) |
| `rika hook <event>` | what the plugins' hooks run; reads the hook's JSON on stdin (see [How it works](how-it-works.md)) |
