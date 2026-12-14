// The command line of the kit: the help, and each command handed to its file. bin/rika.mjs loads
// it.
import { check } from './check.mjs';
import { findRoot } from './config.mjs';
import { context } from './context.mjs';
import { hook } from './hook.mjs';
import { init } from './init.mjs';
import { doctor } from './doctor.mjs';
import { map } from './map.mjs';
import { mcp } from './mcp.mjs';
import { conflictsCli, workMerge } from './merge.mjs';
import { noteCli } from './notes.mjs';
import { testCli } from './testrun.mjs';
import { serverCli } from './servers.mjs';
import { taskCli } from './tasks.mjs';
import { teamCli } from './team.mjs';
import { todoCli } from './todo.mjs';
import { tunnelCli } from './tunnel.mjs';
import { ui } from './ui.mjs';
import { workDone, workList, workStart } from './work.mjs';

const HELP = `Usage: rika <command>
  init                    add the kit's files to this project (never overwrites)
  context                 short project overview for an AI agent
  map <folder|file>...    one line per file with its exported names
  check                   run the checks on the staged files (the pre-commit)
  check --all | --changed every file, or the files changed since the last commit; without the rewriting checks
  check --only <name>     run one check; --no-cache runs it even if it passed on these same files
  test [--failed]         run the tests and show only what failed; --failed: the last run, without running
  ui [--port <n>]         local web page: servers, checks, tests, tasks, agents, changes
  server [list]           the servers of rika.config.json and their state
  server ensure <name>    start it unless it runs (in any session), wait for it, print its address
  server stop|log <name>
  work start <name>       a worktree and branch of its own, with its own ports
  work list | done <name>
  work conflicts          the branches that would conflict at the merge (found early, nothing touched)
  work merge <name>       merge a worktree's branch when its checks pass and nothing conflicts
  team [status]           live agent sessions and the files they claimed
  team release <path>...  free a file a gone session claimed
  todo [add "<request>" | done <n> | drop <n> | said]  the requests notepad
  tunnel [port] | tunnel stop [port]  a public https address for the project running on this machine
  note "<text>" [--task ID]  a handoff note for the next agent session; note list shows them
  task ...                the task board (rika task --help)
  doctor                  is everything set up: bun, git, the config, the hooks
  mcp                     the commands as MCP tools on stdio (for any MCP client)
  hook <event>            what the Claude Code plugins run (JSON on stdin)`;

const [command, ...args] = process.argv.slice(2);
const root = findRoot(process.cwd());

try {
  if (command === 'init') console.log(init(root));
  else if (command === 'context') console.log(context(root));
  else if (command === 'map' && args.length) console.log(map(root, args));
  else if (command === 'check') {
    const at = args.indexOf('--only');
    if (at >= 0 && args[at + 1] === undefined) throw new Error('--only needs a check name');
    const only = at >= 0 ? args[at + 1] : undefined;
    const ok = check(root, { all: args.includes('--all'), changed: args.includes('--changed'), only, cache: !args.includes('--no-cache') });
    process.exit(ok ? 0 : 1);
  } else if (command === 'ui') await ui(root, args);
  else if (command === 'server') console.log(await serverCli(root, args));
  else if (command === 'work' && args[0] === 'start') console.log(workStart(root, args[1]));
  else if (command === 'work' && ['merge', 'conflicts'].includes(args[0])) {
    if (args[0] === 'merge') console.log(workMerge(root, args[1] ?? '', { checks: !args.includes('--no-checks') }));
    else console.log(conflictsCli(root));
  }
  else if (command === 'work' && args[0] === 'done') console.log(workDone(root, args[1] ?? ''));
  else if (command === 'work') console.log(workList(root));
  else if (command === 'todo') console.log(todoCli(root, args));
  else if (command === 'tunnel') console.log(await tunnelCli(root, args));
  else if (command === 'team') console.log(teamCli(root, args));
  else if (command === 'task') console.log(taskCli(root, args));
  else if (command === 'hook') process.exit(hook(args[0]));
  else if (command === 'test') {
    const { text, ok } = testCli(root, args);
    console.log(text);
    process.exit(ok ? 0 : 1);
  } else if (command === 'note') console.log(noteCli(root, args));
  else if (command === 'mcp') await mcp(root);
  else if (command === 'doctor') {
    const { text, ok } = doctor(root);
    console.log(text);
    process.exit(ok ? 0 : 1);
  }
  else {
    console.log(HELP);
    process.exit(!command || command === '--help' ? 0 : 1);
  }
} catch (error) {
  console.error(`rika: ${error.message}`);
  process.exit(1);
}
