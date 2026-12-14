# Troubleshooting

Start with:

```
rika doctor
```

Each line is `ok`, `warn` (works, worth a look) or `FAIL` (fix it).

## "rika: command not found"

With the plugins, `rika` is on the PATH only while at least one rika plugin is on; start a new session after turning
one on. Without the plugins, use `bun run rika` in a project that has the package. The plugins' skills tell the
agent to fall back to `node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs"`. The plugins need `node` on the PATH.

## An edit is stopped: "is being edited by another agent session"

Another live session claimed the file. If that session really works on it, do something else or use your own
worktree (`rika work start <name>`). If it is gone (closed terminal, crash), free the file:

```
rika team release src/app.ts
```

Claims also expire after 60 minutes without an edit. `"team": { "claims": "off" }` turns them off.

## A server does not start

```
rika server log web
```

shows its output. `rika server ensure` waits 60 seconds for every port in `ports`; a server that listens on another
port than the config says never counts as running. In a worktree, the ports are moved by its offset: use `{port}` in
`run`, not a fixed number.

On Windows, a server started from `rika ui` in a terminal stops when you press Ctrl+C in that terminal (they share
the console). Servers started by an agent with `rika server ensure` keep running.

## "No test command"

Add `"test": { "run": "…" }` or `commands.test` to `rika.config.json`, or a `test` script to `package.json`.

## The tests failed but no failures are listed

`rika test` knows the output of bun test, Jest, Vitest, Go, cargo and pytest. For another runner it prints the end of
the output; `rika test --failed` shows it again, and the Tests page has the full output.

## A check passes but should not (or the other way)

Checks that passed on the same files are skipped. Run them again with `rika check --all --no-cache`, or set
`"cache": false` on a check whose result depends on something other than its files (a database, the network).

## `rika work merge` refuses

It says why: uncommitted changes in the worktree (commit them), nothing to merge, a conflict (merge the base branch
into the work branch in its worktree and resolve it), or a failing check (fix it in the worktree).

## The overview appears twice

Both the `rika-context` plugin and the session-start hook of `.claude/settings.json` (from `rika init`) print it.
Remove one; `rika doctor` warns about this.

## The web page says "Forbidden"

Open it as `http://localhost:<port>` or `http://127.0.0.1:<port>`, not through another host name or a proxy.
