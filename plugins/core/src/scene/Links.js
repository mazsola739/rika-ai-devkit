// Links between an agent and its parent (curved light lines) and the packets that travel along them when agents
// talk: a parent handing out a task, a subagent reporting back, a SendMessage between subagents, a user prompt.
import * as THREE from 'three';
import { coreUniforms, glowMap, linesMaterial, sprite } from './materials.js';

const POINTS = 40;
const POOL = 32;
const TRAIL = 4;

function bezier(a, b, out, f, lift) {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2 + lift;
  const mz = (a.z + b.z) / 2;
  const k = 1 - f;
  out.set(k * k * a.x + 2 * k * f * mx + f * f * b.x, k * k * a.y + 2 * k * f * my + f * f * b.y, k * k * a.z + 2 * k * f * mz + f * f * b.z);
  return out;
}

export class Links {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.links = new Map();
    this.packets = [];
    this.tmp = new THREE.Vector3();
    for (let i = 0; i < POOL; i++) {
      const heads = [];
      for (let k = 0; k < TRAIL; k++) {
        const s = sprite(glowMap(), new THREE.Color(), 1, 0);
        s.visible = false;
        this.group.add(s);
        heads.push(s);
      }
      this.packets.push({ heads, life: 0, f: 0 });
    }
  }

  /** One link per child core; made or dropped as cores come and go. */
  sync(cores, world) {
    const wanted = new Set();
    for (const core of cores.values()) {
      const agent = world.agents.get(core.id);
      if (!agent?.parent || !cores.has(agent.parent)) continue;
      const key = core.id;
      wanted.add(key);
      if (this.links.has(key)) continue;
      const parent = cores.get(agent.parent);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(POINTS * 3), 3));
      const col = new Float32Array(POINTS * 3);
      const along = new Float32Array(POINTS);
      for (let i = 0; i < POINTS; i++) {
        const f = i / (POINTS - 1);
        const c = parent.colors.main.clone().lerp(core.colors.main, f);
        col.set([c.r, c.g, c.b], i * 3);
        along[i] = f;
      }
      geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
      geo.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
      const u = coreUniforms();
      const line = new THREE.Line(geo, linesMaterial(u, { dash: 26, opacity: 0.55 }));
      line.frustumCulled = false;
      this.group.add(line);
      this.links.set(key, { line, u, child: core.id, parent: agent.parent });
    }
    for (const [key, link] of this.links) {
      if (wanted.has(key)) continue;
      link.line.geometry.dispose();
      link.line.material.dispose();
      link.line.removeFromParent();
      this.links.delete(key);
    }
  }

  /** A message: a light packet from one core to another (from null = from the user, above). */
  send(fromCore, toCore, size = 0.5) {
    const p = this.packets.find((x) => x.life <= 0) ?? this.packets[0];
    p.from = fromCore;
    p.to = toCore;
    p.f = 0;
    p.life = 1;
    p.speed = 0.55 + (1 - size) * 0.5;
    p.size = 0.9 + size * 1.6;
    const color = (fromCore ?? toCore).colors.core;
    for (const h of p.heads) h.material.color.copy(color).lerp(new THREE.Color(1, 1, 1), 0.35);
  }

  update(dt, t, cores, world, settings) {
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
      const ended = world.agents.get(link.child)?.state === 'ended';
      link.u.uTime.value = t;
      link.u.uSat.value = b.sat;
      link.u.uBright.value = (ended ? 0.35 : 0.8 + 0.4 * Math.min(1, world.agents.get(link.child)?.activity ?? 0)) * settings.glow;
      link.u.uFlow.value = settings.speed;
    }
    const above = new THREE.Vector3();
    for (const p of this.packets) {
      if (p.life <= 0) continue;
      p.f += dt * p.speed * settings.speed;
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
        h.material.opacity = (1 - k / TRAIL) * Math.min(1, settings.glow) * (f < 0.1 ? f * 10 : 1);
        h.scale.setScalar(p.size * (1 - k * 0.18));
      });
    }
  }

  dispose() {
    for (const link of this.links.values()) {
      link.line.geometry.dispose();
      link.line.material.dispose();
    }
    for (const p of this.packets) for (const h of p.heads) h.material.dispose();
    this.group.removeFromParent();
  }
}
