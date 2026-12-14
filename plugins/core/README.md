# Core

The agents at work as glowing AI cores, on the **Core** page of `rika ui`.

- Each agent is a core in its model's palette (Opus, Sonnet, Haiku, Fable, and one for the repository; pick a
  palette per model in the panel). The orchestrator is bigger; its subagents orbit it on rings (a new ring when one
  is full), linked by lines with light flowing along them.
- Views: **Session** (one session and its subagents; pick which when several are live), **Multisession** (the
  repository core in the middle, every session around it, each with its subagents), **Auto** (multisession while
  two or more sessions are live, else session).
- Working: electric impulses run between the core's nodes (one per decision or tool call). Waiting for input: a
  gaussian pulse in its own colours (slider: how impulsive). A permission prompt: a yellow glow over a paled
  palette. Ended: it greys out, then fades away.
- Results: a green flash when a task passes; red when it fails, cherry, crimson, scarlet while reruns keep failing;
  red, orange, green when a rerun fixes it. A failure stays until it is fixed.
- rika's own checks and tests are the tasks of the repository core (in the Session view they show on the session).
- Load: what an agent's commands cost the machine (a build, a compiler, a test runner, an MCP server's browser) makes
  its nodes and links stronger. Measured by sampling the processes under each session's Claude Code (CPU, memory)
  while the page is open; where that is not possible, estimated from how long its commands run.
- Messages (a task handed to a subagent, its report back, your prompt) travel as light packets.
- Display: **Labels** under the cores, the **Readout** (counts, tool calls a minute, the agents' CPU with 80 % and
  90 % marks, system CPU and memory, the agents, and an event log), or **Hidden**.
- Three styles: Arc Reactor (rings), Neural network (linked, drifting nodes), Milky way (spiral galaxies). Quality
  Low … Ultra plus sliders; drawing stops while the page is hidden, and quality drops a level when frames stay slow.
  On the light page each core gets a dark backing plate, like the box behind subtitles.
- Sound (off by default): built-in sets (HUD, Soft, Glass) or a file of your own per event: a task fails or is fixed,
  waiting for input, an agent starts or ends, the agents' CPU over 80 % and over 90 %.
- **Notify me** on the web page also tells when an agent has waited for input for over a minute.

## Data

The `rika-ui` plugin's hooks (`rika hook core`) record one short JSON line per agent event in
`.git/rika/core.jsonl`: no tokens, no prompts, no commands (those are hashed). Once per session the hook also notes
which process is that session's Claude Code (`.git/rika/core-pids.json`), for the process sampling. The page reads
`/core/events?after=<seq>` (events, process samples, rika's servers). Other tools can add events with
`POST /core/ingest` (header `x-rika: 1`). Without any recorded events the page runs on a simulator (the panel's
Source tab and its buttons).

## Building

Three.js (WebGPU, falling back to WebGL 2) is a build-time dependency only; the kit itself keeps needing just Bun
and git.

```
cd plugins/core
bun install
bun run build   # writes build/core.js, served by rika ui at /core/app.js (commit it)
bun run dev     # the page alone, on the simulator
```

After a build, `bun site/build.mjs` puts it into the demo site too.

The questions and answers behind it: [QUESTIONS.md](QUESTIONS.md).
