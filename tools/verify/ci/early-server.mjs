// A dev server started before the suite that needs it (serve-early.mjs is
// the CLI; early-server.spec.mjs pins this on real processes).
//
// A browser suite's dev server takes about half a minute to build first, and
// that build waits for nothing else the job does: the browser install, the
// functions build, the emulators. Left to Playwright it starts last, after
// all of them, and every machine pays for it in full. So CI's browser jobs
// start it first and let it build meanwhile:
//
// - `start` runs the server apart from the step that started it, writes its
//   output to a log and its process id beside the log, and returns;
// - `follow` is what Playwright then runs in the place of a server (the
//   configs' switch, CREATIVO_E2E_SERVER=started): it prints that log as it
//   grows and ends when the server's process has gone. Playwright itself
//   waits for the address to answer, so a server that never comes up fails
//   the run with its own words on the page, and one that stopped fails it at
//   once.
//
// Nothing here knows an app or a port: a server is a name, a command and
// the folder its log and process id are kept in.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

/** A server's name: it names two files. */
const NAME = /^[a-z][a-z0-9-]*$/;

/** How often `follow` looks at the log and the process. */
const LOOK_EVERY_MS = 200;

/** The log and the state file of the server `name` kept in `dir`. */
export function filesOf(dir, name) {
  if (!NAME.test(name)) {
    throw new Error(`not a server name: ${JSON.stringify(name)}`);
  }
  return { log: join(dir, `${name}.log`), state: join(dir, `${name}.json`) };
}

/** Whether the process `pid` is still there. */
export function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Not ours to signal is still there.
    return error.code === 'EPERM';
  }
}

/** What `start` wrote for `name`, or `null` when nothing was started. */
export function startedOf(dir, name) {
  const { state } = filesOf(dir, name);
  if (!existsSync(state)) return null;
  const { pid, command } = JSON.parse(readFileSync(state, 'utf8'));
  if (!Number.isInteger(pid) || pid <= 0 || !Array.isArray(command)) {
    throw new Error(`${state} is not a started server`);
  }
  return { pid, command };
}

/**
 * Starts `command` as the server `name`: in its own process group, so it
 * outlives the caller, with everything it prints in the log. Resolves with
 * its process id once it runs; a command that cannot be run rejects. One
 * server a name: a second `start` while the first runs is refused.
 */
export async function start({ dir, name, command, args = [], cwd }) {
  const { log, state } = filesOf(dir, name);
  const running = startedOf(dir, name);
  if (running !== null && isAlive(running.pid)) {
    throw new Error(
      `the ${name} server is already running (process ${running.pid})`,
    );
  }
  mkdirSync(dir, { recursive: true });
  const out = openSync(log, 'w');
  try {
    const child = spawn(command, args, {
      cwd,
      detached: true,
      stdio: ['ignore', out, out],
    });
    await once(child, 'spawn');
    writeFileSync(
      state,
      `${JSON.stringify({ pid: child.pid, command: [command, ...args] })}\n`,
    );
    child.unref();
    return child.pid;
  } finally {
    closeSync(out);
  }
}

/**
 * Hands `write` everything the server `name` has printed, and goes on doing
 * so until its process has gone; then resolves. A caller that only wants the
 * log so far aborts `signal`. Rejects when no such server was started: a run
 * told to wait for a server must never wait for nothing.
 */
export async function follow({
  dir,
  name,
  write,
  signal,
  alive = isAlive,
  lookEvery = LOOK_EVERY_MS,
}) {
  const started = startedOf(dir, name);
  if (started === null) {
    throw new Error(
      `no ${name} server was started: \`serve-early.mjs start ${name} -- <command>\` comes first`,
    );
  }
  const file = openSync(filesOf(dir, name).log, 'r');
  const buffer = Buffer.alloc(64 * 1024);
  let offset = 0;
  const drain = () => {
    for (;;) {
      const read = readSync(file, buffer, 0, buffer.length, offset);
      if (read === 0) return;
      offset += read;
      write(buffer.subarray(0, read));
    }
  };
  try {
    for (;;) {
      const there = alive(started.pid);
      // Read after the look: what a server printed as it went is not lost.
      drain();
      if (!there || signal?.aborted) return;
      await pause(lookEvery);
    }
  } finally {
    closeSync(file);
  }
}
