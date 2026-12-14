// Several agent sessions on one repository. Hooks register each session, and every file an agent edits is claimed for
// its session; an edit of a file another live session claimed in the same worktree is stopped, since one would
// overwrite the other. Claims end with the session, or after an hour without an edit.
import { git } from './config.mjs';
import { conflictReport } from './merge.mjs';
import { readNotes } from './notes.mjs';
import { globToRegExp } from './platform.mjs';
import { pathKey as key, readState, repoPath, updateState } from './state.mjs';
import { worktrees } from './work.mjs';

export const CLAIM_MINUTES = 60;
const LIVE_MS = CLAIM_MINUTES * 60_000;
const short = (session) => String(session).slice(0, 8);
const minutes = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));

function emptyTeam() {
  return { sessions: {}, claims: [] };
}

/** Drops the sessions not seen for an hour, and their claims. */
function prune(team) {
  for (const [id, session] of Object.entries(team.sessions)) {
    if (Date.now() - Date.parse(session.seen) > LIVE_MS) delete team.sessions[id];
  }
  team.claims = team.claims.filter((claim) => team.sessions[claim.session]);
}

const touch = (team, session, root) => {
  const now = new Date().toISOString();
  const branch = git(root, ['branch', '--show-current']).trim() || '(detached)';
  team.sessions[session] = { ...team.sessions[session], root, branch, started: team.sessions[session]?.started ?? now, seen: now };
};

export function sessionStart(root, session) {
  updateState(root, 'team', emptyTeam(), (team) => {
    prune(team);
    touch(team, session, root);
  });
}

export function sessionEnd(root, session) {
  updateState(root, 'team', emptyTeam(), (team) => {
    delete team.sessions[session];
    team.claims = team.claims.filter((claim) => claim.session !== session);
  });
}

/**
 * Claims a file for a session before it edits it. Returns null when the edit may go on, or why it may not.
 * The same file in another worktree is no conflict yet: it shows in the overview, as it will meet at the merge.
 * An `exclusive` file (globs: lock files, migrations) is one session's at a time in every worktree, since two
 * versions of it cannot be merged.
 */
export function claim(root, session, file, { mode = 'block', exclusive = [], warn } = {}) {
  const path = repoPath(root, file);
  if (path === null || mode === 'off') return null;
  const everywhere = exclusive.some((glob) => globToRegExp(glob).test(path));
  return updateState(root, 'team', emptyTeam(), (team) => {
    prune(team);
    touch(team, session, root);
    const other = team.claims.find(
      (item) => item.path === path && (everywhere || key(item.root) === key(root)) && item.session !== session,
    );
    if (other && mode === 'block') {
      const owner = team.sessions[other.session];
      const where = key(other.root) === key(root) ? '' : ` in ${other.root}`;
      return [
        `${path} is being edited by another agent session (${short(other.session)}, on ${owner.branch}${where}, last edit ${minutes(other.at)} min ago).`,
        everywhere
          ? 'It is an exclusive file (team.exclusive in rika.config.json): one session at a time in every worktree. Do other work first.'
          : 'Leave this file to it: pick other work, or work in your own worktree (`rika work start <name>`).',
        'If that session is gone, release the file: `rika team release <path>`.',
      ].join(' ');
    }
    const mine = team.claims.find((item) => item.path === path && key(item.root) === key(root) && item.session === session);
    if (mine) mine.at = new Date().toISOString();
    else {
      team.claims.push({ session, root, path, at: new Date().toISOString() });
      // Said once, at the first edit: another worktree changes the same file, so the two meet at the merge.
      const elsewhere = team.claims.find((item) => item.path === path && key(item.root) !== key(root) && item.session !== session);
      if (elsewhere) {
        const branch = team.sessions[elsewhere.session].branch;
        warn?.(`Heads up: ${path} is also being edited by another agent on ${branch}, in ${elsewhere.root}. The edit goes on; keep the change small and check \`rika work conflicts\` before merging.`);
      }
    }
    return null;
  });
}

export function release(root, paths) {
  return updateState(root, 'team', emptyTeam(), (team) => {
    const wanted = new Set(paths.map((file) => repoPath(root, file) ?? file.replaceAll('\\', '/')));
    const before = team.claims.length;
    team.claims = team.claims.filter((item) => !(key(item.root) === key(root) && wanted.has(item.path)));
    return before - team.claims.length;
  });
}

export function clearTeam(root) {
  updateState(root, 'team', emptyTeam(), (team) => {
    team.sessions = {};
    team.claims = [];
  });
}

/** The other live sessions, their claims, and files claimed in more than one worktree. Empty when alone. */
/** The live sessions (but `self`), the worktrees and the files claimed in more than one worktree, as data. */
export function teamData(root, self) {
  const team = readState(root, 'team', emptyTeam());
  prune(team);
  const offsets = readState(root, 'worktrees', {});
  const trees = worktrees(root).map((tree) => ({
    branch: tree.branch ?? '(detached)',
    path: tree.path,
    here: key(tree.path) === key(root),
    offset: offsets[key(tree.path)]?.offset ?? 0,
  }));
  const sessions = Object.entries(team.sessions)
    .filter(([id]) => id !== self)
    .map(([id, session]) => ({
      id: short(id),
      branch: session.branch,
      root: session.root,
      here: key(session.root) === key(root),
      active: minutes(session.seen),
      files: team.claims.filter((item) => item.session === id).map((item) => item.path),
    }));
  const byPath = new Map();
  for (const item of team.claims) byPath.set(item.path, new Set([...(byPath.get(item.path) ?? []), key(item.root)]));
  const shared = [...byPath].filter(([, roots]) => roots.size > 1).map(([path]) => path);
  const conflicts = trees.length > 1 ? conflictReport(root) : [];
  return { worktrees: trees, sessions, shared, conflicts, notes: readNotes(root, 8) };
}

/** The same as text for the overview. Empty when alone. */
export function teamSummary(root, self) {
  const { worktrees: trees, sessions, shared, conflicts, notes } = teamData(root, self);
  const out = [];
  if (trees.length > 1) {
    out.push(`## Worktrees (${trees.length}; \`rika work list\`)`);
    for (const tree of trees) out.push(`- ${tree.branch}: ${tree.path}${tree.here ? ' (here)' : ''}`);
  }
  if (sessions.length) {
    out.push('## Other agent sessions (do not edit the files they claimed)');
    for (const s of sessions) {
      const files = s.files.length ? `: ${s.files.slice(0, 8).join(', ')}${s.files.length > 8 ? ` +${s.files.length - 8}` : ''}` : '';
      out.push(`- ${s.id} on ${s.branch} (${s.here ? 'this worktree' : s.root}), active ${s.active} min ago${files}`);
    }
  }
  if (shared.length) out.push(`## Edited in more than one worktree (merge with care): ${shared.join(', ')}`);
  if (conflicts.length) {
    out.push('## Branches that would conflict at the merge (`rika work conflicts`)');
    for (const c of conflicts) out.push(`- ${c.a} <> ${c.b}: ${c.files.join(', ')}`);
  }
  if (notes.length) {
    out.push('## Notes left by agents (`rika note`)');
    for (const n of notes) out.push(`- ${n.at.slice(0, 16).replace('T', ' ')} ${n.branch}${n.task ? ` ${n.task}` : ''}: ${n.text}`);
  }
  return out.join('\n');
}

export function teamCli(root, [action, ...args]) {
  if (!action || action === 'status') {
    const team = readState(root, 'team', emptyTeam());
    prune(team);
    const sessions = Object.entries(team.sessions);
    if (!sessions.length) return 'No live agent sessions.';
    return sessions
      .map(([id, s]) => {
        const files = team.claims.filter((item) => item.session === id).map((item) => item.path);
        return `${short(id)} ${s.branch} ${s.root} · active ${minutes(s.seen)} min ago${files.length ? `\n  ${files.join('\n  ')}` : ''}`;
      })
      .join('\n');
  }
  if (action === 'release') {
    if (!args.length) throw new Error('usage: rika team release <path>...');
    return `released ${release(root, args)} claim(s)`;
  }
  if (action === 'clear') {
    clearTeam(root);
    return 'cleared every session and claim';
  }
  throw new Error(`unknown: rika team ${action}`);
}
