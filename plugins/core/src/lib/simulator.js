// A stand-in for real agents: emits the same events the rika-core hooks record, so the scene can be tried (and
// the demo site shown) without running anything. Also takes "bursts" from the panel to test each look on demand.
const TOOLS = [
  ['Read', 'ui.mjs'], ['Grep', 'createUi'], ['Edit', 'world.js'], ['Bash', 'bun test'], ['Bash', 'bun run build'],
  ['Glob', '**/*.svelte'], ['Write', 'Engine.js'], ['Bash', 'git status'], ['WebFetch', 'docs'], ['Edit', 'App.svelte'],
];
const TYPES = ['Explore', 'general-purpose', 'Plan', 'scout', 'validator', 'web-fetch'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);

export class Simulator {
  constructor(emit) {
    this.emit = emit;
    this.clock = 0;
    this.n = 0;
    this.seq = 0;
    this.actors = [];
    this.session = null;
  }

  ev(e) {
    this.emit([{ s: ++this.seq, t: Date.now(), ...e }]);
  }

  start() {
    this.session = { id: `s-sim${++this.n}`, model: 'opus', next: 0.6, phase: 'prompt', sub: 0, waitUntil: 0, retry: null };
    this.ev({ e: 'start', a: this.session.id, m: 'claude-opus-5-5', n: 'orchestrator' });
  }

  spawn(model) {
    const s = this.session;
    if (!s) return;
    const id = `a-sim${++this.n}`;
    const m = model ?? pick(['sonnet', 'sonnet', 'haiku', 'haiku', 'opus', 'fable']);
    this.ev({ e: 'tool', a: s.id, k: 'Agent', l: 'subagent', sig: `agent${this.n}`, ph: 'pre' });
    this.ev({ e: 'start', a: id, p: s.id, n: pick(TYPES), m });
    this.ev({ e: 'msg', a: s.id, to: id, len: 800 });
    this.actors.push({ id, life: between(14, 40), next: between(0.3, 1.2), retry: null, failBias: Math.random() < 0.3 ? 0.45 : 0.12 });
  }

  /** One tool call of an actor: pre now, post after a while; a failure gets retried with the same signature. */
  tool(actor, forceFail) {
    const [k, l] = actor.retry ?? pick(TOOLS);
    const sig = `${k}:${l}`;
    this.ev({ e: 'tool', a: actor.id, k, l, sig, ph: 'pre' });
    const fail = forceFail ?? Math.random() < (actor.retry ? actor.failBias * 1.4 : actor.failBias);
    setTimeout(() => {
      this.ev({ e: 'tool', a: actor.id, k, l, sig, ph: 'post', ok: fail ? 0 : 1 });
      actor.retry = fail && Math.random() < 0.85 ? [k, l] : null;
    }, between(250, 1400));
  }

  tick(dt) {
    if (!this.session) this.start();
    const s = this.session;
    const now = (this.clock += dt);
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
        this.spawn();
      } else if (Math.random() < 0.06) {
        this.ev({ e: 'wait', a: s.id, n: 'permission_prompt' });
        s.waitUntil = now + between(3, 6);
        s.next = s.waitUntil + 0.5;
      } else this.tool(s);
    }
    for (const actor of [...this.actors]) {
      actor.life -= dt;
      actor.next -= dt;
      if (actor.life <= 0) {
        this.ev({ e: 'msg', a: actor.id, to: s.id, len: 1500 });
        this.ev({ e: 'end', a: actor.id, p: s.id });
        this.actors.splice(this.actors.indexOf(actor), 1);
        continue;
      }
      if (actor.next <= 0) {
        actor.next = between(0.6, 2.4);
        if (Math.random() < 0.08 && this.actors.length > 1) {
          const other = pick(this.actors.filter((x) => x !== actor));
          this.ev({ e: 'msg', a: actor.id, to: other.id, len: 500 });
        } else this.tool(actor);
      }
    }
    if (s.sub === 0 && !this.actors.length && Math.random() < dt * 0.25) {
      this.ev({ e: 'idle', a: s.id });
      s.phase = 'prompt';
      s.waitUntil = now + between(4, 7);
    }
  }

  /** Panel bursts, to see each effect on demand. */
  burst(kind) {
    const s = this.session;
    if (!s) return;
    const target = this.actors.length ? pick(this.actors) : s;
    if (kind === 'spawn') this.spawn();
    if (kind === 'fail') this.tool(target, true);
    if (kind === 'fix') {
      this.tool(target, true);
      setTimeout(() => {
        target.retry = target.retry ?? [TOOLS[3][0], TOOLS[3][1]];
        this.tool(target, false);
      }, 1800);
    }
    if (kind === 'streak') {
      const first = TOOLS[4];
      target.retry = first;
      [0, 1300, 2600, 3900].forEach((ms) => setTimeout(() => ((target.retry = first), this.tool(target, true)), ms));
    }
    if (kind === 'message' && this.actors.length) {
      const from = pick(this.actors);
      const to = this.actors.length > 1 ? pick(this.actors.filter((x) => x !== from)) : s;
      this.ev({ e: 'msg', a: from.id, to: to.id, len: 1200 });
    }
    if (kind === 'wait') {
      this.ev({ e: 'wait', a: target.id, p: target === s ? undefined : s.id, n: 'permission_prompt' });
      s.waitUntil = this.clock + 6;
    }
  }
}
