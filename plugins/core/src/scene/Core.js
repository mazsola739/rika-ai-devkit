// One agent's core. The look comes from a style (styles/*.js); everything an agent's state means is here, the same
// for every style: grey when ended, a pulse when waiting, sparks when working, a status halo for tool results.
import * as THREE from 'three';
import { lift, roles } from '../lib/palettes.js';
import { coreUniforms, glowMap, linesMaterial, ringMap, sprite } from './materials.js';

const STATUS = {
  ok: new THREE.Color('#3dff9a'),
  orange: new THREE.Color('#ff9a1f'),
  fail: [null, new THREE.Color('#ff3030'), new THREE.Color('#e3125f'), new THREE.Color('#c8102e'), new THREE.Color('#ff2400')],
};
const BOLTS = 8;
const BOLT_POINTS = 14;
const FAIL_FADE_S = 60;

export class Core {
  constructor({ id, root, palette, style, budget }) {
    this.id = id;
    this.root = root;
    this.style = style;
    this.budget = budget;
    this.size = root ? 2.2 : 1;
    this.group = new THREE.Group();
    this.spin = new THREE.Group(); // what the style rotates
    this.group.add(this.spin);
    this.u = coreUniforms();
    this.u.uPixelRatio.value = budget.pixelRatio;
    const r = roles(palette);
    this.colors = Object.fromEntries(Object.entries(r).map(([k, hex]) => [k, new THREE.Color(...lift(hex, k === 'deep' ? 0.22 : 0.4))]));
    this.sat = 1;
    this.bright = 1;
    this.halo = { color: new THREE.Color(), strength: 0, kind: null, level: 0, at: 0 };
    this.position = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.placed = false;

    this.nucleus = sprite(glowMap(), this.colors.core.clone(), 2.4, 0.9);
    this.group.add(this.nucleus);
    this.haloSprite = sprite(ringMap(), new THREE.Color(), 6.4, 0);
    this.group.add(this.haloSprite);
    this.hit = new THREE.Mesh(new THREE.SphereGeometry(3, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    this.hit.userData.coreId = id;
    this.group.add(this.hit);

    this.bolts = [];
    const boltCount = Math.max(2, Math.round(BOLTS * Math.min(1.5, budget.segments)));
    for (let i = 0; i < boltCount; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(BOLT_POINTS * 3), 3));
      const colors = new Float32Array(BOLT_POINTS * 3);
      const along = new Float32Array(BOLT_POINTS);
      for (let k = 0; k < BOLT_POINTS; k++) along[k] = k / (BOLT_POINTS - 1);
      geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
      geo.setAttribute('aAlong', new THREE.Float32BufferAttribute(along, 1));
      const mat = linesMaterial(this.u, { dash: 0, opacity: 0 });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.spin.add(line);
      this.bolts.push({ line, life: 0, max: 0 });
    }

    style.build(this);
    this.group.scale.setScalar(this.size);
  }

  /** A decision: an electric impulse between two points the style chooses. */
  spark(strength = 1) {
    const bolt = this.bolts.find((b) => b.life <= 0) ?? this.bolts[0];
    const [a, b] = this.style.sparkEnds(this);
    const pos = bolt.line.geometry.attributes.position.array;
    const col = bolt.line.geometry.attributes.aColor.array;
    const jag = this.style.jag ?? 0.35;
    const mid = new THREE.Vector3();
    for (let k = 0; k < BOLT_POINTS; k++) {
      const f = k / (BOLT_POINTS - 1);
      mid.lerpVectors(a, b, f);
      if (this.style.boltCurve) this.style.boltCurve(mid, f, a, b, this);
      const off = k === 0 || k === BOLT_POINTS - 1 ? 0 : jag * Math.sin(f * Math.PI);
      pos[k * 3] = mid.x + (Math.random() - 0.5) * off;
      pos[k * 3 + 1] = mid.y + (Math.random() - 0.5) * off;
      pos[k * 3 + 2] = mid.z + (Math.random() - 0.5) * off;
      const c = f < 0.5 ? this.colors.core : this.colors.main;
      col[k * 3] = c.r * 1.4;
      col[k * 3 + 1] = c.g * 1.4;
      col[k * 3 + 2] = c.b * 1.4;
    }
    bolt.line.geometry.attributes.position.needsUpdate = true;
    bolt.line.geometry.attributes.aColor.needsUpdate = true;
    bolt.max = bolt.life = 0.28 + 0.25 * strength;
    bolt.line.visible = true;
  }

  /** A tool result: a halo flash; failures stay lit, stronger with each failed rerun, until fixed. */
  status(kind, level) {
    this.halo.kind = kind;
    this.halo.level = level;
    this.halo.at = performance.now() / 1000;
  }

  update(dt, t, agent, ctx) {
    const { settings, energy, reduced } = ctx;
    const u = this.u;
    u.uTime.value = t;
    const ended = agent.state === 'ended';
    const waiting = agent.state === 'waiting';
    this.sat += ((ended ? 0 : 1) - this.sat) * Math.min(1, dt * 1.5);
    u.uSat.value = this.sat;

    // Waiting: a pulse in the core's own colours; "pulse" sets how impulsive (sharp and fast) it is.
    let pulse = 0;
    if (waiting) {
      const p = settings.pulse;
      const urgent = agent.waitKind && agent.waitKind !== 'idle' && agent.waitKind !== 'prompt';
      const hz = reduced ? 0.25 : (0.35 + 0.9 * p) * (urgent ? 1.6 : 1);
      const wave = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * hz);
      pulse = Math.pow(wave, 1 + 5 * p) * (0.4 + 0.6 * Math.min(1, p));
    }
    u.uPulse.value = pulse * 0.1;
    const activity = Math.min(1.5, agent.activity ?? 0);
    const target = ended ? 0.35 : 0.75 + 0.25 * activity + 0.2 * energy + pulse * 0.9;
    this.bright += (target - this.bright) * Math.min(1, dt * 4);
    u.uBright.value = this.bright * settings.glow;
    u.uOpacity.value = ended ? 0.55 : 1;
    u.uFlow.value = settings.speed * (0.5 + activity);
    u.uWobble.value = 0.04 + 0.08 * activity * settings.speed;

    const grey = (c, out) => {
      const l = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
      return out.setRGB(l + (c.r - l) * this.sat, l + (c.g - l) * this.sat, l + (c.b - l) * this.sat);
    };
    grey(this.colors.core, this.nucleus.material.color);
    this.nucleus.material.opacity = (ended ? 0.35 : 0.8) * Math.min(1.6, settings.glow) * (0.7 + 0.3 * this.bright);
    this.nucleus.scale.setScalar(2.4 * (1 + pulse * 0.45 + activity * 0.15));

    // Status halo.
    const h = this.halo;
    const age = performance.now() / 1000 - h.at;
    let strength = 0;
    if (h.kind === 'ok') {
      h.color.copy(STATUS.ok);
      strength = Math.max(0, 1 - age / 1.1) * 0.35;
    } else if (h.kind === 'fixed') {
      // red -> orange -> green, then fade
      if (age < 1) h.color.copy(STATUS.fail[1]).lerp(STATUS.orange, age);
      else h.color.copy(STATUS.orange).lerp(STATUS.ok, Math.min(1, age - 1));
      strength = (age < 2.5 ? 0.75 : Math.max(0, 1 - (age - 2.5) / 1.5) * 0.75);
    } else if (h.kind === 'fail') {
      const L = Math.max(1, Math.min(4, h.level));
      h.color.copy(STATUS.fail[L]);
      const flicker = reduced ? 1 : 1 - (L - 1) * 0.12 * (0.5 + 0.5 * Math.sin(t * (6 + L * 4)));
      strength = (0.3 + L * 0.12) * flicker * Math.max(0, 1 - age / FAIL_FADE_S);
    }
    if (ended) strength *= 0.3;
    h.strength = strength;
    this.haloSprite.material.color.copy(h.color);
    this.haloSprite.material.opacity = strength;
    this.haloSprite.scale.setScalar((this.root ? 4.2 : 6.4) * (1 + (h.kind === 'fail' ? h.level * 0.06 : 0)) * (1 + pulse * 0.1));
    this.haloSprite.visible = strength > 0.01;

    for (const bolt of this.bolts) {
      if (bolt.life <= 0) continue;
      bolt.life -= dt;
      bolt.line.material.uniforms.uAlpha.value = Math.max(0, bolt.life / bolt.max) * (0.6 + Math.random() * 0.4);
      if (bolt.life <= 0) bolt.line.visible = false;
    }

    if (!reduced) this.style.animate(this, dt * settings.speed * (ended ? 0.15 : 0.5 + activity), t);
    this.group.position.copy(this.position);
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) for (const m of [o.material].flat()) m.dispose();
    });
    this.group.removeFromParent();
  }
}
