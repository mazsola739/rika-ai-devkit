<script>
  import { FAMILIES, FAMILY_NAMES } from '../lib/models.js';
  import { PALETTES, paletteById } from '../lib/palettes.js';
  import { PRESET_ORDER, PRESETS } from '../lib/quality.js';
  import { reset, save, settings } from '../lib/settings.svelte.js';
  import { STYLES } from '../scene/Engine.js';

  let { mode, burst } = $props();
  let open = $state(null); // the family whose palette list is open

  const SLIDERS = [
    ['density', 'Particle density', 0.25, 2, 0.05],
    ['glow', 'Glow', 0, 2, 0.05],
    ['pulse', 'Pulse impulsiveness', 0, 2, 0.05],
    ['speed', 'Motion speed', 0, 2, 0.05],
    ['sparks', 'Decision sparks', 0, 2, 0.05],
  ];
  const qualityIndex = $derived(PRESET_ORDER.indexOf(settings.quality));
</script>

<aside class="panel" class:closed={!settings.panel}>
  <button class="toggle" onclick={() => ((settings.panel = !settings.panel), save())} title="Settings">
    {settings.panel ? '›' : '‹'}
  </button>
  {#if settings.panel}
    <div class="scroll">
      <section>
        <h4>Style</h4>
        <div class="seg">
          {#each Object.entries(STYLES) as [key, style]}
            <button class:on={settings.style === key} onclick={() => ((settings.style = key), save())}>{style.name}</button>
          {/each}
        </div>
      </section>

      <section>
        <h4>Quality <span class="val">{PRESETS[settings.quality].label}</span></h4>
        <input type="range" min="0" max={PRESET_ORDER.length - 1} step="1" value={qualityIndex}
          oninput={(e) => ((settings.quality = PRESET_ORDER[+e.currentTarget.value]), save())} />
        <div class="scale">{#each PRESET_ORDER as q}<span>{PRESETS[q].label}</span>{/each}</div>
        {#each SLIDERS as [key, label, min, max, step]}
          <label class="slider">
            <span>{label} <span class="val">{settings[key].toFixed(2)}</span></span>
            <input type="range" {min} {max} {step} bind:value={settings[key]} onchange={save} />
          </label>
        {/each}
        <label class="slider">
          <span>FPS cap <span class="val">{settings.fpsCap}</span></span>
          <input type="range" min="15" max="60" step="15" bind:value={settings.fpsCap} onchange={save} />
        </label>
        <label class="check"><input type="checkbox" bind:checked={settings.labels} onchange={save} /> Labels</label>
        <label class="check"><input type="checkbox" bind:checked={settings.autoRotate} onchange={save} /> Auto-rotate</label>
      </section>

      <section>
        <h4>Palette per model</h4>
        {#each FAMILIES as fam}
          {@const p = paletteById(settings.palettes[fam])}
          <div class="fam">
            <button class="pick" onclick={() => (open = open === fam ? null : fam)}>
              <span class="name">{FAMILY_NAMES[fam]}</span>
              <span class="sw">{#each p.colors as c}<i style:background={c}></i>{/each}</span>
              <span class="pid">{p.id} {p.name}</span>
            </button>
            {#if open === fam}
              <div class="list">
                {#each PALETTES as option}
                  <button class:on={option.id === p.id}
                    onclick={() => ((settings.palettes[fam] = option.id), save(), (open = null))}>
                    <span class="sw">{#each option.colors as c}<i style:background={c}></i>{/each}</span>
                    <span class="pid">{option.id} {option.name}</span>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </section>

      <section>
        <h4>Source <span class="val">{mode}</span></h4>
        <div class="seg">
          {#each [['auto', 'Auto'], ['live', 'Live'], ['sim', 'Simulated']] as [key, label]}
            <button class:on={settings.source === key} onclick={() => ((settings.source = key), save())}>{label}</button>
          {/each}
        </div>
        {#if mode === 'sim'}
          <div class="bursts">
            {#each [['spawn', 'Spawn agent'], ['fail', 'Fail'], ['fix', 'Fail → fix'], ['streak', 'Fail ×4'], ['message', 'Message'], ['wait', 'Ask input']] as [k, label]}
              <button onclick={() => burst(k)}>{label}</button>
            {/each}
          </div>
        {/if}
      </section>

      <button class="reset" onclick={reset}>Reset to defaults</button>
    </div>
  {/if}
</aside>

<style>
  .panel { position: absolute; top: 0; right: 0; bottom: 0; width: 272px; background: rgba(8, 14, 24, .84);
    border-left: 1px solid rgba(125, 211, 252, .12); backdrop-filter: blur(8px); transition: width .2s; }
  .panel.closed { width: 0; border: 0; }
  .toggle { position: absolute; left: -26px; top: 10px; width: 24px; height: 28px; border-radius: 4px 0 0 4px; border: 0;
    background: rgba(8, 14, 24, .84); color: #7dd3fc; cursor: pointer; font-size: 16px; }
  .scroll { height: 100%; overflow: auto; padding: 12px 14px 18px; box-sizing: border-box; }
  section { margin-bottom: 16px; }
  h4 { margin: 0 0 8px; font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: #8fb3d1; display: flex; justify-content: space-between; }
  .val { color: #7dd3fc; text-transform: none; letter-spacing: 0; font-weight: 500; }
  .seg { display: flex; gap: 2px; background: rgba(255, 255, 255, .04); border-radius: 4px; padding: 2px; }
  .seg button { flex: 1; padding: 5px 4px; border: 0; border-radius: 3px; background: none; color: #a3b6ca; cursor: pointer; font: inherit; font-size: 11px; }
  .seg button.on { background: rgba(56, 189, 248, .2); color: #e6f3fc; }
  input[type='range'] { width: 100%; accent-color: #38bdf8; margin: 2px 0; }
  .scale { display: flex; justify-content: space-between; font-size: 9px; color: #6f87a3; margin-bottom: 8px; }
  .slider { display: block; margin: 6px 0; color: #c9d8e6; }
  .slider > span { display: flex; justify-content: space-between; }
  .check { display: inline-flex; gap: 6px; align-items: center; margin-right: 12px; color: #c9d8e6; }
  .fam { margin-bottom: 6px; }
  .pick, .list button { width: 100%; display: flex; align-items: center; gap: 8px; padding: 5px 6px; border: 1px solid rgba(255, 255, 255, .06);
    border-radius: 4px; background: rgba(255, 255, 255, .03); color: #c9d8e6; cursor: pointer; font: inherit; text-align: left; }
  .pick:hover, .list button:hover { border-color: rgba(125, 211, 252, .35); }
  .name { width: 50px; font-weight: 600; color: #e6f3fc; }
  .sw { display: inline-flex; }
  .sw i { width: 12px; height: 14px; display: block; }
  .pid { font-size: 10px; color: #8fb3d1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .list { max-height: 220px; overflow: auto; margin-top: 4px; display: flex; flex-direction: column; gap: 2px; }
  .list button { border-color: transparent; }
  .list button.on { border-color: #38bdf8; }
  .bursts { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 8px; }
  .bursts button, .reset { padding: 5px; border: 1px solid rgba(125, 211, 252, .2); border-radius: 4px; background: rgba(56, 189, 248, .08);
    color: #c9e8fb; cursor: pointer; font: inherit; font-size: 11px; }
  .reset { width: 100%; opacity: .7; }
</style>
