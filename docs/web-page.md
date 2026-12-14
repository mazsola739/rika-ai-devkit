# The web page

```
rika ui
```

serves the page on http://localhost:1337 (or the next free port) and opens it when started from a terminal. In
Claude Code, `/rika-ui:ui` starts it in the background and gives you the address. The page updates every two
seconds; it is the same data the agents see, so people and agents work from one picture.

The sidebar has the pages, the project and branch, a theme switch (light, dark, or follow the system) and the
live indicator. The console at the bottom shows the output of whatever you run, one tab per job.

## Dashboard

Counters (servers up, checks failing, open tasks, live agents), then:

- **Servers**: each entry of `servers` with its state, address and who started it; Start, Stop, Log. A tunnel's
  public address shows under its name, with Copy.
- **Tests**: besides the failures, every test of the last run by file or module. A runner that names only failures
  (pytest, go test) needs `-v` for the whole list.
- **Checks**: each check with its last result; Run one, or Run all on every file.

## Tasks

The board: To Do, In Progress, Done. Add a task, open one to change its status, priority or assignee, archive the
done ones. Tasks an agent took with `rika task take` show up with its name and branch.

## Tests

The last test run: passed, failed, how long, when. Each failure opens to its reason, with the place
(`file:line`). Run tests and Stop; Output shows the full output.

## Changes

One card per worktree: its branch and task, commits ahead of and behind the base branch, the changed files with
added and removed lines, uncommitted work, and conflicts. **Diff** shows the whole change, **Merge** runs the checks
and merges (it is disabled while there is uncommitted work or a conflict).

## Agents

- An alert for every pair of branches that would conflict, and for files edited in more than one worktree.
- **Live sessions**: each agent session, its branch, folder, last activity and claimed files.
- **Notes**: the handoff notes agents left.
- **Worktrees**: each worktree with its port offset.

## Core

The agents at work as glowing AI cores: one per agent in its model's palette, the orchestrator in the middle and
its subagents around it (or, with several sessions, the repository core in the middle and the sessions around
it). Impulses while an agent works, a pulse while it waits for you (a yellow glow for a permission prompt), a
green, red or red-to-green glow for each result, stronger nodes while its commands load the machine, light packets
for messages. The JARVIS-like readout shows the counts, the load and an event log. The panel on the right picks the
style, the quality, a palette per model, the data source and the sounds. Its data comes from the `rika-ui` plugin's
hooks; without them the page runs on a simulator. Details: [plugins/core](../plugins/core/README.md).

## Project overview

The `rika context` output: exactly what a new agent session reads first.

## Notifications

**Notify me** (top right) turns on desktop notifications. While the tab is in the background, you get one when a
check or the tests fail, a server stops, a merge ends, a task is moved to Done, or an agent has waited for input
for over a minute. The setting is kept in the browser.

## Security

The page listens on 127.0.0.1 only. It answers only requests whose `Host` is its own address, and every action
(POST) needs a header that other sites cannot send, so a web page you visit cannot start or stop anything.
