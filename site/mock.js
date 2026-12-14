// The demo's stand-in for `rika ui`: answers the page's fetch calls from sample data, in the browser. Every button
// works on that data; nothing runs. The page itself (src/ui.html) is the real one, unchanged.
(() => {
  // A sandboxed frame may refuse storage and dialogs: keep the page working without them.
  try {
    localStorage.getItem('x');
  } catch {
    const store = new Map();
    const memory = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    Object.defineProperty(window, 'localStorage', { value: memory });
  }
  window.confirm = () => true;
  window.Notification = class {
    static permission = 'granted';
    static requestPermission = async () => 'granted';
    constructor(title, { body = '' } = {}) {
      window.toast?.(`🔔 ${title}${body ? ` · ${body}` : ''}`);
    }
  };

  const ROOT = '/home/dev/deep-thought';
  const now = Date.now();
  const min = (m) => now - m * 60_000;
  const iso = (t) => new Date(t).toISOString();
  const idle = () => ({ running: false, stopped: false, code: null, startedAt: null, at: null, fromAll: false });
  const done = (code, at = Date.now(), fromAll = false) => ({ running: false, stopped: false, code, startedAt: at - 2400, at, fromAll });
  const running = () => ({ running: true, stopped: false, code: null, startedAt: Date.now(), at: null, fromAll: false });
  const later = (ms, fn) => setTimeout(fn, ms);

  const db = {
    server: { up: true, started: true, since: min(18), log: 'listening on 4242\nGET / 200 3ms\nGET /answer 200 0ms (cached for 7.5 million years)\nGET /coffee 418 I\'m a teapot\nGET /favicon.ico 404 not all who wander are lost\n' },
    checks: [
      { name: 'typecheck', run: 'tsc --noEmit', fix: false, job: done(0, min(6), true) },
      { name: 'lint', run: 'biome lint {files}', fix: false, job: done(0, min(6), true) },
      { name: 'format', run: 'biome format --write {files}', fix: true, job: idle() },
    ],
    all: done(0, min(6)),
    checkLog: 'typecheck: ok (1.9s)\nlint: ok (0.4s), 0 problems between keyboard and chair\n',
    sessions: [
      { id: 'c0ffee42', branch: 'work/question', root: `${ROOT}.question`, here: false, active: 1, files: ['src/question.ts', 'src/app.ts'] },
      { id: 'deadbeef', branch: 'work/answer', root: `${ROOT}.answer`, here: false, active: 3, files: ['src/answer.ts', 'bun.lock'] },
      { id: '8badf00d', branch: 'main', root: ROOT, here: true, active: 0, files: ['README.md'] },
      { id: 'cafebabe', branch: 'main', root: ROOT, here: true, active: 2, files: [] },
    ],
    notes: [
      { at: iso(min(4)), branch: 'work/answer', task: 'TASK-002', text: 'The answer is 42. It is memoized now; nobody wait another 7.5 million years' },
      { at: iso(min(31)), branch: 'work/question', task: 'TASK-001', text: 'Six by nine is 54 in base 10, but 42 in base 13. Suspicious.' },
    ],
    tasks: [
      { id: 'TASK-001', title: 'Find the Ultimate Question', status: 'In Progress', priority: 'high', assignee: 'question', branch: 'work/question', ac: [{ text: 'rule out "how many roads must a man walk down"', done: true }, { text: 'make six by nine come out as 42', done: false }] },
      { id: 'TASK-002', title: 'Compute the Answer', status: 'Done', priority: 'high', assignee: 'answer', branch: 'work/answer', summary: '42, memoized' },
      { id: 'TASK-003', title: 'Catch the Heisenbug (fails only when nobody is watching)', status: 'To Do', priority: 'medium' },
      { id: 'TASK-004', title: 'Fix the off-by-one error in the release notes', status: 'To Do', priority: 'low' },
      { id: 'TASK-005', title: 'Dark mode: come to the dark side, we have cookies', status: 'To Do' },
    ],
    archived: 3,
    todos: [
      { id: 2, text: 'Make the page sky blue', at: iso(min(47)) },
      { id: 3, text: 'And remember the towel', at: iso(min(12)) },
    ],
    tunnel: { up: true },
    tests: {
      job: idle(),
      last: {
        at: min(5),
        seconds: 1.4,
        command: 'bun test',
        code: 1,
        passed: 41,
        failed: 1,
        groups: [
          { name: 'src/question.test.ts', passed: 2, failed: 1, skipped: 0, tests: [{ name: 'question > asks something', status: 'passed' }, { name: 'question > mentions towels', status: 'passed' }, { name: 'question > six by nine is forty-two', status: 'failed' }] },
          { name: 'src/answer.test.ts', passed: 2, failed: 0, skipped: 1, tests: [{ name: 'answer > is 42', status: 'passed' }, { name: 'answer > is memoized', status: 'passed' }, { name: 'answer > waits 7.5 million years', status: 'skipped' }] },
        ],
        failures: [
          {
            name: 'question > six by nine is forty-two',
            at: 'src/question.test.ts:42',
            detail: 'error: expect(received).toBe(expected)\nExpected: "42"\nReceived: "54"\n      at <anonymous> (src/question.test.ts:42:42)',
          },
        ],
      },
      runs: 0,
    },
    branches: {
      'work/answer': {
        branch: 'work/answer', path: `${ROOT}.answer`, ahead: 2, behind: 0, uncommitted: 0, last: 'Memoize the Answer (4 minutes ago)',
        files: [{ path: 'src/app.ts', added: 6, removed: 1 }, { path: 'src/answer.ts', added: 13, removed: 0 }, { path: 'src/answer.test.ts', added: 42, removed: 0 }],
        task: 'TASK-002', merged: false, job: idle(), log: '',
      },
      'work/question': {
        branch: 'work/question', path: `${ROOT}.question`, ahead: 1, behind: 0, uncommitted: 0, last: 'Try six by nine (31 minutes ago)',
        files: [{ path: 'src/app.ts', added: 4, removed: 1 }, { path: 'src/question.ts', added: 9, removed: 0 }],
        task: 'TASK-001', merged: false, job: idle(), log: '',
      },
    },
  };

  const DIFFS = {
    'work/answer': `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,4 +1,9 @@
 import { serve } from './serve';
-export const routes = ['/'];
+import { answer } from './answer';
+export const routes = ['/', '/answer'];
+
+export function ask() {
+  return answer(); // don't panic
+}
 serve(routes);
diff --git a/src/answer.ts b/src/answer.ts
new file mode 100644
--- /dev/null
+++ b/src/answer.ts
@@ -0,0 +1,7 @@
+let cached: number | undefined;
+
+/** The Answer to the Ultimate Question of Life, the Universe, and Everything. */
+export function answer() {
+  // The first call took 7.5 million years. Never again.
+  return (cached ??= 42);
+}
`,
    'work/question': `diff --git a/src/app.ts b/src/app.ts
--- a/src/app.ts
+++ b/src/app.ts
@@ -1,4 +1,7 @@
 import { serve } from './serve';
-export const routes = ['/'];
+import { question } from './question';
+export const routes = ['/', '/question'];
+export const ultimate = question;
 serve(routes);
diff --git a/src/question.ts b/src/question.ts
new file mode 100644
--- /dev/null
+++ b/src/question.ts
@@ -0,0 +1,5 @@
+/** What do you get if you multiply six by nine? */
+export function question() {
+  // TODO: works on my machine, in base 13
+  return (6 * 9).toString(10);
+}
`,
  };

  const TEST_OUTPUT = (ok) => `bun test v1.4.4

src/answer.test.ts:
(pass) answer > is 42 [0.21ms]
(pass) answer > does not take 7.5 million years twice [0.08ms]
(pass) teapot > refuses to brew coffee with 418 [0.11ms]
...
src/question.test.ts:
${ok ? '(pass) question > six by nine is forty-two [0.30ms]' : 'error: expect(received).toBe(expected)\n\nExpected: "42"\nReceived: "54"\n\n      at <anonymous> (src/question.test.ts:42:42)\n(fail) question > six by nine is forty-two [0.30ms]'}

 ${ok ? 42 : 41} pass
 ${ok ? 0 : 1} fail
Ran 42 tests across 6 files. [1.40s]
`;

  /* ---------- Views, in the shapes `rika ui` sends ---------- */
  const merged = (name) => db.branches[name].merged;
  const otherMerged = (name) => Object.keys(db.branches).some((b) => b !== name && merged(b));
  function conflictsOf(name) {
    return !merged(name) && otherMerged(name) ? ['src/app.ts'] : [];
  }
  function teamConflicts() {
    const open = Object.keys(db.branches).filter((b) => !merged(b));
    const out = [];
    for (const b of open) if (conflictsOf(b).length) out.push({ a: 'main', b, files: conflictsOf(b) });
    if (open.length === 2) out.push({ a: 'work/answer', b: 'work/question', files: ['src/app.ts'] });
    return out;
  }
  function status() {
    const port = (p) => ({ port: p, open: db.server.up });
    return {
      name: 'Deep Thought',
      root: ROOT,
      branch: 'main',
      servers: [
        { name: 'web', run: 'bun run dev --port 4242', cwd: null, ports: [port(4242)], started: db.server.started, up: db.server.up, problem: null },
        { name: 'tunnel-4242', run: 'cloudflared tunnel --url http://localhost:4242', cwd: null, ports: [], started: db.tunnel.up, up: db.tunnel.up, links: db.tunnel.up ? ['https://deep-thought.example'] : [], problem: null },
      ],
      checks: db.checks.map((c) => ({ name: c.name, run: c.run, fix: c.fix, ...c.job })),
      all: db.all,
      todos: db.todos,
      team: {
        worktrees: [
          { branch: 'main', path: ROOT, here: true, offset: 0 },
          ...Object.values(db.branches).map((b, i) => ({ branch: b.branch, path: b.path, here: false, offset: (i + 1) * 10 })),
        ],
        sessions: db.sessions,
        shared: [],
        conflicts: teamConflicts(),
        notes: db.notes,
      },
    };
  }
  const taskById = (id) => db.tasks.find((t) => t.id === id);
  function tasks() {
    return { statuses: ['To Do', 'In Progress', 'Done'], open: db.tasks, archived: db.archived };
  }
  function tests() {
    return { command: 'bun test', run: db.tests.job, last: db.tests.last };
  }
  function changes() {
    return {
      base: 'main',
      branches: Object.values(db.branches).map((b) => {
        const t = taskById(b.task);
        return {
          branch: b.branch,
          path: b.path,
          ahead: b.merged ? 0 : b.ahead,
          behind: otherMerged(b.branch) ? (b.merged ? 1 : 3) : 0,
          files: b.merged ? [] : b.files,
          uncommitted: b.uncommitted,
          conflicts: conflictsOf(b.branch),
          task: t ? { id: t.id, title: t.title, status: t.status } : null,
          last: b.last,
          merge: b.job,
        };
      }),
    };
  }
  function context() {
    const s = status();
    const lines = [
      '# Deep Thought: project overview',
      '## Commands',
      '- dev: `bun run dev`',
      '- test: `bun test`',
      '- typecheck: `tsc --noEmit`',
      '`rika map <folder>` lists each file with its exports; cheaper than opening them.',
      '## Docs',
      '- README.md: Setup, Don\'t Panic, Deploy',
      '- docs/api.md: Answer, Question, Teapot (418)',
      '## Git: main, clean',
      `## Worktrees (${s.team.worktrees.length}; \`rika work list\`)`,
      ...s.team.worktrees.map((w) => `- ${w.branch}: ${w.path}${w.here ? ' (here)' : ''}`),
      '## Other agent sessions (do not edit the files they claimed)',
      ...db.sessions.filter((x) => x.id !== '8badf00d').map((x) => `- ${x.id} on ${x.branch} (${x.here ? 'this worktree' : x.root}), active ${x.active} min ago${x.files.length ? `: ${x.files.join(', ')}` : ''}`),
    ];
    if (s.team.conflicts.length) lines.push('## Branches that would conflict at the merge (`rika work conflicts`)', ...s.team.conflicts.map((c) => `- ${c.a} <> ${c.b}: ${c.files.join(', ')}`));
    lines.push('## Notes left by agents (`rika note`)', ...db.notes.map((n) => `- ${n.at.slice(0, 16).replace('T', ' ')} ${n.branch}${n.task ? ` ${n.task}` : ''}: ${n.text}`));
    const open = db.tasks.filter((t) => t.status !== 'Done');
    lines.push(`## Tasks (\`rika task list\`; take one with \`rika task take --as <name>\`): ${open.filter((t) => t.status === 'To Do').length} waiting`);
    lines.push(...open.map((t) => `- ${t.id} [${t.status}]${t.priority ? ` ${t.priority.toUpperCase()}` : ''} ${t.title}${t.assignee ? ` @${t.assignee}` : ''}`));
    return lines.join('\n');
  }

  /* ---------- Actions ---------- */
  function runChecks(names) {
    const all = names.length > 1;
    for (const c of db.checks) if (names.includes(c.name)) c.job = running();
    if (all) db.all = running();
    db.checkLog = '';
    names.forEach((name, i) =>
      later(700 + i * 700, () => {
        const c = db.checks.find((x) => x.name === name);
        if (!c.job.running) return;
        c.job = done(0, Date.now(), all);
        db.checkLog += `${name}: ok (${(0.4 + Math.random() * 1.6).toFixed(1)}s)\n`;
        if (all && i === names.length - 1) db.all = done(0);
      }),
    );
  }
  function runTests() {
    db.tests.job = running();
    later(1800, () => {
      if (!db.tests.job.running) return;
      db.tests.runs++;
      // The second run passes: as if an agent switched to base 13 in between.
      const ok = db.tests.runs >= 2;
      db.tests.last = ok
        ? {
            at: Date.now(), seconds: 1.3, command: 'bun test', code: 0, passed: 42, failed: 0, failures: [],
            groups: db.tests.last.groups.map((g) => ({ ...g, failed: 0, passed: g.passed + g.failed, tests: g.tests.map((t) => (t.status === 'failed' ? { ...t, status: 'passed' } : t)) })),
          }
        : { ...db.tests.last, at: Date.now() };
      db.tests.job = done(ok ? 0 : 1);
      if (ok) {
        const t = taskById('TASK-001');
        if (t) t.ac = t.ac?.map((a) => ({ ...a, done: true }));
      }
    });
  }
  function merge(name) {
    const b = db.branches[name];
    if (!b || b.merged) throw new Error(`nothing to merge on ${name}`);
    if (conflictsOf(name).length) throw new Error(`${name} conflicts with main in: src/app.ts. Merge main into it there first.`);
    b.job = running();
    b.log = `checks on ${name}:\n`;
    later(600, () => (b.log += 'typecheck: ok (1.8s)\n'));
    later(1100, () => (b.log += 'lint: ok (0.3s)\n'));
    later(1700, () => {
      b.log += `merged ${name} into main (${ROOT})\nWhen that work is over: rika work done ${name.slice(5)}\n`;
      b.merged = true;
      b.job = done(0);
    });
  }

  /* ---------- Routing ---------- */
  const json = (data, code = 200) => new Response(JSON.stringify(data), { status: code, headers: { 'content-type': 'application/json' } });
  const text = (body, code = 200) => new Response(body, { status: code, headers: { 'content-type': 'text/plain' } });

  async function route(input, init = {}) {
    // A fixed base: the page may live at a data:, file: or sandboxed address.
    const url = new URL(typeof input === 'string' ? input : input.url, 'http://demo.rika/');
    const post = (init.method ?? 'GET').toUpperCase() === 'POST';
    const body = init.body ? JSON.parse(init.body) : {};
    const [area, name, action] = url.pathname.split('/').slice(1).map(decodeURIComponent);
    const branch = url.searchParams.get('branch') ?? '';
    await new Promise((r) => setTimeout(r, 60));

    if (url.pathname === '/status') return json(status());
    if (url.pathname === '/context') return text(context());
    if (url.pathname === '/tasks' && !post) return json(tasks());
    if (url.pathname === '/tests') return json(tests());
    if (url.pathname === '/changes') return json(changes());
    if (url.pathname === '/changes/diff') return text(DIFFS[branch] ?? '');
    if (url.pathname === '/changes/log') return text(db.branches[branch]?.log ?? '');
    if (url.pathname === '/tests/log') return text(db.tests.job.running ? 'bun test v1.4.4\n' : TEST_OUTPUT(db.tests.last.code === 0));
    if (url.pathname === '/checks/log') return text(db.checkLog);
    if (area === 'check' && action === 'log') return text(db.checkLog.split('\n').filter((l) => l.startsWith(`${name}:`)).join('\n'));
    if (area === 'server' && action === 'log') return text(name === 'web' ? db.server.log : 'Your quick tunnel has been created: https://deep-thought.example (a demo: it leads nowhere)\n');

    if (!post) return text('Not found', 404);
    if (area === 'todo') db.todos = db.todos.filter((t) => String(t.id) !== name);
    else if (area === 'server' && name !== 'web') db.tunnel.up = action === 'start';
    else if (area === 'tasks') {
      if (!name) {
        const next = `TASK-${String(db.tasks.length + db.archived + 1).padStart(3, '0')}`;
        db.tasks.push({ id: next, title: body.title || 'New task', status: 'To Do', priority: body.priority || undefined });
      } else if (name === 'archive') {
        db.archived += db.tasks.filter((t) => t.status === 'Done').length;
        db.tasks = db.tasks.filter((t) => t.status !== 'Done');
      } else {
        const t = taskById(name);
        for (const [k, v] of Object.entries(body)) if (v !== undefined) t[k] = v === '' ? undefined : v;
      }
      return json(tasks());
    }
    if (url.pathname === '/checks/run') runChecks(db.checks.filter((c) => !c.fix).map((c) => c.name));
    else if (url.pathname === '/checks/stop') {
      for (const c of db.checks) if (c.job.running) c.job = { ...c.job, running: false, stopped: true, at: Date.now() };
      db.all = { ...db.all, running: false, stopped: true, at: Date.now() };
    } else if (area === 'check' && action === 'run') runChecks([name]);
    else if (area === 'check' && action === 'stop') {
      const c = db.checks.find((x) => x.name === name);
      c.job = { ...c.job, running: false, stopped: true, at: Date.now() };
    } else if (area === 'server' && action === 'start') {
      db.server.started = true;
      db.server.log += '\n$ bun run dev --port 4242\n';
      later(1200, () => {
        db.server.up = true;
        db.server.log += 'listening on 4242\nall your base are belong to us\n';
      });
    } else if (area === 'server' && action === 'stop') {
      db.server.up = false;
      db.server.started = false;
      db.server.log += 'stopped. So long, and thanks for all the requests\n';
    } else if (url.pathname === '/tests/run') {
      runTests();
      return json(tests());
    } else if (url.pathname === '/tests/stop') {
      db.tests.job = { ...db.tests.job, running: false, stopped: true, at: Date.now() };
      return json(tests());
    } else if (url.pathname === '/changes/merge') {
      try {
        merge(branch);
      } catch (error) {
        return text(error.message, 400);
      }
      return json(changes());
    } else return text('Not found', 404);
    return json(status());
  }

  window.fetch = (input, init) => route(input, init).catch((error) => text(error.message, 400));
})();
