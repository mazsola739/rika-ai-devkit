// What connects the cores: a curved line from each agent to its parent (a session to the repository core in the
// multisession view), a stream of light flowing along it, and the packets that travel when agents talk: a parent
// handing out a task, a subagent reporting back, a user prompt arriving from above.
import * as THREE from 'three/webgpu';
import { float, fract, instancedBufferAttribute, mix, sin, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import { coreUniforms, disposeTree, glow, lines } from './nodes.js';

const POINTS = 40;
const POOL = 32;
const TRAIL = 4;

function bezier(a, b, out, f, lift) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2 + lift;
  const mz = (a.z + b.z) / 2;
  const k = 1 - f;
  return out.set(k * k * a.x + 2 * k * f * mx + f * f * b.x, k * k * a.y + 2 * k * f * my + f * f * b.y, k * k * a.z + 2 * k * f * mz + f * f * b.z);
}

/** Light flowing from the parent to the child, computed on the GPU from the two ends. */
function stream(count, light) {
  const from = uniform(new THREE.Vector3());
  const to = uniform(new THREE.Vector3());
  const lift = uniform(0);
  const time = uniform(0);
  const alpha = uniform(0.6);
  const colorA = uniform(new THREE.Color());
  const colorB = uniform(new THREE.Color());
  const seeds = new Float32Array(count).map(() => Math.random());
  const jitter = new Float32Array(count * 3).map(() => (Math.random() - 0.5) * 0.9);
  const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 1));
  const off = instancedBufferAttribute(new THREE.InstancedBufferAttribute(jitter, 3));
  const f = fract(seed.add(time.mul(seed.mul(0.4).add(0.8))));
  const k = f.oneMinus();
  const mid = from.add(to).mul(0.5).add(vec3(0, lift, 0));
  const arc = sin(f.mul(Math.PI));
  const mat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: light ? THREE.NormalBlending : THREE.AdditiveBlending });
  mat.positionNode = from.mul(k.mul(k)).add(mid.mul(k.mul(f).mul(2))).add(to.mul(f.mul(f))).add(off.mul(arc));
  const size = seed.mul(0.25).add(0.12);
  mat.scaleNode = vec2(size, size);
  mat.colorNode = mix(colorA, colorB, f).mul(light ? 0.75 : 1.2);
  const d = uv().sub(0.5).length();
  mat.opacityNode = smoothstep(0.5, 0, d).mul(arc).mul(alpha).mul(float(light ? 0.8 : 1));
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, count);
  mesh.frustumCulled = false;
  return { mesh, from, to, lift, time, alpha, colorA, colorB };
}

export class Links {
  constructor(scene, { budget, light, density = 1 }) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.light = light;
    this.streamCount = Math.max(0, Math.round(28 * budget.links * density));
    this.links = new Map();
    this.packets = [];
    this.tmp = new THREE.Vector3();
    for (let i = 0; i < POOL; i++) {
      const heads = [];
      for (let k = 0; k < TRAIL; k++) {
        const s = glow('glow', { light });
        s.visible = false;
        this.group.add(s);
        heads.push(s);
      }
      this.packets.push({ heads, life: 0, f: 0 });
    }
  }

  /** One link per edge [parentId, childId]; made or dropped as cores come and go. */
  sync(edges, cores) {
    const wanted = new Set();
    for (const [parentId, childId] of edges) {
      const parent = cores.get(parentId);
      const child = cores.get(childId);
      if (!parent || !child) continue;
      const key = `${parentId}>${childId}`;
      wanted.add(key);
      if (this.links.has(key)) continue;
      const out = { positions: new Float32Array(POINTS * 3), colors: [], along: [] };
      for (let i = 0; i < POINTS; i++) {
        const f = i / (POINTS - 1);
        const c = parent.colors.main.clone().lerp(child.colors.main, f);
        out.colors.push(c.r, c.g, c.b);
        out.along.push(f);
      }
      const u = coreUniforms();
      const line = lines(u, out, { dash: 26, alpha: 0.5, strip: true, light: this.light });
      this.group.add(line);
      let flow = null;
      if (this.streamCount) {
        flow = stream(this.streamCount, this.light);
        flow.colorA.value.copy(parent.colors.core);
        flow.colorB.value.copy(child.colors.main);
        this.group.add(flow.mesh);
      }
      this.links.set(key, { line, u, flow, parent: parentId, child: childId });
    }
    for (const [key, link] of this.links) {
      if (wanted.has(key)) continue;
      disposeTree(link.line);
      if (link.flow) disposeTree(link.flow.mesh);
      this.links.delete(key);
    }
  }

  /** A message: a light packet from one core to another (from null: from the user, above). */
  send(fromCore, toCore, size = 0.5) {
    const p = this.packets.find((x) => x.life <= 0) ?? this.packets[0];
    p.from = fromCore;
    p.to = toCore;
    p.f = 0;
    p.life = 1;
    p.speed = 0.55 + (1 - size) * 0.5;
    p.size = 0.9 + size * 1.6;
    const color = (fromCore ?? toCore).colors.core.clone();
    if (this.light) color.multiplyScalar(0.6);
    else color.lerp(new THREE.Color(1, 1, 1), 0.35);
    for (const h of p.heads) h.userData.color.copy(color);
  }

  /** dt real seconds, motion the motion slider's factor; state(id) the agent (or null). */
  update(dt, motion, cores, state, settings) {
    for (const link of this.links.values()) {
      const a = cores.get(link.parent);
      const b = cores.get(link.child);
      if (!a || !b) continue;
      const pos = link.line.geometry.attributes.position.array;
      const lift = a.position.distanceTo(b.position) * 0.18;
      for (let i = 0; i < POINTS; i++) {
        bezier(a.position, b.position, this.tmp, i / (POINTS - 1), lift);
        pos[i * 3] = this.tmp.x;
        pos[i * 3 + 1] = this.tmp.y;
        pos[i * 3 + 2] = this.tmp.z;
      }
      link.line.geometry.attributes.position.needsUpdate = true;
      const agent = state(link.child);
      const ended = !agent || agent.state === 'ended';
      const busy = Math.min(1, (agent?.activity ?? 0) + (agent?.load ?? 0));
      link.u.time.value += dt * (0.4 + motion);
      link.u.sat.value = b.sat;
      link.u.bright.value = (ended ? 0.35 : 0.75 + 0.45 * busy) * settings.glow;
      if (link.flow) {
        const f = link.flow;
        f.from.value.copy(a.position);
        f.to.value.copy(b.position);
        f.lift.value = lift;
        f.time.value += dt * (0.15 + 0.5 * busy) * (ended ? 0.2 : 1);
        f.alpha.value = (ended ? 0.12 : 0.35 + 0.5 * busy) * Math.min(1.5, settings.glow);
      }
    }
    const above = new THREE.Vector3();
    for (const p of this.packets) {
      if (p.life <= 0) continue;
      p.f += dt * p.speed;
      const target = p.to;
      if (!target || p.f >= 1) {
        p.life = 0;
        for (const h of p.heads) h.visible = false;
        continue;
      }
      const start = p.from ? p.from.position : above.copy(target.position).add(new THREE.Vector3(0, 11, 0));
      const lift = start.distanceTo(target.position) * 0.18;
      p.heads.forEach((h, k) => {
        const f = Math.max(0, p.f - k * 0.025);
        bezier(start, target.position, h.position, f, lift);
        h.visible = true;
        h.userData.opacity.value = (1 - k / TRAIL) * Math.min(1, settings.glow) * (f < 0.1 ? f * 10 : 1);
        h.scale.setScalar(p.size * (1 - k * 0.18));
      });
    }
  }

  dispose() {
    disposeTree(this.group);
    this.links.clear();
  }
}
