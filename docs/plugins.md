# Plugins

The repository is a Claude Code plugin marketplace named `rika-ai-devkit`. Every plugin can be installed, turned on
and turned off alone (`/plugin`, or `enabledPlugins` in the settings). All of them run the same `bin/rika.mjs`,
and while any of them is on, `rika` is on the agent's PATH.

```
/plugin marketplace add mazsola739/rika-ai-devkit
/plugin install <plugin>@rika-ai-devkit
```

| Plugin | Adds | Hooks |
|---|---|---|
| `rika-context` | the project overview at session start; `/rika-context:map`; the `scout` agent (read-only search, answers with `path:line`); the `rika` skill (when to use which command) | SessionStart |
| `rika-check` | `/rika-check:check [all \| <name>]`; the `validator` agent (runs the checks, reports only what failed) | none |
| `rika-stop-check` | before an agent finishes, the checks run on the files it changed; a failure sends it back to fix them, once | Stop |
| `rika-ui` | `/rika-ui:ui`: starts the web page and gives the address | none |
| `rika-team` | several sessions on one repository: file claims, `/rika-team:status`, `/rika-team:work <name>`, the `parallel-work` skill | SessionStart, PreToolUse (edits), SessionEnd |
| `rika-tasks` | `/rika-tasks:next [id]`: take the next task and start on it; the `tasks` skill | none |
| `rika-mcp` | the commands as MCP tools (see [MCP](mcp.md)) | none |
| `rika-todo` | the requests notepad (`rika todo`, `/rika-todo:list`). Every message you send is kept word for word; the agent notes each request and closes it when done; before it finishes it is told what is still open. All of it stays in `.git/rika/`, never committed | UserPromptSubmit, Stop |
| `rika-tunnel` | `/rika-tunnel:start [port]` opens a public `https` address for the running project through cloudflared, `/rika-tunnel:start stop` closes it. Anyone with the address reaches the project meanwhile | none |

## Updates

The plugins have no fixed version, so every change on `main` is an update.
`/plugin marketplace update rika-ai-devkit` fetches the latest.

## Which ones to turn on

- Alone on a project: `rika-context` and `rika-check`. Add `rika-stop-check` if agents often finish with failing
  checks.
- Several agents (several terminals, or sub-agents that edit): add `rika-team`, and `rika-tasks` for a shared to-do
  list.
- People who like a dashboard: `rika-ui`.
- Agents that call tools better than they use the shell, or another MCP client: `rika-mcp`.

## With the package as well

A project that has the package and ran `rika init` has a session-start hook in `.claude/settings.json` that prints
the same overview as `rika-context`. Keep one of the two; `rika doctor` warns when both are on.

## Trying a change to the plugins

From a clone: `/plugin marketplace add <path to the clone>`, then install the plugins from it. The marketplace file
is `.claude-plugin/marketplace.json`; commands, agents and skills are under `plugins/`.
