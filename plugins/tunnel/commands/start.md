---
description: A public https address for the running project, to try it on a phone or show it to someone
argument-hint: "[port] | stop"
---

Use the Bash tool from the repository root (if `rika` is not found, use `node "${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs"` in its place). `$ARGUMENTS` is
empty, a port, or `stop`.

- `stop`: run `rika tunnel stop`.
- Otherwise the project must be running. If it is not, start it (`rika server ensure <name>` when rika.config.json
  has servers). Then run `rika tunnel <port>` with the port it listens on, and give the user the address.
- It needs `cloudflared`. If it is missing, tell the user how to install it (Windows:
  `winget install Cloudflare.cloudflared`; macOS: `brew install cloudflared`) and do not install it unasked.
- Tell the user that anyone who has the address can reach the project until the tunnel is stopped.
