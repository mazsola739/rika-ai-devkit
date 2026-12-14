// A compact project overview for an agent at session start, so a new session does not have to explore the repo.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { git, loadConfig, readJson } from './config.mjs';
import { scan } from './platform.mjs';
import { packageManager, rikaCommand } from './runner.mjs';
import { taskSummary } from './tasks.mjs';
import { teamSummary } from './team.mjs';
import { lines, openTodos } from './todo.mjs';

/** Pages longer than this list their sections with line numbers. */
const BIG_PAGE = 6000;
const MAX_DOCS = 60;

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');

function workspaces(root, pkg) {
  const globs = Array.isArray(pkg?.workspaces) ? pkg.workspaces : (pkg?.workspaces?.packages ?? []);
  return globs.flatMap((glob) => scan(root, `${glob}/package.json`).map((path) => path.replace(/package\.json$/, '')));
}

/** The table rows of docs/README.md that start with a link; without such an index, the pages' names. */
function docsIndex(docs, pages) {
  const rows = read(join(docs, 'README.md'))
    .split('\n')
    .filter((line) => /^\| \[/.test(line))
    .map((line) =>
      line
        .trim()
        .replace(/\[([^\]]+)\]\(([^)]+)\)/, 'docs/$2 ($1)')
        .replace(/^\| /, '- ')
        .replace(/ \| /, ': ')
        .replace(/ \|$/, ''),
    );
  return rows.length ? rows : pages.map((name) => `- docs/${name}`);
}

function sections(docs, pages) {
  return pages.flatMap((name) => {
    const text = read(join(docs, name));
    if (text.length < BIG_PAGE) return [];
    const heads = text
      .split('\n')
      .flatMap((line, i) => (line.startsWith('## ') ? [`${line.slice(3, 34).trim()}:${i + 1}`] : []));
    return heads.length ? [`- docs/${name}: ${heads.join(', ')}`] : [];
  });
}

/** `session` is the agent's own session, left out of the list of the others. */
export function context(root, { session } = {}) {
  const config = loadConfig(root);
  const pkg = readJson(join(root, 'package.json'));
  const docs = join(root, 'docs');
  const pages = existsSync(docs)
    ? readdirSync(docs)
        .filter((name) => name.endsWith('.md') && name !== 'README.md')
        .sort()
    : [];

  const out = [`# ${config.name ?? pkg?.name ?? basename(root)}: project overview`];
  const spaces = workspaces(root, pkg);
  if (spaces.length) out.push(`Workspaces: ${spaces.join(' ')}`);

  const commands = Object.entries(config.commands);
  const scripts = Object.keys(pkg?.scripts ?? {});
  if (commands.length) out.push('## Commands', ...commands.map(([name, cmd]) => `- ${name}: \`${cmd}\``));
  else if (scripts.length) out.push(`Scripts (package.json): ${scripts.join(', ')}`);
  out.push(`\`rika map <folder>\` (\`${rikaCommand(packageManager(root))} map\` without the plugins) lists each file with its exports; cheaper than opening them.`);

  const index = docsIndex(docs, pages);
  if (index.length) {
    out.push('## Docs (read only the page for the area you change)', ...index.slice(0, MAX_DOCS));
    if (index.length > MAX_DOCS) out.push(`(${index.length - MAX_DOCS} more in docs/)`);
  }
  const big = sections(docs, pages);
  if (big.length) out.push('## Sections of the big pages (name:line; read with offset/limit)', ...big);

  if (git(root, ['rev-parse', '--is-inside-work-tree']).trim()) {
    const branch = git(root, ['branch', '--show-current']).trim() || '(detached)';
    const changed = git(root, ['status', '--short']).split('\n').filter(Boolean).length;
    out.push(`## Git: ${branch}, ${changed} uncommitted file(s)`);
    const team = teamSummary(root, session);
    if (team) out.push(team);
  }
  const requests = openTodos(root);
  if (requests.length) out.push('## Open requests of the user (`rika todo`)', ...lines(requests).map((line) => `- ${line}`));
  const tasks = taskSummary(root);
  if (tasks) out.push(tasks);
  return out.join('\n');
}
