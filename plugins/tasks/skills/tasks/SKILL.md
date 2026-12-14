---
name: tasks
description: The project's task board (rika task) - list, take, update and finish tasks. Use when the user talks about tasks, the backlog or what to do next, when you start work that a task describes, and when you finish one.
---

The tasks live in `.rika/tasks/` of the main worktree (committed; every worktree sees the same board). Change them
only through `rika task` or the web page, never by editing the files. Output is one line per task.

| Command | What it does |
|---|---|
| `rika task list [--status "To Do"]` | open tasks |
| `rika task view <id>` | one task with its description and acceptance criteria |
| `rika task take [id] --as <name> [--branch <b>]` | take the given task, or the next free one by priority; it becomes In Progress, assigned to you. Two sessions never get the same task |
| `rika task add --title T [--priority high] [--desc D] [--ac TEXT]...` | a new task |
| `rika task edit <id> [--check 1,2] [--notes TEXT] ...` | tick acceptance criteria, add notes |
| `rika task done <id> --summary TEXT` | finished: what was done, in a sentence or two |

Before starting work that has no task, ask the user whether to add one. Use your branch (or worktree) name with
`--as`, so the board shows where the work is. If `rika` is not found, use `node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs"`.
