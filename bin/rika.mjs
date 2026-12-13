#!/usr/bin/env node
// The one command of the kit: `rika <command>`. It works on the project in the current folder.
// The kit runs on Bun. Started by Node (npx, an npm script), it hands over to Bun, or, without
// Bun, says how to get it instead of an error about a missing interpreter.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (typeof Bun !== 'undefined') {
  await import('../src/cli.mjs');
} else {
  const me = fileURLToPath(import.meta.url);
  const run = spawnSync('bun', [me, ...process.argv.slice(2)], { stdio: 'inherit' });
  if (run.error?.code === 'ENOENT') {
    console.error(`rika needs Bun (https://bun.sh); it does not run on Node alone.
Install it: npm install -g bun
Then run:   bunx rika-ai-devkit <command>`);
    process.exit(1);
  }
  if (run.error) throw run.error;
  process.exit(run.status ?? 1);
}
