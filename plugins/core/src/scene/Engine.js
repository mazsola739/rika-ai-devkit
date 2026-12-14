// The renderer and its loop (WebGPU, or WebGL 2 where WebGPU is missing). It draws only while visible, at the
// preset's frame cap, and drops one quality level when frames stay too slow. Cores are made and removed as agents
// come and go; changing the style, quality, a palette, the theme or the view rebuilds them.
//
// Views: Session shows one session (the orchestrator in the middle, its subagents on rings around it).
// Multisession puts the repository core in the middle, the sessions on a ring around it, each with its subagents.
// Auto picks multisession while two or more sessions are live.
import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { REPO } from '../lib/world.js';
import { paletteById } from '../lib/palettes.js';
import { budget, PRESET_ORDER } from '../lib/quality.js';
import { Core } from './Core.js';
import { Links } from './Links.js';
import { coreUniforms, disposeTree, particles } from './nodes.js';
import arc from './styles/arc.js';
import galaxy from './styles/galaxy.js';
import neural from './styles/neural.js';

export const STYLES = { arc, neural, galaxy };
const SLOW_FRAMES_S = 3;
/** The motion slider's default; the styles are tuned to look right at it. */
const MOTION_UNIT = 0.005;
const BACKGROUND = { dark: 0x05080f, light: 0xeef2f7 };

export class Engine {
  constructor(container, { world, settings, labelLayer, onQualityDrop, onSelect, onEffect, onFail }) {
    Object.assign(this, { container, world, settings, labelLayer, onQualityDrop, onSelect, onEffect });
    this.visible = true;
    this.light = false;
    this.cores = new Map();
    this.labels = new Map();
    this.key = '';
    this.fps = 0;
    this.time = 0;
    this.acc = 0;
    this.slow = 0;
    this.frames = 0;
    this.fpsAt = 0;
    this.last = performance.now();
    this.view = 'session';
    this.shownSession = null;
    this.ready = false;

    this.renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'low-power' });
    this.renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 600);
    this.camera.position.set(0, 12, 44);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.minDistance = 6;
    this.controls.maxDistance = 260;
    this.focus = null;

    this.resize = this.resize.bind(this);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(container);

    const ray = new THREE.Raycaster();
    const down = { x: 0, y: 0 };
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => Object.assign(down, { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.camera);
      const hit = ray.intersectObjects([...this.cores.values()].map((c) => c.hit))[0];
      this.focus = hit ? hit.object.userData.coreId : null;
      this.onSelect?.(this.focus);
    });

    this.loop = this.loop.bind(this);
    this.renderer
      .init()
      .then(() => {
        this.ready = true;
        this.resize();
        this.raf = requestAnimationFrame(this.loop);
      })
      .catch((error) => onFail?.(error));
  }

  get backend() {
    return this.renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    // The panel covers the right edge: the scene centres in what is left.
    if (this.inset) this.camera.setViewOffset(w, h, this.inset / 2, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  /** Pixels on the right that the panel covers. */
  setInset(px) {
    if (this.inset === px) return;
    this.inset = px;
    this.resize();
  }

  setVisible(v) {
    this.visible = v;
    this.last = performance.now();
  }

  setTheme(light) {
    this.light = light;
  }

  /** Which view is showing now: the setting, or for Auto, multisession while two or more sessions are live. */
  resolveView() {
    const s = this.settings;
    if (s.view === 'session' || s.view === 'multi') return s.view;
    return this.world.liveSessions().length >= 2 ? 'multi' : 'session';
  }

  /** The session the Session view shows: the chosen one (manual), else the one heard from last. */
  pickSession() {
    const sessions = this.world.sessions();
    const chosen = this.settings.view === 'session' && sessions.find((a) => a.id === this.settings.session);
    if (chosen) return chosen.id;
    const live = sessions.filter((a) => a.state !== 'ended');
    const pool = live.length ? live : sessions;
    return pool.sort((a, b) => b.seen - a.seen)[0]?.id ?? null;
  }

  /** The agents to draw, each with its role, size and parent edge. */
  scope() {
    const view = this.resolveView();
    const shown = new Map(); // id -> { role, size }
    const edges = [];
    const add = (id, depth, multi) => {
      for (const kid of this.world.children(id)) {
        shown.set(kid.id, { role: 'sub', size: multi ? 0.75 : 1 });
        edges.push([id, kid.id]);
        if (depth < 2) add(kid.id, depth + 1, multi);
      }
    };
    if (view === 'multi') {
      shown.set(REPO, { role: 'repo', size: 2.6 });
      for (const session of this.world.sessions()) {
        shown.set(session.id, { role: 'root', size: 1.6 });
        edges.push([REPO, session.id]);
        add(session.id, 0, true);
      }
    } else {
      const id = this.pickSession();
      if (id) {
        shown.set(id, { role: 'root', size: 2.2 });
        add(id, 0, false);
      }
    }
    return { view, shown, edges, root: view === 'session' ? this.pickSession() : REPO };
  }

  /** Rebuilds everything that depends on style, quality, palettes, theme and view. */
  rebuild() {
    for (const core of this.cores.values()) core.dispose();
    this.cores.clear();
    this.links?.dispose();
    this.budget = budget(this.settings);
    this.renderer.setPixelRatio(this.budget.pixelRatio);
    this.renderer.setClearColor(this.light ? BACKGROUND.light : BACKGROUND.dark, 1);
    this.links = new Links(this.scene, { budget: this.budget, light: this.light, density: this.settings.style === 'galaxy' ? 1.8 : 1 });
    this.resize();
    this.setupStars();
    this.setupBloom();
  }

  setupStars() {
    if (this.stars) disposeTree(this.stars);
    this.stars = null;
    if (this.light) return;
    const n = Math.round(900 * this.budget.particles);
    const data = { positions: [], colors: [], sizes: [], seeds: [] };
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(120 + Math.random() * 160);
      data.positions.push(v.x, v.y, v.z);
      const k = 0.18 + Math.random() * 0.25;
      data.colors.push(k * 0.7, k * 0.85, k);
      data.sizes.push(0.3 + Math.random() * 0.6);
      data.seeds.push(Math.random());
    }
    this.starUniforms = coreUniforms();
    this.stars = particles(this.starUniforms, data, { move: (rest) => rest, twinkle: 0.4 });
    this.scene.add(this.stars);
  }

  /** Real bloom only on High and Ultra, never on the light page; a high threshold keeps the background dark. */
  setupBloom() {
    this.pipeline = null;
    if (!this.budget.bloom || this.light) return;
    this.pipeline = new THREE.RenderPipeline(this.renderer);
    const scenePass = pass(this.scene, this.camera);
    const color = scenePass.getTextureNode('output');
    this.bloomNode = bloom(color, 0.45, 0.35, 0.62);
    this.pipeline.outputNode = color.add(this.bloomNode);
  }

  /** Cores for the agents in view, none for the others. */
  syncCores() {
    const s = this.settings;
    const scope = this.scope();
    const key = JSON.stringify([s.style, s.quality, s.density, s.fpsCap, s.palettes, this.light, scope.view]);
    if (key !== this.key) {
      const viewChanged = !this.key || JSON.parse(this.key).at(-1) !== scope.view;
      this.key = key;
      this.rebuild();
      if (viewChanged) this.frameView = true;
    }
    this.scopeNow = scope;
    const style = STYLES[s.style] ?? arc;
    for (const [id, { role, size }] of scope.shown) {
      const existing = this.cores.get(id);
      if (existing && existing.role === role && existing.size === size) continue;
      existing?.dispose();
      const agent = this.world.agents.get(id);
      const palette = paletteById(s.palettes[role === 'repo' ? 'repo' : this.world.modelOf(agent)]);
      const core = new Core({ id, role, size, palette, style, budget: this.budget, light: this.light });
      const parent = this.cores.get(agent?.parent);
      if (parent) core.position.copy(parent.position);
      this.scene.add(core.group);
      this.cores.set(id, core);
    }
    for (const [id, core] of this.cores) {
      if (scope.shown.has(id)) continue;
      core.dispose();
      this.cores.delete(id);
      this.labels.get(id)?.remove();
      this.labels.delete(id);
    }
    if (this.shownSession !== scope.root) {
      this.shownSession = scope.root;
      this.frameView = true;
    }
    this.links.sync(scope.edges, this.cores);
    this.layout(scope);
  }

  /** Places ids on rings around a centre: as many as fit at `spacing`, then the next ring out. */
  rings(ids, center, first, step, spacing, tilt) {
    let ring = 0;
    let at = 0;
    while (at < ids.length) {
      const radius = first + ring * step;
      const fits = Math.max(3, Math.floor((Math.PI * 2 * radius) / spacing));
      const here = ids.slice(at, at + fits);
      here.forEach((id, k) => {
        const core = this.cores.get(id);
        if (!core) return;
        const a = (k / here.length) * Math.PI * 2 + ring * 0.5 + tilt;
        core.target.set(center.x + Math.cos(a) * radius, center.y + Math.sin(a * 2) * 1.2, center.z + Math.sin(a) * radius);
      });
      at += here.length;
      ring++;
    }
    return first + Math.max(0, ring - 1) * step;
  }

  layout(scope) {
    const shownKids = (id) => this.world.children(id).filter((a) => scope.shown.has(a.id)).map((a) => a.id);
    let extent = 10;
    if (scope.view === 'multi') {
      this.cores.get(REPO)?.target.set(0, 0, 0);
      const sessions = [...scope.shown].filter(([, v]) => v.role === 'root').map(([id]) => id);
      const outer = this.rings(sessions, new THREE.Vector3(), 38, 32, 34, 0);
      extent = outer + 14;
      for (const id of sessions) {
        const core = this.cores.get(id);
        if (core) extent = Math.max(extent, outer + this.rings(shownKids(id), core.target, 10, 6, 7.5, 0.3));
      }
    } else if (scope.root) {
      const core = this.cores.get(scope.root);
      core?.target.set(0, 0, 0);
      extent = this.rings(shownKids(scope.root), new THREE.Vector3(), 19, 10, 10, 0) + 6;
      for (const kid of shownKids(scope.root)) {
        const c = this.cores.get(kid);
        if (c) this.rings(shownKids(kid), c.target, 5, 4, 4, 0.7);
      }
    }
    this.extent = extent;
  }

  drain() {
    const fx = this.world.effects.splice(0);
    const scope = this.scopeNow;
    for (const e of fx) {
      this.onEffect?.(e);
      // The repository's results show on the session in view when the repository core is not drawn.
      const id = e.a === REPO && scope?.view === 'session' ? scope.root : e.a;
      const core = this.cores.get(id);
      if (e.type === 'spark' && core) {
        const n = Math.max(1, Math.round(this.settings.sparks * (1 + Math.random())));
        for (let i = 0; i < n; i++) core.spark(this.settings.sparks);
      } else if (e.type === 'status' && core && e.kind !== 'fail') core.flash(e.kind);
      else if (e.type === 'packet') {
        const to = this.cores.get(e.to);
        if (to) this.links.send(e.from ? this.cores.get(e.from) : null, to, e.size);
      }
    }
  }

  loop() {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!this.visible || document.hidden) {
      this.world.effects.length = 0;
      return;
    }
    this.acc += dt;
    const cap = 1 / (this.budget?.fps ?? 30);
    if (this.acc < cap * 0.92) return;
    const step = Math.min(0.1, this.acc);
    this.acc = 0;
    this.time += step;
    this.draw(step);
  }

  draw(dt) {
    const started = performance.now();
    const s = this.settings;
    this.world.step(dt);
    this.syncCores();
    this.drain();
    const scope = this.scopeNow;
    // A working agent keeps "thinking" between tool calls.
    for (const [id, core] of this.cores) {
      const a = this.world.agents.get(id);
      if (a?.state === 'working' && Math.random() < dt * (0.5 + a.activity + (a.load ?? 0)) * s.sparks) core.spark(0.6);
    }
    const energy = Math.min(1, this.world.res?.cpu ?? 0);
    const motion = s.motion / MOTION_UNIT;
    const ctx = { settings: s, energy, reduced: this.budget.reduced, motion };
    for (const [id, core] of this.cores) {
      core.position.lerp(core.target, Math.min(1, dt * 2));
      let agent = this.world.agents.get(id) ?? { state: 'ended' };
      // In the Session view the repository's failing checks show on the session.
      const repo = this.world.agents.get(REPO);
      if (scope.view === 'session' && id === scope.root && (repo?.failLevel ?? 0) > (agent.failLevel ?? 0)) agent = { ...agent, failLevel: repo.failLevel };
      core.update(dt, this.time, agent, ctx);
    }
    this.links.update(dt, motion, this.cores, (id) => this.world.agents.get(id), s);
    if (this.starUniforms) this.starUniforms.time.value += dt * 0.3;

    this.controls.autoRotate = s.autoRotate && !this.budget.reduced;
    const goal = this.focus && this.cores.has(this.focus) ? this.cores.get(this.focus).position : new THREE.Vector3();
    this.controls.target.lerp(goal, Math.min(1, dt * 2.5));
    if (this.frameView && !this.focus) this.frameCamera(dt);
    this.controls.update(dt);
    if (this.pipeline) {
      this.bloomNode.strength.value = 0.45 * s.glow;
      this.pipeline.render();
    } else this.renderer.render(this.scene, this.camera);
    this.drawLabels();
    this.measure(dt, performance.now() - started);
  }

  /** After the view changes, the camera eases back until everything fits. */
  frameCamera(dt) {
    const want = Math.max(30, (this.extent ?? 20) * 2.1);
    const offset = this.camera.position.clone().sub(this.controls.target);
    const dist = offset.length();
    const next = dist + (want - dist) * Math.min(1, dt * 2);
    this.camera.position.copy(this.controls.target).add(offset.setLength(next));
    if (Math.abs(next - want) < 0.5) this.frameView = false;
  }

  drawLabels() {
    const show = this.settings.display === 'labels' && this.budget.labels && this.labelLayer;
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
      v.copy(core.position).add(new THREE.Vector3(0, -3.8 * core.size, 0)).project(this.camera);
      if (v.z > 1) {
        label.style.display = 'none';
        continue;
      }
      label.style.display = '';
      label.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, 0)`;
      const text = `${a.name}${id === REPO ? '' : ` · ${this.world.modelOf(a)}`}\n${this.world.describe(a)}`;
      if (label.textContent !== text) label.textContent = text;
      label.dataset.state = a.state;
      label.dataset.wait = a.waitKind ?? '';
      label.dataset.fail = a.failLevel ? 'yes' : '';
      label.classList.toggle('root', core.role !== 'sub');
    }
  }

  /** FPS for the readout, and one quality level down when frames stay over budget. */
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
    this.links?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    for (const l of this.labels.values()) l.remove();
  }
}
