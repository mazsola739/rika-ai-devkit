import { afterAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { batches, check, matching } from '../src/check.mjs';
import { context } from '../src/context.mjs';
import { init, withContextHook } from '../src/init.mjs';
import { exportsOf } from '../src/map.mjs';
import { findRoot } from '../src/config.mjs';
import { doctor } from '../src/doctor.mjs';
import { handle } from '../src/mcp.mjs';
import { changes, conflictsCli, workMerge } from '../src/merge.mjs';
import { noteCli } from '../src/notes.mjs';
import { parseFailures, testCli } from '../src/testrun.mjs';
import { command } from '../src/servers.mjs';
import { createTask, takeTask, taskCli } from '../src/tasks.mjs';
import { claim, sessionEnd, sessionStart, teamCli, teamSummary } from '../src/team.mjs';
import { createUi } from '../src/ui.mjs';
import { portOffset, workDone, workList, workStart } from '../src/work.mjs';
import { globToRegExp } from '../src/platform.mjs';
import { allServers, publicLinks } from '../src/servers.mjs';
import { todoCli } from '../src/todo.mjs';
import { tunnelCli } from '../src/tunnel.mjs';
import { packageManager } from '../src/runner.mjs';
import { parseResults } from '../src/testrun.mjs';
import { loadConfig } from '../src/config.mjs';

const made = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function project(files) {
  const root = mkdtempSync(join(tmpdir(), 'rika-'));
  made.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'core.autocrlf', 'false');
  return root;
}
const git = (root, ...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout;

describe('map', () => {
  test('lists the exports of TypeScript and Rust', () => {
    const ts = "export const a = 1;\nexport default function B() {}\nexport { c as d };\nexport * from './e';\n";
    expect(exportsOf('x.ts', ts)).toEqual(['a', 'B', 'd', '*./e']);
    expect(exportsOf('x.rs', 'pub struct Rules;\nfn hidden() {}\npub fn deal() {}\n')).toEqual(['Rules', 'deal']);
  });
});

describe('context', () => {
  test('shows the name, commands, docs and git state', () => {
    const root = project({
      'rika.config.json': '{ "name": "Demo", "commands": { "test": "bun test" } }',
      'docs/guide.md': '# Guide\n',
    });
    const out = context(root);
    expect(out).toContain('# Demo: project overview');
    expect(out).toContain('- test: `bun test`');
    expect(out).toContain('- docs/guide.md');
    expect(out).toContain('## Git: main, 2 uncommitted file(s)');
  });
});

describe('check', () => {
  test('matches files at the root and in folders', () => {
    expect(matching(['a.ts', 'src/b.ts', 'c.md'], '**/*.ts')).toEqual(['a.ts', 'src/b.ts']);
  });

  test('splits a long file list', () => {
    expect(batches(['aaaa', 'bbbb', 'cccc'], 15)).toEqual([['aaaa', 'bbbb'], ['cccc']]);
  });

  const script = "if (process.argv.slice(2).some((f) => require('fs').readFileSync(f, 'utf8').includes('BAD'))) process.exit(1);";
  const config = JSON.stringify({ checks: [{ name: 'words', files: '**/*.txt', run: 'bun tools/no-bad.js {files}' }] });

  test('passes and fails on the staged files only', () => {
    const root = project({ 'rika.config.json': config, 'tools/no-bad.js': script, 'a b.txt': 'fine', 'bad.txt': 'BAD' });
    git(root, 'add', 'a b.txt');
    expect(check(root)).toBe(true);
    git(root, 'add', 'bad.txt');
    expect(check(root)).toBe(false);
  });

  test('--all sees unstaged files and leaves out the rewriting checks', () => {
    const fix = JSON.stringify({ checks: [{ name: 'fix', fix: true, run: 'exit 1' }] });
    expect(check(project({ 'rika.config.json': fix, 'a.txt': 'x' }), { all: true })).toBe(true);
    expect(check(project({ 'rika.config.json': config, 'tools/no-bad.js': script, 'bad.txt': 'BAD' }), { all: true })).toBe(
      false,
    );
  });

  test('a fix check leaves a half-staged file alone', () => {
    const rewrite = "for (const f of process.argv.slice(2)) require('fs').writeFileSync(f, 'fixed\\n');";
    const fix = JSON.stringify({ checks: [{ name: 'fix', files: '*.txt', fix: true, run: 'bun fix.js {files}' }] });
    const root = project({ 'rika.config.json': fix, 'fix.js': rewrite, 'full.txt': 'one\n', 'half.txt': 'one\n' });
    git(root, 'add', 'full.txt', 'half.txt');
    writeFileSync(join(root, 'half.txt'), 'two\n');
    expect(check(root)).toBe(true);
    expect(git(root, 'show', ':full.txt')).toBe('fixed\n');
    expect(git(root, 'show', ':half.txt')).toBe('one\n');
    expect(readFileSync(join(root, 'half.txt'), 'utf8')).toBe('two\n');
  });
});

describe('ui', () => {
  const free = () => {
    const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
    const { port } = probe;
    probe.stop(true);
    return port;
  };
  async function until(read, done, ms = 15000) {
    const end = Date.now() + ms;
    for (;;) {
      const value = await read();
      if (done(value)) return value;
      if (Date.now() > end) throw new Error(`timed out: ${JSON.stringify(value)}`);
      await Bun.sleep(100);
    }
  }
  async function page(files) {
    const root = project(files);
    const ui = await createUi(root, { port: 0 });
    const call = (path, post = true) =>
      fetch(`${ui.url}${path}`, post ? { method: 'POST', headers: { 'x-rika': '1' } } : {}).then((r) => r.json());
    return { ui, call, status: () => call('/status', false) };
  }

  test('answers only its own page', async () => {
    const { ui } = await page({});
    expect((await fetch(`${ui.url}/checks/run`, { method: 'POST' })).status).toBe(403);
    expect((await fetch(`${ui.url}/status`, { headers: { host: 'evil.example' } })).status).toBe(403);
    expect((await fetch(`${ui.url}/status`)).status).toBe(200);
    ui.close();
  });

  test('runs one check and shows its result and output', async () => {
    const checks = [
      { name: 'good one', run: 'exit 0' },
      { name: 'bad', run: 'echo broken && exit 1' },
      { name: 'format', run: 'exit 1', fix: true },
    ];
    const { ui, call, status } = await page({ 'rika.config.json': JSON.stringify({ checks }), 'a.txt': 'x' });
    await call(`/check/${encodeURIComponent('good one')}/run`);
    await call('/check/bad/run');
    const done = await until(status, (s) => s.checks.slice(0, 2).every((c) => c.code !== null));
    expect(done.checks.map((c) => [c.name, c.code, c.fix])).toEqual([['good one', 0, false], ['bad', 1, false], ['format', null, true]]);
    expect(await fetch(`${ui.url}/check/bad/log`).then((r) => r.text())).toContain('broken');
    ui.close();
  });

  test('starts a server, sees its port, stops it', async () => {
    const port = free();
    const servers = [{ name: 'web', run: 'bun serve.js', ports: [port] }];
    const serve = `Bun.serve({ hostname: '127.0.0.1', port: ${port}, fetch: () => new Response('hi') }); require('fs').writeSync(1, 'listening\\n');`;
    const { ui, call, status } = await page({ 'rika.config.json': JSON.stringify({ servers }), 'serve.js': serve });
    try {
      await call('/server/web/start');
      await until(status, (s) => s.servers[0].up);
      await until(() => fetch(`${ui.url}/server/web/log`).then((r) => r.text()), (log) => log.includes('listening'));
    } finally {
      await call('/server/web/stop');
    }
    await until(status, (s) => !s.servers[0].up && !s.servers[0].started);
    ui.close();
  }, 30000);
});

describe('team', () => {
  const commit = (root) => {
    git(root, 'add', '-A');
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'start');
  };

  test('stops an edit of a file another session claimed in the same worktree', () => {
    const root = project({ 'a.ts': '', 'b.ts': '' });
    commit(root);
    sessionStart(root, 'one');
    sessionStart(root, 'two');
    expect(claim(root, 'one', join(root, 'a.ts'))).toBeNull();
    expect(claim(root, 'one', join(root, 'a.ts'))).toBeNull();
    expect(claim(root, 'two', join(root, 'a.ts'))).toContain('a.ts is being edited by another agent session');
    expect(claim(root, 'two', join(root, 'b.ts'))).toBeNull();
    expect(claim(root, 'two', join(tmpdir(), 'outside.ts'))).toBeNull();
    expect(context(root, { session: 'two' })).toContain('one on main (this worktree), active 0 min ago: a.ts');
    sessionEnd(root, 'one');
    expect(claim(root, 'two', join(root, 'a.ts'))).toBeNull();
  });

  test('a released file is free again', () => {
    const root = project({ 'a.ts': '' });
    commit(root);
    claim(root, 'one', 'a.ts');
    expect(teamCli(root, ['release', 'a.ts'])).toBe('released 1 claim(s)');
    expect(claim(root, 'two', 'a.ts')).toBeNull();
  });

  test('the pre-edit hook exits 2 on a claimed file', () => {
    const root = project({ 'a.ts': '' });
    commit(root);
    const run = (session) =>
      spawnSync(process.execPath, [join(import.meta.dirname, '..', 'bin', 'rika.mjs'), 'hook', 'pre-edit'], {
        cwd: root,
        input: JSON.stringify({ session_id: session, cwd: root, tool_name: 'Edit', tool_input: { file_path: join(root, 'a.ts') } }),
        encoding: 'utf8',
      });
    expect(run('one').status).toBe(0);
    const second = run('two');
    expect(second.status).toBe(2);
    expect(second.stderr).toContain('a.ts is being edited');
  });

  test('a worktree of its own, with its own ports, and claims that do not block across worktrees', () => {
    const root = project({ 'a.ts': '', 'rika.config.json': '{ "servers": [{ "name": "web", "run": "x --port {port}", "ports": [5000] }] }' });
    commit(root);
    const out = workStart(root, 'feature');
    expect(out).toContain('branch   work/feature');
    expect(out).toContain('ports    +10');
    const tree = `${root}.feature`;
    made.push(tree);
    expect(portOffset(findRoot(tree))).toBe(10);
    expect(command(findRoot(tree), { run: 'x --port {port}', ports: [5000] })).toBe('x --port 5010');
    expect(workList(root)).toContain('work/feature');
    expect(claim(root, 'one', join(root, 'a.ts'))).toBeNull();
    expect(claim(findRoot(tree), 'two', join(tree, 'a.ts'))).toBeNull();
    expect(teamSummary(root, 'one')).toContain('Edited in more than one worktree (merge with care): a.ts');
    expect(workDone(root, 'feature')).toContain('removed');
  }, 30000);
});

describe('merge', () => {
  const commitAll = (dir, message) => {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', message);
  };

  test('finds conflicts early, merges only clean work whose checks pass', () => {
    const root = project({
      'a.txt': 'one\n',
      'b.txt': 'one\n',
      'no-bad.js': "process.exit(require('fs').readFileSync('a.txt', 'utf8').includes('BAD') ? 1 : 0);",
      'rika.config.json': '{ "checks": [{ "name": "no BAD", "run": "bun no-bad.js" }] }',
    });
    git(root, 'config', 'user.name', 't');
    git(root, 'config', 'user.email', 't@t');
    commitAll(root, 'start');
    workStart(root, 'x');
    workStart(root, 'y');
    const [x, y] = [`${root}.x`, `${root}.y`];
    made.push(x, y);

    writeFileSync(join(x, 'a.txt'), 'x\n');
    commitAll(x, 'x changes a');
    writeFileSync(join(y, 'a.txt'), 'y\n');
    commitAll(y, 'y changes a');
    expect(conflictsCli(root)).toBe('work/x <> work/y: a.txt');
    expect(changes(root).map((c) => [c.branch, c.ahead, c.files.map((f) => f.path)])).toEqual([
      ['work/x', 1, ['a.txt']],
      ['work/y', 1, ['a.txt']],
    ]);

    expect(workMerge(root, 'x')).toContain('merged work/x into main');
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('x\n');
    expect(() => workMerge(root, 'y')).toThrow('conflicts with main in: a.txt');

    writeFileSync(join(y, 'a.txt'), 'BAD\n');
    expect(() => workMerge(root, 'y')).toThrow('uncommitted changes');
    spawnSync('git', ['checkout', '--', 'a.txt'], { cwd: y });
    spawnSync('git', ['reset', '-q', '--hard', 'main'], { cwd: y });
    writeFileSync(join(y, 'b.txt'), 'BAD\n');
    writeFileSync(join(y, 'a.txt'), 'BAD\n');
    commitAll(y, 'bad');
    expect(() => workMerge(root, 'y')).toThrow('the checks fail on work/y');
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('x\n');
  }, 60000);
});

describe('notes, cache, exclusive files', () => {
  test('a note reaches the overview and the task', () => {
    const root = project({});
    createTask(root, { title: 'login' });
    expect(noteCli(root, ['the', 'API', 'is', 'v2', '--task', '1'])).toBe('noted on main and TASK-001');
    expect(context(root)).toContain('main TASK-001: the API is v2');
    expect(taskCli(root, ['view', '1'])).toContain('## Notes\nthe API is v2');
  });

  test('a check that passed on the same files is not run again', () => {
    const counter = "const f = 'runs.txt', fs = require('fs'); fs.appendFileSync(require('os').tmpdir() + '/' + process.argv[2], 'x');";
    const id = `rika-cache-${Date.now()}`;
    const root = project({ 'count.js': counter, 'a.txt': '1', 'rika.config.json': JSON.stringify({ checks: [{ name: 'c', run: `bun count.js ${id}` }] }) });
    const runs = () => (existsSync(join(tmpdir(), id)) ? readFileSync(join(tmpdir(), id), 'utf8').length : 0);
    check(root, { all: true });
    check(root, { all: true });
    expect(runs()).toBe(1);
    writeFileSync(join(root, 'a.txt'), '22');
    check(root, { all: true });
    expect(runs()).toBe(2);
    check(root, { all: true, cache: false });
    expect(runs()).toBe(3);
    rmSync(join(tmpdir(), id), { force: true });
  });

  test('an exclusive file is one session at a time across worktrees', () => {
    const root = project({ 'bun.lock': '', 'a.ts': '' });
    git(root, 'add', '-A');
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'start');
    workStart(root, 'other');
    const tree = `${root}.other`;
    made.push(tree);
    expect(claim(root, 'one', join(root, 'bun.lock'), { exclusive: ['bun.lock'] })).toBeNull();
    expect(claim(findRoot(tree), 'two', join(tree, 'bun.lock'), { exclusive: ['bun.lock'] })).toContain('exclusive file');
    expect(claim(findRoot(tree), 'two', join(tree, 'a.ts'), { exclusive: ['bun.lock'] })).toBeNull();
  }, 30000);

  test("the main worktree's exclusive list holds in a worktree with an older config", () => {
    const root = project({ 'bun.lock': '' });
    git(root, 'add', '-A');
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'start');
    workStart(root, 'old');
    const tree = `${root}.old`;
    made.push(tree);
    writeFileSync(join(root, 'rika.config.json'), '{ "team": { "exclusive": ["bun.lock"] } }');
    const edit = (session, dir) =>
      spawnSync(process.execPath, [join(import.meta.dirname, '..', 'bin', 'rika.mjs'), 'hook', 'pre-edit'], {
        cwd: dir,
        input: JSON.stringify({ session_id: session, cwd: dir, tool_name: 'Edit', tool_input: { file_path: join(dir, 'bun.lock') } }),
        encoding: 'utf8',
      });
    expect(edit('one', root).status).toBe(0);
    const second = edit('two', tree);
    expect(second.status).toBe(2);
    expect(second.stderr).toContain('exclusive file');
  }, 30000);
});

describe('tests and mcp', () => {
  test('reads the failures of bun test, Jest, cargo and pytest', () => {
    const bun = 'a.test.ts:\n(pass) adds\nerror: expect(received).toBe(expected)\n      at <anonymous> (src/sum.test.ts:12:5)\n(fail) sums > negatives [0.4ms]\n 1 pass\n 1 fail';
    expect(parseFailures(bun)).toEqual([
      { name: 'sums > negatives', at: 'src/sum.test.ts:12', detail: 'error: expect(received).toBe(expected)\n      at <anonymous> (src/sum.test.ts:12:5)' },
    ]);
    expect(parseFailures('  ✕ renders the title (12 ms)\n    at Object.<anonymous> (src/App.test.jsx:8:3)')[0]).toMatchObject({ name: 'renders the title', at: 'src/App.test.jsx:8' });
    expect(parseFailures('test rules::deal ... FAILED')[0].name).toBe('rules::deal');
    expect(parseFailures('FAILED tests/test_a.py::test_b - assert 1 == 2')[0]).toMatchObject({ name: 'tests/test_a.py::test_b', detail: 'assert 1 == 2' });
  });

  test('rika test keeps the last run', () => {
    const root = project({
      'fake-test.js': "console.log('(fail) one [1ms]'); process.exit(1);",
      'rika.config.json': JSON.stringify({ test: { run: 'bun fake-test.js' } }),
    });
    const { text, ok } = testCli(root, []);
    expect(ok).toBe(false);
    expect(text).toContain('- one');
    expect(testCli(root, ['--failed']).text).toBe(text);
  });

  test('the MCP server lists its tools and runs one', () => {
    const root = project({});
    expect(handle(root, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }).result.serverInfo.name).toBe('rika');
    expect(handle(root, { jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
    expect(handle(root, { jsonrpc: '2.0', id: 2, method: 'tools/list' }).result.tools.map((t) => t.name)).toContain('task');
    const added = handle(root, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'task', arguments: { action: 'add', title: 'via mcp' } } });
    expect(added.result).toEqual({ content: [{ type: 'text', text: 'created TASK-001 [To Do] via mcp' }], isError: false });
    expect(handle(root, { jsonrpc: '2.0', id: 4, method: 'nope' }).error.code).toBe(-32601);
  });

  test('doctor finds a broken config', () => {
    const root = project({ 'rika.config.json': '{ "checks": [{ "name": "x" }], "servers": [{ "name": "s", "run": "x", "ports": ["80"] }] }' });
    const { text, ok } = doctor(root);
    expect(ok).toBe(false);
    expect(text).toContain('FAIL rika.config.json: checks[0] needs a "name" and a "run"');
    expect(text).toContain('servers[0].ports must be a list of port numbers');
  });
});

describe('tasks', () => {
  test('two agents never take the same task', () => {
    const root = project({});
    createTask(root, { title: 'low one', priority: 'low' });
    createTask(root, { title: 'urgent', priority: 'high' });
    expect(takeTask(root, 'ann').title).toBe('urgent');
    expect(takeTask(root, 'bob').title).toBe('low one');
    expect(takeTask(root, 'cid')).toBeNull();
    expect(() => takeTask(root, 'cid', { id: 2 })).toThrow('TASK-002 is taken by ann');
    expect(taskCli(root, ['list'])).toBe('TASK-001 [In Progress] LOW low one @bob\nTASK-002 [In Progress] HIGH urgent @ann');
  });

  test('done, archive, and the tasks of the main worktree', () => {
    const root = project({});
    taskCli(root, ['add', '--title', 'write docs', '--ac', 'README']);
    expect(taskCli(root, ['edit', '1', '--check', '1'])).toBe('updated TASK-001 [To Do] write docs (ac 1/1)');
    taskCli(root, ['done', '1', '--summary', 'written']);
    expect(taskCli(root, ['archive'])).toBe('archived TASK-001');
    expect(taskCli(root, ['list', '--all'])).toBe('TASK-001 [Done] write docs (ac 1/1) (archived)');
    expect(taskCli(root, ['add', '--title', 'next'])).toBe('created TASK-002 [To Do] next');
    expect(existsSync(join(root, '.rika/tasks/open.json'))).toBe(true);
  });
});

describe('plugins', () => {
  const repo = join(import.meta.dirname, '..');
  const market = JSON.parse(readFileSync(join(repo, '.claude-plugin/marketplace.json'), 'utf8'));

  test('every plugin names files that exist, with a description', () => {
    expect(market.plugins.length).toBeGreaterThan(0);
    for (const plugin of market.plugins) {
      expect(plugin.name).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(plugin.source).toBe('./');
      for (const field of ['commands', 'agents', 'skills']) {
        for (const path of plugin[field] ?? []) {
          expect(path.startsWith('./')).toBe(true);
          expect(existsSync(join(repo, path))).toBe(true);
          const files = path.endsWith('.md')
            ? [path]
            : [...new Bun.Glob('**/*.md').scanSync({ cwd: join(repo, path) })].map((file) => join(path, file));
          expect(files.length).toBeGreaterThan(0);
          for (const file of files) expect(readFileSync(join(repo, file), 'utf8')).toMatch(/^---\n[\s\S]*description: .+\n[\s\S]*---\n/);
        }
      }
    }
  });

  // A fixed version keeps installed users on their cached copy until it changes; without one, updates follow commits.
  test('no plugin pins a version', () => {
    for (const plugin of market.plugins) expect(plugin.version).toBeUndefined();
  });

  test('every hook runs a hook event rika knows', () => {
    const source = readFileSync(join(repo, 'src/hook.mjs'), 'utf8');
    for (const plugin of market.plugins) {
      for (const groups of Object.values(plugin.hooks ?? {})) {
        for (const hook of groups.flatMap((group) => group.hooks)) {
          const event = hook.command.match(/hook ([a-z-]+)$/)?.[1];
          expect(source).toContain(`event === '${event}'`);
          expect(hook.command).toContain('${CLAUDE_PLUGIN_ROOT}/bin/rika.mjs');
        }
      }
    }
  });
});

describe('init', () => {
  test('creates the files once and never overwrites', () => {
    const root = project({ 'package.json': '{ "name": "demo", "scripts": { "test": "bun test" } }' });
    init(root);
    const config = JSON.parse(readFileSync(join(root, 'rika.config.json'), 'utf8'));
    expect(config.checks.map((c) => c.name)).toEqual(['test']);
    expect(existsSync(join(root, '.claude/agents/scout.md'))).toBe(true);
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toContain('rika context');
    writeFileSync(join(root, 'AGENTS.md'), '# mine');
    expect(init(root)).toContain('skipped  AGENTS.md');
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).toBe('# mine');
    writeFileSync(join(root, 'rika.config.json'), '{}');
    expect(init(root)).toContain('skipped  rika.config.json');
    expect(readFileSync(join(root, 'rika.config.json'), 'utf8')).toBe('{}');
  });

  test('keeps the settings that are already there', () => {
    const mine = { enabledPlugins: { x: true }, hooks: { SessionStart: [{ hooks: [] }], Stop: [] } };
    const next = withContextHook(mine);
    expect(next.enabledPlugins).toEqual({ x: true });
    expect(next.hooks.Stop).toEqual([]);
    expect(next.hooks.SessionStart).toHaveLength(2);
    expect(withContextHook(next)).toBeNull();
  });
});

describe('under Node', () => {
  const rika = join(import.meta.dirname, '..', 'bin', 'rika.mjs');
  const node = Bun.which('node');
  const env = { ...process.env, RIKA_RUNTIME: 'node' };
  const run = (root, ...args) => spawnSync(node, [rika, ...args], { cwd: root, encoding: 'utf8', env });

  test.skipIf(!node)('hands over to Bun where there is one', () => {
    const plain = spawnSync(node, [rika, 'doctor'], { cwd: project({}), encoding: 'utf8', env: { ...process.env, RIKA_RUNTIME: '' } });
    expect(plain.stdout).toContain('ok   bun ');
  });

  test.skipIf(!node)('the commands work without Bun running them', () => {
    const root = project({
      'package.json': '{ "name": "n", "workspaces": ["apps/*"] }',
      'apps/web/package.json': '{}',
      'rika.config.json': JSON.stringify({ checks: [{ name: 'ok', files: '**/*.txt', run: 'exit 0' }] }),
      'a.txt': 'x',
    });
    expect(run(root, 'context').stdout).toContain('Workspaces: apps/web/');
    expect(run(root, 'check', '--all').stdout).toContain('ok: ok');
    expect(run(root, 'doctor').stdout).toContain('node ');
    expect(run(root, 'team').stdout).toContain('No live agent sessions.');
  });

  test.skipIf(!node)('the web page is served', async () => {
    const root = project({});
    const child = Bun.spawn([node, rika, 'ui', '--port', '0', '--no-open'], { cwd: root, env, stdout: 'pipe' });
    try {
      const { value } = await child.stdout.getReader().read();
      const url = new TextDecoder().decode(value).match(/http:\/\/localhost:\d+/)[0];
      expect((await fetch(`${url}/status`)).status).toBe(200);
      expect((await fetch(`${url}/checks/run`, { method: 'POST' })).status).toBe(403);
    } finally {
      child.kill();
    }
  });

  test('init speaks the project’s package manager', () => {
    const root = project({ 'package.json': '{ "scripts": { "test": "x" } }', 'package-lock.json': '{}' });
    expect(packageManager(root)).toBe('npm');
    init(root);
    expect(readFileSync(join(root, '.githooks/pre-commit'), 'utf8')).toContain('exec npx --no-install rika check');
    expect(readFileSync(join(root, 'AGENTS.md'), 'utf8')).not.toContain('bun run');
    expect(JSON.parse(readFileSync(join(root, 'rika.config.json'), 'utf8')).commands.test).toBe('npm run test');
  });

  test('globs match like Bun.Glob', () => {
    const globs = ['**/*.ts', '*.txt', 'src/**', '**/*.{ts,tsx}', 'a?.js', 'apps/*/package.json', '**/[ab].md', 'bun.lock'];
    const paths = ['a.ts', 'src/b.ts', 'src/x/y.tsx', 'c.txt', 'd/c.txt', 'ab.js', 'apps/web/package.json', 'docs/a.md', 'b.md', 'bun.lock', 'src'];
    for (const glob of globs)
      for (const path of paths) expect([glob, path, globToRegExp(glob).test(path)]).toEqual([glob, path, new Bun.Glob(glob).match(path)]);
  });
});

describe('requests notepad and tunnel', () => {
  test('a request stays until it is closed, and is named once before the agent finishes', () => {
    const root = project({});
    const rika = join(import.meta.dirname, '..', 'bin', 'rika.mjs');
    const hook = (event, data) => spawnSync(process.execPath, [rika, 'hook', event], { cwd: root, encoding: 'utf8', input: JSON.stringify(data) });
    expect(hook('prompt', { prompt: 'make the page blue' }).stdout).toContain('rika todo add');
    hook('prompt', { prompt: '<task-notification>done</task-notification>' });
    expect(todoCli(root, ['said'])).toContain('make the page blue');
    expect(todoCli(root, ['said'])).not.toContain('task-notification');
    todoCli(root, ['add', 'page', 'blue']);
    expect(context(root)).toContain('- #1 page blue');
    const stop = hook('todo-stop', {});
    expect([stop.status, stop.stderr.includes('#1 page blue')]).toEqual([2, true]);
    expect(hook('todo-stop', {}).status).toBe(0);
    expect(todoCli(root, ['done', '1'])).toBe('done #1 page blue');
    expect(todoCli(root, [])).toBe('No open requests.');
  });

  test('opens a tunnel for what runs, and closes it', async () => {
    // A stand-in for cloudflared, found first on the PATH.
    const address = "console.log('https://made-up-words.trycloudflare.com'); setTimeout(() => {}, 60000);";
    const root = project({
      'fake.js': address,
      'node_modules/.bin/cloudflared.cmd': '@node "%~dp0..\\..\\fake.js"\r\n',
      'node_modules/.bin/cloudflared': '#!/bin/sh\nexec node "$(dirname "$0")/../../fake.js"\n',
    });
    chmodSync(join(root, 'node_modules/.bin/cloudflared'), 0o755);
    const listener = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response() });
    try {
      expect(await tunnelCli(root, [String(listener.port)])).toContain('https://made-up-words.trycloudflare.com');
      expect(allServers(root).map((s) => s.name)).toEqual([`tunnel-${listener.port}`]);
      expect(await tunnelCli(root, ['stop'])).toContain('stopped');
      expect(allServers(root)).toEqual([]);
    } finally {
      await tunnelCli(root, ['stop']);
      listener.stop(true);
    }
    await expect(tunnelCli(root, ['1'])).rejects.toThrow('nothing is listening on port 1');
  }, 30000);
});

describe('tunnel, test groups, worktree warning', () => {
  test('finds a tunnel’s public address and nothing else', () => {
    const log = 'see https://developers.cloudflare.com/x and https://api.trycloudflare.com\n|  https://two-words.trycloudflare.com  |\nhttp://localhost:5173';
    expect(publicLinks(log)).toEqual(['https://two-words.trycloudflare.com']);
    const root = project({ 'rika.config.json': '{ "servers": [{ "name": "phone", "tunnel": 5173 }] }' });
    expect(command(root, loadConfig(root).servers[0])).toBe('cloudflared tunnel --url http://localhost:5173');
  });

  test('groups the results by file and module', () => {
    const groups = parseResults('a.test.ts:\n(pass) adds [1ms]\n(skip) later\ntest rules::deal ... FAILED\ntest rules::shuffle ... ok');
    expect(groups.map((g) => [g.name, g.passed, g.failed, g.skipped])).toEqual([['rules', 1, 1, 0], ['a.test.ts', 1, 0, 1]]);
  });

  test('warns once when another worktree edits the same file', () => {
    const root = project({ 'a.ts': '' });
    git(root, 'add', '-A');
    git(root, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'start');
    workStart(root, 'other');
    const other = `${root}.other`;
    made.push(other);
    const warnings = [];
    const warn = (text) => warnings.push(text);
    expect(claim(other, 'one', 'a.ts', { warn })).toBeNull();
    expect(claim(root, 'two', 'a.ts', { warn })).toBeNull();
    expect(claim(root, 'two', 'a.ts', { warn })).toBeNull();
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('work/other');
  }, 30000);
});
