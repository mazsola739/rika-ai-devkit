// One agent's core. The look comes from a style (styles/*.js); what an agent's state means is here, the same for
// every style: grey when ended, a gaussian pulse when waiting (a yellow glow over a paled palette for a permission
// prompt), electric impulses while working, a status halo for tool results that stays red until fixed, and
// stronger nodes while its commands load the machine.
import * as THREE from 'three/webgpu';
import { lift, roles } from '../lib/palettes.js';
import { coreUniforms, disposeTree, glow, lines } from './nodes.js';

const STATUS = {
  ok: new THREE.Color('#3dff9a'),
  orange: new THREE.Color('#ff9a1f'),
  // red, cherry, crimson, scarlet: each failed rerun of the same task a stronger red
  fail: [null, new THREE.Color('#ff3030'), new THREE.Color('#e3125f'), new THREE.Color('#c8102e'), new THREE.Color('#ff2400')],
  attention: new THREE.Color('#ffd23f'),
};
const BOLTS = 8;
const BOLT_POINTS = 16;
const PLATE = new THREE.Color('#0a1222');

/** A periodic gaussian bump, 0..1. `p` (0..1) is how impulsive: higher is faster and sharper. */
export function pulseWave(t, p, reduced = false) {
  const hz = reduced ? 0.15 : 0.22 + 0.7 * p;
  const sigma = reduced ? 0.3 : 0.3 - 0.22 * Math.min(1, Math.max(0, p));
  const phase = (t * hz) % 1;
  const g = Math.exp(-((phase - 0.5) ** 2) / (2 * sigma * sigma));
  const floor = Math.exp(-0.25 / (2 * sigma * sigma));
  return (g - floor) / (1 - floor);
}

export class Core {
  constructor({ id, role, size, palette, style, budget, light }) {
    this.id = id;
    this.role = role; // repo | root | sub
    this.style = style;
    this.budget = budget;
    this.size = size;
    this.light = light;
    this.group = new THREE.Group();
    this.spin = new THREE.Group(); // what the style rotates
    this.group.add(this.spin);
    this.u = coreUniforms();
    const r = roles(palette);
    this.colors = Object.fromEntries(Object.entries(r).map(([k, hex]) => [k, new THREE.Color(...lift(hex, k === 'deep' ? 0.22 : 0.4))]));
    this.sat = 1;
    this.bright = 1;
    this.pale = 0;
    this.flashState = null; // { kind: ok | fixed, at }
    this.position = new THREE.Vector3();
    this.target = new THREE.Vector3();

    this.plate = glow('plate', { scale: 9.5 });
    this.plate.userData.color.copy(PLATE);
    this.plate.userData.opacity.value = light ? 0.9 : 0;
    this.plate.renderOrder = -1;
    this.plate.visible = light;
    this.group.add(this.plate);
    this.nucleus = glow('glow', { scale: 2.4 });
    this.group.add(this.nucleus);
    this.halo = glow('ring', { scale: 6.4 });
    this.group.add(this.halo);
    this.attention = glow('glow', { scale: 8 });
    this.group.add(this.attention);
    const hitMaterial = new THREE.MeshBasicNodeMaterial();
    hitMaterial.visible = false;
    this.hit = new THREE.Mesh(new THREE.SphereGeometry(3.4, 8, 6), hitMaterial);
    this.hit.userData.coreId = id;
    this.group.add(this.hit);

    this.bolts = [];
    const count = Math.max(3, Math.round(BOLTS * Math.min(1.5, budget.segments)));
    for (let i = 0; i < count; i++) {
      const along = Array.from({ length: BOLT_POINTS }, (_, k) => k / (BOLT_POINTS - 1));
      const line = lines(this.u, { positions: new Float32Array(BOLT_POINTS * 3), colors: new Float32Array(BOLT_POINTS * 3), along }, { strip: true, alpha: 0 });
      line.visible = false;
      this.spin.add(line);
      this.bolts.push({ line, life: 0, max: 0 });
    }

    style.build(this);
    this.group.scale.setScalar(size);
  }

  /** A decision: an electric impulse along a path the style chooses (between its nodes, along an arc or an arm). */
  spark(strength = 1) {
    const bolt = this.bolts.find((b) => b.life <= 0) ?? this.bolts[0];
    const path = this.style.sparkPath(this);
    if (!path || path.length < 2) return;
    const geo = bolt.line.geometry;
    const pos = geo.attributes.position.array;
    const col = geo.attributes.aColor.array;
    const jag = this.style.jag ?? 0.2;
    const v = new THREE.Vector3();
    const segments = path.length - 1;
    for (let k = 0; k < BOLT_POINTS; k++) {
      const f = k / (BOLT_POINTS - 1);
      const x = f * segments;
      const i = Math.min(segments - 1, Math.floor(x));
      v.lerpVectors(path[i], path[i + 1], x - i);
      const off = k === 0 || k === BOLT_POINTS - 1 ? 0 : jag * Math.sin(f * Math.PI);
      pos[k * 3] = v.x + (Math.random() - 0.5) * off;
      pos[k * 3 + 1] = v.y + (Math.random() - 0.5) * off;
      pos[k * 3 + 2] = v.z + (Math.random() - 0.5) * off;
      const c = f < 0.5 ? this.colors.core : this.colors.main;
      col[k * 3] = c.r * 1.5;
      col[k * 3 + 1] = c.g * 1.5;
      col[k * 3 + 2] = c.b * 1.5;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    bolt.max = bolt.life = 0.3 + 0.25 * strength;
    bolt.line.visible = true;
  }

  /** A short-lived result glow: ok (a green flash) or fixed (red, then orange, then green). */
  flash(kind) {
    if (kind === 'ok' && this.flashState?.kind === 'fixed' && performance.now() / 1000 - this.flashState.at < 3) return;
    this.flashState = { kind, at: performance.now() / 1000 };
  }

  update(dt, t, agent, ctx) {
    const { settings, energy, reduced, motion } = ctx;
    const u = this.u;
    const ended = agent.state === 'ended';
    const waiting = agent.state === 'waiting';
    const permission = waiting && agent.waitKind === 'permission';
    const activity = Math.min(1.5, agent.activity ?? 0);
    const load = Math.min(1, agent.load ?? 0);

    u.time.value += dt * motion * (ended ? 0.2 : 0.6 + activity * 0.5);
    this.sat += ((ended ? 0 : 1) - this.sat) * Math.min(1, dt * 1.5);
    u.sat.value = this.sat;
    this.pale += ((permission ? 0.65 : 0) - this.pale) * Math.min(1, dt * 3);
    u.pale.value = this.pale;

    const pulse = waiting ? pulseWave(t, settings.pulse, reduced) : 0;
    u.pulse.value = pulse * 0.06;
    const target = ended ? 0.35 : 0.75 + 0.2 * activity + 0.35 * load + 0.1 * energy + (permission ? 0 : pulse * 0.8);
    this.bright += (target - this.bright) * Math.min(1, dt * 4);
    u.bright.value = this.bright * settings.glow;
    u.opacity.value = ended ? 0.55 : 1;
    u.flow.value = 0.5 + activity + load;
    u.size.value = 1 + load * 0.7 + activity * 0.08;
    u.load.value = load;

    const grey = (c, out) => {
      const l = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
      return out.setRGB(l + (c.r - l) * this.sat, l + (c.g - l) * this.sat, l + (c.b - l) * this.sat);
    };
    grey(this.colors.core, this.nucleus.userData.color).lerp(new THREE.Color(0.85, 0.85, 0.8), this.pale * 0.6);
    this.nucleus.userData.opacity.value = (ended ? 0.35 : 0.75) * Math.min(1.6, settings.glow) * (0.7 + 0.3 * this.bright);
    this.nucleus.scale.setScalar(2.4 * (1 + pulse * 0.5 + activity * 0.12 + load * 0.35));

    // Results: a flash (ok, fixed) over the lasting state (a failure stays until it is fixed).
    const halo = this.halo.userData;
    let strength = 0;
    const f = this.flashState;
    const age = f ? performance.now() / 1000 - f.at : 99;
    if (f?.kind === 'fixed' && age < 3) {
      if (age < 1) halo.color.copy(STATUS.fail[1]).lerp(STATUS.orange, age);
      else halo.color.copy(STATUS.orange).lerp(STATUS.ok, Math.min(1, age - 1));
      strength = age < 2.2 ? 0.6 : 0.6 * (1 - (age - 2.2) / 0.8);
    } else if (f?.kind === 'ok' && age < 1.1 && !agent.failLevel) {
      halo.color.copy(STATUS.ok);
      strength = (1 - age / 1.1) * 0.3;
    } else if (agent.failLevel) {
      const L = Math.max(1, Math.min(4, agent.failLevel));
      halo.color.copy(STATUS.fail[L]);
      const flicker = reduced ? 1 : 1 - (L - 1) * 0.12 * (0.5 + 0.5 * Math.sin(t * (6 + L * 4)));
      strength = (0.28 + L * 0.1) * flicker;
    }
    if (ended) strength *= 0.35;
    halo.opacity.value = strength;
    this.halo.visible = strength > 0.01;
    this.halo.scale.setScalar((this.role === 'sub' ? 6.4 : 4.6) * (1 + (agent.failLevel ?? 0) * 0.05) * (1 + pulse * 0.08));

    // A permission prompt: a yellow glow that always shows, pulsing.
    const att = this.attention.userData;
    att.color.copy(STATUS.attention);
    att.opacity.value = permission ? (0.35 + 0.4 * pulse) * Math.min(1.4, settings.glow) : 0;
    this.attention.visible = permission;
    this.attention.scale.setScalar(7.5 * (1 + pulse * 0.15));

    for (const bolt of this.bolts) {
      if (bolt.life <= 0) continue;
      bolt.life -= dt;
      bolt.line.userData.alpha.value = Math.max(0, bolt.life / bolt.max) * (0.6 + Math.random() * 0.4);
      if (bolt.life <= 0) bolt.line.visible = false;
    }

    if (!reduced) this.style.animate(this, dt * motion * (ended ? 0.2 : 0.6 + activity * 0.5), t);
    this.group.position.copy(this.position);
  }

  dispose() {
    disposeTree(this.group);
  }
}
