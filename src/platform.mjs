// The few things Node and Bun do not share out of the box, written once, so the kit runs on either without a
// dependency: globs, a short hash, waiting, and the web page's server.
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

/** `**` any folders, `*` and `?` within one name, `{a,b}` alternatives, `[abc]` / `[!abc]` one character. */
export function globToRegExp(glob) {
  let out = '';
  let braces = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    const close = c === '[' ? glob.indexOf(']', i + 2) : -1;
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') {
        i++;
        out += '(?:[^/]*/)*';
      } else out += '.*';
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else if (c === '{') {
      braces++;
      out += '(?:';
    } else if (c === '}' && braces) {
      braces--;
      out += ')';
    } else if (c === ',' && braces) out += '|';
    else if (close > 0) {
      out += `[${glob.slice(i + 1, close).replace(/^!/, '^').replaceAll('\\', '\\\\')}]`;
      i = close;
    } else out += c.replace(/[.+^$()|[\]\\{}]/, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

/** The files under `cwd` that match the glob (forward slashes); node_modules and .git are not entered. */
export function scan(cwd, glob) {
  const pattern = globToRegExp(glob);
  const parts = glob.split('/');
  const depth = glob.includes('**') ? 12 : parts.length;
  const found = [];
  const walk = (folder, level) => {
    let entries;
    try {
      entries = readdirSync(join(cwd, folder), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (level < depth && entry.name !== 'node_modules' && entry.name !== '.git') walk(path, level + 1);
      } else if (pattern.test(path)) found.push(path);
    }
  };
  walk('', 1);
  return found.sort();
}

export const hash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 16);

export const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** A server on 127.0.0.1 that answers with `handler(Request) -> Response`. Rejects when the port is taken. */
export function serve(port, handler) {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const body = incoming.method === 'GET' || incoming.method === 'HEAD' ? undefined : Buffer.concat(chunks);
      const headers = Object.entries(incoming.headers).map(([name, value]) => [name, String(value)]);
      const response = await handler(new Request(`http://127.0.0.1${incoming.url}`, { method: incoming.method, headers, body }));
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      outgoing.writeHead(500);
      outgoing.end();
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', fail);
      done({
        port: server.address().port,
        stop: () => {
          server.close();
          server.closeAllConnections?.();
        },
      });
    });
  });
}
