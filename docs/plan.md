# Plan

## Goal

One set of general developer tools that a project adds instead of rebuilding. Every tool works from the command line
with short output, so that an AI agent can use what a person clicks. Nothing specific to one project goes in.

Two aims steer what goes in: working with AI agents takes fewer steps, and several agents can work on one project at
the same time, side by side, without getting in each other's way.

## Round 1 (built, 2026-12-07)

- Project overview and file map for agents (`context`, `map`)
- Pre-commit check driven by `rika.config.json` (`check`)
- Helper agents: scout, validator
- `init`, which adds these to a project

## Round 2 (built, 2026-12-09)

- Web page (`ui`): start and stop the servers of `rika.config.json`, run the checks one by one or all, read the
  overview.

## Round 3: anyone can take it (decided and built 2026-12-09)

The repository is a Claude Code plugin marketplace, and every feature is a small plugin of its own, so a user turns
on only what they want (`/plugin`, or `enabledPlugins` in the settings). The plugins carry the code, so no project
has to add a dependency. The same code is an npm package, for git hooks and CI without Claude.

| Plugin | What it gives |
|---|---|
| rika-context | session-start overview, `map`, the scout agent |
| rika-check | `/rika-check:check`, the validator agent, an optional check before an agent finishes |
| rika-ui | `/rika-ui:ui`, the web page |
| rika-team | several agents on one project: own worktrees, own ports, file claims, shared servers |
| rika-tasks | task board and CLI; an agent takes a task, so two never take the same |

### Several agents, one project (rika-team)

1. Own work tree: `rika work start <name>` makes a git worktree and branch for the work.
2. Own ports: each worktree gets a port offset; `servers` ports move with it, so two dev servers do not collide.
3. File claims: a session claims what it edits, in a file every worktree sees (the git common folder). A hook warns
   or stops an edit of a file another live session claimed. Claims of an ended session expire.
4. Shared servers: `rika server ensure <name>` starts a server only when it is not running and prints its address.
5. Who does what: the session-start overview lists the other sessions, their branches and claims.

Also built: the task board on the web page, per-check results after "Run all", the rika-stop-check plugin,
early conflicts (`git merge-tree`), `rika work merge` and the Changes page, exclusive files, handoff notes, the
check cache, `rika test` and the Tests page, the MCP server (rika-mcp), desktop notifications, `rika doctor`, CI on
Linux, macOS and Windows.

### Then

- Published: the npm package `rika-ai-devkit` (MIT) goes out from a version tag through Trusted Publishing; the
  plugins install from GitHub. Started by Node (`npx`), `rika` hands over to Bun, or says how to get it.
- Built in 0.2.0 (2026-12-14): runs on Node as well as Bun; tunnels with their public address on the page; every
  test by group; a warning at the edit of a file another worktree also changes; on Windows each server is held by a
  small process of its own, so it survives the command or page that started it and Stop finds it.
- Built in 0.3.0 (2026-12-15): the requests notepad (`rika todo`, the plugin `rika-todo`) and the optional phone
  tunnel plugin (`rika tunnel`, `rika-tunnel`); nine plugins in all.
