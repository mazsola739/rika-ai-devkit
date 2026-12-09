// `rika task`: the project's tasks. Open tasks are one JSON file, archived ones
// one per line, in .rika/tasks of the main worktree, so every worktree sees the same board and it is committed.
// `take` gives an agent the next free task under the shared lock, so two agents never take the same one.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from './config.mjs';
import { locked, mainRoot, writeAtomic } from './state.mjs';

export const STATUSES = ['To Do', 'In Progress', 'Done'];
export const PRIORITIES = ['high', 'medium', 'low'];
const FIELDS = ['id', 'title', 'status', 'priority', 'labels', 'assignee', 'branch', 'created', 'updated', 'description', 'ac', 'notes', 'summary'];

const isEmpty = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
const clean = (task) => Object.fromEntries(FIELDS.filter((k) => !isEmpty(task[k])).map((k) => [k, task[k]]));
const number = (id) => Number(String(id).replace(/^TASK-/i, ''));
const byId = (a, b) => number(a.id) - number(b.id);
export const normalizeId = (id) => `TASK-${String(number(id)).padStart(3, '0')}`;
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

export function taskDir(root) {
  return join(mainRoot(root), loadConfig(root).tasks ?? '.rika/tasks');
}
const files = (root) => ({ open: join(taskDir(root), 'open.json'), archive: join(taskDir(root), 'archive.jsonl') });

export function readOpen(root) {
  const { open } = files(root);
  return existsSync(open) ? JSON.parse(readFileSync(open, 'utf8')) : [];
}
export function readArchive(root) {
  const { archive } = files(root);
  return existsSync(archive)
    ? readFileSync(archive, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];
}
const writeOpen = (root, tasks) => writeAtomic(files(root).open, `${JSON.stringify(tasks.map(clean).sort(byId), null, 2)}\n`);
const writeArchive = (root, tasks) =>
  writeAtomic(files(root).archive, `${[...tasks].sort(byId).map((t) => JSON.stringify(clean(t))).join('\n')}\n`);

/** Every change goes through the lock, so the CLI, the web page and every agent never lose each other's writes. */
const change = (root, fn) => locked(root, () => fn(readOpen(root)));

export function createTask(root, fields) {
  if (!fields.title) throw new Error('a task needs a title');
  if (fields.priority && !PRIORITIES.includes(fields.priority)) throw new Error(`priority: ${PRIORITIES.join(', ')}`);
  return change(root, (tasks) => {
    const top = Math.max(0, ...[...tasks, ...readArchive(root)].map((t) => number(t.id)));
    const task = { status: 'To Do', ...fields, id: normalizeId(top + 1), created: now(), updated: now() };
    writeOpen(root, [...tasks, task]);
    return task;
  });
}

export function updateTask(root, id, changes) {
  if (changes.status && !STATUSES.includes(changes.status)) throw new Error(`status: ${STATUSES.join(', ')}`);
  if (changes.priority && !PRIORITIES.includes(changes.priority)) throw new Error(`priority: ${PRIORITIES.join(', ')}`);
  return change(root, (tasks) => {
    const task = tasks.find((t) => t.id === normalizeId(id));
    if (!task) throw new Error(`no open task ${normalizeId(id)}`);
    const given = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
    Object.assign(task, given, { id: task.id, updated: now() });
    writeOpen(root, tasks);
    return task;
  });
}

const RANK = { high: 0, medium: 1, low: 2 };

/** Gives `who` a task: the one named, or the free To Do task of the highest priority. Null when none is free. */
export function takeTask(root, who, { id, branch } = {}) {
  return change(root, (tasks) => {
    let task;
    if (id) {
      task = tasks.find((t) => t.id === normalizeId(id));
      if (!task) throw new Error(`no open task ${normalizeId(id)}`);
      if (task.assignee && task.assignee !== who && task.status === 'In Progress')
        throw new Error(`${task.id} is taken by ${task.assignee}`);
    } else {
      task = tasks
        .filter((t) => t.status === 'To Do' && !t.assignee)
        .sort((a, b) => (RANK[a.priority] ?? 1) - (RANK[b.priority] ?? 1) || byId(a, b))[0];
      if (!task) return null;
    }
    Object.assign(task, { status: 'In Progress', assignee: who, branch, updated: now() });
    writeOpen(root, tasks);
    return task;
  });
}

export function archiveTasks(root, ids) {
  return change(root, (tasks) => {
    const wanted = new Set(ids.map(normalizeId));
    const moving = tasks.filter((t) => wanted.has(t.id) || (!ids.length && t.status === 'Done'));
    if (!moving.length) return [];
    writeArchive(root, [...readArchive(root), ...moving]);
    writeOpen(root, tasks.filter((t) => !moving.includes(t)));
    return moving.map((t) => t.id);
  });
}

export const line = (t) =>
  `${t.id} [${t.status}]${t.priority ? ` ${t.priority.toUpperCase()}` : ''} ${t.title}${t.assignee ? ` @${t.assignee}` : ''}${
    t.ac?.length ? ` (ac ${t.ac.filter((c) => c.done).length}/${t.ac.length})` : ''
  }`;

function show(t) {
  const out = [`# ${t.id} ${t.title}`, `status: ${t.status}${t.priority ? ` · priority: ${t.priority}` : ''}`];
  if (t.assignee) out.push(`assignee: ${t.assignee}${t.branch ? ` · branch: ${t.branch}` : ''}`);
  if (t.labels?.length) out.push(`labels: ${t.labels.join(', ')}`);
  if (t.description) out.push('', '## Description', t.description);
  if (t.ac?.length) out.push('', '## Acceptance criteria', ...t.ac.map((c, i) => `- [${c.done ? 'x' : ' '}] ${i + 1}. ${c.text}`));
  if (t.notes) out.push('', '## Notes', t.notes);
  if (t.summary) out.push('', '## Summary', t.summary);
  return out.join('\n');
}

/** For the overview: what is in progress and how much waits. Empty without tasks. */
export function taskSummary(root) {
  let tasks;
  try {
    tasks = readOpen(root);
  } catch {
    return '';
  }
  if (!tasks.length) return '';
  const doing = tasks.filter((t) => t.status === 'In Progress');
  const waiting = tasks.filter((t) => t.status === 'To Do' && !t.assignee).length;
  const out = [`## Tasks (\`rika task list\`; take one with \`rika task take --as <name>\`): ${waiting} waiting`];
  out.push(...doing.slice(0, 10).map((t) => `- ${line(t)}`));
  return out.join('\n');
}

const HELP = `Usage: rika task <command>
  list [--status S] [--all]       open tasks, one line each (--all: the archive too)
  view ID
  add --title T [--priority high|medium|low] [--label L]... [--desc D] [--ac TEXT]...
  edit ID [--title T] [--status S] [--priority P] [--desc D] [--ac TEXT]... [--check N,N] [--notes TEXT] [--summary TEXT]
  take [ID] --as NAME [--branch B] the given or the next free task: In Progress, assigned to NAME
  done ID [--summary TEXT]
  archive [ID...]                  the given tasks, or every Done one
Statuses: ${STATUSES.join(', ')}.`;

export function taskCli(root, argv) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      title: { type: 'string' },
      status: { type: 'string' },
      priority: { type: 'string' },
      label: { type: 'string', multiple: true },
      desc: { type: 'string' },
      ac: { type: 'string', multiple: true },
      check: { type: 'string' },
      notes: { type: 'string' },
      summary: { type: 'string' },
      as: { type: 'string' },
      branch: { type: 'string' },
      all: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, ...args] = positionals;
  if (!command || values.help) return HELP;
  if (command === 'list') {
    const open = readOpen(root).filter((t) => !values.status || t.status === values.status);
    const old = values.all ? readArchive(root).map((t) => `${line(t)} (archived)`) : [];
    return [...open.map(line), ...old].join('\n') || '(no open tasks)';
  }
  if (command === 'view') {
    const task = [...readOpen(root), ...readArchive(root)].find((t) => t.id === normalizeId(args[0] ?? ''));
    if (!task) throw new Error(`no task ${args[0]}`);
    return show(task);
  }
  if (command === 'add') {
    const task = createTask(root, {
      title: values.title,
      priority: values.priority,
      labels: values.label,
      description: values.desc,
      ac: (values.ac ?? []).map((text) => ({ text, done: false })),
    });
    return `created ${line(task)}`;
  }
  if (command === 'edit') {
    const task = readOpen(root).find((t) => t.id === normalizeId(args[0] ?? ''));
    if (!task) throw new Error(`no open task ${args[0]}`);
    const changes = {};
    for (const [from, to] of [['title', 'title'], ['status', 'status'], ['priority', 'priority'], ['desc', 'description'], ['summary', 'summary']])
      if (values[from]) changes[to] = values[from];
    if (values.label) changes.labels = values.label;
    if (values.notes) changes.notes = task.notes ? `${task.notes}\n\n${values.notes}` : values.notes;
    if (values.ac || values.check) {
      const on = (values.check ?? '').split(',').filter(Boolean).map((n) => Number(n) - 1);
      changes.ac = [
        ...(task.ac ?? []).map((c, i) => ({ ...c, done: c.done || on.includes(i) })),
        ...(values.ac ?? []).map((text) => ({ text, done: false })),
      ];
    }
    return `updated ${line(updateTask(root, args[0], changes))}`;
  }
  if (command === 'take') {
    if (!values.as) throw new Error('say who takes it: --as <name>');
    const task = takeTask(root, values.as, { id: args[0], branch: values.branch });
    return task ? `took ${line(task)}\n\n${show(task)}` : 'No free task: every To Do task is taken.';
  }
  if (command === 'done') return `updated ${line(updateTask(root, args[0] ?? '', { status: 'Done', summary: values.summary }))}`;
  if (command === 'archive') {
    const ids = archiveTasks(root, args);
    return ids.length ? `archived ${ids.join(', ')}` : 'nothing to archive';
  }
  throw new Error(`unknown: rika task ${command}\n${HELP}`);
}
