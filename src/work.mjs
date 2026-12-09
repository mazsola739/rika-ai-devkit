// `rika work`: one git worktree and branch per piece of work, so agents do not edit each other's files. Each worktree
// gets a port offset, so the servers of two worktrees do not collide.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { git } from './config.mjs';
import { mainRoot, pathKey as key, readState, updateState } from './state.mjs';

export const PORT_STEP = 10;
const NAME = /^[a-z0-9][a-z0-9._-]*$/i;

/** The worktrees git knows: [{ path, branch }], the main one first. */
export function worktrees(root) {
  const out = [];
  for (const line of git(root, ['worktree', 'list', '--porcelain']).split('\n')) {
    if (line.startsWith('worktree ')) out.push({ path: line.slice(9).trim(), branch: null });
    else if (line.startsWith('branch ')) out.at(-1).branch = line.slice(7).trim().replace('refs/heads/', '');
  }
  return out;
}

/** The worktree's port offset: 0 for the main one and for a worktree made without `rika work`. */
export function portOffset(root) {
  return readState(root, 'worktrees', {})[key(root)]?.offset ?? 0;
}

/** The ports of a server in this worktree. */
export const portsOf = (root, server) => (server.ports ?? []).map((port) => port + portOffset(root));

export function workStart(root, name, { from } = {}) {
  if (!NAME.test(name ?? '')) throw new Error('give the work a name: letters, digits, ".", "_" or "-"');
  const main = mainRoot(root);
  const path = join(dirname(main), `${basename(main)}.${name}`);
  const branch = `work/${name}`;
  if (existsSync(path)) throw new Error(`${path} exists already`);
  const hasBranch = git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).trim();
  const args = hasBranch ? ['worktree', 'add', path, branch] : ['worktree', 'add', '-b', branch, path, from ?? 'HEAD'];
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'git worktree add failed');
  const offset = updateState(root, 'worktrees', {}, (list) => {
    const taken = new Set(Object.values(list).map((item) => item.offset));
    let next = PORT_STEP;
    while (taken.has(next)) next += PORT_STEP;
    list[key(path)] = { name, branch, offset: next, created: new Date().toISOString() };
    return next;
  });
  return [
    `created  ${path}`,
    `branch   ${branch}${hasBranch ? ' (existing)' : ''}`,
    `ports    +${offset} (the servers of rika.config.json move by this much there)`,
    `Work there: cd "${path}"`,
  ].join('\n');
}

export function workList(root) {
  const known = readState(root, 'worktrees', {});
  const here = key(root);
  return worktrees(root)
    .map((tree) => {
      const item = known[key(tree.path)];
      const changed = git(tree.path, ['status', '--short']).split('\n').filter(Boolean).length;
      const mark = key(tree.path) === here ? '*' : ' ';
      return `${mark} ${tree.branch ?? '(detached)'}  ${tree.path}  ports +${item?.offset ?? 0}  ${changed} uncommitted`;
    })
    .join('\n');
}

/** Removes the worktree when nothing is uncommitted there; the branch stays for merging. */
export function workDone(root, name) {
  const main = mainRoot(root);
  const path = join(dirname(main), `${basename(main)}.${name}`);
  const tree = worktrees(root).find((item) => key(item.path) === key(path));
  if (!tree) throw new Error(`no worktree ${path}`);
  if (key(path) === key(root)) throw new Error('run it from another worktree, not from the one being removed');
  if (git(path, ['status', '--short']).trim()) throw new Error(`${path} has uncommitted changes: commit or drop them first`);
  const result = spawnSync('git', ['worktree', 'remove', path], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'git worktree remove failed');
  updateState(root, 'worktrees', {}, (list) => {
    delete list[key(path)];
  });
  return `removed  ${path}\nThe branch ${tree.branch} stays: merge it, or delete it with git branch -d ${tree.branch}`;
}
