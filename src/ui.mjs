// `rika ui`: a local web page (127.0.0.1 only) for the project: its servers, its checks one by one, the task board
// and the overview. Everything comes from rika.config.json and the shared state, read again on every request, so the
// page shows what the agents do too (a server one of them started, a task one of them took).
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { environment } from './check.mjs';
import { git, loadConfig } from './config.mjs';
import { context } from './context.mjs';
import { readEvents, recordEvents, resourceSampler, waitingAgents } from './core.mjs';
import { serve } from './platform.mjs';
import { processSampler } from './procs.mjs';
import { kill, serverList, serverLog, startServer, stopServer } from './servers.mjs';
import { archiveTasks, createTask, readArchive, readOpen, STATUSES, updateTask } from './tasks.mjs';
import { baseBranch, branchDiff, changes } from './merge.mjs';
import { teamData } from './team.mjs';
import { lastTests, testCommand } from './testrun.mjs';

const PAGE = join(import.meta.dirname, 'ui.html');
const RIKA = join(import.meta.dirname, '..', 'bin', 'rika.mjs');
/** The Core page's prebuilt bundle (plugins/core, `bun run build` there). */
const CORE_BUNDLE = join(import.meta.dirname, '..', 'plugins', 'core', 'build', 'core.js');
const OUTPUT_LIMIT = 20000;
export const DEFAULT_PORT = 1337; // leet
/** The "all checks" job's key; a check's job key is its name. */
const ALL = '\0all';
const TESTS = '\0tests';

function launch(root, args) {
  const child = spawn(process.execPath, args, { cwd: root, env: environment(root), stdio: ['ignore', 'pipe', 'pipe'] });
  const state = { child, output: '', running: true, code: null, stopped: false, startedAt: Date.now(), at: null };
  const add = (chunk) => {
    state.output = (state.output + chunk).slice(-OUTPUT_LIMIT);
  };
  child.stdout.on('data', add);
  child.stderr.on('data', add);
  child.on('error', (error) => add(`\n${error.message}\n`));
  child.on('close', (code) => Object.assign(state, { running: false, code: state.stopped ? null : code, at: Date.now() }));
  return state;
}

/** One check's line in the output of a run of all of them: its result, or null when it did not run. */
function resultIn(output, name) {
  for (const row of output.split('\n')) {
    if (!row.startsWith(`${name}: `)) continue;
    const rest = row.slice(name.length + 2);
    if (rest.startsWith('ok')) return 0;
    if (rest.startsWith('FAILED')) return 1;
  }
  return null;
}

export async function createUi(root, { port = DEFAULT_PORT, tries = 20 } = {}) {
  /** check name (or ALL) -> its run */
  const jobs = new Map();
  const config = () => loadConfig(root);
  const resources = resourceSampler();
  const procs = processSampler(root);
  let rika = { at: 0, value: null };

  /** rika's own state for the repository core: its servers and whether a check or the tests run now (every 5 s). */
  async function rikaSummary() {
    if (Date.now() - rika.at < 5000 && rika.value) return rika.value;
    rika.at = Date.now();
    let servers = [];
    try {
      servers = (await serverList(root)).map((item) => ({ name: item.name, up: !!item.up }));
    } catch {}
    rika.value = { servers, running: [...jobs.values()].some((job) => job.running) };
    return rika.value;
  }

  function runCheck(key) {
    if (jobs.get(key)?.running) return;
    // A person pressing Run wants a real run, not a remembered pass.
    jobs.set(key, launch(root, [RIKA, 'check', '--all', '--no-cache', ...(key === ALL ? [] : ['--only', key])]));
  }

  function stopCheck(key) {
    const state = jobs.get(key);
    if (!state?.running) return;
    state.stopped = true;
    kill(state.child.pid);
  }

  const view = (state) =>
    state
      ? { running: state.running, stopped: state.stopped, code: state.code, startedAt: state.startedAt, at: state.at, fromAll: false }
      : { running: false, stopped: false, code: null, startedAt: null, at: null, fromAll: false };

  /** A check's latest result: its own run, or its line in a later run of all of them. */
  function checkView(name) {
    const own = jobs.get(name);
    const all = jobs.get(ALL);
    if (all && !all.running && (!own || all.startedAt > own.startedAt)) {
      const code = resultIn(all.output, name);
      if (code !== null) return { ...view(all), code, fromAll: true };
    }
    return view(own);
  }

  function checkLog(name) {
    const own = jobs.get(name);
    const all = jobs.get(ALL);
    if (all && (!own || all.startedAt > own.startedAt) && resultIn(all.output, name) !== null) return all.output;
    return own?.output ?? '';
  }

  async function status() {
    let current;
    try {
      current = config();
    } catch (error) {
      return { error: error.message };
    }
    const checks = current.checks
      .filter((item) => item.name && item.run)
      .map((item) => ({ name: item.name, run: item.run, fix: !!item.fix, ...checkView(item.name) }));
    return {
      name: current.name ?? null,
      root,
      servers: await serverList(root),
      checks,
      all: view(jobs.get(ALL)),
      team: teamData(root),
      waiting: waitingAgents(root),
      branch: git(root, ['branch', '--show-current']).trim() || null,
    };
  }

  function changesView() {
    return {
      base: baseBranch(root),
      branches: changes(root).map((item) => ({ ...item, merge: view(jobs.get(`merge:${item.branch}`)) })),
    };
  }

  function testsView() {
    const command = testCommand(root);
    const last = lastTests(root);
    // The full output is read through /tests/log, only when someone opens it.
    return { command: command?.run ?? null, run: view(jobs.get(TESTS)), last: last && { ...last, output: undefined } };
  }

  function tasks() {
    return { statuses: STATUSES, open: readOpen(root), archived: readArchive(root).length };
  }

  /** Only this machine's own page may call: another site gets no Host match and cannot send the header. */
  function allowed(request) {
    const host = request.headers.get('host') ?? '';
    if (host !== `127.0.0.1:${server.port}` && host !== `localhost:${server.port}`) return false;
    return request.method !== 'POST' || request.headers.get('x-rika') === '1';
  }

  const text = (body, code = 200) => new Response(body, { status: code, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  async function handle(request) {
    if (!allowed(request)) return text('Forbidden', 403);
    const url = new URL(request.url);
    const [area, name, action] = url.pathname.split('/').slice(1).map(decodeURIComponent);
    const post = request.method === 'POST';

    if (url.pathname === '/') return new Response(readFileSync(PAGE), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname === '/status') return Response.json(await status());
    if (url.pathname === '/context') return text(context(root));

    if (url.pathname === '/core/app.js') {
      if (!existsSync(CORE_BUNDLE)) return text('The Core bundle is not built: run `bun install && bun run build` in plugins/core', 404);
      return new Response(readFileSync(CORE_BUNDLE), { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
    }
    if (url.pathname === '/core/events') {
      return Response.json({ ...readEvents(root, Number(url.searchParams.get('after')) || 0), res: resources(), procs: procs.sample(), rika: await rikaSummary() });
    }
    if (post && url.pathname === '/core/ingest') {
      const body = await request.text();
      const events = body.trim().startsWith('[') ? JSON.parse(body) : body.split('\n').filter(Boolean).map((row) => JSON.parse(row));
      return Response.json({ recorded: recordEvents(root, events) });
    }

    // Branch names hold slashes (work/login), so they come as ?branch=
    const branch = url.searchParams.get('branch') ?? '';
    if (url.pathname === '/changes') return Response.json(changesView());
    if (url.pathname === '/changes/diff') return text(branchDiff(root, branch));
    if (url.pathname === '/changes/log') return text(jobs.get(`merge:${branch}`)?.output ?? '');
    if (post && url.pathname === '/changes/merge') {
      if (!changes(root).some((item) => item.branch === branch)) return text(`no worktree on ${branch}`, 404);
      if (!jobs.get(`merge:${branch}`)?.running) jobs.set(`merge:${branch}`, launch(root, [RIKA, 'work', 'merge', branch]));
      return Response.json(changesView());
    }

    if (url.pathname === '/tests') return Response.json(testsView());
    if (url.pathname === '/tests/log') return text(jobs.get(TESTS)?.output || lastTests(root)?.output || '');
    if (post && url.pathname === '/tests/run') {
      if (!testCommand(root)) return text('No test command: add "test": { "run": "..." } or commands.test to rika.config.json', 400);
      if (!jobs.get(TESTS)?.running) jobs.set(TESTS, launch(root, [RIKA, 'test']));
      return Response.json(testsView());
    }
    if (post && url.pathname === '/tests/stop') {
      stopCheck(TESTS);
      return Response.json(testsView());
    }

    if (area === 'tasks') {
      if (!post) return Response.json(tasks());
      const body = await request.json().catch(() => ({}));
      if (!name) createTask(root, { title: body.title, priority: body.priority || undefined, description: body.description });
      else if (name === 'archive') archiveTasks(root, []);
      else updateTask(root, name, body);
      return Response.json(tasks());
    }

    if (post && url.pathname === '/checks/run') runCheck(ALL);
    else if (post && url.pathname === '/checks/stop') stopCheck(ALL);
    else if (url.pathname === '/checks/log') return text(jobs.get(ALL)?.output ?? '');
    else if (area === 'server' && config().servers.some((item) => item.name === name)) {
      if (action === 'log') return text(serverLog(root, name));
      if (post && action === 'start') startServer(root, name);
      else if (post && action === 'stop') stopServer(root, name);
      else return text('Not found', 404);
    } else if (area === 'check' && config().checks.some((item) => item.name === name)) {
      if (action === 'log') return text(checkLog(name));
      if (post && action === 'run') runCheck(name);
      else if (post && action === 'stop') stopCheck(name);
      else return text('Not found', 404);
    } else return text('Not found', 404);
    return Response.json(await status());
  }

  async function fetchSafe(request) {
    try {
      return await handle(request);
    } catch (error) {
      return text(error.message, 400);
    }
  }

  let server;
  for (let attempt = 0; !server; attempt++) {
    try {
      server = await serve(port && port + attempt, fetchSafe);
    } catch (error) {
      if (attempt + 1 >= tries || port === 0) throw error;
    }
  }

  /** Ends the page and its check runs. Servers keep running: they are shared, Stop ends them. */
  function close() {
    for (const key of jobs.keys()) stopCheck(key);
    procs.stop();
    server.stop();
  }

  return { url: `http://localhost:${server.port}`, port: server.port, close };
}

/** The command: serves until stopped, opens the browser when started from a terminal. */
export async function ui(root, args) {
  const at = args.indexOf('--port');
  const port = at >= 0 ? Number(args[at + 1]) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port < 0) throw new Error('--port needs a number');
  const page = await createUi(root, { port });
  console.log(`rika ui: ${page.url} (Ctrl+C stops the page; servers keep running until stopped)`);
  if (process.stdout.isTTY && !args.includes('--no-open')) {
    const [cmd, ...rest] =
      process.platform === 'win32' ? ['cmd', '/c', 'start', ''] : process.platform === 'darwin' ? ['open'] : ['xdg-open'];
    spawn(cmd, [...rest, page.url], { stdio: 'ignore', detached: true }).unref();
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      page.close();
      process.exit(0);
    });
  }
}
