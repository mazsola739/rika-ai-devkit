# Core

The agents at work as glowing AI cores, on the **Core** page of `rika ui` (and full screen at `/core/`).

- Each agent is a core in its model's palette (Opus, Sonnet, Haiku, Fable; pick a palette per model in the panel).
  The orchestrator is bigger; its subagents orbit it, linked by light.
- Working: sparks run through the core (one per decision / tool call). Waiting for input: it pulses in its own
  colours (slider: how impulsive). Ended: it greys out, then fades away.
- Tool results: a green flash when it passes; red when it fails, cherry → crimson → scarlet while reruns keep
  failing; red → orange → green when a rerun fixes it.
- Messages (a task handed to a subagent, its report back, SendMessage, your prompt) travel as light packets.
- System CPU and memory set the overall energy.
- Three styles to choose from: Arc Reactor, Neural Shell, Nebula Swarm. Quality Low … Ultra plus sliders; drawing
  stops while the page is hidden, and quality drops a level when frames stay slow.

## Data

The `rika-core` plugin's hooks (`rika hook core`) record one short JSON line per agent event in
`.git/rika/core.jsonl`: no tokens, no prompts, no commands (those are hashed). The page reads
`/core/events?after=<seq>`. Other tools can add events with `POST /core/ingest` (header `x-rika: 1`). Without any
recorded events the page runs on a simulator (the panel's Source switch and burst buttons).

## Building

Three.js and Svelte are build-time only; the kit itself keeps needing just Bun and git.

```
cd plugins/core
bun install
bun run build   # writes build/core.js, served by rika ui at /core/app.js (commit it)
bun run dev     # the page alone, on the simulator
```

Open questions and the defaults chosen for them: [QUESTIONS.md](QUESTIONS.md).
