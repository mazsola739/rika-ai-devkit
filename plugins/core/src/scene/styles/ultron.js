// Neural Shell (Ultron): a faceted, crystalline shell of glowing filaments around a dense neural core. Decisions are
// lightning between shell nodes, through the core.
import * as THREE from 'three';
import { linesMaterial, makePoints, makeSegments, pointsMaterial } from '../materials.js';

const rnd = (a, b) => a + Math.random() * (b - a);

function shell(radius, detail, jitter) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const p = geo.attributes.position;
  const byKey = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!byKey.has(key)) byKey.set(key, 1 + rnd(-jitter, jitter));
    const k = byKey.get(key);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  const edges = new THREE.EdgesGeometry(geo, 1);
  geo.dispose();
  return edges;
}

function segmentsFrom(edges, colorA, colorB, u, opts) {
  const p = [...edges.attributes.position.array];
  const col = [];
  const along = [];
  for (let i = 0; i < p.length / 3; i++) {
    const c = i % 4 < 2 ? colorA : colorB;
    col.push(c.r, c.g, c.b);
    along.push((p[i * 3 + 1] + 3) / 6);
  }
  edges.dispose();
  return makeSegments(linesMaterial(u, opts), p, col, along);
}

export default {
  name: 'Neural Shell',
  jag: 0.55,

  build(core) {
    const { colors, budget, u } = core;
    const detail = budget.segments > 0.9 ? 2 : 1;
    core.outer = segmentsFrom(shell(2.7, detail, 0.16), colors.main, colors.accent, u, { dash: 18, opacity: 0.7 });
    core.inner = segmentsFrom(shell(1.35, 1, 0.25), colors.core, colors.soft, u, { dash: 10, opacity: 0.9 });
    core.spin.add(core.outer, core.inner);
    // Shell nodes, for sparks and node glints.
    const nodes = core.outer.geometry.attributes.position.array;
    core.nodes = [];
    for (let i = 0; i < nodes.length; i += 3) core.nodes.push(new THREE.Vector3(nodes[i], nodes[i + 1], nodes[i + 2]));
    // Neural fibres: chords between shell nodes, bent through the core.
    const fibres = Math.round(40 * budget.segments);
    const pos = [];
    const col = [];
    const along = [];
    for (let i = 0; i < fibres; i++) {
      const a = core.nodes[Math.floor(Math.random() * core.nodes.length)];
      const b = core.nodes[Math.floor(Math.random() * core.nodes.length)];
      const steps = 8;
      let prev = a.clone();
      for (let s = 1; s <= steps; s++) {
        const f = s / steps;
        const v = new THREE.Vector3().lerpVectors(a, b, f).multiplyScalar(1 - 0.7 * Math.sin(Math.PI * f));
        pos.push(prev.x, prev.y, prev.z, v.x, v.y, v.z);
        const c = colors.deep;
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
        along.push((s - 1) / steps, f);
        prev = v;
      }
    }
    core.fibres = makeSegments(linesMaterial(u, { dash: 14, opacity: 0.4 }), pos, col, along);
    core.spin.add(core.fibres);
    // Dense core cloud and bright nodes.
    const count = Math.round(1100 * budget.particles);
    const p = [];
    const c = [];
    const size = [];
    const seed = [];
    for (let i = 0; i < count; i++) {
      const r = Math.pow(Math.random(), 2.2) * 1.4;
      const v = new THREE.Vector3().randomDirection().multiplyScalar(r);
      p.push(v.x, v.y, v.z);
      const col2 = r < 0.5 ? colors.core : i % 2 ? colors.main : colors.soft;
      c.push(col2.r, col2.g, col2.b);
      size.push(rnd(0.06, 0.25));
      seed.push(Math.random());
    }
    for (const n of core.nodes) {
      p.push(n.x, n.y, n.z);
      c.push(colors.core.r, colors.core.g, colors.core.b);
      size.push(0.35);
      seed.push(Math.random());
    }
    core.cloud = makePoints(pointsMaterial(u), p, c, size, seed);
    core.spin.add(core.cloud);
  },

  animate(core, dt, t) {
    core.outer.rotation.y += dt * 0.18;
    core.outer.rotation.x = Math.sin(t * 0.13) * 0.2;
    core.inner.rotation.y -= dt * 0.45;
    core.inner.rotation.z += dt * 0.2;
    core.fibres.rotation.copy(core.outer.rotation);
    core.cloud.rotation.y -= dt * 0.1;
  },

  sparkEnds(core) {
    const pick = () => core.nodes[Math.floor(Math.random() * core.nodes.length)].clone().applyEuler(core.outer.rotation);
    return [pick(), pick()];
  },

  boltCurve(v, f) {
    v.multiplyScalar(1 - 0.55 * Math.sin(Math.PI * f));
  },
};
