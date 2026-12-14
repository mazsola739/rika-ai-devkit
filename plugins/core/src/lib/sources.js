// Where events come from. live: the rika ui server (/core/events, recorded by the rika-core hooks). sim: the
// simulator. auto: live when the server answers and has recorded anything, the simulator meanwhile.
import { Simulator } from './simulator.js';

const POLL_MS = 500;
const PROBE_MS = 5000;

export function createSource({ endpoint, mode, world, onMode }) {
  let current = null; // 'live' | 'sim'
  let after = 0;
  let timer = null;
  let simTimer = null;
  let visible = true;
  let stopped = false;
  const sim = new Simulator((events) => events.forEach((e) => world.apply(e)));

  function use(next) {
    if (current === next) return;
    current = next;
    world.reset();
    after = 0;
    clearInterval(simTimer);
    simTimer = null;
    if (next === 'sim') {
      sim.session = null;
      sim.actors = [];
      let last = performance.now();
      simTimer = setInterval(() => {
        const now = performance.now();
        if (visible) sim.tick(Math.min(0.5, (now - last) / 1000));
        last = now;
      }, 100);
    }
    onMode?.(next);
  }

  async function poll() {
    if (stopped) return;
    let wait = POLL_MS;
    try {
      if (!endpoint) throw new Error('no endpoint');
      const response = await fetch(`${endpoint}?after=${current === 'live' ? after : 0}`);
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      world.setRes(data.res);
      if (mode === 'live' || (mode === 'auto' && data.head > 0)) {
        if (current !== 'live') use('live');
        if (data.head < after) world.reset(); // the log was cleared
        world.replaying = after === 0;
        for (const e of data.events) world.apply(e);
        world.replaying = false;
        after = data.head;
      } else {
        use('sim');
        wait = PROBE_MS;
      }
    } catch {
      if (mode !== 'live') use('sim');
      wait = PROBE_MS;
    }
    timer = setTimeout(poll, visible ? wait : PROBE_MS);
  }

  if (mode === 'sim') use('sim');
  else poll();

  return {
    get mode() {
      return current;
    },
    burst: (kind) => current === 'sim' && sim.burst(kind),
    setVisible(v) {
      visible = v;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearInterval(simTimer);
    },
  };
}
