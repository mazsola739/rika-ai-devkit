# Getting started

There are two ways to use the kit. Pick one, or both.

- **Claude Code plugins**: nothing goes into the project. Each plugin can be turned on and off alone.
- **The npm package** (`rika-ai-devkit`): for git hooks, CI, the web page, and other AI tools.

## 1. With Claude Code

In Claude Code:

```
/plugin marketplace add mazsola739/rika-ai-devkit
/plugin install rika-context@rika-ai-devkit
/plugin install rika-team@rika-ai-devkit
```

The other plugins are `rika-check`, `rika-stop-check`, `rika-ui`, `rika-tasks` and `rika-mcp`; see [Plugins](plugins.md).
While any of them is on, `rika` is on the agent's PATH.

Start a new session. The agent now gets the project overview at the start (commands, docs, git state, other
agents, tasks). Try:

```
/rika-context:map src
/rika-ui:ui
```

To recommend the plugins to everyone who opens the project, add this to its `.claude/settings.json`:

```json
{
  "extraKnownMarketplaces": { "rika-ai-devkit": { "source": { "source": "github", "repo": "mazsola739/rika-ai-devkit" } } },
  "enabledPlugins": { "rika-context@rika-ai-devkit": true, "rika-team@rika-ai-devkit": true }
}
```

## 2. As a package

```
npm install -D rika-ai-devkit   # or: bun add -d, pnpm add -D, yarn add -D
npx rika init                    # or: bun run rika, pnpm exec rika, yarn rika
git config core.hooksPath .githooks
```

`rika init` adds only the files that are missing; it never overwrites one:

| File | What it does |
|---|---|
| `rika.config.json` | the project's settings, guessed from `package.json` and `Cargo.toml` |
| `.githooks/pre-commit` | runs the checks on the staged files before a commit |
| `.claude/agents/scout.md`, `validator.md` | helper agents, for a project without the plugins |
| `AGENTS.md` | the project notes for Codex, Cursor, Copilot, Gemini and other agents |
| `.claude/settings.json` | a session-start hook that prints the overview (the `rika-context` plugin does the same: keep one) |

Then:

```
bun run rika doctor
```

`doctor` says what is set up and what is missing.

## 3. Tell it about the project

Open `rika.config.json` and fill in what the guess missed. A small example:

```json
{
  "name": "Shop",
  "commands": { "dev": "bun run dev", "test": "bun test" },
  "servers": [{ "name": "web", "run": "bun run dev --port {port}", "ports": [5173] }],
  "checks": [
    { "name": "format", "files": "**/*.ts", "run": "biome check --write {files}", "fix": true },
    { "name": "typecheck", "files": "**/*.{ts,tsx}", "run": "bun run typecheck" }
  ],
  "test": { "run": "bun test" }
}
```

Every key is described in [Configuration](configuration.md).

## 4. The first five minutes

```
rika context                 # what an agent sees at session start
rika map src                 # one line per file with its exports
rika check --changed         # the checks on what you changed
rika test                    # the tests; only the failures are printed
rika server ensure web       # start the dev server unless it already runs
rika ui                      # the web page, at http://localhost:1337
```

(`bun run rika …` in a project with the package; plain `rika` for an agent with the plugins.)

To let two agents work at the same time, read [Several agents on one repository](multi-agent.md).
