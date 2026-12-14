// What sits over the scene: the toolbar (view and display switches), the JARVIS readout with its event log, the
// small status line of the Labels display, and the detail card of a clicked core.
import { FAMILY_NAMES } from '../lib/models.js';
import { paletteById, roles } from '../lib/palettes.js';
import { set, settings } from '../lib/settings.js';
import { REPO } from '../lib/world.js';
import { clock, h, segmented } from './dom.js';

const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;
const modeName = (mode) => (mode === 'sim' ? 'Simulated' : mode === 'live' ? 'Live' : 'Connecting');

/** Session / Multisession / Auto, the session picker (manual Session view, several live), and the display. */
export function createToolbar({ root, world, onChange }) {
  const el = h('div.toolbar');
  root.append(el);
  let key = '';
  function render(force) {
    const live = world.liveSessions();
    const next = JSON.stringify([settings.view, settings.session, settings.display, live.map((a) => [a.id, a.name])]);
    if (next === key && !force) return;
    key = next;
    const pick = (path) => (v) => (set(path, v), onChange(), render(true));
    const chooser =
      settings.view === 'session' && live.length > 1
        ? h(
            'select',
            { title: 'The session to watch', onchange: (e) => pick('session')(e.target.value) },
            h('option', { value: '' }, 'Latest session'),
            live.map((a, i) => h('option', { value: a.id, selected: a.id === settings.session }, `Session ${i + 1} · ${world.modelOf(a)}`)),
          )
        : null;
    el.replaceChildren(
      ...[segmented([['session', 'Session'], ['multi', 'Multisession'], ['auto', 'Auto', 'Multisession while two or more sessions are live']], settings.view, pick('view'), 'View'),
      chooser,
      segmented([['hidden', 'Hidden'], ['readout', 'Readout'], ['labels', 'Labels']], settings.display, pick('display'), 'Display')].filter(Boolean),
    );
  }
  render(true);
  return { render };
}

function sparkline(values) {
  const max = Math.max(1, ...values);
  const w = 168;
  const hgt = 30;
  const bar = w / values.length;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
  svg.setAttribute('class', 'spark');
  values.forEach((v, i) => {
    const r = document.createElementNS(ns, 'rect');
    const bh = Math.max(1, (v / max) * (hgt - 2));
    r.setAttribute('x', String(i * bar + 0.5));
    r.setAttribute('y', String(hgt - bh));
    r.setAttribute('width', String(Math.max(1, bar - 1.5)));
    r.setAttribute('height', String(bh));
    svg.append(r);
  });
  return svg;
}

function gauge(label, value, { marks = [], note } = {}) {
  const level = value >= 0.9 ? 'hot' : value >= 0.8 ? 'warm' : '';
  return h(
    'div.gauge',
    { className: `gauge ${level}` },
    h('div.gauge-head', {}, h('span', {}, label), h('b', {}, note ?? pct(value))),
    h('div.gauge-bar', {}, h('i', { style: { width: pct(Math.min(1, value)) } }), marks.map((m) => h('em', { style: { left: pct(m) } }))),
  );
}

const dot = (a) => {
  const palette = paletteById(settings.palettes[a.id === REPO ? 'repo' : a.model]);
  return h('i.dot', { style: { background: roles(palette).core } });
};

/** The JARVIS readout: counts, tool calls a minute, load gauges, the agents, and the event log. */
export function createReadout({ root, world, info }) {
  const el = h('div.readout');
  const log = h('div.eventlog');
  root.append(el, log);
  function render() {
    const show = settings.display === 'readout';
    el.hidden = !show;
    log.hidden = !show || !settings.log;
    if (!show) return;
    const agents = world.list().filter((a) => a.id !== REPO);
    const live = agents.filter((a) => a.state !== 'ended');
    const count = (fn) => live.filter(fn).length;
    const rates = world.rates();
    const perMin = rates.slice(-6).reduce((s, v) => s + v, 0);
    const sampling = world.procs.sampling;
    const { backend, fps, mode } = info();
    el.replaceChildren(
      h('div.ro-head', {}, h('b', {}, 'CORE'), h('span', { className: `mode ${mode}` }, modeName(mode)), h('span.dim', {}, `${backend} · ${fps} fps`)),
      h(
        'div.ro-counts',
        {},
        [['active', live.length, ''], ['working', count((a) => a.state === 'working'), 'w'], ['waiting', count((a) => a.state === 'waiting'), 'p'], ['failing', count((a) => a.failLevel > 0), 'f']].map(
          ([label, n, cls]) => h('div', { className: cls }, h('b', {}, String(n)), h('span', {}, label)),
        ),
      ),
      h('div.ro-rate', {}, h('div.gauge-head', {}, h('span', {}, 'Tool calls'), h('b', {}, `${perMin}/min`)), sparkline(rates)),
      gauge("Agents' commands CPU", world.agentCpu, { marks: [0.8, 0.9], note: sampling ? pct(world.agentCpu) : 'estimated' }),
      gauge('System CPU', world.res.cpu),
      gauge('Memory', world.res.mem),
      h(
        'div.ro-agents',
        {},
        live
          .sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0) || b.seen - a.seen)
          .slice(0, 12)
          .map((a) =>
            h(
              'div.ro-agent',
              { dataset: { state: a.state, wait: a.waitKind ?? '', fail: a.failLevel ? 'yes' : '' } },
              dot(a),
              h('span.name', {}, a.parent ? a.name : `◆ ${a.name}`),
              h('span.what', {}, a.what),
              h('span.load', {}, h('i', { style: { width: pct(a.load) } })),
            ),
          ),
      ),
    );
    if (settings.log) {
      log.replaceChildren(
        h('div.log-head', {}, 'Event log'),
        ...world.log
          .slice(-28)
          .reverse()
          .map((item) => h('div', { className: `log-row ${item.kind}` }, h('time', {}, clock(item.t)), h('b', {}, item.name), h('span', {}, item.text))),
      );
    }
  }
  return { render };
}

/** Labels display: one quiet line of counts. */
export function createStatusLine({ root, world, info }) {
  const el = h('div.statusline');
  root.append(el);
  return {
    render() {
      el.hidden = settings.display !== 'labels';
      if (el.hidden) return;
      const live = world.list().filter((a) => a.id !== REPO && a.state !== 'ended');
      const { mode, fps } = info();
      el.replaceChildren(
        h('span', { className: `mode ${mode}` }, modeName(mode)),
        h('span', {}, h('b', {}, String(live.length)), ' agents'),
        h('span.w', {}, h('b', {}, String(live.filter((a) => a.state === 'working').length)), ' working'),
        h('span.p', {}, h('b', {}, String(live.filter((a) => a.state === 'waiting').length)), ' waiting'),
        h('span.f', {}, h('b', {}, String(live.filter((a) => a.failLevel > 0).length)), ' failing'),
        h('span', {}, 'agents CPU ', h('b', {}, pct(world.agentCpu))),
        h('span.dim', {}, `${fps} fps`),
      );
    },
  };
}

/** The card of a clicked core. */
export function createDetail({ root, world, onClose }) {
  const el = h('div.detail');
  el.hidden = true;
  root.append(el);
  return {
    render(id) {
      const a = id && world.list().find((x) => x.id === id);
      el.hidden = !a;
      if (!a) return;
      const row = (k, v, cls) => h('div.row', { className: `row ${cls ?? ''}` }, h('span', {}, k), h('b', {}, v));
      el.replaceChildren(
        h('button.x', { type: 'button', 'aria-label': 'Close', onclick: onClose }, '×'),
        h('h3', {}, a.name),
        a.model ? row('Model', FAMILY_NAMES[a.model] ?? a.model) : null,
        row('Now', a.what),
        row('Results', `${a.totals.ok} ok · ${a.totals.fixed} fixed · ${a.totals.fail} failed`),
        a.failing ? row('Failing', `${a.failing} task${a.failing > 1 ? 's' : ''} (level ${a.failLevel})`, 'bad') : null,
        a.id === REPO ? null : row('Messages', String(a.totals.msgs)),
        a.sampled ? row('Commands', `${a.cpu.toFixed(2)} cores · ${a.mem} MB`) : a.id === REPO ? null : row('Load', `${pct(a.load)} (estimated from tool time)`),
        ...a.procs.map((p) => row(`  ${p.name}`, `${p.cpu.toFixed(2)} cores`, 'dim')),
        row('Id', a.id, 'dim'),
      );
    },
  };
}
