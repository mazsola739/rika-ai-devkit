// Which package manager a project uses, so what the kit writes and prints runs there.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const LOCKS = [
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['package-lock.json', 'npm'],
];

/** By the lock file; without one, whatever runs the kit now. */
export const packageManager = (root) =>
  LOCKS.find(([file]) => existsSync(join(root, file)))?.[1] ?? (process.versions.bun ? 'bun' : 'npm');

export const runScript = (manager, name, { quiet = false } = {}) => {
  const silent = quiet ? '--silent ' : '';
  return manager === 'pnpm' ? `pnpm ${silent}run ${name}` : `${manager} run ${silent}${name}`;
};

/** How a project that has the package calls `rika`. */
export const rikaCommand = (manager, { quiet = false } = {}) =>
  ({ bun: `bun run ${quiet ? '--silent ' : ''}rika`, pnpm: 'pnpm exec rika', yarn: 'yarn rika', npm: 'npx --no-install rika' })[manager];
