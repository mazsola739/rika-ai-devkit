// Where events come from. live: the rika ui server (/core/events: the hooks' event log, process samples, rika's
// own state). sim: the simulator. auto: live when the server answers and has recorded anything, the simulator
// meanwhile. Nothing is asked while the Core page is hidden.
import { Simulator } from './simulator.js';

const POLL_MS = 500;
const PROBE_MS = 5000;

function feed(world, data) {
  for (const e of data.events ?? []) world.apply(e);
  if (data.res) world.setRes(data.res);
  if (data.procs) world.setProcs(data.procs);
  if (data.rika) world.setRika(data.rika);
}

export function createSource({ endpoint, mode, world, onMode }) {
  let current = null; // 'live' | 'sim'
  let after = 0;
  let timer = null;
  let simTimer = null;
  let visible = true;
  let stopped = false;
  let sim = null;
  let gap = false; // hidden for a while: what happened meanwhile is history, not news (no flashes, no sounds)

  function use(next) {
    if (current === next) return;
    current = next;
    world.reset();
    after = 0;
    clearInterval(simTimer);
    simTimer = null;
    if (next === 'sim') {
      sim = new Simulator((data) => feed(world, data));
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
    if (!visible && current) {
      gap = true;
      timer = setTimeout(poll, 1000);
      return;
    }
    let wait = POLL_MS;
    try {
      if (!endpoint) throw new Error('no endpoint');
      const response = await fetch(`${endpoint}?after=${current === 'live' ? after : 0}`);
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json();
      if (mode === 'live' || (mode === 'auto' && data.head > 0)) {
        if (current !== 'live') use('live');
        if (data.head < after) world.reset(); // the log was cleared
        world.replaying = after === 0 || gap;
        gap = false;
        feed(world, data);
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
    timer = setTimeout(poll, wait);
  }

  if (mode === 'sim') use('sim');
  else poll();

  return {
    get mode() {
      return current;
    },
    burst: (kind) => current === 'sim' && sim?.burst(kind),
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
