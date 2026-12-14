// The user's choices, kept in the browser. One object, read by the panel and the scene.
import { DEFAULT_PALETTES } from './models.js';

const KEY = 'rika-core-settings';
export const DEFAULTS = {
  style: 'jarvis', // jarvis | ultron | nebula
  quality: 'normal', // low | normal | high | ultra
  density: 1, // particles x 0.25..2
  glow: 1, // 0..2
  pulse: 1, // how impulsive waiting pulses are, 0..2
  speed: 1, // rotation and flow, 0..2
  sparks: 1, // decision impulses, 0..2
  fpsCap: 60,
  labels: true,
  autoRotate: true,
  source: 'auto', // auto | live | sim
  palettes: { ...DEFAULT_PALETTES },
  panel: true,
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { ...DEFAULTS, ...saved, palettes: { ...DEFAULTS.palettes, ...(saved.palettes ?? {}) } };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export const settings = $state(load());

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify($state.snapshot(settings)));
  } catch {}
}

export function reset() {
  Object.assign(settings, structuredClone(DEFAULTS));
  save();
}
