#!/usr/bin/env node
/**
 * THE DESIGN CHECK'S LOCK: runs one command while it holds a machine-wide
 * lock, so that design checks run one at a time (a second run's emulators
 * would meet the first's ports, and its frames would be measured on a busy
 * CPU). `docs/accessibility-conventions.md`, «Checking a screen», says how
 * the design check uses it.
 *
 *   node tools/verify/design-check/with-lock.mjs [--ports=8080,9099]
 *     [--lock-dir=<path>] [--poll-ms=<n>] [--hold-limit-ms=<n>] <command> [<argument>…]
 *
 * Its own `--name=value` options come first, up to the first argument that
 * does not start with `--`; the rest is the command, passed on unchanged.
 *
 * - The lock is a folder that always holds its record, `holder.json`
 *   (`{ pid, startedAtUtcMs, command }`): the record is written into a
 *   fresh folder beside the lock path, and that folder is renamed onto the
 *   lock path, which succeeds only while no lock exists.
 * - While a live process holds it, the wrapper polls every `--poll-ms`. A
 *   holder older than `--hold-limit-ms`, counted from when it took the lock,
 *   stops the wait with exit 75.
 * - A dead holder's lock is taken over by one waiter at a time, under a
 *   `<lock>.takeover` folder made with `mkdir`; that waiter re-reads the
 *   record and removes the lock only when it still names the same dead
 *   process.
 * - Once it holds the lock, every `--ports` port must refuse a connection
 *   on 127.0.0.1; a taken port releases the lock and exits 75.
 * - The command runs without a shell, with stdio and the environment passed
 *   through. SIGINT, SIGTERM and SIGHUP are forwarded to it once each. The
 *   lock is released only after the command has exited.
 * - A filesystem error the wrapper did not expect (a plain file at the lock
 *   path, a folder it may not write) stops it before the command runs, with
 *   the error and exit 75; once the command has run, a lock it cannot
 *   release is reported and the command's code stands.
 *
 * Exit code: the command's own; 128 plus the signal's number when it ended
 * on a signal; 75 when nothing was checked (the lock was held too long or
 * could not be taken, or a port was taken); 2 for a usage error (no
 * command, an unknown option, a command that cannot start).
 */
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createConnection } from 'node:net';
import { constants } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';

/** A fixed absolute path: `os.tmpdir()` follows `TMPDIR`, which on macOS is per user and can differ between sessions. */
const DEFAULT_LOCK_DIR = '/tmp/creativo-design-check.lock';
const DEFAULT_POLL_MS = 2_000;
/** The design check's `globalTimeout` (26 min) plus ten minutes; recalibrated with it. */
const DEFAULT_HOLD_LIMIT_MS = 2_160_000;

/** Nothing was checked: the lock was held too long, or a port was taken. */
const NOT_RUN = 75;
const USAGE_ERROR = 2;

const TAKEOVER_ABANDONED_MS = 60_000;
const PORT_TIMEOUT_MS = 500;
const REPORT_EVERY_MS = 60_000;
const FORWARDED_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

const USAGE =
  'usage: node tools/verify/design-check/with-lock.mjs [--ports=<n,n>] [--lock-dir=<path>] [--poll-ms=<n>] [--hold-limit-ms=<n>] <command> [<argument>…]';

const say = (line) => process.stderr.write(`${line}\n`);

/** Whole seconds, or minutes from one minute up. */
function duration(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return seconds < 60
    ? `${seconds} s`
    : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** The options and the command, or the usage error. */
function parseArguments(argv) {
  const options = {
    ports: [],
    lockDir: DEFAULT_LOCK_DIR,
    pollMs: DEFAULT_POLL_MS,
    holdLimitMs: DEFAULT_HOLD_LIMIT_MS,
  };
  const positive = (name, value) => {
    if (!/^\d+$/.test(value) || Number(value) === 0) {
      throw new Error(
        `--${name} must be a whole number above 0, not "${value}"`,
      );
    }
    return Number(value);
  };
  let at = 0;
  try {
    for (; at < argv.length && argv[at].startsWith('--'); at += 1) {
      const match = /^--([a-z-]+)=(.*)$/.exec(argv[at]);
      if (match === null) throw new Error(`unknown option ${argv[at]}`);
      const [, name, value] = match;
      if (name === 'ports') {
        options.ports = value
          .split(',')
          .filter((port) => port !== '')
          .map((port) => {
            const number = positive(name, port);
            if (number > 65_535)
              throw new Error(`--ports: ${port} is not a port`);
            return number;
          });
      } else if (name === 'lock-dir') {
        if (!value.startsWith('/')) {
          throw new Error(
            `--lock-dir must be an absolute path, not "${value}"`,
          );
        }
        options.lockDir = value.replace(/\/+$/, '');
      } else if (name === 'poll-ms') {
        options.pollMs = positive(name, value);
      } else if (name === 'hold-limit-ms') {
        options.holdLimitMs = positive(name, value);
      } else {
        throw new Error(`unknown option --${name}`);
      }
    }
  } catch (error) {
    return { ok: false, error: error.message };
  }
  const command = argv.slice(at);
  if (command.length === 0) return { ok: false, error: 'no command to run' };
  return { ok: true, value: { ...options, command } };
}

/**
 * The lock as it stands: `absent`; `held`, with its record; or
 * `unreadable`, a folder at the lock path with no record this wrapper wrote.
 */
function readLock(lockDir) {
  let text;
  try {
    text = readFileSync(`${lockDir}/holder.json`, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    return existsSync(lockDir) ? { lock: 'unreadable' } : { lock: 'absent' };
  }
  try {
    const holder = JSON.parse(text);
    if (
      Number.isInteger(holder?.pid) &&
      Number.isFinite(holder?.startedAtUtcMs)
    ) {
      return { lock: 'held', holder };
    }
  } catch {
    // An unparseable record is reported as unreadable below.
  }
  return { lock: 'unreadable' };
}

const sameHolder = (a, b) =>
  a !== null &&
  b !== null &&
  a.pid === b.pid &&
  a.startedAtUtcMs === b.startedAtUtcMs;

/** Whether a process lives: `kill(pid, 0)` throws `ESRCH` only for one that does not. */
function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

/**
 * Moves a folder out of the lock path in one step, then deletes it. A
 * recursive delete in place would leave the lock path an empty folder for a
 * moment, and a rename onto an empty folder succeeds: another waiter could
 * take the lock just as the delete finished it off.
 */
function removeFolder(lockDir) {
  const trash = mkdtempSync(`${lockDir}.released-`);
  try {
    renameSync(lockDir, trash);
  } catch (error) {
    rmSync(trash, { recursive: true, force: true });
    if (error.code === 'ENOENT') return;
    throw error;
  }
  rmSync(trash, { recursive: true, force: true });
}

/** Takes the lock with a fresh record, or answers `null` when it is held. */
function tryTake(lockDir, command) {
  const record = { pid: process.pid, startedAtUtcMs: Date.now(), command };
  const staging = mkdtempSync(`${lockDir}.taking-`);
  writeFileSync(`${staging}/holder.json`, `${JSON.stringify(record)}\n`);
  try {
    renameSync(staging, lockDir);
    return record;
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    if (error.code === 'ENOTEMPTY' || error.code === 'EEXIST') return null;
    throw error;
  }
}

/**
 * The takeover of a dead holder's lock, one waiter at a time: the waiter
 * that makes `<lock>.takeover` re-reads the record and removes the lock only
 * when it still names the dead process it saw. Renaming the stale lock aside
 * without that check would let a second waiter that saw the same dead
 * process move the first waiter's new lock, and both would run. False when
 * another waiter is taking over.
 */
function takeOver(lockDir, dead) {
  const marker = `${lockDir}.takeover`;
  try {
    mkdirSync(marker);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    try {
      if (Date.now() - statSync(marker).mtimeMs > TAKEOVER_ABANDONED_MS) {
        rmSync(marker, { recursive: true, force: true });
      }
    } catch (statError) {
      if (statError.code !== 'ENOENT') throw statError;
    }
    return false;
  }
  try {
    const again = readLock(lockDir);
    if (
      again.lock === 'held' &&
      sameHolder(again.holder, dead) &&
      !isAlive(again.holder.pid)
    ) {
      say(
        `design check lock: pid ${dead.pid} (${dead.command}) died holding ${lockDir}; taking it over`,
      );
      removeFolder(lockDir);
    }
    return true;
  } finally {
    rmSync(marker, { recursive: true, force: true });
  }
}

/**
 * Waits for the lock and takes it: the record taken, or the message that
 * says why nothing was checked.
 */
async function acquire(options) {
  const command = options.command.join(' ');
  let reported = null;
  let reportedAt = 0;
  let unreadable = false;
  for (;;) {
    const record = tryTake(options.lockDir, command);
    if (record !== null) return { ok: true, value: record };
    const read = readLock(options.lockDir);
    if (read.lock === 'absent') {
      // Released between the two reads: try again after a beat.
      unreadable = false;
      await sleep(Math.min(options.pollMs, 50));
      continue;
    }
    if (read.lock === 'unreadable') {
      // Seen twice a poll apart, it is no lock this wrapper wrote: the
      // wrapper writes the record before the folder reaches the lock path.
      if (unreadable) {
        return {
          ok: false,
          error: `design check not run: the lock at ${options.lockDir} holds no readable holder.json; remove the folder if no design check is running`,
        };
      }
      unreadable = true;
      await sleep(options.pollMs);
      continue;
    }
    unreadable = false;
    const { holder } = read;
    if (!isAlive(holder.pid)) {
      if (!takeOver(options.lockDir, holder)) await sleep(options.pollMs);
      continue;
    }
    const heldMs = Date.now() - holder.startedAtUtcMs;
    if (heldMs > options.holdLimitMs) {
      return {
        ok: false,
        error: `design check not run: the lock at ${options.lockDir} has been held by pid ${holder.pid} (${holder.command}) for ${Math.floor(heldMs / 60_000)} min`,
      };
    }
    const now = Date.now();
    if (!sameHolder(reported, holder) || now - reportedAt >= REPORT_EVERY_MS) {
      say(
        `design check lock: waiting for ${options.lockDir}, held by pid ${holder.pid} (${holder.command}) for ${duration(heldMs)}`,
      );
      reported = holder;
      reportedAt = now;
    }
    await sleep(options.pollMs);
  }
}

/** Releases the lock, only while its record still names this process. */
function release(lockDir, record) {
  const read = readLock(lockDir);
  if (read.lock === 'held' && sameHolder(read.holder, record)) {
    removeFolder(lockDir);
  }
}

/** Whether something accepts a connection on 127.0.0.1 at the port. */
function portTaken(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const settle = (taken) => {
      socket.destroy();
      resolve(taken);
    };
    socket.setTimeout(PORT_TIMEOUT_MS, () => settle(false));
    socket.once('connect', () => settle(true));
    socket.once('error', () => settle(false));
  });
}

/** Runs the command; answers its exit code, or 128 plus the signal that ended it. */
function runCommand(command) {
  return new Promise((resolve) => {
    const child = spawn(command[0], command.slice(1), { stdio: 'inherit' });
    const forwarded = new Set();
    const forward = (signal) => {
      // Once each: `firebase emulators:exec` reads a second signal more
      // than 100 ms after the first as «stop now» and skips its shutdown.
      if (forwarded.has(signal)) return;
      forwarded.add(signal);
      child.kill(signal);
    };
    for (const signal of FORWARDED_SIGNALS) process.on(signal, forward);
    const done = (code) => {
      for (const signal of FORWARDED_SIGNALS) process.off(signal, forward);
      resolve(code);
    };
    child.once('error', (error) => {
      say(`with-lock: cannot run ${command[0]}: ${error.message}`);
      done(USAGE_ERROR);
    });
    child.once('exit', (code, signal) => {
      done(
        signal === null ? (code ?? 1) : 128 + (constants.signals[signal] ?? 0),
      );
    });
  });
}

async function main(argv) {
  const parsed = parseArguments(argv);
  if (!parsed.ok) {
    say(`with-lock: ${parsed.error}`);
    say(USAGE);
    return USAGE_ERROR;
  }
  const options = parsed.value;
  const waitStarted = Date.now();
  let taken;
  try {
    taken = await acquire(options);
  } catch (error) {
    say(
      `design check not run: the lock at ${options.lockDir} could not be taken: ${error.message}`,
    );
    return NOT_RUN;
  }
  if (!taken.ok) {
    say(taken.error);
    return NOT_RUN;
  }
  const record = taken.value;
  try {
    for (const port of options.ports) {
      if (await portTaken(port)) {
        say(
          `design check not run: port ${port} is in use; stop what holds it: pnpm dev, e2e:web, verify:p0, verify:csp, verify:appcheck, test:emulator, or another checkout's design check`,
        );
        return NOT_RUN;
      }
    }
    return await runCommand(options.command);
  } finally {
    try {
      release(options.lockDir, record);
    } catch (error) {
      // The code stands: what ran, ran. The next run reads the lock left
      // behind as a dead holder's and takes it over.
      say(
        `design check lock: could not release ${options.lockDir}: ${error.message}`,
      );
    }
    say(
      `design check lock: waited ${duration(record.startedAtUtcMs - waitStarted)}, held ${duration(Date.now() - record.startedAtUtcMs)}`,
    );
  }
}

process.exit(await main(process.argv.slice(2)));
