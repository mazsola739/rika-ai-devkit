<script>
  import { onDestroy, onMount } from 'svelte';
  import Panel from './components/Panel.svelte';
  import { settings, save } from './lib/settings.svelte.js';
  import { createSource } from './lib/sources.js';
  import { World } from './lib/world.js';
  import { Engine } from './scene/Engine.js';

  let { endpoint, visible = true } = $props();

  let stage;
  let labels;
  let engine = null;
  let source = null;
  const world = new World();
  let mode = $state('…');
  let agents = $state([]);
  let selected = $state(null);
  let fps = $state(0);
  let notice = $state('');
  let res = $state({ cpu: 0, mem: 0 });
  let webgl = $state(true);

  function startSource() {
    source?.stop();
    source = createSource({ endpoint, mode: settings.source, world, onMode: (m) => (mode = m) });
    source.setVisible(visible);
  }

  onMount(() => {
    try {
      engine = new Engine(stage, {
        world,
        settings,
        labelLayer: labels,
        onSelect: (id) => (selected = id),
        onQualityDrop: (to) => {
          notice = `Frames were slow: quality lowered to ${to}.`;
          settings.quality = to;
          save();
          setTimeout(() => (notice = ''), 6000);
        },
      });
    } catch {
      webgl = false;
    }
    startSource();
    const timer = setInterval(() => {
      agents = world.list();
      fps = engine?.fps ?? 0;
      res = { ...world.res };
    }, 400);
    return () => clearInterval(timer);
  });

  onDestroy(() => {
    source?.stop();
    engine?.dispose();
  });

  $effect(() => {
    engine?.setVisible(visible);
    source?.setVisible(visible);
  });

  let lastSource = settings.source;
  $effect(() => {
    if (settings.source !== lastSource) {
      lastSource = settings.source;
      startSource();
    }
  });

  const counts = $derived({
    working: agents.filter((a) => a.state === 'working').length,
    waiting: agents.filter((a) => a.state === 'waiting').length,
    failing: agents.filter((a) => a.result?.kind === 'fail' && a.state !== 'ended').length,
  });
  const focus = $derived(agents.find((a) => a.id === selected));
</script>

<div class="core-root">
  <div class="stage" bind:this={stage}></div>
  <div class="labels" bind:this={labels}></div>

  {#if !webgl}
    <div class="nowebgl">WebGL is not available in this browser, so Core cannot draw.</div>
  {/if}

  <div class="hud">
    <div class="mode" class:sim={mode === 'sim'}>{mode === 'sim' ? 'Simulated' : mode === 'live' ? 'Live' : 'Connecting'}</div>
    <div class="nums">
      <span><b>{agents.filter((a) => a.state !== 'ended').length}</b> agents</span>
      <span class="w"><b>{counts.working}</b> working</span>
      <span class="p"><b>{counts.waiting}</b> waiting</span>
      <span class="f"><b>{counts.failing}</b> failing</span>
      <span>CPU <b>{Math.round(res.cpu * 100)}%</b></span>
      <span>RAM <b>{Math.round(res.mem * 100)}%</b></span>
      <span class="dim">{fps} fps</span>
    </div>
    {#if notice}<div class="notice">{notice}</div>{/if}
  </div>

  {#if focus}
    <div class="detail">
      <button class="x" onclick={() => (selected = null)} aria-label="Close">×</button>
      <h3>{focus.name}</h3>
      <div class="row"><span>Model</span><b>{focus.model}</b></div>
      <div class="row"><span>State</span><b>{focus.state}{focus.waitKind ? ` (${focus.waitKind})` : ''}</b></div>
      {#if focus.tool}<div class="row"><span>Tool</span><b>{focus.tool}</b></div>{/if}
      <div class="row"><span>Results</span><b><i class="ok">{focus.totals.ok} ok</i> · <i class="fx">{focus.totals.fixed} fixed</i> · <i class="fl">{focus.totals.fail} failed</i></b></div>
      <div class="row"><span>Messages</span><b>{focus.totals.msgs}</b></div>
      <div class="row dim"><span>Id</span><b>{focus.id}</b></div>
    </div>
  {/if}

  <Panel {mode} burst={(k) => source?.burst(k)} />
</div>

<style>
  .core-root { position: absolute; inset: 0; overflow: hidden; background: #05080f; color: #d6e7f6;
    font: 12px/1.4 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif; }
  .stage, .labels { position: absolute; inset: 0; }
  .stage :global(canvas) { display: block; outline: none; cursor: grab; }
  .labels { pointer-events: none; }
  .labels :global(.core-label) { position: absolute; left: 0; top: 0; white-space: pre; text-align: center; font-size: 11px;
    color: rgba(214, 231, 246, .82); text-shadow: 0 0 6px #000, 0 0 2px #000; letter-spacing: .02em; }
  .labels :global(.core-label.root) { font-size: 12px; font-weight: 600; }
  .labels :global(.core-label[data-state='ended']) { opacity: .4; }
  .labels :global(.core-label[data-result='fail']) { color: #ff8a8a; }
  .labels :global(.core-label[data-state='waiting']) { color: #fde68a; }
  .hud { position: absolute; left: 14px; top: 12px; display: flex; flex-direction: column; gap: 6px; pointer-events: none; }
  .mode { align-self: flex-start; padding: 2px 8px; border-radius: 3px; background: rgba(52, 211, 153, .16); color: #6ee7b7;
    font-weight: 600; letter-spacing: .06em; text-transform: uppercase; font-size: 10px; }
  .mode.sim { background: rgba(251, 191, 36, .14); color: #fcd34d; }
  .nums { display: flex; gap: 12px; flex-wrap: wrap; color: #8fb3d1; }
  .nums b { color: #e6f3fc; font-weight: 600; }
  .nums .w b { color: #7dd3fc; } .nums .p b { color: #fde68a; } .nums .f b { color: #fb7185; }
  .dim { opacity: .6; }
  .notice { color: #fcd34d; }
  .nowebgl { position: absolute; inset: 0; display: grid; place-items: center; color: #8fb3d1; }
  .detail { position: absolute; left: 14px; bottom: 14px; width: 260px; padding: 12px 14px; border-radius: 6px;
    background: rgba(10, 18, 30, .82); border: 1px solid rgba(125, 211, 252, .18); backdrop-filter: blur(6px); }
  .detail h3 { margin: 0 0 8px; font-size: 13px; }
  .detail .row { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0; }
  .detail .row span { color: #8fb3d1; }
  .detail .row b { font-weight: 500; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .detail i { font-style: normal; } .ok { color: #6ee7b7; } .fx { color: #fdba74; } .fl { color: #fb7185; }
  .x { position: absolute; right: 8px; top: 6px; background: none; border: 0; color: #8fb3d1; font-size: 16px; cursor: pointer; }
</style>
