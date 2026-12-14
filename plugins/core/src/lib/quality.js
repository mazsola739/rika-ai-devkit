// Quality presets. Every number the scene spends GPU or CPU on comes from here, scaled by the sliders.
export const PRESETS = {
  low: { label: 'Low', particles: 0.25, segments: 0.45, pixelRatio: 0.75, fps: 30, bloom: false, labels: false, links: 0.5 },
  normal: { label: 'Normal', particles: 0.6, segments: 0.75, pixelRatio: 1, fps: 30, bloom: false, labels: true, links: 1 },
  high: { label: 'High', particles: 1, segments: 1, pixelRatio: 1.5, fps: 60, bloom: true, labels: true, links: 1 },
  ultra: { label: 'Ultra', particles: 1.8, segments: 1.3, pixelRatio: 2, fps: 60, bloom: true, labels: true, links: 1.4 },
};
export const PRESET_ORDER = ['low', 'normal', 'high', 'ultra'];

/** The effective numbers: a preset, with the density slider (0.25..2) on top. */
export function budget(settings) {
  const p = PRESETS[settings.quality] ?? PRESETS.normal;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    ...p,
    particles: p.particles * settings.density,
    pixelRatio: Math.min(p.pixelRatio, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1),
    fps: Math.min(p.fps, settings.fpsCap),
    bloom: p.bloom && settings.glow > 0.05,
    reduced,
  };
}
