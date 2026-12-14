// Sound cues, made in code (Web Audio, no files to ship), in three sets; or a file of the user's own per event,
// kept in this browser (IndexedDB). Gentle on purpose: short, soft attacks, and never the same cue twice within
// a second and a half.
export const SOUND_EVENTS = [
  ['fail', 'A task fails'],
  ['fixed', 'A failed task is fixed'],
  ['wait', 'Waiting for input'],
  ['start', 'An agent starts'],
  ['end', 'An agent ends'],
  ['cpu80', "Agents' CPU over 80 %"],
  ['cpu90', "Agents' CPU over 90 %"],
];
export const SOUND_SETS = { hud: 'HUD', soft: 'Soft', glass: 'Glass' };

/** Notes: [frequency, start, length] or { sweep: [from, to], length }. */
const CUES = {
  fail: [[440, 0, 0.16], [330, 0.12, 0.24]],
  fixed: [[523, 0, 0.12], [659, 0.09, 0.12], [784, 0.18, 0.28]],
  wait: [[880, 0, 0.16], [880, 0.22, 0.2]],
  start: [{ sweep: [320, 640], length: 0.22 }],
  end: [{ sweep: [600, 290], length: 0.32 }],
  cpu80: [[587, 0, 0.35], [740, 0.28, 0.5]],
  cpu90: [[740, 0, 0.24], [587, 0.2, 0.24], [740, 0.45, 0.24], [587, 0.65, 0.4]],
};
const SETS = {
  hud: { wave: 'triangle', pitch: 1, attack: 0.006, decay: 1, gain: 0.22 },
  soft: { wave: 'sine', pitch: 0.5, attack: 0.04, decay: 1.6, gain: 0.3, lowpass: 1400 },
  glass: { wave: 'sine', pitch: 2, attack: 0.002, decay: 1.5, gain: 0.16, bell: 2.76 },
};
const LOUDER = { cpu90: 1.35, cpu80: 0.9, end: 0.7 };
const GAP_MS = 1500;

/* ---------- the user's own files ---------- */
const DB = 'rika-core-sounds';
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function store(mode, fn) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const request = fn(tx.objectStore('files'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
  });
}

export class Sounds {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.last = new Map();
    this.buffers = new Map(); // event -> AudioBuffer of the user's file
    this.names = {}; // event -> file name
    this.ready = this.loadFiles().catch(() => {});
  }

  /** Browsers allow sound only after a click: call this from one. */
  unlock() {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  async loadFiles() {
    if (typeof indexedDB === 'undefined') return;
    const keys = await store('readonly', (s) => s.getAllKeys());
    for (const key of keys ?? []) {
      const item = await store('readonly', (s) => s.get(key));
      if (item) this.names[key] = item.name;
    }
  }

  async buffer(event) {
    if (this.buffers.has(event)) return this.buffers.get(event);
    const item = await store('readonly', (s) => s.get(event));
    if (!item) return null;
    const decoded = await this.ctx.decodeAudioData(await item.blob.arrayBuffer());
    this.buffers.set(event, decoded);
    return decoded;
  }

  async setFile(event, file) {
    await store('readwrite', (s) => s.put({ name: file.name, blob: file }, event));
    this.names[event] = file.name;
    this.buffers.delete(event);
  }

  async clearFile(event) {
    await store('readwrite', (s) => s.delete(event));
    delete this.names[event];
    this.buffers.delete(event);
  }

  /** Plays an event's cue, if sound is on and the cue did not just play (`test` plays it anyway). */
  async play(event, { test = false } = {}) {
    const s = this.settings;
    if (!test && (!s.sound || !s.sounds[event] || document.hidden)) return;
    const now = performance.now();
    if (!test && now - (this.last.get(event) ?? -1e9) < GAP_MS) return;
    this.last.set(event, now);
    if (!this.ctx) {
      if (!test) return; // no click yet: the browser would refuse
      this.unlock();
    }
    const out = this.ctx.createGain();
    out.gain.value = s.volume * (LOUDER[event] ?? 1);
    out.connect(this.ctx.destination);
    if (this.names[event]) {
      try {
        const buffer = await this.buffer(event);
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(out);
        source.start();
        return;
      } catch {}
    }
    this.synth(CUES[event], SETS[s.soundSet] ?? SETS.hud, out);
  }

  synth(notes, set, out) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.01;
    let dest = out;
    if (set.lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = set.lowpass;
      filter.connect(out);
      dest = filter;
    }
    for (const note of notes) {
      const sweep = !Array.isArray(note);
      const [freq, start, length] = sweep ? [note.sweep[0], 0, note.length] : note;
      const len = length * set.decay;
      for (const [mult, level] of set.bell ? [[1, 1], [set.bell, 0.25]] : [[1, 1]]) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = set.wave;
        osc.frequency.setValueAtTime(freq * set.pitch * mult, t0 + start);
        if (sweep) osc.frequency.exponentialRampToValueAtTime(note.sweep[1] * set.pitch * mult, t0 + start + len);
        env.gain.setValueAtTime(0, t0 + start);
        env.gain.linearRampToValueAtTime(set.gain * level, t0 + start + set.attack);
        env.gain.exponentialRampToValueAtTime(0.0001, t0 + start + len);
        osc.connect(env).connect(dest);
        osc.start(t0 + start);
        osc.stop(t0 + start + len + 0.05);
      }
    }
  }
}
