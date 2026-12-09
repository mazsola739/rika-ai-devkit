// One line per file with its exported names, so an agent can pick a file without opening them all.
// Knows JavaScript / TypeScript and Rust.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { loadConfig } from './config.mjs';

const SCRIPT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const SKIP = ['node_modules', 'dist', 'build', 'coverage', 'target'];

const EXPORT =
  /^export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
const REEXPORT = /^export\s+(?:type\s+)?\{([^}]*)\}/gm;
const STAR = /^export\s+\*\s+from\s+['"]([^'"]+)['"]/gm;
const RUST = /^pub\s+(?:async\s+)?(?:unsafe\s+)?(?:fn|struct|enum|trait|type|const|static|mod)\s+([A-Za-z_]\w*)/gm;

const isSource = (name) =>
  extname(name) === '.rs' || (SCRIPT.has(extname(name)) && !/\.(test|spec)\./.test(name) && !name.endsWith('.d.ts'));

function files(dir, skip) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return skip.has(entry.name) || entry.name.startsWith('.') ? [] : files(path, skip);
    return isSource(entry.name) ? [path] : [];
  });
}

export function exportsOf(file, text) {
  if (extname(file) === '.rs') return [...text.matchAll(RUST)].map((m) => m[1]);
  const names = [...text.matchAll(EXPORT)].map((m) => m[1]);
  for (const m of text.matchAll(REEXPORT)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) names.push(name);
    }
  }
  for (const m of text.matchAll(STAR)) names.push(`*${m[1]}`);
  if (/^export\s+default\s+(?!function|class|async|abstract)/m.test(text)) names.push('default');
  return names;
}

export function map(root, targets) {
  const skip = new Set([...SKIP, ...loadConfig(root).skip]);
  return targets
    .flatMap((target) => {
      const path = resolve(process.cwd(), target);
      return statSync(path).isDirectory() ? files(path, skip) : [path];
    })
    .map((file) => {
      const names = exportsOf(file, readFileSync(file, 'utf8'));
      return `${relative(root, file).replaceAll('\\', '/')}: ${names.join(', ') || '-'}`;
    })
    .join('\n');
}
