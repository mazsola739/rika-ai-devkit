// The project's root and its settings (rika.config.json), shared by every command.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const CONFIG_FILE = 'rika.config.json';

export function git(root, args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });  return result.status === 0 ? result.stdout : '';
}

/** The git top level, or the given folder outside a repository. */
export function findRoot(from) {
  return git(from, ['rev-parse', '--show-toplevel']).trim() || from;
}

export function readJson(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error.message}`);
  }
}

/** Every key is optional; a project without the file still gets `context` and `map`. */
export function loadConfig(root) {
  const config = readJson(join(root, CONFIG_FILE)) ?? {};
  return {
    name: config.name,
    commands: config.commands ?? {},
    skip: config.skip ?? [],
    checks: config.checks ?? [],
    // "tunnel": <port> alone is a public address for that port, through cloudflared.
    servers: (config.servers ?? []).map((item) =>
      item.tunnel && !item.run ? { ...item, run: 'cloudflared tunnel --url http://localhost:{target}' } : item,
    ),
    team: config.team ?? {},
    tasks: config.tasks,
    test: config.test,
  };
}
