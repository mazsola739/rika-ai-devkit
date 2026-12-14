// `rika hook <event>`: what the plugins' Claude Code hooks run. The hook's JSON comes on stdin.
//   session-start  prints the overview (it goes into the agent's context)
//   team-start     registers the session, so the others see it
//   pre-edit       claims the file an agent is about to edit; exit 2 stops the edit when another session has it
//   session-end    drops the session and its claims
//   core           records the event for the Core page (never fails)
//   stop           runs the checks on the changed files before the agent finishes; exit 2 sends it back to fix them
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findRoot, loadConfig } from './config.mjs';
import { context } from './context.mjs';
import { recordHook } from './core.mjs';
import { mainRoot } from './state.mjs';
import { claim, sessionEnd, sessionStart } from './team.mjs';

const RIKA = join(import.meta.dirname, '..', 'bin', 'rika.mjs');
const STOP_LINES = 60;

function input() {
  try {
    return JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    return {};
  }
}

/** Returns the exit code; the text for stdout or stderr is printed here. */
export function hook(event, data = input()) {
  const root = findRoot(data.cwd ?? process.cwd());
  const session = data.session_id ?? 'unknown';

  if (event === 'session-start') {
    console.log(context(root, { session }));
    return 0;
  }
  if (event === 'core') return recordHook(root, data);
  if (event === 'team-start') {
    sessionStart(root, session);
    return 0;
  }
  if (event === 'session-end') {
    sessionEnd(root, session);
    return 0;
  }
  if (event === 'pre-edit') {
    const file = data.tool_input?.file_path ?? data.tool_input?.notebook_path;
    if (!file) return 0;
    const team = loadConfig(root).team ?? {};
    // Exclusive files hold across worktrees, so the main worktree's list counts too: a worktree may have an older config.
    const main = mainRoot(root);
    const exclusive = [...new Set([...(team.exclusive ?? []), ...(main ? (loadConfig(main).team?.exclusive ?? []) : [])])];
    let note;
    const why = claim(root, session, file, { mode: team.claims ?? 'block', exclusive, warn: (text) => (note = text) });
    if (!why) {
      if (note) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: note } }));
      return 0;
    }
    console.error(why);
    return 2;
  }
  if (event === 'stop') {
    // Once sent back, the agent may stop the next time even if the checks still fail: no endless loop.
    if (data.stop_hook_active) return 0;
    const result = spawnSync(process.execPath, [RIKA, 'check', '--changed'], { cwd: root, encoding: 'utf8' });
    if (result.status === 0) return 0;
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trimEnd().split('\n').slice(-STOP_LINES).join('\n');
    console.error(`The checks fail on the changed files. Fix them before finishing:\n${output}`);
    return 2;
  }
  throw new Error(`unknown hook ${event}`);
}
