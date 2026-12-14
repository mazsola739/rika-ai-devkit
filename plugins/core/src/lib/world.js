// The picture of the agents, built from the event stream (live or simulated). The scene reads it every frame and
// drains `effects` (sparks, result flashes, message packets, sounds); the readout reads `list()` and `log`.
//
// A task is a tool call, its signature the tool plus what it works on. A failure stays until the same task passes
// again (then it is "fixed"); each failed rerun raises its level: red, cherry, crimson, scarlet. rika's own checks
// and tests are the tasks of the repository core (id "repo").
import { family } from './models.js';

export const REPO = 'repo';
const LINGER_MS = 120_000; // an ended subagent stays, grey, this long
const SESSION_GONE_MS = 600_000; // an ended session stays this long
const SESSION_IDLE_MS = 600_000; // a session without events this long counts as ended
const ACTIVITY_DECAY = 0.35; // per second
const LOG_SIZE = 200;
const RATE_BUCKET_MS = 10_000;
const RATE_BUCKETS = 30; // five minutes
const HEAVY = /^(Bash|PowerShell|mcp__)/; // tools whose running time is work on this machine

const waitKind = (n) => {
  const text = String(n ?? '');
  if (/permission|elicitation/i.test(text)) return 'permission';
  if (/idle/i.test(text)) return 'idle';
  return 'input';
};

export class World {
  constructor() {
    this.agents = new Map();
    this.effects = [];
    this.res = { cpu: 0, mem: 0, cores: 1 };
    this.procs = { sampling: false, cores: 1, sessions: {} };
    this.pidOwner = new Map();
    this.agentCpu = 0; // the agents' commands, as a share of the whole machine (0..1)
    this.log = [];
    this.rate = new Map(); // bucket -> tool calls
    this.replaying = false;
    this.version = 0;
    this.reset();
  }

  reset() {
    this.agents.clear();
    this.effects.length = 0;
    this.log.length = 0;
    this.rate.clear();
    this.pidOwner.clear();
    this.version++;
    const repo = this.agent(REPO);
    repo.name = 'repository';
    repo.state = 'idle';
    repo.waitKind = null;
  }

  agent(id, parent) {
    let a = this.agents.get(id);
    if (!a) {
      const now = Date.now();
      a = {
        id,
        parent: parent ?? null,
        name: id === REPO ? 'repository' : parent ? 'subagent' : 'session',
        model: null,
        state: parent ? 'working' : 'waiting',
        waitKind: parent ? null : 'idle',
        endedAt: 0,
        seen: now,
        tool: '',
        running: [], // [{ sig, k, at }]
        activity: 0,
        load: 0,
        cpu: 0,
        mem: 0,
        procs: [],
        failing: new Map(), // sig -> level, while it fails
        failLevel: 0,
        totals: { ok: 0, fail: 0, fixed: 0, msgs: 0, tools: 0 },
        servers: [],
      };
      this.agents.set(id, a);
      this.version++;
      if (id !== REPO) this.fx({ type: 'spawn', a: id, root: !parent });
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

  note(a, text, kind = '') {
    this.log.push({ t: Date.now(), a: a.id, name: a.name, text, kind });
    if (this.log.length > LOG_SIZE) this.log.splice(0, this.log.length - LOG_SIZE);
  }

  find(target) {
    if (!target) return null;
    return this.agents.get(target) ?? [...this.agents.values()].find((a) => a.name === target && a.state !== 'ended') ?? null;
  }

  apply(ev) {
    if (!ev || !ev.a) return;
    const a = this.agent(ev.a, ev.p);
    a.seen = ev.t ?? Date.now();
    const m = family(ev.m);
    if (m) a.model = m;
    switch (ev.e) {
      case 'start':
        if (ev.n) a.name = ev.n;
        a.state = ev.p ? 'working' : 'waiting';
        a.waitKind = ev.p ? null : 'idle';
        if (a.endedAt) this.fx({ type: 'spawn', a: a.id, root: !ev.p });
        a.endedAt = 0;
        this.note(a, `started${m ? ` (${m})` : ''}`, 'start');
        break;
      case 'prompt':
        a.state = 'working';
        a.waitKind = null;
        this.note(a, 'got a prompt', 'prompt');
        this.fx({ type: 'packet', from: null, to: a.id, size: Math.min(1, (ev.len ?? 200) / 2000) });
        break;
      case 'tool':
        if (a.state === 'ended') break;
        if (a.id !== REPO) {
          if (a.state === 'waiting') this.fx({ type: 'resume', a: a.id });
          a.state = 'working';
          a.waitKind = null;
        }
        if (ev.ph === 'pre') {
          a.running.push({ sig: ev.sig ?? ev.k, k: ev.k, at: Date.now() });
          a.tool = ev.k + (ev.l ? ` · ${ev.l}` : '');
          a.activity = Math.min(4, a.activity + 0.6);
          a.totals.tools++;
          const bucket = Math.floor(Date.now() / RATE_BUCKET_MS);
          this.rate.set(bucket, (this.rate.get(bucket) ?? 0) + 1);
          this.note(a, a.tool, 'tool');
          this.fx({ type: 'spark', a: a.id, strength: 1 });
        } else {
          const at = a.running.findIndex((r) => r.sig === (ev.sig ?? ev.k));
          if (at >= 0) a.running.splice(at, 1);
          this.result(a, ev.sig ?? ev.k, ev.ok !== 0, ev.k + (ev.l ? ` · ${ev.l}` : ''));
        }
        break;
      case 'wait':
        a.state = 'waiting';
        a.waitKind = waitKind(ev.n);
        this.note(a, a.waitKind === 'permission' ? 'asks for permission' : 'waits for input', 'wait');
        this.fx({ type: 'wait', a: a.id, kind: a.waitKind });
        break;
      case 'idle':
        a.state = 'waiting';
        a.waitKind = 'idle';
        a.running.length = 0;
        a.tool = '';
        this.note(a, 'finished; waits for you', 'wait');
        this.fx({ type: 'wait', a: a.id, kind: 'idle' });
        break;
      case 'msg': {
        const to = this.find(ev.to) ?? (ev.p ? this.agents.get(ev.p) : null);
        a.totals.msgs++;
        if (to && to !== a) {
          this.note(a, `→ ${to.name}`, 'msg');
          this.fx({ type: 'packet', from: a.id, to: to.id, size: Math.min(1, 0.3 + (ev.len ?? 400) / 3000) });
        }
        break;
      }
      case 'end':
        if (a.state === 'ended') break;
        a.state = 'ended';
        a.endedAt = Date.now();
        a.running.length = 0;
        a.tool = '';
        this.version++;
        this.note(a, 'ended', 'end');
        this.fx({ type: 'end', a: a.id, root: !a.parent });
        break;
    }
  }

  /** A task's result: ok, a failure (the level climbs with each failed rerun), or fixed (failed before, passes now). */
  result(a, sig, ok, label) {
    const before = a.failing.get(sig) ?? 0;
    let kind;
    let level = 0;
    if (ok) {
      kind = before > 0 ? 'fixed' : 'ok';
      level = before;
      a.failing.delete(sig);
    } else {
      kind = 'fail';
      level = Math.min(4, before + 1);
      a.failing.set(sig, level);
      if (a.failing.size > 200) a.failing.delete(a.failing.keys().next().value);
    }
    a.totals[kind]++;
    a.failLevel = Math.max(0, ...a.failing.values());
    if (kind !== 'ok' || a.id === REPO) this.note(a, `${label}: ${kind === 'fail' ? `failed${level > 1 ? ` (${level}×)` : ''}` : kind}`, kind);
    this.fx({ type: 'status', a: a.id, kind, level });
  }

  /** Decay and clean-up, once per frame or tick. */
  step(dt) {
    const now = Date.now();
    for (const [id, a] of this.agents) {
      a.activity *= Math.exp(-ACTIVITY_DECAY * dt);
      if (id === REPO) continue;
      if (!a.parent && a.state !== 'ended' && now - a.seen > SESSION_IDLE_MS) {
        a.state = 'ended';
        a.endedAt = now;
        this.version++;
      }
      const gone = a.parent ? LINGER_MS : SESSION_GONE_MS;
      if (a.state === 'ended' && now - a.endedAt > gone) {
        this.agents.delete(id);
        this.version++;
      }
      if (!this.sampled(a)) a.load = this.durationLoad(a, now);
    }
  }

  /** Without process samples: a heavy tool (a command, an MCP call) weighs more the longer it runs. */
  durationLoad(a, now) {
    let sum = 0;
    for (const r of a.running) if (HEAVY.test(r.k)) sum += Math.min(1, (now - r.at) / 20_000);
    return Math.min(1, sum * 0.6);
  }

  sessionOf(a) {
    let cur = a;
    for (let n = 0; cur?.parent && n < 8; n++) cur = this.agents.get(cur.parent);
    return cur;
  }

  sampled(a) {
    const session = this.sessionOf(a);
    return !!(this.procs.sampling && session && this.procs.sessions[session.id]);
  }

  setRes(res) {
    if (res) this.res = res;
  }

  /**
   * Process samples from the server: { sampling, cores, sessions: { sessionId: [[pid, cpu, rssMB, name]] } }.
   * A process belongs to the agent whose tool was running when it was first seen (the session's own otherwise).
   */
  setProcs(procs) {
    if (!procs) return;
    this.procs = procs;
    const seen = new Set();
    for (const a of this.agents.values()) {
      if (!this.sampled(a)) continue;
      a.cpu = 0;
      a.mem = 0;
      a.procs = [];
    }
    let total = 0;
    for (const [sessionId, list] of Object.entries(procs.sessions ?? {})) {
      const session = this.agents.get(sessionId);
      if (!session) continue;
      for (const [pid, cpu, mem, name] of list) {
        seen.add(pid);
        let owner = this.agents.get(this.pidOwner.get(pid));
        if (!owner) {
          const busy = [session, ...this.children(session.id)].filter((x) => x.state !== 'ended' && x.running.length);
          owner = busy.sort((x, y) => y.running.at(-1).at - x.running.at(-1).at)[0] ?? session;
          this.pidOwner.set(pid, owner.id);
        }
        owner.cpu += cpu;
        owner.mem += mem;
        if (cpu > 0.02) owner.procs.push({ name, cpu });
        total += cpu;
      }
    }
    for (const pid of this.pidOwner.keys()) if (!seen.has(pid)) this.pidOwner.delete(pid);
    for (const a of this.agents.values()) {
      if (!this.sampled(a)) continue;
      a.load = Math.min(1, a.cpu / 1.5);
      a.procs.sort((x, y) => y.cpu - x.cpu);
    }
    this.agentCpu = procs.sampling ? Math.min(1, total / Math.max(1, procs.cores)) : 0;
  }

  /** rika's own state: { servers: [{ name, up }], running } (a check or the tests running now). */
  setRika(rika) {
    if (!rika) return;
    const repo = this.agent(REPO);
    repo.servers = rika.servers ?? [];
    repo.state = rika.running ? 'working' : 'idle';
  }

  /** The sessions (orchestrators), not the repository core. */
  sessions() {
    return [...this.agents.values()].filter((a) => a.id !== REPO && (!a.parent || !this.agents.has(a.parent)));
  }

  liveSessions() {
    return this.sessions().filter((a) => a.state !== 'ended');
  }

  children(id) {
    return [...this.agents.values()].filter((a) => a.parent === id);
  }

  /** Tool calls per 10 s over the last five minutes, oldest first. */
  rates() {
    const now = Math.floor(Date.now() / RATE_BUCKET_MS);
    for (const key of this.rate.keys()) if (key < now - RATE_BUCKETS) this.rate.delete(key);
    return Array.from({ length: RATE_BUCKETS }, (_, i) => this.rate.get(now - RATE_BUCKETS + 1 + i) ?? 0);
  }

  /** One line about what an agent does now. */
  describe(a) {
    if (a.id === REPO) {
      const up = a.servers.filter((s) => s.up).length;
      const parts = [a.state === 'working' ? 'checks running' : 'resting'];
      if (a.servers.length) parts.push(`${up}/${a.servers.length} servers up`);
      if (a.failLevel) parts.push(`${a.failing.size} failing`);
      return parts.join(' · ');
    }
    if (a.state === 'ended') return 'ended';
    if (a.state === 'waiting') return a.waitKind === 'permission' ? 'asks for permission' : a.waitKind === 'idle' ? 'waiting for you' : 'waiting for input';
    return a.tool || 'thinking';
  }

  list() {
    return [...this.agents.values()].map((a) => ({
      id: a.id,
      parent: a.parent,
      name: a.name,
      model: a.id === REPO ? null : this.modelOf(a),
      state: a.state,
      waitKind: a.waitKind,
      tool: a.tool,
      what: this.describe(a),
      failLevel: a.failLevel,
      failing: a.failing.size,
      load: a.load,
      cpu: a.cpu,
      mem: a.mem,
      procs: a.procs.slice(0, 3),
      sampled: this.sampled(a),
      totals: { ...a.totals },
      seen: a.seen,
    }));
  }
}
