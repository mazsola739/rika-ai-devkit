# Rika AI Dev Kit

AI-friendly developer tools, shared between projects. Usage is in `README.md`, the plan in `docs/plan.md`.

- Only general tools: nothing that belongs to one project or its domain.
- Layout: `bin/rika.mjs` (the one command), `src/` (one file per command), `templates/` (files `init` copies),
  `plugins/` and `.claude-plugin/marketplace.json` (the Claude Code plugins; each can be turned on alone),
  `test/` (`bun test`), `site/` (the website and the demo; `bun site/build.mjs`).
- Every plugin's source is the repository root, so all of them run the same `bin/rika.mjs`.
- No dependencies; git, and Node or Bun. Command output stays short, an agent reads it.
- `init` never overwrites a project's file.
- The repo is English (docs, code, commits).
- When a piece of work is done and `bun test` passes, commit it and push to `main`; no need to ask first.
