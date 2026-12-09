// The work of the worktrees, before and at the merge: what each branch changed, which branches would conflict (found
// early with `git merge-tree`, without touching any folder), and `rika work merge`, which merges a branch into the main
// worktree's branch only when its checks pass and git finds no conflict.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { git } from './config.mjs';
import { readOpen } from './tasks.mjs';
import { worktrees } from './work.mjs';

const RIKA = join(import.meta.dirname, '..', 'bin', 'rika.mjs');
const DIFF_LIMIT = 300_000;

/** The branch the work is merged into: the main worktree's. */
export const baseBranch = (root) => worktrees(root)[0]?.branch ?? null;

const oid = (root, ref) => git(root, ['rev-parse', '--verify', '--quiet', ref]).trim();

const cache = new Map();
/** The files two branches would conflict in; [] when they merge cleanly, null when git cannot tell. */
export function conflictsBetween(root, a, b) {
  const key = `${oid(root, a)}..${oid(root, b)}`;
  if (cache.has(key)) return cache.get(key);
  const result = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', '--no-messages', a, b], {
    cwd: root,
    encoding: 'utf8',
  });
  const files = result.status === 0 ? [] : result.status === 1 ? result.stdout.split('\n').slice(1).filter(Boolean) : null;  cache.set(key, files);
  return files;
}

/** Every pair of work branches (and each against the base) that would conflict. */
export function conflictReport(root) {
  const base = baseBranch(root);
  const branches = worktrees(root)
    .slice(1)
    .map((tree) => tree.branch)
    .filter(Boolean);
  const out = [];
  const pairs = [...branches.map((b) => [base, b]), ...branches.flatMap((a, i) => branches.slice(i + 1).map((b) => [a, b]))];
  for (const [a, b] of pairs) {
    if (!a || !b) continue;
    const files = conflictsBetween(root, a, b);
    if (files?.length) out.push({ a, b, files });
  }
  return out;
}

/** What each worktree's branch changed against the base, with its state for the merge. */
export function changes(root) {
  const base = baseBranch(root);
  const tasks = (() => {
    try {
      return readOpen(root);
    } catch {
      return [];
    }
  })();
  return worktrees(root)
    .slice(1)
    .filter((tree) => tree.branch)
    .map((tree) => {
      const [behind, ahead] = git(root, ['rev-list', '--left-right', '--count', `${base}...${tree.branch}`])
        .trim()
        .split(/\s+/)
        .map(Number);
      const files = git(root, ['diff', '--numstat', `${base}...${tree.branch}`])
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [added, removed, path] = line.split('\t');
          return { path, added: Number(added) || 0, removed: Number(removed) || 0 };
        });
      const uncommitted = git(tree.path, ['status', '--porcelain']).split('\n').filter(Boolean).length;
      const task = tasks.find((t) => t.branch === tree.branch || t.assignee === tree.branch);
      return {
        branch: tree.branch,
        path: tree.path,
        ahead: ahead || 0,
        behind: behind || 0,
        files,
        uncommitted,
        conflicts: conflictsBetween(root, base, tree.branch) ?? [],
        task: task ? { id: task.id, title: task.title, status: task.status } : null,
        last: git(root, ['log', '-1', '--format=%s (%cr)', tree.branch]).trim(),
      };
    });
}

export function branchDiff(root, branch) {
  const text = git(root, ['diff', `${baseBranch(root)}...${branch}`]);
  return text.length > DIFF_LIMIT ? `${text.slice(0, DIFF_LIMIT)}\n… (cut at ${DIFF_LIMIT} characters)` : text;
}

function findTree(root, name) {
  const tree = worktrees(root)
    .slice(1)
    .find((item) => item.branch === name || item.branch === `work/${name}`);
  if (!tree) throw new Error(`no worktree on branch ${name} or work/${name} (rika work list)`);
  return tree;
}

/**
 * Merges a worktree's branch into the base: its work must be committed, its checks must pass there, and git must
 * find no conflict. Nothing changes when any of these fails.
 */
export function workMerge(root, name, { checks = true } = {}) {
  const tree = findTree(root, name);
  const base = baseBranch(root);
  const main = worktrees(root)[0].path;
  if (git(tree.path, ['status', '--porcelain']).trim()) throw new Error(`${tree.branch} has uncommitted changes in ${tree.path}: commit them first`);
  if (!Number(git(root, ['rev-list', '--count', `${base}..${tree.branch}`]).trim())) return `${tree.branch}: nothing to merge`;
  const conflicts = conflictsBetween(root, base, tree.branch);
  if (conflicts?.length) throw new Error(`${tree.branch} conflicts with ${base} in: ${conflicts.join(', ')}. Merge ${base} into it there first.`);

  const out = [];
  if (checks) {
    const result = spawnSync(process.execPath, [RIKA, 'check', '--all'], { cwd: tree.path, encoding: 'utf8' });
    const text = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim();
    if (result.status !== 0) throw new Error(`the checks fail on ${tree.branch}; nothing merged:\n${text}`);
    if (text) out.push(text);
  }
  const merge = spawnSync('git', ['merge', '--no-ff', '--no-edit', tree.branch], { cwd: main, encoding: 'utf8' });
  if (merge.status !== 0) {
    const conflicted = git(main, ['diff', '--name-only', '--diff-filter=U']).split('\n').filter(Boolean);
    if (conflicted.length) spawnSync('git', ['merge', '--abort'], { cwd: main });
    throw new Error(`git merge failed; nothing merged: ${(merge.stderr || merge.stdout).trim()}`);
  }
  out.push(`merged ${tree.branch} into ${base} (${main})`, `When that work is over: rika work done ${tree.branch.replace(/^work\//, '')}`);
  return out.join('\n');
}

export function conflictsCli(root) {
  const report = conflictReport(root);
  if (!report.length) return 'No conflicts between the worktrees.';
  return report.map((item) => `${item.a} <> ${item.b}: ${item.files.join(', ')}`).join('\n');
}
