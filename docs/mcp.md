# MCP

`rika mcp` is an MCP server on stdin/stdout. It offers the commands as tools, so any MCP client can use them:
Claude Code, Cursor, an IDE, your own agent.

## Tools

| Tool | Arguments | Runs |
|---|---|---|
| `context` | none | `rika context` |
| `map` | `paths` | `rika map …` |
| `check` | `mode` (`changed`, `all`, `staged`), `only`, `no_cache` | `rika check …` |
| `test` | `failed_only` | `rika test [--failed]` |
| `server` | `action` (`list`, `ensure`, `stop`, `log`), `name` | `rika server …` |
| `work` | `action` (`list`, `start`, `conflicts`, `merge`, `done`), `name` | `rika work …` |
| `team` | `action` (`status`, `release`), `paths` | `rika team …` |
| `task` | `action` (`list`, `view`, `add`, `take`, `done`), `id`, `title`, `priority`, `description`, `as`, `summary` | `rika task …` |
| `note` | `text`, `task` | `rika note …` |
| `doctor` | none | `rika doctor` |

A tool returns the command's text; a failing command comes back with `isError: true`. The exact schemas are in
the server's `tools/list` answer.

## Claude Code

Install the `rika-mcp` plugin. The tools then show up as `mcp__plugin_rika-mcp_rika__<tool>`.

## Other clients

With the package installed (or with `bunx`, which fetches it):

```json
{ "mcpServers": { "rika": { "command": "bunx", "args": ["rika-ai-devkit", "mcp"] } } }
```

From a clone:

```json
{ "mcpServers": { "rika": { "command": "bun", "args": ["/path/to/rika-ai-devkit/bin/rika.mjs", "mcp"] } } }
```

The project is the client's working folder, or `CLAUDE_PROJECT_DIR` when that is set.
