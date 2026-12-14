// Holds a server on Windows. A shell started by `rika server ensure` ends with that command, so its pid says nothing
// about the server and Stop cannot find it; and a detached shell loses what some programs print. This small process
// runs detached instead, lives as long as the server, and writes the server's output to its log.
import { spawn } from 'node:child_process';
import { openSync, writeSync } from 'node:fs';

const { RIKA_RUN: command, RIKA_LOG: log, ...env } = process.env;
const out = openSync(log, 'a');
const child = spawn(command, { env, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => writeSync(out, chunk));
child.on('error', (error) => writeSync(out, `${error.message}\n`));
child.on('close', (code) => process.exit(code ?? 1));
