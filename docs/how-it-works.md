# How it works

## One command, plain files

Everything is `bin/rika.mjs` and one file per command in `src/`. It runs on Bun or Node and calls git (started by Node where Bun is installed, it hands over to Bun;
`RIKA_RUNTIME=node` keeps it on Node). There are no
dependencies and no daemon: each command reads the state, does its work, and exits. The web page is the only
long-running process, and only while you keep it open.

## Shared state

State that every worktree must see lives in the git common folder, `.git/rika/` of the main worktree. Every
worktree of a repository shares that folder, and git never commits it.

| File | Holds |
|---|---|
| `team.json` | live sessions (id, folder, branch, last seen) and their file claims |
| `worktrees.json` | each worktree's port offset |
| `servers.json` | the servers started through rika: process id, folder, ports, start time |
| `check-cache.json` | fingerprints of file sets on which a check passed (300 at most) |
| `tests.json` | the last test run: counts, failures, output |
| `notes.json` | the last 100 handoff notes |
| `logs/` | the servers' output |

Writes go to a temporary file first and are renamed into place, so a reader never sees half a file. Changes that
read and write (a claim, taking a task) hold a lock: a folder created with `mkdir`, which only one process can
create. A lock older than 10 seconds belongs to a crashed process and is taken over.

Tasks are different: they are project data, so they live in `.rika/tasks/` of the main worktree and are committed.

## The hooks

The plugins call `rika hook <event>` with the hook's JSON on stdin.

| Event | Plugin | What it does |
|---|---|---|
| `session-start` | rika-context | prints the overview; Claude Code adds it to the agent's context |
| `team-start` | rika-team | registers the session (id, folder, branch) |
| `pre-edit` | rika-team | before Edit, Write, MultiEdit or NotebookEdit: claims the file, or exits 2 with the reason when another live session holds it; the edit does not happen and the agent reads why |
| `session-end` | rika-team | drops the session and its claims |
| `stop` | rika-stop-check | runs `rika check --changed`; on a failure exits 2 with the end of the output, so the agent goes on to fix it. It does this once: when Claude Code says the agent is already continuing from this hook, it lets it stop |

Only exit code 2 blocks. If a hook itself fails (say, the state cannot be read), it exits 1, which Claude Code shows
as a hook error but does not treat as a block: the edit goes on.

## Claims

A claim is (session, worktree folder, file path). An edit is stopped only when another session that was active in
the last 60 minutes claimed the same path in the same folder, or the path matches `team.exclusive` (then in any
folder). Paths are compared in their real form, so a symlinked or short-named folder is still the same folder.

## Ports

`rika work start` gives each new worktree the smallest free multiple of 10 as its offset. A server's `ports` and
the `{port}` placeholders add the offset, so every worktree's servers have their own ports. The main worktree has
offset 0.

## Conflict detection

`rika work conflicts` runs `git merge-tree --write-tree` for every work branch against the base branch and for
every pair of work branches. It merges in memory, without touching a working folder or a branch, and lists the files
git could not merge. The answer is cached by the two commits, so the overview and the page stay fast.

## Check cache

Before a check runs, rika computes a fingerprint of the files it would get (path, size, modification time) and the
command. If the same fingerprint passed before, the check is reported as `ok (cached)`. Rewriting checks and
checks with `"cache": false` always run.

## The web page

`rika ui` is a small HTTP server on 127.0.0.1. It answers only when the `Host` header is its own address (against DNS
rebinding), and every POST needs an `x-rika: 1` header, which a page of another site cannot send without the
browser asking first (against cross-site requests). Jobs (checks, tests, merges) run as child processes of the
page; servers run detached, so they outlive it.

## MCP

`rika mcp` reads JSON-RPC messages line by line from stdin and answers on stdout. A tool call runs the matching
`rika` command as a child process and returns its output.
