---
name: parallel-work
description: How to work when other agent sessions work on the same repository - own worktree, own ports, file claims, shared dev servers. Use when the session-start overview lists other agent sessions, when an edit was stopped because another session claimed the file, or before starting a long piece of work.
---

Several agent sessions may work on this repository at once. The rika-team plugin keeps them apart:

1. **Claims.** Every file you edit is claimed for your session. An edit of a file another live session claimed in the
   same folder is stopped. Then do not retry and do not work around it: pick other work, or move to a worktree of
   your own. A claim ends with its session, or after an hour without an edit. If that session is surely gone (ask
   the user), `rika team release <path>` frees the file.
2. **Own worktree.** For a longer piece of work, or when another session works in this folder, run
   `rika work start <short-name>`: a worktree beside the repository on branch `work/<short-name>`. Work in that
   folder from then on (cd there; use its paths). `rika work list` shows them; `rika work done <name>` removes one
   when everything is committed (the branch stays for merging).
3. **Own ports.** Each worktree has a port offset (+10, +20 ...). Start servers with `rika server ensure <name>`: it
   uses this worktree's ports and reuses a server already running. Never start a dev server with its own command,
   and never stop a server you did not start.
4. **Who does what.** `rika team` lists the live sessions and their files; `rika context` shows the same at the end.
   Files edited in more than one worktree will meet at the merge: tell the user. `rika work conflicts` says whether
   git could not merge them on its own; resolve such a conflict early, in your worktree (merge the base branch in).
6. **Finish.** Commit in your worktree, then `rika work merge <name>` (only when the user asked for the merge): it
   runs the checks and refuses conflicts. Before you stop, `rika note "<what is done, what is left>" --task <id>`.
5. **Tasks.** With the rika-tasks plugin, take work with `rika task take --as <your branch or name>`, so no two
   sessions do the same task.
