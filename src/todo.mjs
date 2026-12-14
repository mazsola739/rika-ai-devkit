// `rika todo`: the requests notepad. What the user asks in the middle of other work is easy to lose, so it is written
// down twice: every message word for word (by the rika-todo plugin's hook), and each request as an open item the
// agent closes when it is done. Before the agent finishes, the hook names what is still open. It all stays on this
// machine, in the shared state (.git/rika): nothing of it is committed.
import { readState, updateState } from './state.mjs';

const KEEP_SAID = 200;
const KEEP_CLOSED = 50;
const MESSAGE_LIMIT = 4000;

const empty = () => ({ next: 1, items: [], said: [], reminded: '' });
const read = (root) => ({ ...empty(), ...readState(root, 'todo', {}) });
const change = (root, edit) => updateState(root, 'todo', empty(), edit);

export const openTodos = (root) => read(root).items.filter((item) => !item.closed);

export function addTodo(root, text) {
  if (!text?.trim()) throw new Error('usage: rika todo add "<request>"');
  return change(root, (todo) => {
    const item = { id: todo.next++, text: text.trim(), at: new Date().toISOString() };
    todo.items.push(item);
    return item;
  });
}

/** `how`: "done" or "dropped" (the user no longer wants it). */
export function closeTodo(root, id, how = 'done') {
  return change(root, (todo) => {
    const item = todo.items.find((entry) => entry.id === Number(id) && !entry.closed);
    if (!item) throw new Error(`no open request ${id}`);
    item.closed = how;
    const closed = todo.items.filter((entry) => entry.closed);
    todo.items = todo.items.filter((entry) => !closed.slice(0, -KEEP_CLOSED).includes(entry));
    return item;
  });
}

export function remember(root, text) {
  change(root, (todo) => {
    todo.said.push({ at: new Date().toISOString(), text: text.slice(0, MESSAGE_LIMIT) });
    todo.said = todo.said.slice(-KEEP_SAID);
  });
}

export const lines = (items) => items.map((item) => `#${item.id} ${item.text}`);

/** The open requests to name before the agent finishes; null when there is nothing new to say. */
export function reminder(root) {
  if (!openTodos(root).length) return null;
  return change(root, (todo) => {
    const open = todo.items.filter((item) => !item.closed);
    const key = open.map((item) => item.id).join(',');
    if (key === todo.reminded) return null;
    todo.reminded = key;
    return open;
  });
}

export function todoCli(root, [action, ...args]) {
  if (!action || action === 'list') {
    const open = openTodos(root);
    return open.length ? lines(open).join('\n') : 'No open requests.';
  }
  if (action === 'add') {
    const item = addTodo(root, args.join(' '));
    return `noted #${item.id} ${item.text}`;
  }
  if (action === 'done' || action === 'drop') {
    const item = closeTodo(root, args[0], action === 'done' ? 'done' : 'dropped');
    return `${item.closed} #${item.id} ${item.text}`;
  }
  if (action === 'said') {
    const said = read(root).said.slice(-(Number(args[0]) || 10));
    return said.length ? said.map((m) => `${m.at.slice(0, 16).replace('T', ' ')}  ${m.text}`).join('\n') : 'Nothing kept yet.';
  }
  throw new Error(`unknown: rika todo ${action} (list, add, done, drop, said)`);
}
