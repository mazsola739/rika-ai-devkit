# Agent notes

This project uses the Rika AI Dev Kit (`rika`). Its commands keep their output short, for agents to read.

## Start here

- `bun run rika context`: the project in a few lines: commands, servers, checks, open tasks, notes from the last
  session, and the other agents working here.
- `bun run rika map <folder>`: one line per file with its exported names. Read this before the files themselves.

## While working

- Before a commit: `bun run rika check` runs the checks on the staged files (the pre-commit runs it too).
  `--changed` checks everything changed since the last commit.
- Tests: `bun run rika test` shows only what failed; `--failed` repeats the last result without running again.
- A server: `bun run rika server ensure <name>` starts it only when it is not running, and prints its address.
  Do not start a second copy by hand.
- Ports, commands and checks are in `rika.config.json`.

## Several agents at once

- Another agent may be working in this repository. `bun run rika team` shows who and which files they claimed:
  leave those files alone.
- For a larger change, work in your own worktree: `bun run rika work start <name>` gives you a branch, a folder and
  ports of your own. `bun run rika work merge <name>` merges it when its checks pass and nothing conflicts.

## Before you stop

- Leave a note for the next session: `bun run rika note "<what is done, what is next>"`.
- The task board: `bun run rika task --help`.
