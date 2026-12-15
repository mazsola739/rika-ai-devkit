# Announcement post (draft)

Where to post, in this order: r/ClaudeAI, then Hacker News ("Show HN", shorter text, the link matters most),
then X or LinkedIn with `site/screenshot.png`, then dev.to for a longer piece (the lost-requests idea).
Ask for feedback at the end. Upload `site/og.png` as the GitHub social preview first (Settings → General).

---

**Rika AI Dev Kit: small tools that keep AI coding agents on track**

If you code with an AI agent, you've probably had these:
- It forgets something you asked for ten minutes ago.
- Two agents edit the same file in different worktrees.
- It says "done" while the tests fail.
- You can't see what it's running.

Rika is a small kit for that. It has no dependencies and runs on Node or Bun.

- **Context:** a short project overview the agent reads at the start.
- **Checks:** your checks run on commit and before the agent stops. Only the failures are shown, so the output stays short.
- **Local page (`rika ui`):** your servers, tests grouped by file, tasks, agents and changes, all in one place.
- **Teamwork:** a warning when another worktree is editing the same file.
- **Task board:** tasks kept in the repo, for you and the agent.
- **Requests notepad:** everything you say is kept, and the agent is reminded of what's still open before it finishes.
- **Phone tunnel (optional):** gives the running project a public address so you can try it on your phone. Needs `cloudflared`.

Every part is a separate Claude Code plugin, so you only turn on what you want.

```
npx rika-ai-devkit init
```

Demo (no install): https://mazsola739.github.io/rika-ai-devkit/demo.html
Code: https://github.com/mazsola739/rika-ai-devkit

Ideas and bug reports are welcome as GitHub issues.
