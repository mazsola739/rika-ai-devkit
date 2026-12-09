// The servers of rika.config.json ("servers"), shared by the web page, the CLI and every agent: a server is started
// detached, with its log and pid in the shared state, so whoever comes next sees it running and uses it instead of
// starting a second one. `{port}` (the first port) and `{port1}`, `{port2}` … in "run" become this worktree's ports.
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { environment } from './check.mjs';
import { CONFIG_FILE, loadConfig } from './config.mjs';
import { pathKey, readState, stateDir, updateState } from './state.mjs';
import { portOffset, portsOf } from './work.mjs';

const LOG_LIMIT = 20000;

/** Ends a process and everything it started. */
export function kill(pid) {
  try {
    if (process.platform === 'win32') execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    else process.kill(-pid);
  } catch {
    try {
      process.kill(pid);
    } catch {}
  }
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

/** The processes listening on a port, so Stop also ends a server started some other way. */
function pidsOnPort(port) {
  try {
    const cmd =
      process.platform === 'win32'
        ? `powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${port} -State Listen -EA 0).OwningProcess"`
        : `lsof -ti tcp:${port} -sTCP:LISTEN`;
    return [...new Set(execSync(cmd, { encoding: 'utf8' }).split(/\s+/).map(Number).filter(Boolean))];
  } catch {
    return [];
  }
}

const portOpenOn = (port, host) =>
  new Promise((done) => {
    const socket = createConnection({ port, host }, () => {
      socket.destroy();
      done(true);
    });
    socket.on('error', () => done(false));
    socket.setTimeout(500, () => {
      socket.destroy();
      done(false);
    });
  });
// Some dev servers listen on ::1 only, others on 127.0.0.1 only.
export const portOpen = async (port) => (await portOpenOn(port, '127.0.0.1')) || (await portOpenOn(port, '::1'));

const id = (root, name) => `${pathKey(root)}::${name}`;
const logFile = (root, name) =>
  join(stateDir(root), 'logs', `${id(root, name).replace(/[^a-z0-9.-]+/gi, '_').slice(-120)}.log`);

function find(root, name) {
  const item = loadConfig(root).servers.find((server) => server.name === name);
  if (!item) throw new Error(`no server named "${name}" in ${CONFIG_FILE}`);
  if (!item.run) throw new Error(`the server "${name}" needs a "run"`);
  return item;
}

/** The command with this worktree's ports filled in. */
export function command(root, item) {
  const ports = portsOf(root, item);
  return item.run.replace(/\{port(\d*)\}/g, (all, n) => String(ports[Number(n || 0)] ?? all));
}

export async function serverStatus(root, item) {
  const ports = await Promise.all(portsOf(root, item).map(async (port) => ({ port, open: await portOpen(port) })));
  const record = readState(root, 'servers', {})[id(root, item.name)];
  const started = !!record && alive(record.pid);
  const up = ports.length ? ports.every((p) => p.open) : started;
  const problem = record && !started && !up ? 'Exited. See the log.' : null;
  return { name: item.name, run: command(root, item), cwd: item.cwd ?? null, ports, started, up, problem };
}

export const serverList = (root) =>
  Promise.all(loadConfig(root).servers.filter((item) => item.name && item.run).map((item) => serverStatus(root, item)));

export function startServer(root, name) {
  const item = find(root, name);
  const record = readState(root, 'servers', {})[id(root, name)];
  if (record && alive(record.pid)) return record.pid;
  const ports = portsOf(root, item);
  const env = { ...environment(root), RIKA_PORT_OFFSET: String(portOffset(root)) };
  ports.forEach((port, i) => {
    env[i ? `RIKA_PORT${i}` : 'RIKA_PORT'] = String(port);
  });
  mkdirSync(join(stateDir(root), 'logs'), { recursive: true });
  const log = logFile(root, name);
  writeFileSync(log, '');
  // It outlives the page or the agent that started it; it is shared until someone stops it. The shell opens the log
  // itself: on Windows a handle given in stdio does not reach the programs the shell starts. Windows needs no
  // `detached` to outlive the parent, and with it a Bun program's output is lost.
  const child = spawn(`${command(root, item)} > "${log}" 2>&1`, {
    cwd: join(root, item.cwd ?? '.'),
    env,
    shell: true,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: 'ignore',
  });
  child.unref();
  updateState(root, 'servers', {}, (list) => {
    list[id(root, name)] = { pid: child.pid, started: new Date().toISOString() };
  });
  return child.pid;
}

export function stopServer(root, name) {
  const item = find(root, name);
  const record = readState(root, 'servers', {})[id(root, name)];
  if (record && alive(record.pid)) kill(record.pid);
  for (const port of portsOf(root, item)) for (const pid of pidsOnPort(port)) if (pid !== process.pid) kill(pid);
  updateState(root, 'servers', {}, (list) => {
    delete list[id(root, name)];
  });
}

export function serverLog(root, name) {
  const path = logFile(root, name);
  return existsSync(path) ? readFileSync(path, 'utf8').slice(-LOG_LIMIT) : '';
}

const address = (status) =>
  status.ports.length ? status.ports.map((p) => `http://localhost:${p.port}`).join(' ') : `pid running`;

/** Starts the server unless it runs already, waits until its ports answer and prints its address. */
export async function ensureServer(root, name, { timeout = 60_000 } = {}) {
  const item = find(root, name);
  let status = await serverStatus(root, item);
  if (status.up) return `${name}: running at ${address(status)}`;
  startServer(root, name);
  const end = Date.now() + timeout;
  for (;;) {
    status = await serverStatus(root, item);
    if (status.up) return `${name}: started at ${address(status)}`;
    if (!status.started && !status.ports.some((p) => p.open)) break;
    if (Date.now() > end) break;
    await Bun.sleep(250);
  }
  const tail = serverLog(root, name).trimEnd().split('\n').slice(-20).join('\n');
  throw new Error(`${name} did not come up: ${status.started ? 'still waiting for its ports' : 'it exited'}\n${tail}`);
}

export async function serverCli(root, [action, name]) {
  if (action === 'list' || !action) {
    const list = await serverList(root);
    if (!list.length) return `No servers: add "servers" to ${CONFIG_FILE}.`;
    return list
      .map((s) => `${s.name}: ${s.up ? 'running' : s.started ? 'starting' : 'stopped'}${s.ports.length ? ` ${s.ports.map((p) => `:${p.port}${p.open ? '' : ' down'}`).join(' ')}` : ''} · ${s.run}`)
      .join('\n');
  }
  if (!name) throw new Error(`usage: rika server ${action} <name>`);
  if (action === 'ensure' || action === 'start') return ensureServer(root, name);
  if (action === 'stop') {
    stopServer(root, name);
    return `${name}: stopped`;
  }
  if (action === 'log') return serverLog(root, name) || '(no output yet)';
  throw new Error(`unknown: rika server ${action}`);
}
