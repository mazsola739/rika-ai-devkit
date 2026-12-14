<p align="center"><img src="https://raw.githubusercontent.com/mazsola739/rika-ai-devkit/main/site/logo.svg" width="96" height="96" alt="Rika AI Dev Kit logo"></p>

# Rika AI Dev Kit

[![npm](https://img.shields.io/npm/v/rika-ai-devkit?color=0284c7)](https://www.npmjs.com/package/rika-ai-devkit)
[![tests](https://github.com/mazsola739/rika-ai-devkit/actions/workflows/test.yml/badge.svg)](https://github.com/mazsola739/rika-ai-devkit/actions/workflows/test.yml)
[![website](https://img.shields.io/badge/website-demo-38bdf8)](https://mazsola739.github.io/rika-ai-devkit/)
[![license: MIT](https://img.shields.io/badge/license-MIT-0c2a44)](https://github.com/mazsola739/rika-ai-devkit/blob/main/LICENSE)
[![Sponsor](https://img.shields.io/badge/%E2%99%A5-Sponsor-ea4aaa)](https://mazsola739.github.io/mazsola739/support/)

AI-friendly developer tools, built once and shared between projects: a short project overview for agents, the
project's checks, a local web page, and several AI agents working side by side on one repository. Needs
[Node](https://nodejs.org) 20.11 or newer (or [Bun](https://bun.sh)) and git; the project itself can be any stack, since
the checks are plain commands.

Website, with a clickable demo of the web page and a guided tour: <https://mazsola739.github.io/rika-ai-devkit/>
(the source is in [site/](https://github.com/mazsola739/rika-ai-devkit/tree/main/site); `bun site/build.mjs` rebuilds the demo).

On npm as [`rika-ai-devkit`](https://www.npmjs.com/package/rika-ai-devkit); the command is `rika`. The full documentation is in [docs/](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/README.md):
[getting started](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/getting-started.md), [several agents](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/multi-agent.md), [commands](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/commands.md),
[configuration](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/configuration.md), [the web page](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/web-page.md), [plugins](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/plugins.md),
[MCP](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/mcp.md), [how it works](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/how-it-works.md), [troubleshooting](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/troubleshooting.md).

Have an idea or found a bug? [Say so](https://github.com/mazsola739/rika-ai-devkit#ideas-and-feedback).

[![The web page: servers, checks, tasks and the agents at work](https://raw.githubusercontent.com/mazsola739/rika-ai-devkit/main/site/screenshot.png)](https://mazsola739.github.io/rika-ai-devkit/demo.html)

## As Claude Code plugins

The repository is a plugin marketplace. In Claude Code:

```
/plugin marketplace add mazsola739/rika-ai-devkit
/plugin install rika-context@rika-ai-devkit
```

Every plugin can be installed, turned on and off alone (`/plugin`, or `enabledPlugins` in the settings):

| Plugin | What it gives |
|---|---|
| `rika-context` | at session start, the project overview (commands, docs, git state, other agents, tasks) goes into the agent's context; `/rika-context:map`, the scout agent, the `rika` skill |
| `rika-check` | `/rika-check:check` runs the checks of `rika.config.json`; the validator agent reports only what failed |
| `rika-stop-check` | before an agent finishes, the checks run on the files it changed; a failure sends it back once to fix them |
| `rika-ui` | `/rika-ui:ui` opens the web page; its hooks record what every agent does (no tokens) for the **Core** page |
| `rika-team` | several agent sessions on one repository: claims, worktrees, own ports, shared servers (below) |
| `rika-tasks` | the task board: `rika task`, `/rika-tasks:next`, and on the web page |
| `rika-mcp` | the rika commands as MCP tools, for agents that prefer tools to the shell |

While a plugin is on, `rika` is on the agent's PATH. A project can recommend the plugins to everyone who opens it, in
its `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": { "rika-ai-devkit": { "source": { "source": "github", "repo": "mazsola739/rika-ai-devkit" } } },
  "enabledPlugins": { "rika-context@rika-ai-devkit": true, "rika-team@rika-ai-devkit": true }
}
```

## As a package (git hooks, CI, without Claude)

```
npm install -D rika-ai-devkit
npx rika init
git config core.hooksPath .githooks
```

With Bun, pnpm or Yarn it works the same way: `init` writes the hook and the commands for the package manager the
project uses.

`init` creates only what is missing:

| File | What it does |
|---|---|
| `rika.config.json` | the project's settings; the first version is guessed from `package.json` and `Cargo.toml` |
| `.githooks/pre-commit` | runs the checks before a commit |
| `.claude/agents/scout.md`, `validator.md` | helper agents, for a project that does not use the plugins |
| `AGENTS.md` | the same project notes for Codex, Cursor, Copilot, Gemini and other agents; an existing one is left alone |
| `.claude/settings.json` | gets a session-start hook that prints the project overview (the `rika-context` plugin does the same: use one) |

## Several agents, one repository (rika-team)

- **Claims.** Every file an agent edits is claimed for its session. When another live session edits a claimed file in
  the same folder, the edit is stopped with the reason, so one agent never overwrites another's work. A claim ends
  with its session, or after an hour without an edit; `rika team release <path>` frees one by hand.
- **Own worktree.** `rika work start <name>` makes a worktree beside the repository (`<repo>.<name>`, branch
  `work/<name>`). The same file edited in two worktrees is no conflict yet; the overview lists it, since it will meet
  at the merge. `rika work done <name>` removes the worktree once everything there is committed.
- **Own ports.** Each worktree gets a port offset (+10, +20 …). `{port}`, `{port1}` … in a server's `run` become the
  worktree's ports (also in `RIKA_PORT`, `RIKA_PORT1` …), so two worktrees' dev servers do not collide.
- **Shared servers.** `rika server ensure <name>` starts a server only when it is not running (whoever started it),
  waits until its ports answer and prints the address. Servers run on after the page or the agent that started them;
  `rika server stop <name>` ends one.
- **Exclusive files.** Files in `team.exclusive` (globs, e.g. `bun.lock`, `migrations/**`) are one session at a time
  across every worktree, not only in one folder.
- **Conflicts early.** `rika work conflicts` asks git (`merge-tree`, nothing is touched) whether the work branches
  would conflict with the base branch or with each other; the overview and the page show the same.
- **Merge.** `rika work merge <name>` refuses uncommitted work and conflicts, runs every check in that worktree, then
  merges the branch into the base branch in the main worktree.
- **Notes.** `rika note "<text>" [--task <id>]` leaves a short handoff note; the next sessions read it in the overview.
- **Who does what.** The session-start overview and `rika team` list the other live sessions, their branches and files.

The shared state lives in the git common folder (`.git/rika/`), so every worktree sees it and nothing is committed.

## Commands

`rika` below is `bun run rika` in a project that has the package, and plain `rika` for an agent with the plugins.

| Command | What it does |
|---|---|
| `rika context` | short overview: commands, docs, big pages' sections, git state, other agents, tasks |
| `rika map <folder>` | one line per file with its exports (TypeScript, JavaScript, Rust) |
| `rika check` | the checks on the staged files (the pre-commit) |
| `rika check --all` / `--changed` | on every file / on the files changed since the last commit; without the rewriting checks |
| `rika check --only <name>` | one check |
| `rika check --no-cache` | run checks that already passed on the same files again (they are skipped by default) |
| `rika ui [--port <n>]` | the web page |
| `rika server [list]`, `ensure`, `stop`, `log <name>` | the servers of `rika.config.json` |
| `rika work start <name>`, `list`, `done <name>` | worktrees with their own ports |
| `rika work conflicts`, `work merge <name>` | early conflicts between worktrees; merge one after its checks |
| `rika team`, `team release <path>` | live agent sessions and their claims |
| `rika task …` | the task board (`rika task --help`) |
| `rika test`, `test --failed` | run the tests and print only the failures with place and reason / show the last run again |
| `rika note "<text>"`, `note` | leave a handoff note / list the notes |
| `rika doctor` | is everything set up: bun, git, config, hooks, tests |
| `rika mcp` | an MCP server (stdio) with the commands as tools |

## The web page

`rika ui` serves http://localhost:1337 (the next free port if it is taken) and opens it when started from a terminal.
It listens on 127.0.0.1 only and answers only its own page.

- **Servers**: Start / Stop, state, address and log for each entry of `servers`, whoever started it.
- **Checks**: each check, or all of them, on every file, with the output.
- **Tasks**: the board; add a task, move a card with its arrows, archive the done ones. Agents' tasks show up too.
- **Tests**: run the tests; each failure opens to its place and reason.
- **Changes**: each worktree's work against the base branch: commits, files, diff, conflicts, and Merge.
- **Agents**: the other live sessions, notes, worktrees, conflicts, and files edited in more than one worktree.
- **Notify me**: desktop notifications while the tab is in the background: a check or the tests fail, a server
  stops, a merge ends, a task is done, an agent has waited for input for over a minute.
- **Core**: the agents as glowing AI cores in their model's colours (rings, a neural network or galaxies):
  impulses while working, a pulse while waiting, green / red / fixed glows for results, the load of their commands,
  light packets for messages, one session or all of them around the repository ([plugins/core](https://github.com/mazsola739/rika-ai-devkit/tree/main/plugins/core)).
- **Overview**: the `context` output, what an agent sees at session start.

## MCP

The `rika-mcp` plugin gives Claude Code the commands as tools. Another client (Cursor, an IDE) runs the same server:

```json
{ "mcpServers": { "rika": { "command": "bunx", "args": ["rika-ai-devkit", "mcp"] } } }
```

From a clone: `"command": "bun", "args": ["<clone>/bin/rika.mjs", "mcp"]`. The project is the client's working folder
(or `CLAUDE_PROJECT_DIR`).

## Tasks

`rika task` keeps the tasks in `.rika/tasks/` of the main worktree (`open.json`, `archive.jsonl`; commit them).
`rika task take --as <name>` gives the named task, or the free one of the highest priority, under a lock, so two
agents never take the same task. Change them only through `rika task` or the page.

## rika.config.json

```json
{
  "name": "My project",
  "commands": { "dev": "bun run dev", "test": "bun run test" },
  "skip": ["generated"],
  "servers": [{ "name": "web", "run": "bun run dev --port {port}", "ports": [5173], "cwd": "web" }],
  "checks": [
    { "name": "format", "files": "**/*.ts", "run": "biome check --write {files}", "fix": true },
    { "name": "typecheck", "files": "**/*.{ts,tsx}", "run": "bun run typecheck" }
  ],
  "test": { "run": "bun test" },
  "team": { "claims": "block", "exclusive": ["bun.lock"] },
  "tasks": ".rika/tasks"
}
```

- `commands`: shown in the overview.
- `skip`: folder names `map` leaves out (besides `node_modules`, `dist`, `build`, `coverage`, `target`).
- `servers`: what `rika server` and the page start and stop; `ports` and `cwd` are optional. With `ports` a server
  counts as running when every port answers.
- `checks`: run in order. A check runs when a file matches `files` (a glob or a list; without it, any file).
  `{files}` becomes the matched files; `cwd` runs it in a subfolder; `fix: true` marks a check that rewrites files:
  it gets only fully staged files and stages them again.
- `test.run` (and `cwd`): what `rika test` runs; without it `commands.test`, then the `test` script of package.json.
  The failures of bun test, Jest, Vitest, Go, cargo and pytest are read from the output.
- `checks[].cache: false`: always run this check (by default one that passed on the same files is skipped).
- `team.claims`: `block` (the default) stops an edit of a file another session claimed; `off` turns claims off.
- `team.exclusive`: globs of files only one session may edit at a time, in any worktree.
- `tasks`: where the task files live, from the main worktree's root.

## Working on the kit

`bun test`. The layout: `bin/rika.mjs` (the command), `src/` (one file per command), `plugins/` (the plugins'
commands, agents and skills), `.claude-plugin/marketplace.json` (the plugins and their hooks), `templates/` (what
`init` copies). Try the plugins from a clone: `/plugin marketplace add <path to the clone>`. What is built and what is
next: [docs/plan.md](https://github.com/mazsola739/rika-ai-devkit/blob/main/docs/plan.md).

## Ideas and feedback

Ideas, questions and bug reports are welcome; a free GitHub account is all it takes.

- [Suggest an idea](https://github.com/mazsola739/rika-ai-devkit/discussions/new?category=ideas)
- [Ask a question](https://github.com/mazsola739/rika-ai-devkit/discussions/new?category=q-a)
- [Report a bug](https://github.com/mazsola739/rika-ai-devkit/issues/new?template=bug.yml)

## Sponsor

If the dev kit saves you time, you can support its work on [GitHub Sponsors](https://github.com/sponsors/mazsola739): every tier is on my [support page](https://mazsola739.github.io/mazsola739/support/). Thank you! 🦄

## License

MIT, see [LICENSE](https://github.com/mazsola739/rika-ai-devkit/blob/main/LICENSE).
