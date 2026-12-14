# Several agents on one repository

Two agents in one folder overwrite each other's edits, start the same dev server twice, and take the same task.
The `rika-team` plugin and the `rika work`, `rika server`, `rika task` and `rika note` commands prevent that. The
pieces work alone; together they cover the whole cycle from taking a task to merging the work.

## The cycle

```
rika task take --as login           # 1. take a task: no one else gets it
rika work start login               # 2. a worktree and branch of its own: ../<repo>.login, work/login
cd ../<repo>.login
rika server ensure web              # 3. its own dev server on its own port (+10)
...edit, commit...
rika work conflicts                 # 4. would it conflict with main or with another worktree?
rika note "API v2 needs a token" --task 1   # 5. leave a note for the next session
rika work merge login               # 6. checks pass, no conflict: merged into main
rika work done login                # 7. remove the worktree
```

## Claims: one folder, several sessions

With `rika-team` on, every file an agent edits is claimed for its session. When another live session tries to edit
a claimed file in the same folder, the edit is stopped before it happens, with a reason the agent reads:

```
src/app.ts is being edited by another agent session (3f2a91c0, on main, last edit 2 min ago).
Leave this file to it: pick other work, or work in your own worktree (`rika work start <name>`).
```

A claim ends when its session ends, or after 60 minutes without an edit. `rika team release <path>` frees one by
hand (a crashed session). `rika team` lists the live sessions and their files. `"team": { "claims": "off" }` turns
blocking off.

## Exclusive files

Some files must not be edited in two worktrees at once, even though each worktree has its own copy: a lock file,
database migrations, generated code. List them as globs:

```json
"team": { "exclusive": ["bun.lock", "migrations/**"] }
```

An exclusive file is claimed across every worktree, not only in one folder.

## Worktrees and ports

`rika work start <name>` creates a git worktree beside the repository (`<repo>.<name>`) on a new branch
`work/<name>`. Each worktree gets a port offset: the first +10, the next +20, and so on. Write the ports of a server
as `{port}`, `{port1}` … in its `run`, and they move with the worktree:

```json
"servers": [{ "name": "web", "run": "vite --port {port}", "ports": [5173] }]
```

In `<repo>.login` the server runs on 5183. The same values are in the environment as `RIKA_PORT`, `RIKA_PORT1` …
and `RIKA_PORT_OFFSET`.

`rika work list` shows the worktrees; `rika work done <name>` removes one once everything in it is committed.

When a session first edits a file that a session in another worktree also edits, the edit goes on, and the agent is
told who has it and where, so it can keep its change small.

## Shared servers

`rika server ensure <name>` starts a server only when it is not running yet, whoever started it (another agent,
the web page, a person). It waits until the ports answer and prints the address. So two agents never start the
same server twice, and no one kills a server another agent uses. Servers keep running after the agent that
started them; `rika server stop <name>` ends one, `rika server log <name>` shows its output.

## Conflicts, found early

```
rika work conflicts
work/login <> work/cart: src/api.ts
main <> work/cart: package.json
```

This asks git (`git merge-tree`) whether the branches would merge cleanly: every work branch against the base
branch, and every pair of work branches. Nothing is touched. The session-start overview, `rika team` and the Agents
page show the same, so agents and people see a conflict while it is still small. Resolve it in the worktree:
merge the base branch into the work branch there.

## Merge

```
rika work merge login
```

refuses when the worktree has uncommitted changes, when there is nothing to merge, or when git sees a conflict.
Then it runs every check in the worktree (`rika check --all`); if they pass, it merges the branch into the base
branch in the main worktree (`git merge --no-ff`). If git stops anyway, the merge is aborted and nothing changes.
The Changes page of the web page has the same Merge button, with the diff.

## Handoff notes

An agent that stops in the middle leaves what the next one needs:

```
rika note "Login works; the password reset mail is not sent yet" --task 1
```

Notes appear in the session-start overview of every session (newest first), on the Agents page, and with
`--task` in the task's notes too. `rika note` lists them.

## Tasks

```
rika task add --title "Password reset" --priority high
rika task take --as login            # the free task of the highest priority, or: take 3 --as login
rika task done 3 --summary "Mail sent through the queue"
```

`take` runs under a lock, so two agents never get the same task. Tasks live in `.rika/tasks/` of the main
worktree (`open.json`, `archive.jsonl`): commit them, and change them only with `rika task` or the web page.

## What the agent is told

The `parallel-work` skill (in `rika-team`) tells the agent the rules above: claim conflicts mean "do something
else", use your own worktree for longer work, `server ensure` instead of starting servers, `work conflicts` before
a merge, a note before stopping.
