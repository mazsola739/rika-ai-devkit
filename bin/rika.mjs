#!/usr/bin/env node
// The one command of the kit: `rika <command>`. It works on the project in the current folder.
// It runs on Bun or on Node 20.11 or newer. Started by Node where Bun is installed, it hands over to Bun, so a
// project that uses Bun finds it in every command the kit starts. RIKA_RUNTIME=node keeps it on Node.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!process.versions.bun) {
  if (process.env.RIKA_RUNTIME !== 'node') {
    const me = fileURLToPath(import.meta.url);
    const run = spawnSync('bun', [me, ...process.argv.slice(2)], { stdio: 'inherit' });
    if (!run.error) process.exit(run.status ?? 1);
    if (run.error.code !== 'ENOENT') throw run.error;
  }
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 20 || (major === 20 && minor < 11)) {
    console.error(`rika needs Node 20.11 or newer (or Bun); this is Node ${process.versions.node}.`);
    process.exit(1);
  }
}
await import('../src/cli.mjs');
