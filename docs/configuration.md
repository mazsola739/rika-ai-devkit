# Configuration

The project's settings are in `rika.config.json` at the repository root. Every key is optional; `rika init` writes
a first version from `package.json` and `Cargo.toml`, and `rika doctor` reports mistakes.

```json
{
  "name": "Shop",
  "commands": { "dev": "bun run dev", "test": "bun test" },
  "skip": ["generated"],
  "servers": [
    { "name": "web", "run": "bun run dev --port {port}", "ports": [5173], "cwd": "web" },
    { "name": "api", "run": "bun api.ts", "ports": [3000] }
  ],
  "checks": [
    { "name": "format", "files": "**/*.ts", "run": "biome check --write {files}", "fix": true },
    { "name": "typecheck", "files": "**/*.{ts,tsx}", "run": "bun run typecheck" },
    { "name": "e2e", "files": ["web/**", "api.ts"], "run": "bun run e2e", "cache": false }
  ],
  "test": { "run": "bun test", "cwd": "." },
  "team": { "claims": "block", "exclusive": ["bun.lock", "migrations/**"] },
  "tasks": ".rika/tasks"
}
```

## `name`

The project's name, shown in the overview and on the web page.

## `commands`

Named commands shown in the overview, so an agent knows how to build, run and test. `commands.test` is also the
test command when `test.run` is missing.

## `skip`

Folder names `rika map` leaves out, besides `node_modules`, `dist`, `build`, `coverage` and `target`.

## `servers`

A tunnel gives a port of this machine a public `https` address, to open the project on a phone or show it to
someone:

```json
{ "name": "phone", "tunnel": 5173 }
```

Without a `run` it starts [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/),
which has to be installed. Another tunnel program goes in `run`, with `{target}` for the port. The address shows
under the server on the web page (with a Copy button) and in `rika server ensure phone`; addresses of trycloudflare,
ngrok, localtunnel, dev tunnels, localhost.run, serveo and Tailscale are recognised. **Anyone who has the address
reaches that port** while the tunnel runs: stop it when you are done. Some dev servers refuse an unknown host name
(Vite: `server.allowedHosts`).

What `rika server`, the agents and the web page start and stop.

| Key | |
|---|---|
| `name` | required; used in `rika server ensure <name>` |
| `run` | required; a shell command. `{port}`, `{port1}` … become the server's ports in this worktree |
| `ports` | the ports it listens on, as numbers. With ports, a server counts as running when every port answers; without them, while its process lives |
| `cwd` | a subfolder to run it in |

The server also gets `RIKA_PORT`, `RIKA_PORT1` … and `RIKA_PORT_OFFSET` in its environment. Its output goes to a
log file in the shared state folder (`rika server log <name>`).

## `checks`

Run in order by `rika check`, the pre-commit, the `rika-stop-check` plugin, `rika work merge` and the web page.

| Key | |
|---|---|
| `name` | required |
| `run` | required; a shell command. `{files}` becomes the matched files, quoted |
| `files` | a glob or a list of globs; the check runs only when a file matches. Without it, any file |
| `cwd` | a subfolder to run it in |
| `fix` | `true` for a check that rewrites files (a formatter): in the pre-commit it gets only fully staged files and stages them again; `--all` and `--changed` leave it out |
| `cache` | `false` to always run it. By default a check that passed on exactly the same files (same paths, sizes and times) is not run again |

`node_modules/.bin` is on the PATH of every check.

## `test`

What `rika test` and the Tests page run: `run` (a shell command) and an optional `cwd`. Without it: `commands.test`,
then the `test` script of `package.json` (for example `npm run test`).

## `team`

| Key | |
|---|---|
| `claims` | `block` (the default): an edit of a file another live session claimed in the same folder is stopped. `off`: no claims |
| `exclusive` | globs of files only one session may edit at a time, in any worktree |

## `tasks`

Where the task files live, from the main worktree's root. Default: `.rika/tasks`.
