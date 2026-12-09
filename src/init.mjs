// Adds the kit's files to a project. It never overwrites a file; it only reports what it skipped.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { CONFIG_FILE, readJson } from './config.mjs';

const TEMPLATES = join(import.meta.dirname, '..', 'templates');
const HOOK = '#!/bin/sh\n# Checks for the staged files (rika.config.json).\nexec bun run --silent rika check\n';
const CONTEXT_COMMAND = 'bun run --silent rika context';
const SCRIPT_FILES = '**/*.{ts,tsx,js,jsx,mjs,cjs}';

/** A first rika.config.json, from the project's package.json scripts and Cargo.toml. */
export function guessConfig(root) {
  const pkg = readJson(join(root, 'package.json'));
  const scripts = pkg?.scripts ?? {};
  const commands = {};
  const checks = [];
  for (const name of ['dev', 'start', 'build', 'typecheck', 'lint', 'test']) {
    if (scripts[name]) commands[name] = `bun run ${name}`;
  }
  for (const name of ['typecheck', 'lint', 'test']) {
    if (scripts[name]) checks.push({ name, files: SCRIPT_FILES, run: `bun run --silent ${name}` });
  }
  if (existsSync(join(root, 'Cargo.toml'))) {
    commands.test ??= 'cargo test';
    checks.push(
      { name: 'rust format', files: '**/*.rs', run: 'cargo fmt --all --check' },
      { name: 'rust tests', files: '**/*.rs', run: 'cargo test --quiet' },
    );
  }
  // Ports are unknown here; with them the web page sees a server that is up and links to it.
  const servers = ['dev', 'start'].filter((name) => scripts[name]).map((name) => ({ name, run: `bun run ${name}`, ports: [] }));
  return { name: pkg?.name ?? basename(root), commands, skip: [], checks, servers: servers.slice(0, 1) };
}

/** Adds the session-start hook to the settings, keeping everything already there. Null when it is there. */
export function withContextHook(settings) {
  if (JSON.stringify(settings.hooks?.SessionStart ?? []).includes('rika context')) return null;
  const entry = { matcher: 'startup|resume|clear|compact', hooks: [{ type: 'command', command: CONTEXT_COMMAND }] };
  return { ...settings, hooks: { ...settings.hooks, SessionStart: [...(settings.hooks?.SessionStart ?? []), entry] } };
}

export function init(root) {
  const done = [];
  const write = (path, text) => {
    const full = join(root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text, { mode: path.startsWith('.githooks') ? 0o755 : 0o644 });
  };
  const create = (path, text) => {
    if (existsSync(join(root, path))) return done.push(`skipped  ${path} (exists)`);
    write(path, text);
    done.push(`created  ${path}`);
  };

  create(CONFIG_FILE, `${JSON.stringify(guessConfig(root), null, 2)}\n`);
  create('.githooks/pre-commit', HOOK);
  // A hook checked out with Windows line endings does not start.
  create('.githooks/.gitattributes', '* text eol=lf\n');
  // Codex, Cursor, Copilot, Gemini and others read AGENTS.md; Claude Code gets the same from the plugins.
  if (existsSync(join(root, 'AGENTS.md'))) {
    done.push(`skipped  AGENTS.md (exists; the kit's part to copy in: ${join(TEMPLATES, 'AGENTS.md')})`);
  } else create('AGENTS.md', readFileSync(join(TEMPLATES, 'AGENTS.md'), 'utf8'));
  for (const agent of ['scout', 'validator']) {
    create(`.claude/agents/${agent}.md`, readFileSync(join(TEMPLATES, 'agents', `${agent}.md`), 'utf8'));
  }

  const settingsPath = '.claude/settings.json';
  const existed = existsSync(join(root, settingsPath));
  const settings = withContextHook(readJson(join(root, settingsPath)) ?? {});
  if (settings) {
    write(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
    done.push(`${existed ? 'updated' : 'created'}  ${settingsPath}`);
  } else done.push(`skipped  ${settingsPath} (hook is there)`);

  done.push(
    '',
    `Look through ${CONFIG_FILE}, then turn the pre-commit on once per clone:`,
    '  git config core.hooksPath .githooks',
    'This replaces the hooks in .git/hooks, so move any you already have into .githooks first.',
  );
  return done.join('\n');
}
