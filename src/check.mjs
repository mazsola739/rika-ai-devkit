// Runs the project's checks (rika.config.json, "checks") on the staged files, or on every file with --all.
// A check: { "name", "files": glob or list of globs, "run": command, "fix"?: true, "cwd"?: folder }.
// "{files}" in the command becomes the matched files. A "fix" check rewrites files: it gets only fully staged
// files, which are staged again afterwards, and --all leaves it out. Output is short: one line per passing check.
import { spawnSync } from 'node:child_process';
import { delimiter, dirname, join, relative } from 'node:path';
import { statSync } from 'node:fs';
import { CONFIG_FILE, git, loadConfig } from './config.mjs';
import { recordRepo } from './core.mjs';
import { globToRegExp, hash } from './platform.mjs';
import { readState, updateState } from './state.mjs';

const TAIL_LINES = 40;
/** Windows' cmd.exe takes at most 8191 characters. */
const MAX_FILES_LENGTH = 6000;
const FAILURE = /error TS\d+|\berror\b|FAILED|panicked|✖|×/i;

const list = (root, args) => git(root, [...args, '-z']).split('\0').filter(Boolean);

export function matching(files, globs) {
  const patterns = [globs ?? '**/*'].flat().map(globToRegExp);
  return files.filter((file) => patterns.some((pattern) => pattern.test(file)));
}

export function batches(files, max = MAX_FILES_LENGTH) {
  const out = [[]];
  let length = 0;
  for (const file of files) {
    if (length + file.length + 3 > max && out.at(-1).length) {
      out.push([]);
      length = 0;
    }
    out.at(-1).push(file);
    length += file.length + 3;
  }
  return out;
}

/**
 * The project's local binaries and the running Node or Bun come first on the PATH. Git's variables of a running hook
 * are left out: with them, a test that makes a repository of its own would write into this one.
 */
export function environment(root) {
  const env = { ...process.env };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[name];
  const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
  env[key] = [join(root, 'node_modules', '.bin'), dirname(process.execPath), env[key]].join(delimiter);
  return env;
}

/**
 * The working tree's fingerprint: every file's path, size and change time. A check that passed on the same
 * fingerprint with the same command passes again, so a second agent (or the stop hook) does not run it again.
 */
function fingerprint(root) {
  const files = list(root, ['ls-files', '--cached', '--others', '--exclude-standard']).sort();
  const parts = files.map((file) => {
    try {
      const s = statSync(join(root, file));
      return `${file}:${s.size}:${s.mtimeMs}`;
    } catch {
      return `${file}:gone`;
    }
  });
  return hash(parts.join('\n'));
}

const CACHE_SIZE = 300;

function run(label, command, cwd, env, cache, root) {
  const key = cache && hash(`${command}\0${cwd}\0${cache.print()}`);
  if (key && readState(cache.root, 'check-cache', {})[key]) {
    console.log(`${label}: ok (cached: passed on these same files)`);
    return true;
  }
  const passed = runNow(label, command, cwd, env);
  if (root) recordRepo(root, 'check', label, passed);
  if (passed && key)
    updateState(cache.root, 'check-cache', {}, (saved) => {
      saved[key] = Date.now();
      const keys = Object.keys(saved);
      for (const old of keys.slice(0, Math.max(0, keys.length - CACHE_SIZE))) delete saved[old];
    });
  return passed;
}

function runNow(label, command, cwd, env) {
  const start = Date.now();
  const result = spawnSync(command, { cwd, env, shell: true, encoding: 'utf8', maxBuffer: 1 << 28 });
  const seconds = ((Date.now() - start) / 1000).toFixed(1);
  if (result.status === 0) {
    console.log(`${label}: ok (${seconds}s)`);
    return true;
  }
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trimEnd().split('\n');
  console.log(`${label}: FAILED (${seconds}s): ${command}`);
  // The failing lines first: many tools put only a summary at the tail.
  const failures = output.slice(0, -TAIL_LINES).filter((line) => FAILURE.test(line));
  if (failures.length) console.log(failures.slice(0, 30).join('\n'), '\n---');
  console.log(output.slice(-TAIL_LINES).join('\n'));
  return false;
}

/** `only` runs the one check of that name (the web page runs them one by one). */
/** `changed` runs on the files changed since the last commit (an agent's work), without the rewriting checks. */
/** `cache: false` runs every check even when it passed on these same files before. */
export function check(root, { all: every = false, changed = false, only, cache = true } = {}) {
  const all = every || changed;
  let { checks } = loadConfig(root);
  if (!checks.length) {
    console.log(`No checks: add "checks" to ${CONFIG_FILE}.`);
    return true;
  }
  if (only !== undefined) {
    checks = checks.filter((item) => item.name === only);
    if (!checks.length) throw new Error(`no check named "${only}" in ${CONFIG_FILE}`);
  }
  const files = changed
    ? [
        ...new Set([
          ...list(root, ['diff', 'HEAD', '--name-only', '--relative', '--diff-filter=ACMR']),
          ...list(root, ['ls-files', '--others', '--exclude-standard']),
        ]),
      ]
    : every
      ? list(root, ['ls-files', '--cached', '--others', '--exclude-standard'])
      : list(root, ['diff', '--cached', '--name-only', '--relative', '--diff-filter=ACMR']);
  if (changed && !files.length) return true;
  // A half-staged file is never rewritten, so its unstaged lines stay out of the commit.
  const partly = new Set(all ? [] : list(root, ['diff', '--name-only', '--relative']));
  const env = environment(root);
  let print;
  const tree = { root, print: () => (print ??= fingerprint(root)) };
  let ok = true;

  for (const item of checks) {
    if (!item.name || !item.run) throw new Error(`every check in ${CONFIG_FILE} needs a "name" and a "run"`);
    if (item.fix && all) {
      if (only !== undefined) console.log(`${item.name}: rewrites files, so it runs only on the staged files`);
      continue;
    }
    let matched = matching(files, item.files);
    if (item.fix) matched = matched.filter((file) => !partly.has(file));
    if (!matched.length) {
      if (only !== undefined) console.log(`${item.name}: no matching files`);
      continue;
    }

    const cwd = join(root, item.cwd ?? '.');
    // A rewriting check changes the files it ran on, so its result says nothing about the next run.
    const memo = cache && !item.fix && item.cache !== false ? tree : null;
    if (item.run.includes('{files}')) {
      for (const batch of batches(matched)) {
        const quoted = batch.map((file) => `"${relative(cwd, join(root, file)).replaceAll('\\', '/')}"`).join(' ');
        ok = run(item.name, item.run.replaceAll('{files}', () => quoted), cwd, env, memo, root) && ok;
      }
    } else {
      ok = run(item.name, item.run, cwd, env, memo, root) && ok;
    }
    if (item.fix) git(root, ['add', '--', ...matched]);
  }
  return ok;
}
