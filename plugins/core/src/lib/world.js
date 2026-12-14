// The picture of the agents, built from the event stream (live or simulated). The scene reads it every frame and
// drains `effects` (sparks, status flashes, message packets); the panel reads `list()`.
import { family } from './models.js';

const LINGER_MS = 120_000; // an ended subagent stays, grey, this long
const SESSION_IDLE_MS = 600_000; // a session without events this long counts as ended
const ACTIVITY_DECAY = 0.35; // per second

export class World {
  constructor() {
    this.agents = new Map();
    this.effects = [];
    this.res = { cpu: 0, mem: 0 };
    this.replaying = false;
    this.version = 0;
  }

  reset() {
    this.agents.clear();
    this.effects.length = 0;
    this.version++;
  }

  agent(id, parent) {
    let a = this.agents.get(id);
    if (!a) {
      a = {
        id,
        parent: parent ?? null,
        name: parent ? 'subagent' : 'orchestrator',
        model: null,
        state: parent ? 'working' : 'waiting',
        waitKind: parent ? null : 'prompt',
        since: Date.now(),
        endedAt: 0,
        seen: Date.now(),
        tool: '',
        running: 0,
        activity: 0,
        sigs: new Map(),
        result: null, // { kind: ok|fail|fixed, level, at }
        totals: { ok: 0, fail: 0, fixed: 0, msgs: 0 },
        born: Date.now(),
      };
      this.agents.set(id, a);
      this.version++;
      this.fx({ type: 'spawn', a: id });
    } else if (parent && !a.parent) a.parent = parent;
    return a;
  }

  /** The model family an agent shows: its own, else its parent's, else Opus. */
  modelOf(a) {
    for (let cur = a, n = 0; cur && n < 8; cur = this.agents.get(cur.parent), n++) if (cur.model) return cur.model;
    return 'opus';
  }

  fx(effect) {
    if (!this.replaying) this.effects.push(effect);
  }

  find(target) {
    if (!target) return null;
    return this.agents.get(target) ?? [...this.agents.values()].find((a) => a.name === target && a.state !== 'ended') ?? null;
  }

  apply(ev) {
    if (!ev || !ev.a) return;
    const a = this.agent(ev.a, ev.p);
    a.seen = Date.now();
    const m = family(ev.m);
    if (m) a.model = m;
    switch (ev.e) {
      case 'start':
        if (ev.n) a.name = ev.n;
        a.state = ev.p ? 'working' : 'waiting';
        a.waitKind = ev.p ? null : 'prompt';
        a.endedAt = 0;
        break;
      case 'prompt':
        a.state = 'working';
        a.waitKind = null;
        this.fx({ type: 'packet', from: null, to: a.id, size: Math.min(1, (ev.len ?? 200) / 2000) });
        break;
      case 'tool':
        if (a.state === 'ended') break;
        a.state = 'working';
        a.waitKind = null;
        if (ev.ph === 'pre') {
          a.running++;
          a.tool = ev.k + (ev.l ? ` · ${ev.l}` : '');
          a.activity = Math.min(4, a.activity + 0.6);
          this.fx({ type: 'spark', a: a.id, strength: 1 });
        } else {
          a.running = Math.max(0, a.running - 1);
          this.result(a, ev.sig ?? ev.k, ev.ok !== 0);
        }
        break;
      case 'wait':
        a.state = 'waiting';
        a.waitKind = ev.n || 'input';
        break;
      case 'idle':
        a.state = 'waiting';
        a.waitKind = 'idle';
        a.running = 0;
        a.tool = '';
        break;
      case 'msg': {
        const to = this.find(ev.to) ?? (ev.p ? this.agents.get(ev.p) : null);
        a.totals.msgs++;
        if (to && to !== a) this.fx({ type: 'packet', from: a.id, to: to.id, size: Math.min(1, 0.3 + (ev.len ?? 400) / 3000) });
        break;
      }
      case 'end':
        a.state = 'ended';
        a.endedAt = Date.now();
        a.running = 0;
        a.tool = '';
        this.version++;
        break;
    }
  }

  /** A tool result: ok, a failure (the level climbs with each failed rerun), or fixed (failed before, passes now). */
  result(a, sig, ok) {
    const entry = a.sigs.get(sig) ?? { fails: 0 };
    let kind;
    let level = 0;
    if (ok) {
      kind = entry.fails > 0 ? 'fixed' : 'ok';
      level = entry.fails;
      entry.fails = 0;
      a.totals[kind]++;
    } else {
      entry.fails++;
      kind = 'fail';
      level = Math.min(4, entry.fails);
      a.totals.fail++;
    }
    a.sigs.set(sig, entry);
    if (a.sigs.size > 200) a.sigs.delete(a.sigs.keys().next().value);
    a.result = { kind, level, at: Date.now() };
    this.fx({ type: 'status', a: a.id, kind, level });
  }

  /** Decay and clean-up, once per frame or tick. */
  step(dt) {
    const now = Date.now();
    for (const [id, a] of this.agents) {
      a.activity *= Math.exp(-ACTIVITY_DECAY * dt);
      if (!a.parent && a.state !== 'ended' && now - a.seen > SESSION_IDLE_MS) {
        a.state = 'ended';
        a.endedAt = now;
        this.version++;
      }
      if (a.state === 'ended' && a.parent && now - a.endedAt > LINGER_MS) {
        this.agents.delete(id);
        this.version++;
      }
    }
  }

  setRes(res) {
    if (res) this.res = res;
  }

  /** The orchestrators (no parent) with their children, for layout. */
  roots() {
    return [...this.agents.values()].filter((a) => !a.parent || !this.agents.has(a.parent));
  }

  children(id) {
    return [...this.agents.values()].filter((a) => a.parent === id);
  }

  list() {
    return [...this.agents.values()].map((a) => ({
      id: a.id,
      parent: a.parent,
      name: a.name,
      model: this.modelOf(a),
      state: a.state,
      waitKind: a.waitKind,
      tool: a.tool,
      result: a.result,
      totals: { ...a.totals },
    }));
  }
}
