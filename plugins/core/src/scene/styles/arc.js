// Arc Reactor (JARVIS): broken holographic rings at different tilts and speeds, tick-mark rings like an
// instrument dial, dust along the arcs and a wireframe nucleus. Decisions run as sparks along an arc.
import * as THREE from 'three/webgpu';
import { lines, particles } from '../nodes.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);

function arcSegments(radius, from, to, step, color, out) {
  const n = Math.max(2, Math.ceil((to - from) / step));
  for (let i = 0; i < n; i++) {
    const a0 = from + ((to - from) * i) / n;
    const a1 = from + ((to - from) * (i + 1)) / n;
    out.positions.push(Math.cos(a0) * radius, 0, Math.sin(a0) * radius, Math.cos(a1) * radius, 0, Math.sin(a1) * radius);
    out.colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    out.along.push(a0 / TAU, a1 / TAU);
  }
}

export default {
  name: 'Arc Reactor',
  jag: 0.08,

  build(core) {
    const { colors, budget, u } = core;
    core.rings = [];
    const ringCount = Math.round(4 + 6 * budget.segments);
    const palette = [colors.main, colors.accent, colors.soft, colors.core];
    for (let i = 0; i < ringCount; i++) {
      const radius = 1.2 + (2.1 * i) / ringCount + rnd(-0.1, 0.1);
      const out = { positions: [], colors: [], along: [] };
      const color = palette[i % palette.length];
      let a = rnd(0, TAU);
      const pieces = 1 + Math.floor(rnd(1, 4));
      for (let k = 0; k < pieces; k++) {
        const span = rnd(0.3, TAU / pieces - 0.15);
        arcSegments(radius, a, a + span, 0.06, color, out);
        a += span + rnd(0.1, 0.5);
      }
      const ring = lines(u, out, { dash: 42, alpha: 0.85 });
      ring.rotation.set(rnd(-0.9, 0.9), rnd(0, TAU), rnd(-0.9, 0.9));
      ring.userData.speed = rnd(0.15, 0.7) * (Math.random() < 0.5 ? -1 : 1);
      ring.userData.radius = radius;
      core.spin.add(ring);
      core.rings.push(ring);
    }
    // Tick rings: short radial marks.
    for (const [radius, tilt] of [[3.35, 0.25], [1.0, -0.4]]) {
      const out = { positions: [], colors: [], along: [] };
      const step = TAU / Math.round(48 + 72 * budget.segments);
      for (let a = 0; a < TAU; a += step) {
        const len = Math.round(a / step) % 5 === 0 ? 0.22 : 0.1;
        out.positions.push(Math.cos(a) * radius, 0, Math.sin(a) * radius, Math.cos(a) * (radius + len), 0, Math.sin(a) * (radius + len));
        out.colors.push(colors.soft.r, colors.soft.g, colors.soft.b, colors.soft.r, colors.soft.g, colors.soft.b);
        out.along.push(0, 0);
      }
      const ticks = lines(u, out, { alpha: 0.5 });
      ticks.rotation.set(tilt, 0, tilt * 0.5);
      ticks.userData.speed = 0.08 * (radius > 2 ? 1 : -3);
      ticks.userData.radius = radius;
      ticks.userData.ticks = true;
      core.spin.add(ticks);
      core.rings.push(ticks);
    }
    // Dust along the arcs.
    const count = Math.round(1600 * budget.particles);
    const data = { positions: [], colors: [], sizes: [], seeds: [] };
    for (let i = 0; i < count; i++) {
      const ring = core.rings[i % ringCount];
      const r = ring.userData.radius + rnd(-0.18, 0.18);
      const a = rnd(0, TAU);
      const v = new THREE.Vector3(Math.cos(a) * r, rnd(-0.08, 0.08), Math.sin(a) * r).applyEuler(ring.rotation);
      data.positions.push(v.x, v.y, v.z);
      const c = palette[i % 3];
      data.colors.push(c.r, c.g, c.b);
      data.sizes.push(rnd(0.05, 0.2));
      data.seeds.push(Math.random());
    }
    core.dust = particles(u, data);
    core.spin.add(core.dust);
    // Wireframe nucleus.
    const ico = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.55, 0));
    const p = [...ico.attributes.position.array];
    const n = p.length / 3;
    core.nucleusMesh = lines(u, {
      positions: p,
      colors: Array.from({ length: n }, () => [colors.core.r, colors.core.g, colors.core.b]).flat(),
      along: Array.from({ length: n }, (_, i) => i / n),
    }, { dash: 6, alpha: 0.9 });
    core.spin.add(core.nucleusMesh);
    ico.dispose();
  },

  animate(core, dt) {
    for (const ring of core.rings) ring.rotateY(ring.userData.speed * dt);
    core.dust.rotation.y += dt * 0.05;
    core.nucleusMesh.rotation.x += dt * 0.6;
    core.nucleusMesh.rotation.y += dt * 0.9;
  },

  /** Along part of one arc. */
  sparkPath(core) {
    const arcs = core.rings.filter((r) => !r.userData.ticks);
    const ring = arcs[Math.floor(Math.random() * arcs.length)];
    const r = ring.userData.radius;
    const a0 = rnd(0, TAU);
    const a1 = a0 + rnd(0.8, 2.4) * (Math.random() < 0.5 ? -1 : 1);
    const path = [];
    for (let i = 0; i <= 10; i++) {
      const a = a0 + ((a1 - a0) * i) / 10;
      path.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r).applyQuaternion(ring.quaternion));
    }
    return path;
  },
};
