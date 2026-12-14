# Rika AI Dev Kit: documentation

Rika AI Dev Kit (npm: `rika-ai-devkit`, command: `rika`) is a set of developer tools for working with AI coding agents. It gives an
agent a short overview of the project, runs the project's checks and tests and shows only what failed, and lets
several agents work on one repository without overwriting each other. It also has a local web page for people.

| Page | Read it for |
|---|---|
| [Getting started](getting-started.md) | installing the plugins or the package, the first five minutes |
| [Several agents on one repository](multi-agent.md) | claims, worktrees, ports, shared servers, conflicts, merge, notes |
| [Commands](commands.md) | every `rika` command with its options |
| [Configuration](configuration.md) | `rika.config.json`, key by key |
| [The web page](web-page.md) | `rika ui`: dashboard, tasks, tests, changes, agents, notifications |
| [Plugins](plugins.md) | the Claude Code plugins, what each adds, how to turn them on |
| [MCP](mcp.md) | the commands as MCP tools for Claude Code, Cursor and other clients |
| [How it works](how-it-works.md) | where the state lives, the hooks, the locks, the security of the page |
| [Troubleshooting](troubleshooting.md) | `rika doctor` and the common problems |
| [Plan](plan.md) | what is built and what is next |

Needs [Node](https://nodejs.org) 20.11 or newer, or [Bun](https://bun.sh), and git. The plugins call `node`. The project itself can be any stack: checks, tests and servers are
plain commands. No dependencies. MIT license.
