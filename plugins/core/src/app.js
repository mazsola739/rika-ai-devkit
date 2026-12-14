// Core: the page. Puts the scene, the overlays and the panel into an element and wires them to the data source.
import { createSource } from './lib/sources.js';
import { onChange, set, settings } from './lib/settings.js';
import { Sounds } from './lib/sounds.js';
import { World } from './lib/world.js';
import { Engine } from './scene/Engine.js';
import css from './ui/style.css?inline';
import { h } from './ui/dom.js';
import { createDetail, createReadout, createStatusLine, createToolbar } from './ui/hud.js';
import { createPanel } from './ui/panel.js';

const SOUND_FOR = { fail: 'fail', fixed: 'fixed' };

function injectStyle() {
  if (document.getElementById('rika-core-style')) return;
  document.head.append(h('style', { id: 'rika-core-style' }, css));
}

/** The page's theme: the web page's data-theme, else the system's. */
function isLight() {
  const theme = document.documentElement.dataset.theme;
  if (theme) return theme === 'light';
  return matchMedia('(prefers-color-scheme: light)').matches;
}

export function createApp(target, { endpoint, demo = false }) {
  injectStyle();
  const root = h('div.core-root');
  const stage = h('div.stage');
  const labels = h('div.labels');
  const notice = h('div.notice');
  root.append(stage, labels, notice);
  target.append(root);

  const world = new World();
  const sounds = new Sounds(settings);
  let mode = null;
  let visible = true;
  let selected = null;
  let source = null;
  let engine = null;
  let failed = false;
  const alerts = { 80: false, 90: false };

  const info = () => ({ mode, backend: engine?.ready ? engine.backend : '…', fps: engine?.fps ?? 0 });
  const say = (text) => {
    notice.textContent = text;
    clearTimeout(say.timer);
    say.timer = setTimeout(() => (notice.textContent = ''), 6000);
  };

  function playFor(effect) {
    if (effect.type === 'status' && SOUND_FOR[effect.kind]) sounds.play(SOUND_FOR[effect.kind]);
    else if (effect.type === 'wait') sounds.play('wait');
    else if (effect.type === 'spawn') sounds.play('start');
    else if (effect.type === 'end') sounds.play('end');
  }

  try {
    engine = new Engine(stage, {
      world,
      settings,
      labelLayer: labels,
      onSelect: (id) => ((selected = id), detail.render(selected)),
      onEffect: playFor,
      onQualityDrop: (to) => {
        set('quality', to);
        panel.render();
        say(`Frames were slow: quality lowered to ${to}.`);
      },
      onFail: () => {
        failed = true;
        root.append(h('div.nogpu', {}, 'Neither WebGPU nor WebGL 2 is available in this browser, so Core cannot draw.'));
      },
    });
  } catch {
    failed = true;
    root.append(h('div.nogpu', {}, 'Neither WebGPU nor WebGL 2 is available in this browser, so Core cannot draw.'));
  }

  function startSource() {
    source?.stop();
    source = createSource({ endpoint: demo ? null : endpoint, mode: demo ? 'sim' : settings.source, world, onMode: (m) => (mode = m) });
    source.setVisible(visible);
  }

  const toolbar = createToolbar({ root, world, onChange: () => {} });
  const readout = createReadout({ root, world, info });
  const status = createStatusLine({ root, world, info });
  const detail = createDetail({ root, world, onClose: () => ((selected = null), detail.render(null)) });
  const panel = createPanel({ root, demo, sounds, burst: (k) => source?.burst(k), engineInfo: info, onSource: startSource });

  root.addEventListener('pointerdown', () => sounds.unlock());

  const theme = () => {
    const light = isLight();
    root.classList.toggle('light', light);
    engine?.setTheme(light);
  };
  theme();
  const themeWatch = new MutationObserver(theme);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const media = matchMedia('(prefers-color-scheme: light)');
  media.addEventListener?.('change', theme);
  const inset = () => engine?.setInset(settings.panel ? 286 : 0);
  inset();
  const unlisten = onChange(() => (toolbar.render(), inset()));

  startSource();

  // The overlays, a few times a second; and the CPU alerts (once per crossing).
  const timer = setInterval(() => {
    if (!visible || failed) return;
    toolbar.render();
    readout.render();
    status.render();
    if (selected) detail.render(selected);
    const cpu = world.agentCpu;
    if (cpu >= 0.9 && !alerts[90]) {
      alerts[90] = alerts[80] = true;
      sounds.play('cpu90');
    } else if (cpu >= 0.8 && !alerts[80]) {
      alerts[80] = true;
      sounds.play('cpu80');
    }
    if (cpu < 0.85) alerts[90] = false;
    if (cpu < 0.75) alerts[80] = false;
  }, 400);

  return {
    setVisible(v) {
      visible = v;
      engine?.setVisible(v);
      source?.setVisible(v);
    },
    destroy() {
      clearInterval(timer);
      unlisten();
      themeWatch.disconnect();
      media.removeEventListener?.('change', theme);
      source?.stop();
      engine?.dispose();
      root.remove();
    },
  };
}
