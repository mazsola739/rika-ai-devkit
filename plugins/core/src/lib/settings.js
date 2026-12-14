// The user's choices, kept in this browser. One plain object, read by the panel and the scene; `set` saves it and
// tells whoever listens.
import { DEFAULT_PALETTES } from './models.js';

const KEY = 'rika-core-settings-2';
export const DEFAULTS = {
  style: 'arc', // arc | neural | galaxy
  display: 'labels', // hidden | readout | labels
  view: 'auto', // auto | session | multi
  session: null, // the session the manual Session view shows
  quality: 'normal', // low | normal | high | ultra
  density: 1, // particles x 0.25..2
  glow: 1, // 0..2
  pulse: 0.35, // how impulsive the waiting pulse is, 0..1
  motion: 0.005, // rotation and drift, 0..0.01
  sparks: 1, // decision impulses, 0..2
  fpsCap: 60,
  autoRotate: true,
  source: 'auto', // auto | live | sim
  palettes: { ...DEFAULT_PALETTES },
  panel: true,
  tab: 'style',
  log: true, // the event log under the readout
  sound: false,
  volume: 0.5,
  soundSet: 'hud', // hud | soft | glass
  sounds: { fail: true, fixed: true, wait: true, start: true, end: true, cpu80: true, cpu90: true },
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      ...structuredClone(DEFAULTS),
      ...saved,
      palettes: { ...DEFAULTS.palettes, ...(saved.palettes ?? {}) },
      sounds: { ...DEFAULTS.sounds, ...(saved.sounds ?? {}) },
    };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export const settings = load();
const listeners = new Set();

export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {}
  for (const fn of listeners) fn(settings);
}

/** set('glow', 1.2), or set('palettes.opus', '055'). */
export function set(path, value) {
  const keys = path.split('.');
  let at = settings;
  for (const k of keys.slice(0, -1)) at = at[k];
  at[keys.at(-1)] = value;
  save();
}

export function reset() {
  Object.assign(settings, structuredClone(DEFAULTS));
  save();
}
