// `rika mcp`: the rika commands as MCP tools over stdio (JSON-RPC, one message per line), for any MCP client:
// Claude Code, Cursor, VS Code, and others. Each tool runs `rika` in a child process, so nothing a command prints can
// break the protocol on stdout, and its short text output is the tool's result.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { findRoot } from './config.mjs';

const RIKA = join(import.meta.dirname, '..', 'bin', 'rika.mjs');
const VERSION = '0.1.0';

const str = (description) => ({ type: 'string', description });
const tool = (name, description, properties = {}, required = []) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required, additionalProperties: false },
});

export const TOOLS = [
  tool('context', 'Short project overview: commands, docs, git state, other agent sessions, conflicts, notes, tasks. Read it first.'),
  tool('map', 'One line per file with its exported names, for folders or files; cheaper than opening them.', { paths: { type: 'array', items: { type: 'string' }, description: 'folders or files, from the repository root' } }, ['paths']),
  tool('check', "Run the project's checks (rika.config.json).", {
    mode: { type: 'string', enum: ['changed', 'all', 'staged'], description: 'changed: files changed since the last commit (default); all: every file; staged: the pre-commit' },
    only: str('run only the check of this name'),
    no_cache: { type: 'boolean', description: 'run even if it passed on these same files before' },
  }),
  tool('test', 'Run the tests and get only the failures with file:line and the reason.', { failed_only: { type: 'boolean', description: 'show the last run without running' } }),
  tool('server', 'The dev servers of rika.config.json. ensure starts one unless it runs (whoever started it) and returns its address.', {
    action: { type: 'string', enum: ['list', 'ensure', 'stop', 'log'] },
    name: str('the server, for ensure, stop and log'),
  }, ['action']),
  tool('work', 'Worktrees: one folder and branch per piece of work, with its own ports.', {
    action: { type: 'string', enum: ['list', 'start', 'done', 'conflicts', 'merge'] },
    name: str('the work name, for start, done and merge'),
  }, ['action']),
  tool('team', 'Live agent sessions on this repository and the files they claimed; release frees files of a gone session.', {
    action: { type: 'string', enum: ['status', 'release'] },
    paths: { type: 'array', items: { type: 'string' } },
  }),
  tool('task', 'The task board. take gives the named task or the next free one; two sessions never get the same task.', {
    action: { type: 'string', enum: ['list', 'view', 'take', 'add', 'done'] },
    id: str('the task id, for view, take (optional) and done'),
    as: str('who takes it, for take: your branch or name'),
    title: str('for add'),
    priority: { type: 'string', enum: ['high', 'medium', 'low'] },
    description: str('for add'),
    summary: str('for done: what was done'),
  }, ['action']),
  tool('note', 'Leave a short handoff note for the next agent session (a decision, a trap, what is half done).', { text: str('the note'), task: str('also add it to this task') }, ['text']),
  tool('doctor', 'Is everything set up: bun, git, the config, the hooks.'),
];

/** The rika command line for a tool call. */
export function argsFor(name, a = {}) {
  const opt = (flag, value) => (value === undefined || value === '' ? [] : [flag, String(value)]);
  switch (name) {
    case 'context':
    case 'doctor':
      return [name];
    case 'map':
      return ['map', ...(a.paths?.length ? a.paths : ['.'])];
    case 'check':
      return ['check', ...(a.mode === 'all' ? ['--all'] : a.mode === 'staged' ? [] : ['--changed']), ...opt('--only', a.only), ...(a.no_cache ? ['--no-cache'] : [])];
    case 'test':
      return ['test', ...(a.failed_only ? ['--failed'] : [])];
    case 'server':
      return ['server', a.action, ...(a.name ? [a.name] : [])];
    case 'work':
      return ['work', a.action, ...(a.name ? [a.name] : [])];
    case 'team':
      return ['team', a.action ?? 'status', ...(a.action === 'release' ? (a.paths ?? []) : [])];
    case 'note':
      return ['note', a.text ?? '', ...opt('--task', a.task)];
    case 'task':
      if (a.action === 'add') return ['task', 'add', ...opt('--title', a.title), ...opt('--priority', a.priority), ...opt('--desc', a.description)];
      if (a.action === 'take') return ['task', 'take', ...(a.id ? [a.id] : []), ...opt('--as', a.as ?? 'agent')];
      if (a.action === 'done') return ['task', 'done', a.id ?? '', ...opt('--summary', a.summary)];
      if (a.action === 'view') return ['task', 'view', a.id ?? ''];
      return ['task', 'list'];
    default:
      throw new Error(`unknown tool ${name}`);
  }
}

export function callTool(root, name, args) {
  const result = spawnSync(process.execPath, [RIKA, ...argsFor(name, args)], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() || '(no output)';
  return { content: [{ type: 'text', text }], isError: result.status !== 0 };
}

export function handle(root, message) {
  const { id, method, params } = message;
  if (id === undefined) return null; // a notification
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize')
    return reply({
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'rika', version: VERSION },
      instructions: 'Project tools for AI agents. Call context first. Use server ensure instead of starting dev servers yourself.',
    });
  if (method === 'ping') return reply({});
  if (method === 'tools/list') return reply({ tools: TOOLS });
  if (method === 'tools/call') {
    if (!TOOLS.some((t) => t.name === params?.name)) return { jsonrpc: '2.0', id, error: { code: -32602, message: `unknown tool ${params?.name}` } };
    return reply(callTool(root, params.name, params.arguments ?? {}));
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
}

export function mcp() {
  const root = findRoot(process.env.CLAUDE_PROJECT_DIR ?? process.cwd());
  const lines = createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    if (!line.trim()) return;
    let response;
    try {
      response = handle(root, JSON.parse(line));
    } catch (error) {
      response = { jsonrpc: '2.0', id: null, error: { code: -32700, message: error.message } };
    }
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  });
  return new Promise((done) => lines.on('close', done));
}
