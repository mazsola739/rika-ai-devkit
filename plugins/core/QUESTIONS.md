# Core: open questions

The questions to settle before the Core visualization is polished. Each one carries the **default** the first
prototype is built on, so work goes on while you decide; answer only where the default is wrong.

Context found while learning the repo:

- The web page is one vanilla file (`src/ui.html`) served by `rika ui` (`src/ui.mjs`), hash-routed pages, polling
  `/status` every 2 s. The demo (`site/demo.html`) is the same page with `site/mock.js` faking the server.
- `plugins/` holds only commands, agents and skills; the code lives in `src/` and every plugin runs `bin/rika.mjs`.
  Hooks are declared per plugin in `.claude-plugin/marketplace.json`.
- The kit's rule is **"No dependencies; Bun and git only"** (CLAUDE.md, CONTRIBUTING.md). Three.js and Svelte break
  it unless they stay build-time only. This is the biggest decision below (A1).
- Claude Code hooks already give, for free and with **zero token cost**, almost everything the visualization needs:
  `SessionStart` (model), `UserPromptSubmit`, `PreToolUse` / `PostToolUse` / `PostToolUseFailure`,
  `SubagentStart` / `SubagentStop`, `Notification` (permission or idle prompt = waiting for input), `Stop`,
  `SessionEnd`. That is the primary data source; no agent has to "report" anything.

---

## A. Architecture

**A1. Dependencies.** Three.js + Svelte against the "no dependencies" rule.
Default: they are **dev dependencies of `plugins/core/` only**. Vite builds them into one prebuilt file,
`plugins/core/build/core.js` (committed), which `rika ui` serves. Users of the npm package and the plugins still
need only Bun and git; only someone changing the Core source runs `npm install` there.
Alternatives: (b) load three from a CDN at runtime (breaks offline, privacy); (c) a separate npm package
`rika-core` (cleaner, but one more thing to publish). Which one?

**A2. Where Core lives in the UI.** Default: a **"Core" item in the existing sidebar** after Agents, whose page
lazily loads `/core/app.js` only when opened (the rest of the page stays as light as today). Should Core also open
standalone, full screen (`/core/`), e.g. on a second monitor? (Default: yes, the same bundle at `/core/`.)

**A3. Plugin packaging.** Default: a new marketplace plugin **`rika-core`** that only adds the hooks that record
events (the page itself is part of `rika-ui`). Without `rika-core` the Core page still works, on the simulator.
OK, or should Core be part of `rika-ui`?

**A4. Transport.** Default: hooks append compact events to the shared state (`.git/rika/core.jsonl`, capped at
~2 000 lines, rotated); the page asks `/core/events?after=<seq>` every 500 ms **only while Core is visible**.
Polling matches the rest of the page and needs no open connection. Want Server-Sent Events instead (lower latency,
one long-lived connection)?

**A5. Event format ("the low-token binary-like dataset").** Default: one short JSON line per event, about 80 bytes:
`{"s":seq,"t":ms,"e":"tool","a":"agentId","p":"parentId","m":"opus","k":"Bash","sig":"…","ok":1}`. Hooks are
processes outside the model, so this costs **no tokens at all**. A real binary (e.g. 16-byte records: u32 time,
u16 agent, u8 type, u8 status, u64 signature hash) is possible but makes debugging harder for little gain at
these volumes (tens of events per second at most). Do you want the binary format anyway, e.g. to feed Core from
other tools/machines? If yes: which producers?

**A6. External sources.** Default: besides the hooks, Core accepts the same JSON lines `POST`ed to
`/core/ingest` (same local-only + `x-rika` header guard), so any script, CI job or another agent framework
(Codex, Cursor, a custom SDK agent) can feed it. Which outside sources do you actually want first? Candidates:
- the Claude Agent SDK / Managed Agents event stream (needs an API key in the user's environment),
- OpenTelemetry from Claude Code (`CLAUDE_CODE_ENABLE_TELEMETRY`: token counts, cost, tool decisions),
- `rika`'s own data (checks, tests, servers, worktrees, task board) — already on the page, cheap to add.

**A7. Model detection.** Hooks do not always say which model an agent runs. Default: `SessionStart`'s `model`
field when present, otherwise the last `"model":"claude-…"` in the transcript tail (reads ≤64 KB, no tokens);
subagents inherit their parent's model until their own transcript says otherwise. Unknown → shown as the
orchestrator's family. Acceptable?

**A8. Agents across sessions.** Several terminals/sessions on one repo (rika-team) are separate orchestrators.
Default: **each session is its own constellation**, side by side; its subagents orbit it. Or should all sessions
merge into one scene with a single "repository core" in the middle?

**A9. Lifetime.** Default: a subagent stays in the scene, greyed out, for 2 minutes after `SubagentStop`, then
fades away; a session greys out on `SessionEnd` or after 10 minutes without events. Different timings? Should a
history/replay scrubber exist (the event log makes it cheap)?

## B. Data semantics

**B1. Resource usage.** Hooks cannot see per-agent CPU/RAM; agents are API calls, their local cost is the tools
they run. Default: **system-wide** CPU and RAM (sampled by the `rika ui` server every second, from `os`) drive
the overall energy of the scene, and **per-agent load** is derived from activity: tool calls per minute and
running tools. GPU and network are not portable to read without extra tools (`nvidia-smi`, platform counters).
Do you want: (a) GPU via `nvidia-smi` when present, (b) network via OS counters, (c) **token usage per agent**
(from the transcripts or OpenTelemetry) as the "resource" that matters most for AI agents?

**B2. What a "task" is.** Default: each **tool call** is a task; its signature is the tool plus its target
(`Bash` + the normalized command, `Edit` + the file path). Same signature failing again = "rerun still failing";
failing then passing = "fixed". Should rika's own **checks and tests** (from `rika check` / `rika test`) be tasks
too? They are the most meaningful pass/fail signals in this kit.

**B3. Failure escalation.** Default ramp for repeated failures of one signature: 1 red → 2 cherry → 3 crimson →
4+ scarlet (brighter, faster flicker). Fixed after failing: red fades through orange to green over ~3 s.
Should a failure "heal" automatically after a while without retries (default: fades after 60 s)?

**B4. Agent-to-agent communication.** Default: the `Task`/`Agent` tool call (parent → child prompt),
`SubagentStop` (child → parent result) and `SendMessage` are drawn as light packets along the link. Packet size
from the text length. Anything else you consider communication (shared files claimed by two agents, notes)?

**B5. Waiting for input.** Default: `Notification` (permission prompt, idle prompt) and `Stop` (turn ended) put an
agent into *waiting*: it pulses in its own palette; the next `UserPromptSubmit` or tool call ends it. Should a
permission prompt look different from "finished, idle" (e.g. a sharper, more urgent pulse)?

**B6. Privacy.** Default: commands and file paths are **hashed** into the signature; only the tool name and a short
label (≤40 chars, e.g. the file name) are stored, never prompts or outputs. Fine, or do you want hover tooltips
with the full command?

## C. Visual direction

**C1. Three directions to choose from** (all built as basic prototypes, switchable live):
1. **Arc Reactor (JARVIS)**: concentric, broken holographic rings and arcs, tick marks and segment rings rotating
   at different speeds around a bright nucleus; decisions run as sparks along the arcs. Clean, readable, HUD-like.
2. **Neural Shell (Ultron)**: a crystalline, faceted shell of glowing filaments with a dense neural core;
   decisions are electric discharges jumping between filament nodes. More organic and aggressive.
3. **Nebula Swarm**: each agent is a spherical particle cloud (Fibonacci sphere) breathing and swirling, with
   curved light streams between agents. Softest, best on low-end hardware.
Which one goes forward, or which traits to combine (e.g. JARVIS rings around an Ultron core)?

**C2. Layout.** Default: orchestrator in the centre (2.2× size), subagents on an orbit ring around it, evenly
spaced, links as glowing curves. Alternatives: force-directed graph, hierarchical tree for nested subagents. With
10+ subagents: shrink them or add a second ring?

**C3. Model → palette defaults** (you pick per model in the panel; saved in the browser):
Opus → 051 *mountains*, Sonnet → 058 *landscape* (your choices); Haiku → 074 *beach*; Fable → 059 *mountains*
(dusk). OK for Haiku and Fable?

**C4. Status colours vs palettes.** Green/red/orange/scarlet are semantic and fixed; palettes can contain greens and
reds (e.g. 053 *tree*). Default: status shows as an **outer halo/ring flash** that is never palette-coloured, so
it always reads. OK?

**C5. Background.** Default: transparent over the page's dark theme (near-black navy), no skybox. In the light
theme Core keeps a dark stage of its own (glow needs dark). Agree?

**C6. Labels.** Default: small HTML labels under each core (agent type, model, current tool, last result),
hidden on Low quality. Want a HUD overlay (numbers, sparkline of tool calls/min, counts) like a JARVIS readout?

**C7. Camera.** Default: slow auto-orbit, mouse drag to rotate, wheel to zoom, click a core to focus it and open
its detail panel. Keep, or a fixed camera?

## D. Performance and quality

**D1. Quality presets.** Default levels: *Off (2D summary)* · *Low* · *Normal (default)* · *High* · *Ultra*.
They set particle counts, pixel ratio cap, bloom on/off, FPS cap (30 / 60), line counts. Sliders on top: quality,
particle density, glow strength, pulse impulsiveness, rotation speed, spark rate, FPS cap.

**D2. Budget.** Default targets at *Normal*: ≤ 3 % CPU of one core and ≤ 150 MB GPU memory on an integrated GPU,
30 FPS cap. Rendering **stops completely** when the Core page or the browser tab is hidden. An automatic
quality drop when frame time stays above budget? (Default: yes, one level, with a notice.)

**D3. Bloom.** True bloom (UnrealBloomPass) costs extra full-screen passes. Default: additive sprites fake glow on
Low/Normal; real bloom only on High/Ultra. OK?

## E. UI / UX

**E1. Controls panel.** Default: a collapsible right-side panel: Style (3 directions), Quality preset + sliders,
Palette per model (Haiku, Sonnet, Opus, Fable) with swatches, Source (Live / Simulated), "Demo burst" buttons
(spawn agents, fail, fix, message) for testing looks. Anything else?

**E2. Accessibility.** Default: respects `prefers-reduced-motion` (no auto-orbit, pulses become slow fades),
status also as text in labels/tooltips, not only colour. Colour-blind safe mode for red/green (e.g. shape
change: cracked ring for failure)? (Default: off, toggle in panel.)

**E3. Sound.** Optional subtle sound cues (JARVIS-like) for fail/fix/waiting? (Default: none.)

**E4. Demo site.** Default: the public demo gets the Core page running on the simulator, so visitors see it
without running anything. OK to add it to `site/build.mjs` (makes `demo.html` ~+500 KB)?

**E5. Notifications.** Should Core state changes feed the existing "Notify me" (e.g. an agent waiting for input
for over a minute)? (Default: yes for *waiting > 60 s*.)

---

## Palettes

The 25 palettes of *Color palettes from beautiful landscapes* (Sarah Renae Clark), sampled from the swatches of
each palette image, are in `src/lib/palettes.js` (5 colours each, darkest to brightest roles assigned at runtime).
