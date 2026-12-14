// `rika tunnel`: a public https address for the project running on this machine, to try it on a phone or show it to
// someone, with nothing to set up in the project. It is a server like any other (list, log, the web page), kept in the
// shared state instead of rika.config.json.
import { loadConfig } from './config.mjs';
import { ensureServer, portOpen, stopServer, tunnelsOf } from './servers.mjs';
import { pathKey, updateState } from './state.mjs';
import { portOffset, portsOf } from './work.mjs';

const change = (root, edit) =>
  updateState(root, 'tunnels', {}, (all) => {
    const mine = (all[pathKey(root)] ??= {});
    edit(mine);
  });

/** The port of a configured server that is up, when the user names none. */
async function runningPort(root) {
  for (const server of loadConfig(root).servers) {
    for (const port of portsOf(root, server)) if (await portOpen(port)) return port;
  }
  return null;
}

export async function tunnelCli(root, args) {
  if (args[0] === 'stop') {
    const stopping = tunnelsOf(root).filter((item) => !args[1] || item.name === `tunnel-${args[1]}`);
    for (const item of stopping) {
      stopServer(root, item.name);
      change(root, (mine) => delete mine[item.name]);
    }
    return stopping.length ? stopping.map((item) => `${item.name}: stopped`).join('\n') : 'No tunnel is open.';
  }
  const port = args[0] ? Number(args[0]) : await runningPort(root);
  if (!Number.isInteger(port) || port <= 0) throw new Error('give the port the project runs on: rika tunnel <port>');
  if (!(await portOpen(port))) throw new Error(`nothing is listening on port ${port}: start the project first`);
  const name = `tunnel-${port}`;
  change(root, (mine) => {
    mine[name] = { name, tunnel: port - portOffset(root), run: 'cloudflared tunnel --url http://localhost:{target}' };
  });
  const result = await ensureServer(root, name);
  return `${result}\nAnyone with this address reaches port ${port}; close it with: rika tunnel stop`;
}
