// Milky way: each agent is a spiral galaxy, its stars in arms around a bright bulge, the inner ones turning faster
// than the outer ones (computed on the GPU). Decisions are flares running out along an arm.
import * as THREE from 'three/webgpu';
import { cos, sin, vec3 } from 'three/tsl';
import { particles } from '../nodes.js';

const RADIUS = 3.3;
const SPIN = 1.15;
const TURN = 0.45; // how fast the disc turns
const rnd = (a, b) => a + Math.random() * (b - a);
const scatter = (power, scale) => Math.pow(Math.random(), power) * (Math.random() < 0.5 ? 1 : -1) * scale;

export default {
  name: 'Milky way',
  jag: 0.12,

  build(core) {
    const { colors, budget, u } = core;
    const n = Math.max(300, Math.round(2600 * budget.particles));
    const arms = core.role === 'repo' ? 4 : core.role === 'root' ? 3 : 2;
    core.arms = arms;
    // Positions are polar: x = radius, y = height, z = angle; the shader turns them.
    const data = { positions: [], colors: [], sizes: [], seeds: [] };
    const inner = colors.core;
    const outer = colors.main.clone().lerp(colors.deep, 0.35);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const r = Math.pow(Math.random(), 1.6) * RADIUS + 0.05;
      const branch = ((i % arms) / arms) * Math.PI * 2;
      const spread = 0.38 * r;
      const angle = branch + r * SPIN + scatter(3, spread) / Math.max(0.4, r);
      const height = scatter(3, 0.28) * (1.2 - r / RADIUS);
      data.positions.push(r + scatter(3, spread * 0.5), height, angle);
      c.copy(inner).lerp(outer, Math.min(1, r / RADIUS));
      if (Math.random() < 0.08) c.copy(colors.accent);
      data.colors.push(c.r, c.g, c.b);
      data.sizes.push(r < 0.5 ? rnd(0.08, 0.2) : rnd(0.03, 0.11));
      data.seeds.push(Math.random());
    }
    const turn = (polar, seed, uu) => {
      const r = polar.x;
      const a = polar.z.add(uu.time.mul(TURN).div(r.add(0.6)));
      return vec3(cos(a).mul(r), polar.y.add(sin(uu.time.mul(0.8).add(seed.mul(30))).mul(0.015)), sin(a).mul(r));
    };
    core.stars = particles(u, data, { move: turn, twinkle: 0.5 });
    core.spin.add(core.stars);
    core.spin.rotation.set(rnd(0.35, 0.7), rnd(0, Math.PI * 2), rnd(-0.25, 0.25));
  },

  animate() {},

  /** Out along one arm, where the arm is now. */
  sparkPath(core) {
    const t = core.u.time.value;
    const branch = (Math.floor(Math.random() * core.arms) / core.arms) * Math.PI * 2;
    const from = rnd(0.2, 1.2);
    const to = Math.min(RADIUS, from + rnd(1, 2));
    const path = [];
    for (let i = 0; i <= 10; i++) {
      const r = from + ((to - from) * i) / 10;
      const a = branch + r * SPIN + (t * TURN) / (r + 0.6);
      path.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    return path;
  },
};
