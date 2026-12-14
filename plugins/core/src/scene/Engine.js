// The renderer and its loop. It draws only while visible, at the preset's frame cap, and drops one quality level
// when frames stay too slow. Cores are made and removed as agents come and go; changing the style, quality or a
// palette rebuilds them.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { paletteById } from '../lib/palettes.js';
import { budget, PRESET_ORDER } from '../lib/quality.js';
import { Core } from './Core.js';
import { Links } from './Links.js';
import { coreUniforms, makePoints, pointsMaterial } from './materials.js';
import jarvis from './styles/jarvis.js';
import nebula from './styles/nebula.js';
import ultron from './styles/ultron.js';

export const STYLES = { jarvis, ultron, nebula };
const SLOW_FRAMES_S = 3;

export class Engine {
  constructor(container, { world, settings, onQualityDrop, onSelect, labelLayer }) {
    this.container = container;
    this.world = world;
    this.settings = settings;
    this.onQualityDrop = onQualityDrop;
    this.onSelect = onSelect;
    this.labelLayer = labelLayer;
    this.visible = true;
    this.cores = new Map();
    this.labels = new Map();
    this.key = '';
    this.fps = 0;

    this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
    this.renderer.setClearColor(0x05080f, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);
    this.camera.position.set(0, 12, 44);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 120;
    this.links = new Links(this.scene);
    this.focus = null;
    this.clock = new THREE.Clock();
    this.time = 0;
    this.acc = 0;
    this.slow = 0;
    this.frames = 0;
    this.fpsAt = 0;

    this.resize = this.resize.bind(this);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(container);
    this.resize();

    const ray = new THREE.Raycaster();
    const down = { x: 0, y: 0 };
    this.renderer.domElement.addEventListener('pointerdown', (e) => Object.assign(down, { x: e.clientX, y: e.clientY }));
    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.camera);
      const hit = ray.intersectObjects([...this.cores.values()].map((c) => c.hit))[0];
      this.focus = hit ? hit.object.userData.coreId : null;
      this.onSelect?.(this.focus);
    });

    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w, h);
  }

  setVisible(v) {
    this.visible = v;
    if (v) this.clock.getDelta();
  }

  /** Rebuilds everything that depends on style, quality and palettes. */
  rebuild() {
    for (const core of this.cores.values()) core.dispose();
    this.cores.clear();
    this.links.sync(this.cores, this.world);
    this.budget = budget(this.settings);
    this.renderer.setPixelRatio(this.budget.pixelRatio);
    this.resize();
    this.setupStars();
    this.setupBloom();
  }

  setupStars() {
    this.stars?.geometry.dispose();
    this.stars?.material.dispose();
    this.stars?.removeFromParent();
    const n = Math.round(900 * this.budget.particles);
    const p = [];
    const c = [];
    const s = [];
    const seed = [];
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(60 + Math.random() * 90);
      p.push(v.x, v.y, v.z);
      const k = 0.25 + Math.random() * 0.35;
      c.push(k * 0.7, k * 0.85, k);
      s.push(0.4 + Math.random() * 0.8);
      seed.push(Math.random());
    }
    const u = coreUniforms();
    u.uPixelRatio.value = this.budget.pixelRatio;
    u.uWobble.value = 0;
    this.starUniforms = u;
    this.stars = makePoints(pointsMaterial(u), p, c, s, seed);
    this.scene.add(this.stars);
  }

  setupBloom() {
    if (!this.budget.bloom) {
      this.composer = null;
      return;
    }
    if (!this.composer) {
      const size = new THREE.Vector2(this.container.clientWidth, this.container.clientHeight);
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(size, 0.9, 0.6, 0.1);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    this.composer.setPixelRatio(this.budget.pixelRatio);
    this.resize();
  }

  /** Cores for new agents, none for gone ones. */
  syncCores() {
    const s = this.settings;
    const key = JSON.stringify([s.style, s.quality, s.density, s.fpsCap, s.palettes]);
    if (key !== this.key) {
      this.key = key;
      this.rebuild();
    }
    if (this.syncedVersion === this.world.version && this.cores.size) return;
    this.syncedVersion = this.world.version;
    const style = STYLES[s.style] ?? jarvis;
    for (const [id, agent] of this.world.agents) {
      if (this.cores.has(id)) continue;
      const palette = paletteById(s.palettes[this.world.modelOf(agent)]);
      const core = new Core({ id, root: !agent.parent, palette, style, budget: this.budget });
      const parent = this.cores.get(agent.parent);
      if (parent) core.position.copy(parent.position);
      this.scene.add(core.group);
      this.cores.set(id, core);
    }
    for (const [id, core] of this.cores) {
      if (this.world.agents.has(id)) continue;
      core.dispose();
      this.cores.delete(id);
      this.labels.get(id)?.remove();
      this.labels.delete(id);
    }
    this.links.sync(this.cores, this.world);
    this.layout();
  }

  /** Orchestrators side by side; their subagents on a ring around them; deeper ones around their parent. */
  layout() {
    const roots = this.world.roots();
    const gap = 48;
    roots.forEach((root, i) => {
      const core = this.cores.get(root.id);
      if (!core) return;
      core.target.set((i - (roots.length - 1) / 2) * gap, 0, 0);
      const place = (parentId, center, radius, depth) => {
        const kids = this.world.children(parentId);
        kids.forEach((kid, k) => {
          const c = this.cores.get(kid.id);
          if (!c) return;
          const ring = kids.length > 9 && k % 2 ? radius * 1.35 : radius;
          const a = (k / kids.length) * Math.PI * 2 + depth * 0.7;
          c.target.set(center.x + Math.cos(a) * ring, center.y + Math.sin(a * 2) * 1.2 * (depth + 1), center.z + Math.sin(a) * ring);
          if (depth < 2) place(kid.id, c.target, radius * 0.42, depth + 1);
        });
      };
      place(root.id, core.target, 15 + Math.min(8, this.world.children(root.id).length * 0.6), 0);
    });
  }

  drain() {
    const fx = this.world.effects.splice(0);
    for (const e of fx) {
      const core = this.cores.get(e.a);
      if (e.type === 'spark' && core) {
        const n = Math.max(1, Math.round(this.settings.sparks * (1 + Math.random())));
        for (let i = 0; i < n; i++) core.spark(this.settings.sparks);
      } else if (e.type === 'status' && core) core.status(e.kind, e.level);
      else if (e.type === 'packet') {
        const to = this.cores.get(e.to);
        if (to) this.links.send(e.from ? this.cores.get(e.from) : null, to, e.size);
      }
    }
  }

  loop() {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible || document.hidden) {
      this.world.effects.length = 0;
      return;
    }
    const dt = Math.min(0.1, this.clock.getDelta());
    this.acc += dt;
    const cap = 1 / (this.budget?.fps ?? 30);
    if (this.acc < cap * 0.92) return;
    const step = Math.min(0.1, this.acc);
    this.acc = 0;
    this.time += step;
    this.frame(step);
  }

  frame(dt) {
    const started = performance.now();
    const s = this.settings;
    this.world.step(dt);
    this.syncCores();
    this.layout();
    this.drain();
    // Idle sparks: a working agent keeps "thinking" between tool calls.
    for (const [id, core] of this.cores) {
      const a = this.world.agents.get(id);
      if (a?.state === 'working' && Math.random() < dt * (0.6 + a.activity) * s.sparks) core.spark(0.6);
    }
    const energy = Math.min(1, this.world.res?.cpu ?? 0);
    const ctx = { settings: s, energy, reduced: this.budget.reduced };
    for (const [id, core] of this.cores) {
      core.position.lerp(core.target, Math.min(1, dt * 2));
      core.update(dt, this.time, this.world.agents.get(id) ?? { state: 'ended' }, ctx);
    }
    this.links.update(dt, this.time, this.cores, this.world, s);
    if (this.starUniforms) {
      this.starUniforms.uTime.value = this.time;
      this.starUniforms.uBright.value = 0.7 + energy * 0.6;
    }

    this.controls.autoRotate = s.autoRotate && !this.budget.reduced;
    if (this.focus && this.cores.has(this.focus)) this.controls.target.lerp(this.cores.get(this.focus).position, Math.min(1, dt * 3));
    else this.controls.target.lerp(new THREE.Vector3(), Math.min(1, dt * 1.5));
    this.controls.update(dt);
    if (this.composer && this.bloom) {
      this.bloom.strength = 0.6 * s.glow;
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
    this.drawLabels();
    this.measure(dt, performance.now() - started);
  }

  drawLabels() {
    const show = this.settings.labels && this.budget.labels && this.labelLayer;
    if (!show) {
      for (const l of this.labels.values()) l.style.display = 'none';
      return;
    }
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const v = new THREE.Vector3();
    for (const [id, core] of this.cores) {
      const a = this.world.agents.get(id);
      if (!a) continue;
      let label = this.labels.get(id);
      if (!label) {
        label = document.createElement('div');
        label.className = 'core-label';
        this.labelLayer.appendChild(label);
        this.labels.set(id, label);
      }
      v.copy(core.position).add(new THREE.Vector3(0, -3.6 * core.size, 0)).project(this.camera);
      if (v.z > 1) {
        label.style.display = 'none';
        continue;
      }
      label.style.display = '';
      label.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, 0)`;
      const state = a.state === 'waiting' ? (a.waitKind === 'idle' || a.waitKind === 'prompt' ? 'waiting for you' : `waiting: ${a.waitKind}`) : a.state;
      const text = `${a.name} · ${this.world.modelOf(a)}\n${a.state === 'working' && a.tool ? a.tool : state}`;
      if (label.textContent !== text) label.textContent = text;
      label.dataset.state = a.state;
      label.dataset.result = a.result?.kind ?? '';
      label.classList.toggle('root', !a.parent);
    }
  }

  /** FPS for the panel, and one quality level down when frames stay over budget. */
  measure(dt, cost) {
    this.frames++;
    const now = performance.now();
    if (now - this.fpsAt > 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsAt));
      this.frames = 0;
      this.fpsAt = now;
    }
    const budgetMs = 1000 / this.budget.fps;
    this.slow = cost > budgetMs * 0.8 ? this.slow + dt : Math.max(0, this.slow - dt);
    if (this.slow > SLOW_FRAMES_S) {
      this.slow = 0;
      const at = PRESET_ORDER.indexOf(this.settings.quality);
      if (at > 0) this.onQualityDrop?.(PRESET_ORDER[at - 1]);
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    for (const core of this.cores.values()) core.dispose();
    this.links.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    for (const l of this.labels.values()) l.remove();
  }
}
