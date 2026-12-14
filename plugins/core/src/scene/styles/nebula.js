// Nebula Swarm: a breathing particle sphere (Fibonacci lattice) with orbit streams. The lightest of the three.
import * as THREE from 'three';
import { makePoints, pointsMaterial } from '../materials.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export default {
  name: 'Nebula Swarm',
  jag: 0.25,

  build(core) {
    const { colors, budget, u } = core;
    const layer = (count, radius, spread, palette, sizes) => {
      const p = [];
      const c = [];
      const size = [];
      const seed = [];
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const r = Math.sqrt(1 - y * y);
        const th = GOLDEN * i;
        const k = radius * (1 + rnd(-spread, spread));
        p.push(Math.cos(th) * r * k, y * k, Math.sin(th) * r * k);
        const col = palette[Math.floor(((y + 1) / 2) * palette.length) % palette.length];
        c.push(col.r, col.g, col.b);
        size.push(rnd(...sizes));
        seed.push(Math.random());
      }
      return makePoints(pointsMaterial(u), p, c, size, seed);
    };
    core.outerCloud = layer(Math.round(2600 * budget.particles), 2.6, 0.06, [colors.main, colors.accent, colors.soft], [0.18, 0.55]);
    core.innerCloud = layer(Math.round(900 * budget.particles), 1.1, 0.35, [colors.core, colors.main], [0.2, 0.6]);
    core.spin.add(core.outerCloud, core.innerCloud);
    // Orbit streams.
    core.streams = [];
    for (let s = 0; s < 3; s++) {
      const n = Math.round(260 * budget.particles);
      const p = [];
      const c = [];
      const size = [];
      const seed = [];
      const radius = 3.1 + s * 0.35;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        p.push(Math.cos(a) * radius, rnd(-0.05, 0.05), Math.sin(a) * radius);
        const col = s === 1 ? colors.core : colors.soft;
        const fade = 0.25 + 0.75 * (i / n);
        c.push(col.r * fade, col.g * fade, col.b * fade);
        size.push(0.3 * fade + 0.08);
        seed.push(Math.random());
      }
      const stream = makePoints(pointsMaterial(u), p, c, size, seed);
      stream.rotation.set(rnd(-1, 1), rnd(0, 6), rnd(-1, 1));
      stream.userData.speed = rnd(0.3, 0.8) * (s % 2 ? -1 : 1);
      core.streams.push(stream);
      core.spin.add(stream);
    }
  },

  animate(core, dt) {
    core.outerCloud.rotation.y += dt * 0.12;
    core.innerCloud.rotation.y -= dt * 0.3;
    core.innerCloud.rotation.x += dt * 0.07;
    for (const s of core.streams) s.rotateY(s.userData.speed * dt);
  },

  sparkEnds() {
    const dir = new THREE.Vector3().randomDirection();
    return [dir.clone().multiplyScalar(0.3), dir.multiplyScalar(2.7)];
  },

  boltCurve(v, f) {
    const twist = f * 1.2;
    const x = v.x * Math.cos(twist) - v.z * Math.sin(twist);
    v.z = v.x * Math.sin(twist) + v.z * Math.cos(twist);
    v.x = x;
  },
};
