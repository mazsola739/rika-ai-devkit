// A stand-in for real agents: emits the same events the hooks record, and the same process samples and rika data
// the server sends, so the scene can be tried (and the demo site shown) without running anything. The panel's
// buttons trigger each effect on demand.
const TOOLS = [
  ['Read', 'ui.mjs'], ['Grep', 'createUi'], ['Edit', 'world.js'], ['Bash', 'bun test'], ['Bash', 'cargo build'],
  ['Glob', '**/*.js'], ['Write', 'Engine.js'], ['Bash', 'git status'], ['WebFetch', 'docs'], ['Edit', 'Core.js'],
  ['mcp__playwright__browser_navigate', 'localhost'], ['Bash', 'dotnet build'],
];
/** What a heavy tool starts, and how many cores it keeps busy. */
const COSTS = { 'cargo build': ['cargo', 1.6], 'bun test': ['bun', 0.6], 'dotnet build': ['dotnet', 1.2], localhost: ['chrome', 0.7] };
const TYPES = ['Explore', 'general-purpose', 'Plan', 'scout', 'validator', 'web-fetch'];
const CHECKS = ['lint', 'format', 'types'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);

export class Simulator {
  constructor(emit) {
    this.emit = emit;
    this.clock = 0;
    this.n = 0;
    this.seq = 0;
    this.sessions = [];
    this.procs = new Map(); // pid -> { session, name, cpu, until }
    this.pid = 4000;
    this.repoRunning = false;
    this.nextCheck = 8;
  }

  ev(e) {
    this.emit({ events: [{ s: ++this.seq, t: Date.now(), ...e }] });
  }

  startSession(model = 'opus') {
    const s = { id: `s-sim${++this.n}`, model, next: 0.6, phase: 'prompt', sub: 0, waitUntil: 0, actors: [], retry: null };
    this.sessions.push(s);
    this.ev({ e: 'start', a: s.id, m: `claude-${model}`, n: 'orchestrator' });
    return s;
  }

  endSession(s) {
    for (const actor of s.actors) this.ev({ e: 'end', a: actor.id, p: s.id });
    s.actors = [];
    this.ev({ e: 'end', a: s.id });
    this.sessions.splice(this.sessions.indexOf(s), 1);
  }

  spawn(s, model) {
    const id = `a-sim${++this.n}`;
    const m = model ?? pick(['sonnet', 'sonnet', 'haiku', 'haiku', 'opus', 'fable']);
    this.ev({ e: 'tool', a: s.id, k: 'Agent', l: 'subagent', sig: `agent${this.n}`, ph: 'pre' });
    this.ev({ e: 'start', a: id, p: s.id, n: pick(TYPES), m });
    this.ev({ e: 'msg', a: s.id, to: id, len: 800 });
    s.actors.push({ id, session: s, life: between(14, 40), next: between(0.3, 1.2), retry: null, failBias: Math.random() < 0.3 ? 0.45 : 0.12 });
  }

  /** One tool call: pre now, post after a while; a failure gets retried with the same signature. */
  tool(actor, forceFail, session = actor.session ?? actor) {
    const [k, l] = actor.retry ?? pick(TOOLS);
    const sig = `${k}:${l}`;
    const a = actor.id;
    const p = actor.session ? session.id : undefined;
    this.ev({ e: 'tool', a, p, k, l, sig, ph: 'pre' });
    const cost = COSTS[l];
    const ms = cost ? between(2500, 7000) : between(250, 1400);
    if (cost) this.procs.set(++this.pid, { session: session.id, name: cost[0], cpu: cost[1], until: this.clock + ms / 1000 });
    const fail = forceFail ?? Math.random() < (actor.retry ? (actor.failBias ?? 0.12) * 1.4 : (actor.failBias ?? 0.12));
    setTimeout(() => {
      this.ev({ e: 'tool', a, p, k, l, sig, ph: 'post', ok: fail ? 0 : 1 });
      actor.retry = fail && Math.random() < 0.85 ? [k, l] : null;
    }, ms);
  }

  sessionTick(s, now, dt) {
    if (s.waitUntil > now) return;
    if (s.phase === 'prompt') {
      if (s.waitUntil) {
        this.ev({ e: 'prompt', a: s.id, len: 600 });
        s.phase = 'work';
        s.sub = Math.floor(between(2, 6));
        s.next = now + 1;
      } else s.waitUntil = now + 2.5;
      return;
    }
    if (s.next <= now) {
      s.next = now + between(1.2, 3.2);
      if (s.sub > 0 && Math.random() < 0.45) {
        s.sub--;
        this.spawn(s);
      } else if (Math.random() < 0.06) {
        this.ev({ e: 'wait', a: s.id, n: 'permission_prompt' });
        s.waitUntil = now + between(3, 6);
        s.next = s.waitUntil + 0.5;
      } else this.tool(s);
    }
    for (const actor of [...s.actors]) {
      actor.life -= dt;
      actor.next -= dt;
      if (actor.life <= 0) {
        this.ev({ e: 'msg', a: actor.id, to: s.id, len: 1500 });
        this.ev({ e: 'end', a: actor.id, p: s.id });
        s.actors.splice(s.actors.indexOf(actor), 1);
        continue;
      }
      if (actor.next <= 0) {
        actor.next = between(0.6, 2.4);
        if (Math.random() < 0.08 && s.actors.length > 1) {
          const other = pick(s.actors.filter((x) => x !== actor));
          this.ev({ e: 'msg', a: actor.id, to: other.id, len: 500 });
        } else this.tool(actor);
      }
    }
    if (s.sub === 0 && !s.actors.length && Math.random() < dt * 0.25) {
      this.ev({ e: 'idle', a: s.id });
      s.phase = 'prompt';
      s.waitUntil = now + between(4, 7);
    }
  }

  tick(dt) {
    if (!this.sessions.length) this.startSession();
    const now = (this.clock += dt);
    for (const s of [...this.sessions]) this.sessionTick(s, now, dt);
    // rika's checks now and then, on the repository core.
    if (now > this.nextCheck) {
      this.nextCheck = now + between(12, 25);
      this.repoRunning = true;
      const name = pick(CHECKS);
      setTimeout(() => {
        this.repoRunning = false;
        this.ev({ e: 'tool', a: 'repo', k: 'check', l: name, sig: `check:${name}`, ph: 'post', ok: Math.random() < 0.8 ? 1 : 0 });
      }, 1500);
    }
    for (const [pid, p] of this.procs) if (p.until < now) this.procs.delete(pid);
    const sessions = {};
    for (const s of this.sessions) sessions[s.id] = [];
    for (const [pid, p] of this.procs) sessions[p.session]?.push([pid, Math.max(0, p.cpu * between(0.85, 1.1)), 300, p.name]);
    this.emit({
      procs: { sampling: true, cores: 12, sessions },
      res: { cpu: Math.min(1, 0.08 + [...this.procs.values()].reduce((sum, p) => sum + p.cpu, 0) / 12), mem: 0.42, cores: 12 },
      rika: { servers: [{ name: 'web', up: true }, { name: 'api', up: true }], running: this.repoRunning },
    });
  }

  /** The panel's buttons, to see each effect on demand. */
  burst(kind) {
    const s = this.sessions.at(-1);
    if (kind === 'session') return this.startSession(pick(['opus', 'sonnet', 'fable']));
    if (kind === 'endsession') return this.sessions.length > 1 && this.endSession(this.sessions[0]);
    if (!s) return;
    const target = s.actors.length ? pick(s.actors) : s;
    if (kind === 'spawn') this.spawn(s);
    if (kind === 'fail') this.tool(target, true, s);
    if (kind === 'fix') {
      target.retry = TOOLS[3];
      this.tool(target, true, s);
      setTimeout(() => {
        target.retry = TOOLS[3];
        this.tool(target, false, s);
      }, 1800);
    }
    if (kind === 'streak') {
      const first = TOOLS[7];
      [0, 1300, 2600, 3900].forEach((ms) => setTimeout(() => ((target.retry = first), this.tool(target, true, s)), ms));
    }
    if (kind === 'message' && s.actors.length) {
      const from = pick(s.actors);
      const to = s.actors.length > 1 ? pick(s.actors.filter((x) => x !== from)) : s;
      this.ev({ e: 'msg', a: from.id, to: to.id, len: 1200 });
    }
    if (kind === 'wait') {
      this.ev({ e: 'wait', a: target.id, p: target === s ? undefined : s.id, n: 'permission_prompt' });
      if (target === s) s.waitUntil = this.clock + 6;
      else target.next = 6;
    }
    if (kind === 'cpu') {
      // A heavy build: about 11 of 12 cores for ten seconds (the 80 % and 90 % alerts).
      this.ev({ e: 'tool', a: target.id, p: target === s ? undefined : s.id, k: 'Bash', l: 'cargo build --release', sig: 'cargo-release', ph: 'pre' });
      this.procs.set(++this.pid, { session: s.id, name: 'cargo', cpu: 11, until: this.clock + 10 });
      setTimeout(() => this.ev({ e: 'tool', a: target.id, p: target === s ? undefined : s.id, k: 'Bash', l: 'cargo build --release', sig: 'cargo-release', ph: 'post', ok: 1 }), 10_000);
    }
  }
}
