// The controls panel on the right, in tabs: Style (the look and a palette per model), Quality, Source (and the
// buttons that trigger each effect), Sound.
import { FAMILY_NAMES } from '../lib/models.js';
import { paletteById, PALETTES } from '../lib/palettes.js';
import { PRESET_ORDER, PRESETS } from '../lib/quality.js';
import { reset, set, settings } from '../lib/settings.js';
import { SOUND_EVENTS, SOUND_SETS } from '../lib/sounds.js';
import { h, segmented, slider } from './dom.js';

const TABS = [['style', 'Style'], ['quality', 'Quality'], ['source', 'Source'], ['sound', 'Sound']];
const STYLE_NAMES = [['arc', 'Arc Reactor', 'Holographic rings, JARVIS-like'], ['neural', 'Neural network', 'Linked, drifting nodes'], ['galaxy', 'Milky way', 'Spiral galaxies']];
const BURSTS = [
  ['spawn', 'Spawn agent'], ['fail', 'Fail'], ['fix', 'Fail, then fix'], ['streak', 'Fail ×4'],
  ['message', 'Message'], ['wait', 'Ask permission'], ['cpu', 'CPU spike'], ['session', '+ Session'], ['endsession', '− Session'],
];

export function createPanel({ root, demo, sounds, burst, engineInfo, onSource }) {
  const el = h('aside.panel');
  const toggle = h('button.panel-toggle', { type: 'button', title: 'Controls', 'aria-label': 'Controls', onclick: () => (set('panel', !settings.panel), render()) }, '⚙');
  root.append(el, toggle);

  const swatches = (p) => h('span.swatches', {}, p.colors.map((c) => h('i', { style: { background: c } })));

  function styleTab() {
    return [
      h('h4', {}, 'Look'),
      segmented(STYLE_NAMES, settings.style, (v) => (set('style', v), render()), 'Style'),
      h('h4', {}, 'Palette per model'),
      ...Object.keys(settings.palettes).map((family) =>
        h(
          'label.palette',
          {},
          h('span', {}, FAMILY_NAMES[family] ?? family),
          h(
            'select',
            { onchange: (e) => (set(`palettes.${family}`, e.target.value), render()) },
            PALETTES.map((p) => h('option', { value: p.id, selected: p.id === settings.palettes[family] }, p.name)),
          ),
          swatches(paletteById(settings.palettes[family])),
        ),
      ),
    ];
  }

  function qualityTab() {
    const info = engineInfo();
    return [
      h('h4', {}, 'Quality'),
      segmented(PRESET_ORDER.map((k) => [k, PRESETS[k].label]), settings.quality, (v) => (set('quality', v), render()), 'Quality'),
      slider('Particle density', settings.density, { min: 0.25, max: 2, step: 0.05, format: (v) => `${v.toFixed(2)}×`, onInput: (v) => set('density', v) }),
      slider('Glow', settings.glow, { min: 0, max: 2, step: 0.05, format: (v) => v.toFixed(2), onInput: (v) => set('glow', v) }),
      slider('Pulse impulsiveness', settings.pulse, { min: 0, max: 1, step: 0.05, format: (v) => v.toFixed(2), onInput: (v) => set('pulse', v) }),
      slider('Motion speed', settings.motion, { min: 0, max: 0.01, step: 0.0005, format: (v) => v.toFixed(4), onInput: (v) => set('motion', v) }),
      slider('Decision sparks', settings.sparks, { min: 0, max: 2, step: 0.05, format: (v) => v.toFixed(2), onInput: (v) => set('sparks', v) }),
      slider('Frame cap', settings.fpsCap, { min: 15, max: 60, step: 15, format: (v) => `${v} fps`, onInput: (v) => set('fpsCap', v) }),
      h('label.check', {}, h('input', { type: 'checkbox', checked: settings.autoRotate, onchange: (e) => set('autoRotate', e.target.checked) }), 'Slow auto-orbit'),
      h('p.dim', {}, `${info.backend} · ${info.fps} fps. Quality drops one level by itself when frames stay slow.`),
    ];
  }

  function sourceTab() {
    const options = demo ? [['sim', 'Simulated']] : [['auto', 'Auto'], ['live', 'Live'], ['sim', 'Simulated']];
    return [
      h('h4', {}, 'Data'),
      segmented(options, demo ? 'sim' : settings.source, (v) => (set('source', v), onSource(), render()), 'Source'),
      h(
        'p.dim',
        {},
        demo
          ? 'The demo runs on the simulator.'
          : 'Live: what the agents in this repository do (the rika-ui plugin hooks). Auto falls back to the simulator until something is recorded.',
      ),
      h('h4', {}, 'Try an effect (simulator)'),
      h('div.bursts', {}, BURSTS.map(([k, label]) => h('button', { type: 'button', onclick: () => burst(k) }, label))),
      h('h4', {}, 'Readout'),
      h('label.check', {}, h('input', { type: 'checkbox', checked: settings.log, onchange: (e) => set('log', e.target.checked) }), 'Event log'),
      h('button.reset', { type: 'button', onclick: () => (reset(), onSource(), render()) }, 'Reset all settings'),
    ];
  }

  function soundTab() {
    const fileInput = (event) =>
      h('input', {
        type: 'file',
        accept: 'audio/*',
        hidden: true,
        onchange: async (e) => {
          const file = e.target.files?.[0];
          if (file) await sounds.setFile(event, file);
          render();
        },
      });
    return [
      h('label.check', {}, h('input', { type: 'checkbox', checked: settings.sound, onchange: (e) => (sounds.unlock(), set('sound', e.target.checked)) }), 'Sound on'),
      slider('Volume', settings.volume, { min: 0, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)} %`, onInput: (v) => set('volume', v) }),
      h('h4', {}, 'Built-in set'),
      segmented(Object.entries(SOUND_SETS), settings.soundSet, (v) => (set('soundSet', v), render()), 'Sound set'),
      h('h4', {}, 'Events'),
      ...SOUND_EVENTS.map(([event, label]) => {
        const input = fileInput(event);
        const own = sounds.names[event];
        return h(
          'div.sound',
          {},
          h('label.check', {}, h('input', { type: 'checkbox', checked: settings.sounds[event], onchange: (e) => set(`sounds.${event}`, e.target.checked) }), label),
          h(
            'div.sound-actions',
            {},
            h('button', { type: 'button', title: 'Play', onclick: () => sounds.play(event, { test: true }) }, '▶'),
            h('button', { type: 'button', title: 'Use a file of your own', onclick: () => input.click() }, own ? own.slice(0, 16) : 'Own file…'),
            own && h('button', { type: 'button', title: 'Back to the built-in sound', onclick: async () => (await sounds.clearFile(event), render()) }, '×'),
            input,
          ),
        );
      }),
    ];
  }

  function render() {
    el.classList.toggle('closed', !settings.panel);
    toggle.classList.toggle('open', settings.panel);
    if (!settings.panel) return el.replaceChildren();
    const body = { style: styleTab, quality: qualityTab, source: sourceTab, sound: soundTab }[settings.tab] ?? styleTab;
    el.replaceChildren(
      h('div.tabs', { role: 'tablist' }, TABS.map(([k, label]) => h('button', { type: 'button', className: settings.tab === k ? 'on' : '', onclick: () => (set('tab', k), render()) }, label))),
      h('div.tab-body', {}, body()),
    );
  }

  sounds.ready.then(render);
  render();
  return { render, el };
}
