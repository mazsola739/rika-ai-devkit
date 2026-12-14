// `rika doctor`: is everything set up? One line per finding: ok, warn (works, but worth a look) or FAIL.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_FILE, git, readJson } from './config.mjs';
import { stateDir } from './state.mjs';
import { testCommand } from './testrun.mjs';

const KEYS = ['name', 'commands', 'skip', 'checks', 'servers', 'team', 'tasks', 'test'];

const newer = (version, wanted) => {
  const [a, b] = [version, wanted].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
};

function configFindings(root) {
  const out = [];
  let config;
  try {
    config = readJson(join(root, CONFIG_FILE));
  } catch (error) {
    return [['FAIL', error.message]];
  }
  if (!config) return [['warn', `no ${CONFIG_FILE}: run rika init (context and map work without it)`]];
  out.push(['ok', `${CONFIG_FILE} is valid JSON`]);
  for (const key of Object.keys(config)) if (!KEYS.includes(key)) out.push(['warn', `${CONFIG_FILE}: unknown key "${key}"`]);
  for (const [i, item] of (config.checks ?? []).entries())
    if (!item.name || !item.run) out.push(['FAIL', `${CONFIG_FILE}: checks[${i}] needs a "name" and a "run"`]);
  for (const [i, item] of (config.servers ?? []).entries()) {
    if (!item.name || !(item.run || item.tunnel)) out.push(['FAIL', `${CONFIG_FILE}: servers[${i}] needs a "name" and a "run"`]);
    if (item.tunnel && !Number.isInteger(item.tunnel)) out.push(['FAIL', `${CONFIG_FILE}: servers[${i}].tunnel must be a port number`]);
    if (item.tunnel && !item.run && spawnSync('cloudflared', ['--version']).error)
      out.push(['warn', `servers[${i}]: the tunnel needs cloudflared on the PATH`]);
    if (item.ports && !(Array.isArray(item.ports) && item.ports.every(Number.isInteger)))
      out.push(['FAIL', `${CONFIG_FILE}: servers[${i}].ports must be a list of port numbers`]);
  }
  if (config.team?.claims && !['block', 'off'].includes(config.team.claims)) out.push(['FAIL', `${CONFIG_FILE}: team.claims is "block" or "off"`]);
  const names = (config.checks ?? []).map((c) => c.name);
  if (new Set(names).size !== names.length) out.push(['warn', `${CONFIG_FILE}: two checks have the same name`]);
  return out;
}

export function doctor(root) {
  const out = [];
  const bun = process.versions.bun;
  out.push(['ok', bun ? `bun ${bun}` : `node ${process.versions.node}`]);
  const gitVersion = spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout?.match(/(\d+\.\d+\.\d+)/)?.[1];
  if (!gitVersion) out.push(['FAIL', 'git is not on the PATH']);
  else if (!newer(gitVersion, '2.38.0')) out.push(['warn', `git ${gitVersion}: conflict detection needs 2.38 or newer`]);
  else out.push(['ok', `git ${gitVersion}`]);

  const inRepo = git(root, ['rev-parse', '--is-inside-work-tree']).trim() === 'true';
  out.push(inRepo ? ['ok', `git repository at ${root}`] : ['warn', 'not a git repository: check, work, team and conflicts need one']);
  out.push(...configFindings(root));

  if (inRepo) {
    const hooksPath = git(root, ['config', 'core.hooksPath']).trim();
    if (existsSync(join(root, '.githooks', 'pre-commit')))
      out.push(hooksPath === '.githooks' ? ['ok', 'pre-commit hook is on'] : ['warn', '.githooks/pre-commit exists but is off: git config core.hooksPath .githooks']);
    try {
      stateDir(root);
      out.push(['ok', 'shared state folder is writable']);
    } catch (error) {
      out.push(['FAIL', `shared state folder: ${error.message}`]);
    }
  }

  const settings = readJson(join(root, '.claude', 'settings.json')) ?? {};
  const contextHook = JSON.stringify(settings.hooks?.SessionStart ?? []).includes('rika context');
  const plugin = settings.enabledPlugins?.['rika-context@rika-ai-devkit'];
  if (contextHook && plugin) out.push(['warn', 'the overview is added twice: by .claude/settings.json and by the rika-context plugin; keep one']);

  const tests = testCommand(root);
  out.push(tests ? ['ok', `tests: ${tests.run}`] : ['warn', 'no test command: add "test": { "run": "..." } or commands.test']);

  const failed = out.some(([level]) => level === 'FAIL');
  return { text: out.map(([level, text]) => `${level.padEnd(4)} ${text}`).join('\n'), ok: !failed };
}
