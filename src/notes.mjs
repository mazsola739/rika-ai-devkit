// `rika note`: short handoff notes an agent leaves for the next session (a decision, a trap, what is half done).
// They live in the shared state, so every worktree sees them, and the newest show in the session-start overview.
// A note with --task is also added to that task's notes, which are committed.
import { git } from './config.mjs';
import { readState, updateState } from './state.mjs';
import { readOpen, updateTask } from './tasks.mjs';

const KEEP = 100;

export function readNotes(root, limit = 20) {
  return readState(root, 'notes', []).slice(-limit).reverse();
}

export function addNote(root, text, { task, branch } = {}) {
  if (!text?.trim()) throw new Error('usage: rika note "<text>" [--task ID]');
  const note = {
    at: new Date().toISOString(),
    branch: branch ?? (git(root, ['branch', '--show-current']).trim() || '(detached)'),
    task: task ? `TASK-${String(Number(String(task).replace(/^TASK-/i, ''))).padStart(3, '0')}` : undefined,
    text: text.trim(),
  };
  if (note.task) {
    const current = readOpen(root).find((t) => t.id === note.task);
    if (!current) throw new Error(`no open task ${note.task}`);
    updateTask(root, note.task, { notes: current.notes ? `${current.notes}\n\n${note.text}` : note.text });
  }
  updateState(root, 'notes', [], (list) => {
    list.push(note);
    list.splice(0, Math.max(0, list.length - KEEP));
  });
  return note;
}

export function noteCli(root, args) {
  if (args[0] === 'list' || !args.length) {
    const notes = readNotes(root, 30);
    return notes.length
      ? notes.map((n) => `${n.at.slice(0, 16).replace('T', ' ')} ${n.branch}${n.task ? ` ${n.task}` : ''}: ${n.text}`).join('\n')
      : 'No notes yet.';
  }
  const at = args.indexOf('--task');
  const task = at >= 0 ? args[at + 1] : undefined;
  const text = args.filter((_, i) => at < 0 || (i !== at && i !== at + 1)).join(' ');
  const note = addNote(root, text, { task });
  return `noted on ${note.branch}${note.task ? ` and ${note.task}` : ''}`;
}
