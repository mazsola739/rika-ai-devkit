// What the agents' commands cost the machine. An agent itself is an API call; its local weight is what it starts:
// a cargo build, a compiler, a test runner, an MCP server's browser. The Core hook remembers which process is a
// session's Claude Code (once per session), and the `rika ui` server samples that process's descendants (CPU and
// memory) while the Core page is open. One table of every process per sample: /proc on Linux, ps on macOS, one
// long-lived PowerShell on Windows (starting PowerShell per sample would cost more than what it measures).
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { locked, readState, writeState } from './state.mjs';

const SAMPLE_MS = 2000;
const IDLE_STOP_MS = 30_000;
const SHELLS = /^(ba|z|da|fi|k|c|t)?sh(\.exe)?$|^(cmd|conhost|powershell|pwsh|env|winpty|mintty|timeout)(\.exe)?$/i;
const PS_TABLE = `$c=[Globalization.CultureInfo]::InvariantCulture
 foreach($p in Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,KernelModeTime,UserModeTime,WorkingSetSize,Name){
  [string]::Format($c,'{0} {1} {2} {3} {4}',$p.ProcessId,$p.ParentProcessId,($p.KernelModeTime+$p.UserModeTime),$p.WorkingSetSize,$p.Name)
 }
 '--end--'`;
/** Windows' long-lived sampler: a table every 2 s until the server stops it (or itself ends). */
const PS_LOOP = `$ErrorActionPreference='SilentlyContinue'
while($true){
${PS_TABLE}
 Start-Sleep -Milliseconds ${SAMPLE_MS}
}`;

/** One row per process: [pid, ppid, cpuSeconds, rssBytes, name]. */
function parseRows(text, cpuDivisor) {
  const rows = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (m) rows.push([+m[1], +m[2], +m[3] / cpuDivisor, +m[4], m[5]]);
  }
  return rows;
}

function linuxTable() {
  const rows = [];
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const stat = readFileSync(`/proc/${name}/stat`, 'utf8');
      const close = stat.lastIndexOf(')');
      const comm = stat.slice(stat.indexOf('(') + 1, close);
      const f = stat.slice(close + 2).split(' ');
      // f[1] ppid, f[11] utime, f[12] stime (clock ticks, 100 a second), f[21] rss (pages)
      rows.push([+name, +f[1], (+f[11] + +f[12]) / 100, +f[21] * 4096, comm]);
    } catch {}
  }
  return rows;
}

/** macOS ps prints CPU time as [dd-][hh:]mm:ss.cc. */
function psSeconds(text) {
  const [days, rest] = text.includes('-') ? text.split('-') : ['0', text];
  return rest.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) + Number(days) * 86400;
}

function macTable(out) {
  const rows = [];
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line);
    if (m) rows.push([+m[1], +m[2], psSeconds(m[4]), +m[3] * 1024, m[5].split('/').pop()]);
  }
  return rows;
}

/** The whole process table, now (blocking; for the hook, once per session). */
export function processTableSync() {
  try {
    if (process.platform === 'linux') return linuxTable();
    if (process.platform === 'darwin') {
      return macTable(spawnSync('ps', ['-axo', 'pid=,ppid=,rss=,time=,comm='], { encoding: 'utf8', timeout: 3000 }).stdout ?? '');
    }
    if (process.platform === 'win32') {
      const out = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
        input: `${PS_TABLE}\n\n`,
        encoding: 'utf8',
        timeout: 4000,
        windowsHide: true,
      }).stdout;
      return parseRows(out ?? '', 1e7);
    }
  } catch {}
  return [];
}

/** The Claude Code process that ran this hook: the first ancestor that is not a shell. */
export function claudeProcess(table = processTableSync(), from = process.ppid) {
  const byPid = new Map(table.map((row) => [row[0], row]));
  let pid = from;
  for (let hops = 0; hops < 8 && pid > 1; hops++) {
    const row = byPid.get(pid);
    if (!row) return 0;
    if (!SHELLS.test(row[4])) return pid;
    pid = row[1];
  }
  return 0;
}

/** Called by the Core hook: remembers a session's Claude Code process, once. */
export function rememberSession(root, agentId) {
  const known = readState(root, 'core-pids', {});
  if (agentId in known) return;
  const pid = claudeProcess();
  locked(root, () => {
    const now = readState(root, 'core-pids', {});
    now[agentId] = { pid, at: Date.now() };
    // Forget sessions older than a week.
    for (const [id, item] of Object.entries(now)) if (Date.now() - item.at > 7 * 864e5) delete now[id];
    writeState(root, 'core-pids', now);
  });
}

/** Windows: one PowerShell that prints a table every 2 s while the Core page is open. */
function windowsSource() {
  let child = null;
  let buffer = '';
  let latest = [];
  const start = () => {
    child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', PS_LOOP], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('--end--')) >= 0) {
        latest = parseRows(buffer.slice(0, end), 1e7);
        buffer = buffer.slice(end + 7);
      }
    });
    child.on('exit', () => {
      child = null;
      latest = [];
    });
  };
  return {
    table() {
      if (!child) start();
      return Promise.resolve(latest);
    },
    stop() {
      child?.kill();
      child = null;
      latest = [];
    },
  };
}

function plainSource() {
  return {
    table: () =>
      new Promise((resolve) => {
        if (process.platform === 'linux') return resolve(linuxTable());
        if (process.platform !== 'darwin') return resolve([]);
        const child = spawn('ps', ['-axo', 'pid=,ppid=,rss=,time=,comm=']);
        let out = '';
        child.stdout.setEncoding('utf8').on('data', (chunk) => (out += chunk));
        child.on('close', () => resolve(macTable(out)));
        child.on('error', () => resolve([]));
      }),
    stop() {},
  };
}

/**
 * The server's sampler. `sample()` returns the latest result at once and starts a new sample when one is due, so
 * a poll never waits for it. Result: { sampling, cores, sessions: { agentId: [[pid, cpu, rssMB, name], ...] } }, cpu
 * in cores (1 = one core busy). Sampling stops (and Windows' PowerShell ends) when nobody asks for 30 s.
 */
export function processSampler(root) {
  const supported = ['linux', 'darwin', 'win32'].includes(process.platform);
  const source = process.platform === 'win32' ? windowsSource() : plainSource();
  let last = { sampling: false, cores: cpus().length, sessions: {} };
  let previous = new Map(); // pid -> [cpuSeconds, at]
  let busy = false;
  let at = 0;
  let asked = 0;
  const idle = setInterval(() => Date.now() - asked > IDLE_STOP_MS && source.stop(), IDLE_STOP_MS);
  idle.unref?.();

  async function refresh() {
    busy = true;
    try {
      const table = await source.table();
      const now = Date.now();
      const children = new Map();
      for (const row of table) {
        if (!children.has(row[1])) children.set(row[1], []);
        children.get(row[1]).push(row);
      }
      const alive = new Set(table.map((row) => row[0]));
      const next = new Map(table.map((row) => [row[0], [row[2], now]]));
      const sessions = {};
      for (const [agentId, { pid }] of Object.entries(readState(root, 'core-pids', {}))) {
        if (!pid || !alive.has(pid)) continue;
        const list = [];
        const queue = [...(children.get(pid) ?? [])];
        while (queue.length && list.length < 200) {
          const row = queue.shift();
          if (row[0] === process.pid) continue; // this server (and what it started) is not an agent's work
          queue.push(...(children.get(row[0]) ?? []));
          const before = previous.get(row[0]);
          const cpu = before && now > before[1] ? Math.max(0, (row[2] - before[0]) / ((now - before[1]) / 1000)) : 0;
          list.push([row[0], Math.round(cpu * 100) / 100, Math.round(row[3] / 1048576), row[4]]);
        }
        sessions[agentId] = list.sort((a, b) => b[1] - a[1]).slice(0, 40);
      }
      previous = next;
      last = { sampling: table.length > 0, cores: cpus().length, sessions };
    } catch {
      last = { ...last, sampling: false };
    }
    at = Date.now();
    busy = false;
  }

  return {
    sample() {
      asked = Date.now();
      if (supported && !busy && asked - at >= SAMPLE_MS) refresh();
      return last;
    },
    stop() {
      clearInterval(idle);
      source.stop();
    },
  };
}
