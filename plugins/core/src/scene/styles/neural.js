// Neural network: each core is a cloud of drifting nodes, linked to their nearest neighbours; a link glows while its
// two nodes are close and fades as they drift apart. Decisions are impulses running from node to node along links.
// The drift is computed on the GPU (the same formula as below, for the impulses on the CPU), so nothing is uploaded
// per frame.
import * as THREE from 'three/webgpu';
import { attribute, sin, smoothstep, vec3 } from 'three/tsl';
import { lines, particles } from '../nodes.js';

const RADIUS = 2.9;
const DRIFT = 0.32;
const NEIGHBOURS = 3;
const rnd = (a, b) => a + Math.random() * (b - a);

/** Where a node is at time t (CPU). */
function driftAt(rest, s, t, out) {
  return out.set(
    rest.x + DRIFT * Math.sin(t * (0.7 + s * 0.6) + s * 6.283),
    rest.y + DRIFT * Math.sin(t * (0.5 + s * 0.9) + s * 12.1),
    rest.z + DRIFT * Math.sin(t * (0.6 + s * 0.4) + s * 3.7),
  );
}

/** The same on the GPU. */
const drift = (rest, s, t) =>
  rest.add(
    vec3(
      sin(t.mul(s.mul(0.6).add(0.7)).add(s.mul(6.283))),
      sin(t.mul(s.mul(0.9).add(0.5)).add(s.mul(12.1))),
      sin(t.mul(s.mul(0.4).add(0.6)).add(s.mul(3.7))),
    ).mul(DRIFT),
  );

export default {
  name: 'Neural network',
  jag: 0.05,

  build(core) {
    const { colors, budget, u } = core;
    const n = Math.max(60, Math.round(420 * budget.particles));
    const rest = [];
    const seeds = [];
    const data = { positions: [], colors: [], sizes: [], seeds };
    const tints = [colors.core, colors.main, colors.accent, colors.soft];
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(RADIUS * Math.cbrt(Math.random()));
      rest.push(v);
      const s = Math.random();
      seeds.push(s);
      data.positions.push(v.x, v.y, v.z);
      const depth = v.length() / RADIUS;
      const c = depth < 0.3 ? colors.core : tints[1 + (i % 3)];
      data.colors.push(c.r, c.g, c.b);
      data.sizes.push(Math.random() < 0.06 ? rnd(0.24, 0.34) : rnd(0.07, 0.16));
    }
    core.nodes = particles(u, data, { move: (rest, seed, uu) => drift(rest, seed, uu.time), twinkle: 0.6 });
    core.spin.add(core.nodes);

    // Links to the nearest neighbours (at rest), each pair once.
    const near = rest.map((a, i) =>
      rest
        .map((b, j) => [j, i === j ? Infinity : a.distanceToSquared(b)])
        .sort((x, y) => x[1] - y[1])
        .slice(0, NEIGHBOURS),
    );
    const mean = Math.sqrt(near.reduce((sum, list) => sum + list[NEIGHBOURS - 1][1], 0) / n);
    const maxD = mean * 1.6;
    core.neighbours = near.map((list) => list.map(([j]) => j));
    const seen = new Set();
    const out = { positions: [], colors: [], along: [] };
    const other = [];
    const ownSeed = [];
    const otherSeed = [];
    near.forEach((list, i) => {
      for (const [j] of list) {
        const key = i < j ? `${i}:${j}` : `${j}:${i}`;
        if (seen.has(key)) continue;
        seen.add(key);
        for (const [a, b] of [[i, j], [j, i]]) {
          out.positions.push(rest[a].x, rest[a].y, rest[a].z);
          other.push(rest[b].x, rest[b].y, rest[b].z);
          ownSeed.push(seeds[a]);
          otherSeed.push(seeds[b]);
          const c = tints[1 + (i % 3)];
          out.colors.push(c.r, c.g, c.b);
          out.along.push(a === i ? 0 : 1);
        }
      }
    });
    const links = lines(u, out, {
      alpha: 0.55,
      extra: [['aSeed', ownSeed, 1], ['aOther', other, 3], ['aOtherSeed', otherSeed, 1]],
    });
    const self = drift(attribute('position', 'vec3'), attribute('aSeed', 'float'), u.time);
    const far = drift(attribute('aOther', 'vec3'), attribute('aOtherSeed', 'float'), u.time);
    const mat = links.userData.material;
    mat.positionNode = self;
    mat.opacityNode = links.userData.alpha.mul(u.opacity).mul(smoothstep(maxD, maxD * 0.45, self.distance(far))).mul(u.load.mul(0.6).add(0.7));
    core.links = links;
    core.spin.add(links);
    core.rest = rest;
    core.seeds = seeds;
  },

  animate(core, dt) {
    core.spin.rotation.y += dt * 0.08;
  },

  /** From node to node along links, where the nodes are now. */
  sparkPath(core) {
    const t = core.u.time.value;
    let i = Math.floor(Math.random() * core.rest.length);
    const visited = new Set([i]);
    const path = [driftAt(core.rest[i], core.seeds[i], t, new THREE.Vector3())];
    for (let hop = 0; hop < 5; hop++) {
      const next = core.neighbours[i].filter((j) => !visited.has(j));
      if (!next.length) break;
      i = next[Math.floor(Math.random() * next.length)];
      visited.add(i);
      path.push(driftAt(core.rest[i], core.seeds[i], t, new THREE.Vector3()));
    }
    return path;
  },
};
