// State shared by every worktree of a repository: it lives in the git common folder (.git/rika), so sessions in
// different worktrees see the same claims, servers and worktree list. Writes are atomic and go through one lock.
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { git } from './config.mjs';
import { sleepSync } from './platform.mjs';

const LOCK_STALE_MS = 10_000;

/** The git common folder (the main worktree's .git), or null outside a repository. */
export function commonDir(root) {
  const out = git(root, ['rev-parse', '--git-common-dir']).trim();
  if (!out) return null;
  return isAbsolute(out) ? out : resolve(root, out);
}

/** The main worktree's folder: shared files that are committed (the task store) live there. */
export function mainRoot(root) {
  const common = commonDir(root);
  return common && common.replaceAll('\\', '/').endsWith('/.git') ? dirname(common) : root;
}

/** Where the shared state lives; outside a repository, a .rika folder in the project. */
export function stateDir(root) {
  const dir = join(commonDir(root) ?? join(root, '.rika'), 'rika');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function readState(root, name, fallback) {
  const path = join(stateDir(root), `${name}.json`);
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  writeFileSync(temp, text);
  renameSync(temp, path);
}

export const writeState = (root, name, value) =>
  writeAtomic(join(stateDir(root), `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);

/** Runs `change` alone: a folder is the lock, since making one is atomic. A lock older than 10 s is stale. */
export function locked(root, change) {
  const lock = join(stateDir(root), 'lock');
  const end = Date.now() + 15_000;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      try {
        if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) rmSync(lock, { recursive: true, force: true });
      } catch {}
      if (Date.now() > end) throw new Error(`the rika lock is busy: ${lock}`);
      sleepSync(20);
    }
  }
  try {
    return change();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/** Reads, changes and writes one state file under the lock; `change` returns the result. */
export const updateState = (root, name, fallback, change) =>
  locked(root, () => {
    const value = readState(root, name, fallback);
    const result = change(value);
    writeState(root, name, value);
    return result;
  });

/** The real form of a path (macOS /var is /private/var, Windows has short 8.3 names); a new file keeps its name. */
function real(path) {
  try {
    return realpathSync.native(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(real(parent), basename(path));
  }
}

/** One form of a folder for comparing and as a key in the state: real, forward slashes, no case on Windows. */
export function pathKey(path) {
  const slash = real(resolve(path)).replaceAll('\\', '/').replace(/\/$/, '');
  return process.platform === 'win32' ? slash.toLowerCase() : slash;
}

/** A path as the repository names it (forward slashes, from the worktree's root); null outside the worktree. */
export function repoPath(root, file) {
  const slash = (path) => real(resolve(path)).replaceAll('\\', '/');
  const full = slash(isAbsolute(file) ? file : join(root, file));
  const base = `${slash(root).replace(/\/$/, '')}/`;
  const same = process.platform === 'win32' ? full.toLowerCase().startsWith(base.toLowerCase()) : full.startsWith(base);
  return same ? full.slice(base.length) : null;
}
