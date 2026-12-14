// Core: what the agents do, as a small event log for the Core page (plugins/core). The rika-ui plugin's hooks call
// `rika hook core` on every agent event; each becomes one short JSON line in the shared state (.git/rika/core.jsonl).
// Hooks run outside the model, so this costs no tokens. Only tool names, short labels and hashes are kept: never
// prompts, commands or outputs.
import { appendFileSync, closeSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { cpus, freemem, totalmem } from 'node:os';
import { basename, join } from 'node:path';
import { rememberSession } from './procs.mjs';
import { locked, readState, stateDir, writeState } from './state.mjs';

const FILE = 'core.jsonl';
const MAX_BYTES = 400_000;
const PAGE = 600;
const TAIL_BYTES = 65_536;
/** The event kinds; anything else sent to /core/ingest is dropped. */
export const KINDS = ['start', 'end', 'prompt', 'tool', 'wait', 'idle', 'msg'];

const short = (id) => String(id ?? 'unknown').slice(0, 8);
/** The repository's own core: rika's checks and tests are its tasks. */
export const REPO = 'repo';
const WAIT_NOTIFY_MS = 60_000;

/** The model family of a model id or name: opus, sonnet, haiku, fable; null when unknown. */
export function family(model) {
  const text = typeof model === 'string' ? model : (model?.id ?? model?.display_name ?? '');
  return /fable|opus|sonnet|haiku/i.exec(text)?.[0].toLowerCase() ?? null;
}

/** The last model named in a transcript's tail (JSONL), without reading the whole file. */
export function transcriptModel(path) {
  if (!path || !existsSync(path)) return null;
  try {
    const size = statSync(path).size;
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    const fd = openSync(path, 'r');
    readSync(fd, buffer, 0, length, size - length);
    closeSync(fd);
    const all = [...buffer.toString('utf8').matchAll(/"model"\s*:\s*"([^"]+)"/g)];
    return all.length ? family(all.at(-1)[1]) : null;
  } catch {
    return null;
  }
}

/** A short stable hash (FNV-1a, base 36): the same command or file gives the same signature, nothing readable. */
export function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** What a tool call works on: the signature (hashed) and a short readable label. */
export function toolTarget(tool, input = {}) {
  const file = input.file_path ?? input.notebook_path ?? input.path;
  if (file) return { sig: hash(`${tool}:${file}`), label: basename(String(file)).slice(0, 40) };
  if (typeof input.command === 'string') {
    const command = input.command.trim().replace(/\s+/g, ' ');
    return { sig: hash(`${tool}:${command}`), label: command.split(' ').slice(0, 2).join(' ').slice(0, 40) };
  }
  const what = input.pattern ?? input.url ?? input.query ?? input.subagent_type ?? input.description ?? '';
  return { sig: hash(`${tool}:${what}`), label: String(what).slice(0, 40) };
}

const failed = (response) =>
  !!(response && typeof response === 'object' && (response.is_error || response.error || response.interrupted || response.success === false));

/** The events one hook call stands for (usually one). */
export function hookEvents(data) {
  const session = `s-${short(data.session_id)}`;
  const agent = data.agent_id ? `a-${short(data.agent_id)}` : session;
  const parent = agent === session ? undefined : session;
  const event = data.hook_event_name;
  const base = { a: agent, ...(parent ? { p: parent } : {}) };
  const model = () => family(data.model) ?? transcriptModel(data.transcript_path);

  switch (event) {
    case 'SessionStart':
      return [{ e: 'start', a: session, m: model(), n: 'orchestrator' }];
    case 'UserPromptSubmit':
      return [{ e: 'prompt', a: session, m: transcriptModel(data.transcript_path), len: String(data.prompt ?? '').length }];
    case 'PreToolUse':
    case 'PostToolUse':
    case 'PostToolUseFailure': {
      const { sig, label } = toolTarget(data.tool_name, data.tool_input);
      const pre = event === 'PreToolUse';
      const ok = pre ? undefined : event === 'PostToolUse' && !failed(data.tool_response) ? 1 : 0;
      const out = [{ e: 'tool', ...base, k: data.tool_name, sig, l: label, ph: pre ? 'pre' : 'post', ...(pre ? {} : { ok }) }];
      if (pre && data.tool_name === 'SendMessage') {
        out.push({ e: 'msg', ...base, to: String(data.tool_input?.to ?? ''), len: String(data.tool_input?.message ?? '').length });
      }
      return out;
    }
    case 'SubagentStart': {
      const child = `a-${short(data.agent_id)}`;
      return [
        { e: 'start', a: child, p: session, n: String(data.agent_type ?? 'subagent').slice(0, 40) },
        { e: 'msg', a: session, to: child },
      ];
    }
    case 'SubagentStop': {
      const child = `a-${short(data.agent_id)}`;
      return [
        { e: 'msg', a: child, to: session, m: transcriptModel(data.agent_transcript_path) },
        { e: 'end', a: child, p: session },
      ];
    }
    case 'Notification':
      return [{ e: 'wait', ...base, n: String(data.notification_type ?? 'input').slice(0, 30) }];
    case 'Stop':
      return [{ e: 'idle', a: session }];
    case 'SessionEnd':
      return [{ e: 'end', a: session }];
    default:
      return [];
  }
}

/** Appends events with a sequence number and time; keeps the file small by dropping the older half. */
export function recordEvents(root, events) {
  const list = events.filter((item) => item && KINDS.includes(item.e) && item.a);
  if (!list.length) return 0;
  const path = join(stateDir(root), FILE);
  return locked(root, () => {
    const counter = readState(root, 'core-seq', { seq: 0 });
    const t = Date.now();
    const lines = list.map((item) => {
      counter.seq += 1;
      const clean = Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined && v !== null));
      return JSON.stringify({ s: counter.seq, t, ...clean });
    });
    appendFileSync(path, `${lines.join('\n')}\n`);
    writeState(root, 'core-seq', counter);
    if (statSync(path).size > MAX_BYTES) {
      const rows = readFileSync(path, 'utf8').trimEnd().split('\n');
      writeFileSync(path, `${rows.slice(Math.floor(rows.length / 2)).join('\n')}\n`);
    }
    return list.length;
  });
}

/** `rika hook core`: never fails the agent, whatever happens. */
export function recordHook(root, data) {
  try {
    recordEvents(root, hookEvents(data));
    // Once per session: which process is its Claude Code, so the page can weigh what its commands cost.
    if (data.session_id) rememberSession(root, `s-${short(data.session_id)}`);
  } catch {}
  return 0;
}

/** A rika check or test run as a task of the repository's core (`kind` check or test). Never fails the caller. */
export function recordRepo(root, kind, label, ok) {
  try {
    const name = String(label).slice(0, 40);
    recordEvents(root, [{ e: 'tool', a: REPO, k: kind, l: name, sig: hash(`${kind}:${name}`), ph: 'post', ok: ok ? 1 : 0 }]);
  } catch {}
}

/**
 * The agents waiting for input for over a minute (a permission prompt, or a finished turn), for the page's
 * notifications: [{ id, name, kind, since }]. Only agents heard from in the last half hour.
 */
export function waitingAgents(root, now = Date.now()) {
  const path = join(stateDir(root), FILE);
  if (!existsSync(path)) return [];
  const agents = new Map();
  for (const row of readFileSync(path, 'utf8').split('\n')) {
    if (!row) continue;
    let item;
    try {
      item = JSON.parse(row);
    } catch {
      continue;
    }
    if (item.a === REPO) continue;
    const a = agents.get(item.a) ?? { id: item.a, name: item.p ? 'subagent' : 'session', since: 0, kind: null, seen: 0, ended: false };
    if (item.e === 'start' && item.n) a.name = item.n;
    a.seen = item.t;
    if (item.e === 'wait' || item.e === 'idle') {
      if (!a.since) a.since = item.t;
      a.kind = item.e === 'idle' ? 'idle' : item.n || 'input';
    } else if (item.e !== 'msg') a.since = 0;
    if (item.e === 'end') a.ended = true;
    if (item.e === 'start') a.ended = false;
    agents.set(item.a, a);
  }
  return [...agents.values()]
    .filter((a) => !a.ended && a.since && now - a.since > WAIT_NOTIFY_MS && now - a.seen < 30 * 60_000)
    .map(({ id, name, kind, since }) => ({ id, name, kind, since }));
}

/** The events after `after` (a sequence number), at most PAGE of them; `head` is the latest sequence number. */
export function readEvents(root, after = 0) {
  const path = join(stateDir(root), FILE);
  const head = readState(root, 'core-seq', { seq: 0 }).seq;
  if (!existsSync(path) || after >= head) return { head, events: [] };
  const events = [];
  for (const row of readFileSync(path, 'utf8').split('\n')) {
    if (!row) continue;
    try {
      const item = JSON.parse(row);
      if (item.s > after) events.push(item);
    } catch {}
  }
  return { head, events: events.slice(-PAGE) };
}

/** System load for the scene's energy: CPU in use since the last call (0..1) and memory in use (0..1). */
export function resourceSampler() {
  let last = null;
  const totals = () => cpus().reduce((sum, cpu) => {
    const t = cpu.times;
    sum.idle += t.idle;
    sum.all += t.user + t.nice + t.sys + t.irq + t.idle;
    return sum;
  }, { idle: 0, all: 0 });
  return () => {
    const now = totals();
    const cpu = last && now.all > last.all ? 1 - (now.idle - last.idle) / (now.all - last.all) : 0;
    last = now;
    return { cpu: Math.max(0, Math.min(1, cpu)), mem: 1 - freemem() / totalmem(), cores: cpus().length };
  };
}
