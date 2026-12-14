// `rika test`: runs the project's tests and keeps only what failed: the test's name, its file:line and the lines that
// say why. The last run is saved, so `rika test --failed` and the web page show it without running again.
// It reads the output of bun test, Jest / Vitest, cargo test, pytest and go test; others still give the exit code.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { environment } from './check.mjs';
import { loadConfig, readJson } from './config.mjs';
import { recordRepo } from './core.mjs';
import { packageManager, runScript } from './runner.mjs';
import { readState, writeState } from './state.mjs';

const OUTPUT_LIMIT = 60_000;
const DETAIL_LINES = 12;
const LOCATION = /((?:[A-Za-z]:)?[\w@.\/\\-]+\.(?:[cm]?[jt]sx?|rs|py|go)):(\d+)/;

/** The test command: "test" in rika.config.json, else commands.test, else the package.json test script. */
export function testCommand(root) {
  const config = loadConfig(root);
  if (config.test?.run) return { run: config.test.run, cwd: config.test.cwd };
  if (config.commands.test) return { run: config.commands.test };
  if (readJson(join(root, 'package.json'))?.scripts?.test) return { run: runScript(packageManager(root), 'test') };
  return null;
}

const where = (lines) => {
  for (const line of lines) {
    if (line.includes('node_modules')) continue;
    const m = line.match(LOCATION);
    if (m) return `${m[1].replaceAll('\\', '/')}:${m[2]}`;
  }
  return null;
};

/** The failed tests in a test run's output. */
export function parseFailures(output) {
  const lines = output.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  const failures = [];
  let since = 0;
  let file = null;
  for (const [i, line] of lines.entries()) {
    // bun test: the reason comes before the "(fail) name" line, after the previous result or file header.
    const header = line.match(/^(\S.*\.[cm]?[jt]sx?):$/);
    if (header) file = header[1].replaceAll('\\', '/');
    if (/^\((pass|skip|todo)\)/.test(line) || header) since = i + 1;
    let m = line.match(/^\(fail\) (.+?)(?: \[[\d.]+m?s\])?$/);
    if (m) {
      const detail = lines.slice(since, i).filter((l) => l.trim());
      failures.push({ name: m[1], at: where(detail) ?? file, detail: detail.slice(-DETAIL_LINES).join('\n') });
      since = i + 1;
      continue;
    }
    m = line.match(/^\s*(?:✕|×|✗)\s+(.+?)(?:\s+\(?\d+\s?m?s\)?)?$/) ?? line.match(/^--- FAIL: (\S+)/) ?? line.match(/^test (\S+) \.\.\. FAILED$/);
    if (m) {
      const after = lines.slice(i + 1, i + 1 + DETAIL_LINES).filter((l) => l.trim());
      failures.push({ name: m[1].trim(), at: where(after), detail: after.join('\n') });
      continue;
    }
    m = line.match(/^FAILED (\S+?)(?: - (.*))?$/);
    if (m) failures.push({ name: m[1], at: where([m[1].replace('::', ':0 ')]), detail: m[2] ?? '' });
  }
  return failures;
}

const STATUS = {
  pass: 'passed', passed: 'passed', ok: 'passed', '✓': 'passed', '✔': 'passed',
  fail: 'failed', failed: 'failed', '✕': 'failed', '×': 'failed', '✗': 'failed',
  skip: 'skipped', todo: 'skipped', skipped: 'skipped', ignored: 'skipped', '○': 'skipped', '↓': 'skipped',
};

/**
 * Every test the output names, grouped by its file or module; the groups with failures come first. A runner that
 * names only its failures (pytest or go test without -v) gives only those.
 */
export function parseResults(output) {
  const groups = new Map();
  const add = (group, name, word) => {
    const status = STATUS[word.toLowerCase()];
    if (!groups.has(group)) groups.set(group, { name: group, passed: 0, failed: 0, skipped: 0, tests: [] });
    const found = groups.get(group);
    found[status]++;
    found.tests.push({ name, status });
  };
  let file = 'tests';
  for (const line of output.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/)) {
    let m = line.match(/^(\S.*\.[cm]?[jt]sx?):$/) ?? line.match(/^\s*(?:PASS|FAIL)\s+(\S+\.[cm]?[jt]sx?)/);
    if (m) file = m[1].replaceAll('\\', '/');
    else if ((m = line.match(/^\((pass|fail|skip|todo)\) (.+?)(?: \[[\d.]+m?s\])?$/))) add(file, m[2], m[1]);
    else if ((m = line.match(/^test (\S+) \.\.\. (ok|FAILED|ignored)/))) {
      const path = m[1].split('::');
      add(path.slice(0, -1).join('::') || 'tests', path.at(-1), m[2]);
    } else if ((m = line.match(/^(\S+\.py)::(\S+) (PASSED|FAILED|SKIPPED)/))) add(m[1], m[2], m[3]);
    else if ((m = line.match(/^\s*--- (PASS|FAIL|SKIP): (\S+)/))) add('go test', m[2], m[1]);
    else if ((m = line.match(/^\s*(✓|✔|✕|×|✗|○|↓)\s+(.+?)(?:\s+\(?\d+\s?m?s\)?)?$/)) && !/\(\d+ tests?\b/.test(m[2])) add(file, m[2], m[1]);
  }
  return [...groups.values()].sort((a, b) => Number(b.failed > 0) - Number(a.failed > 0) || a.name.localeCompare(b.name));
}

/** A failure known only by its file gets the line where the test's name stands in that file. */
function lineOf(base, failure) {
  if (!failure.at || /:\d+$/.test(failure.at)) return failure.at;
  try {
    const title = failure.name.split(' > ').at(-1);
    const index = readFileSync(join(base, failure.at), 'utf8')
      .split('\n')
      .findIndex((line) => line.includes(title));
    return index >= 0 ? `${failure.at}:${index + 1}` : failure.at;
  } catch {
    return failure.at;
  }
}

const counts = (output) => {
  const pass = output.match(/(\d+) pass(?:ed)?\b/);
  const fail = output.match(/(\d+) fail(?:ed)?\b/);
  return { passed: pass ? Number(pass[1]) : null, failed: fail ? Number(fail[1]) : null };
};

export function runTests(root) {
  const command = testCommand(root);
  if (!command) throw new Error('no test command: add "test": { "run": "..." } or commands.test to rika.config.json');
  const start = Date.now();
  const env = environment(root);
  // Inside an agent bun test hides the passing tests; the page lists them.
  for (const name of ['CLAUDECODE', 'AGENT', 'REPL_ID']) delete env[name];
  const result = spawnSync(command.run, {
    cwd: join(root, command.cwd ?? '.'),
    env,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const base = join(root, command.cwd ?? '.');
  const failures = result.status === 0 ? [] : parseFailures(output).map((f) => ({ ...f, at: lineOf(base, f) }));
  const run = {
    at: Date.now(),
    seconds: Number(((Date.now() - start) / 1000).toFixed(1)),
    command: command.run,
    code: result.status ?? 1,
    ...counts(output),
    failures,
    groups: parseResults(output),
    output: output.slice(-OUTPUT_LIMIT),
  };
  writeState(root, 'tests', run);
  recordRepo(root, 'test', command.run, run.code === 0);
  return run;
}

export const lastTests = (root) => readState(root, 'tests', null);

export function report(run) {
  if (!run) return 'No test run yet: rika test';
  const tally = run.passed !== null || run.failed !== null ? ` (${run.passed ?? 0} passed, ${run.failed ?? 0} failed)` : '';
  if (run.code === 0) return `tests: ok${tally} in ${run.seconds}s`;
  const out = [`tests: FAILED${tally} in ${run.seconds}s: ${run.command}`];
  if (!run.failures.length) out.push('No test names found in the output; its end:', ...run.output.trimEnd().split('\n').slice(-30));
  for (const f of run.failures.slice(0, 20)) {
    out.push(`- ${f.name}${f.at ? ` (${f.at})` : ''}`);
    if (f.detail) out.push(...f.detail.split('\n').slice(-6).map((l) => `    ${l}`));
  }
  if (run.failures.length > 20) out.push(`(${run.failures.length - 20} more: rika test --failed --all)`);
  return out.join('\n');
}

export function testCli(root, args) {
  const run = args.includes('--failed') ? lastTests(root) : runTests(root);
  return { text: report(run), ok: !run || run.code === 0 };
}
