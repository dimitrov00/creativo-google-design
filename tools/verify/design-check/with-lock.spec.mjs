// node --test tools/verify/design-check/with-lock.spec.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

/*
 * The design check's lock (`with-lock.mjs`), run the way the scripts run it:
 * a process around a command. Each case has its own folder under the
 * system's temporary folder and passes `<folder>/lock` as `--lock-dir`,
 * never the real lock, so the folders the wrapper makes beside the lock stay
 * inside the case's folder too. The commands are `node -e` snippets that
 * leave their marks in that folder.
 */

const WITH_LOCK = join(
  dirname(fileURLToPath(import.meta.url)),
  'with-lock.mjs',
);
const NODE = process.execPath;
const CASE = { timeout: 20_000 };

const folders = [];
const running = new Set();

afterEach(() => {
  // A wrapper a failed case left waiting must not outlive the spec.
  for (const child of running) child.kill('SIGKILL');
  running.clear();
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A case's own folder and the lock path inside it. */
function caseFolder() {
  const folder = mkdtempSync(join(tmpdir(), 'with-lock-'));
  folders.push(folder);
  return { folder, lock: join(folder, 'lock') };
}

/** What the wrapper left at the lock path and beside it. */
const lockEntries = (folder) =>
  readdirSync(folder)
    .filter((name) => name.startsWith('lock'))
    .sort();

/** A JavaScript string literal, for a snippet. */
const literal = (text) => JSON.stringify(text);

/** A command that appends one line to a file. */
const appendLine = (file, line) => [
  NODE,
  '-e',
  `require('node:fs').appendFileSync(${literal(file)}, ${literal(`${line}\n`)});`,
];

/** A command that appends `<name> start`, then `<name> end` after `ms`. */
const startThenEnd = (file, name, ms) => [
  NODE,
  '-e',
  `const fs = require('node:fs');
   fs.appendFileSync(${literal(file)}, ${literal(`${name} start\n`)});
   setTimeout(() => fs.appendFileSync(${literal(file)}, ${literal(`${name} end\n`)}), ${ms});`,
];

/** Starts the wrapper; `done` resolves with its exit code and its output. */
function start(args) {
  const child = spawn(NODE, [WITH_LOCK, ...args], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  running.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  const done = new Promise((resolve) => {
    child.once('close', (code, signal) => {
      running.delete(child);
      resolve({ code, signal, stdout, stderr });
    });
  });
  return { child, done };
}

const run = (args) => start(args).done;

/** Waits until `test` holds, looking every 20 ms. */
async function waitFor(test, what, timeoutMs = 10_000) {
  const until = Date.now() + timeoutMs;
  while (!test()) {
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(20);
  }
}

const linesOf = (file) => readFileSync(file, 'utf8').trim().split('\n');

/** The pid of a process that has exited. */
function deadPid() {
  const { pid, status } = spawnSync(NODE, ['-e', '']);
  assert.equal(status, 0);
  return pid;
}

/** A lock as a crashed or a running wrapper leaves it. */
function writeLock(lock, holder) {
  mkdirSync(lock);
  writeFileSync(join(lock, 'holder.json'), `${JSON.stringify(holder)}\n`);
}

/** Asserts that the wrapper's output holds `text`, word for word. */
function says(output, text) {
  assert.ok(output.includes(text), `expected «${text}» in:\n${output}`);
}

describe('with-lock: one design check at a time', () => {
  it(
    'a free lock: the command runs, and the lock is gone afterwards',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      const mark = join(folder, 'mark');
      const result = await run([
        `--lock-dir=${lock}`,
        NODE,
        '-e',
        `const fs = require('node:fs');
       fs.writeFileSync(${literal(mark)}, String(fs.existsSync(${literal(join(lock, 'holder.json'))})));`,
      ]);
      assert.equal(result.code, 0, result.stderr);
      assert.equal(
        readFileSync(mark, 'utf8'),
        'true',
        'the lock is held while the command runs',
      );
      assert.deepEqual(lockEntries(folder), []);
      assert.match(
        result.stderr,
        /design check lock: waited \d+ s, held \d+ s/,
      );
    },
  );

  it(
    'a held lock waits: a second wrapper starts its command only after the first one’s has ended',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      const log = join(folder, 'log');
      // A second long, so the second wrapper starts while the first command
      // still runs, even on a busy machine.
      const first = start([
        `--lock-dir=${lock}`,
        '--poll-ms=50',
        ...startThenEnd(log, 'first', 1000),
      ]);
      await waitFor(() => existsSync(log), 'the first command');
      const second = start([
        `--lock-dir=${lock}`,
        '--poll-ms=50',
        ...appendLine(log, 'second start'),
      ]);
      const [a, b] = await Promise.all([first.done, second.done]);
      assert.equal(a.code, 0, a.stderr);
      assert.equal(b.code, 0, b.stderr);
      assert.deepEqual(linesOf(log), [
        'first start',
        'first end',
        'second start',
      ]);
      says(
        b.stderr,
        `design check lock: waiting for ${lock}, held by pid ${first.child.pid} (`,
      );
      assert.deepEqual(lockEntries(folder), []);
    },
  );

  it(
    'a dead holder (a holder.json naming a pid that has exited) is taken over',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      const dead = deadPid();
      writeLock(lock, {
        pid: dead,
        startedAtUtcMs: Date.now() - 5_000,
        command: 'a crashed run',
      });
      const log = join(folder, 'log');
      const result = await run([
        `--lock-dir=${lock}`,
        '--poll-ms=50',
        ...appendLine(log, 'ran'),
      ]);
      assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(linesOf(log), ['ran']);
      says(
        result.stderr,
        `design check lock: pid ${dead} (a crashed run) died holding ${lock}; taking it over`,
      );
      assert.deepEqual(lockEntries(folder), []);
    },
  );

  it(
    'two waiters released against one dead holder never run their commands at the same time',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      writeLock(lock, {
        pid: deadPid(),
        startedAtUtcMs: Date.now() - 5_000,
        command: 'a crashed run',
      });
      const log = join(folder, 'log');
      // Both start at once, so both find the dead holder at once.
      const a = start([
        `--lock-dir=${lock}`,
        '--poll-ms=50',
        ...startThenEnd(log, 'a', 300),
      ]);
      const b = start([
        `--lock-dir=${lock}`,
        '--poll-ms=50',
        ...startThenEnd(log, 'b', 300),
      ]);
      const [ra, rb] = await Promise.all([a.done, b.done]);
      assert.equal(ra.code, 0, ra.stderr);
      assert.equal(rb.code, 0, rb.stderr);
      const lines = linesOf(log);
      assert.equal(lines.length, 4, lines.join(' | '));
      // Each start is followed by its own end: never two starts in a row.
      for (const at of [0, 2]) {
        const name = lines[at].split(' ')[0];
        assert.deepEqual(
          lines.slice(at, at + 2),
          [`${name} start`, `${name} end`],
          lines.join(' | '),
        );
      }
      assert.deepEqual(lockEntries(folder), []);
    },
  );

  it(
    'a command that exits 3 makes the wrapper exit 3, and the lock is released',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      const result = await run([
        `--lock-dir=${lock}`,
        NODE,
        '-e',
        'process.exit(3)',
      ]);
      assert.equal(result.code, 3, result.stderr);
      assert.deepEqual(lockEntries(folder), []);
    },
  );

  it(
    'a command killed by SIGTERM makes the wrapper exit 143',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      const result = await run([
        `--lock-dir=${lock}`,
        NODE,
        '-e',
        "process.kill(process.pid, 'SIGTERM')",
      ]);
      assert.equal(result.code, 143, result.stderr);
      assert.deepEqual(lockEntries(folder), []);
    },
  );

  it(
    'SIGTERM sent to the wrapper reaches the child once, and the lock is released only after the child has exited',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      const started = join(folder, 'started');
      const log = join(folder, 'log');
      // The child logs each SIGTERM and exits 400 ms after the first, noting
      // whether the lock is still held; it gives up by itself after 5 s.
      const wrapper = start([
        `--lock-dir=${lock}`,
        NODE,
        '-e',
        `const fs = require('node:fs');
       let signals = 0;
       process.on('SIGTERM', () => {
         signals += 1;
         fs.appendFileSync(${literal(log)}, 'SIGTERM\\n');
         if (signals === 1) {
           setTimeout(() => {
             const held = fs.existsSync(${literal(join(lock, 'holder.json'))});
             fs.appendFileSync(${literal(log)}, 'lock held at exit: ' + held + '\\n');
             process.exit(0);
           }, 400);
         }
       });
       setTimeout(() => process.exit(9), 5000);
       fs.writeFileSync(${literal(started)}, 'yes');`,
      ]);
      await waitFor(() => existsSync(started), 'the command to start');
      wrapper.child.kill('SIGTERM');
      await sleep(150);
      // A second SIGTERM is not forwarded: `firebase emulators:exec` reads a
      // second signal as «stop now» and skips its clean shutdown.
      wrapper.child.kill('SIGTERM');
      const result = await wrapper.done;
      assert.equal(result.code, 0, result.stderr);
      assert.deepEqual(linesOf(log), ['SIGTERM', 'lock held at exit: true']);
      assert.deepEqual(lockEntries(folder), []);
    },
  );

  it(
    'a live holder (the spec’s own pid) older than --hold-limit-ms=500 makes the wrapper exit 75 within about a second',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      // The spec is the live holder, and it took the lock a minute ago. The
      // poll is longer than the case may last, so only a limit counted from
      // when the holder took the lock, not from when the wrapper began to
      // wait, ends the wait at the first look.
      writeLock(lock, {
        pid: process.pid,
        startedAtUtcMs: Date.now() - 61_000,
        command: 'the spec',
      });
      const log = join(folder, 'log');
      const began = Date.now();
      const result = await run([
        `--lock-dir=${lock}`,
        '--poll-ms=5000',
        '--hold-limit-ms=500',
        ...appendLine(log, 'ran'),
      ]);
      const tookMs = Date.now() - began;
      assert.equal(result.code, 75, result.stderr);
      says(
        result.stderr,
        `design check not run: the lock at ${lock} has been held by pid ${process.pid} (the spec) for 1 min`,
      );
      assert.ok(tookMs < 2_500, `the wrapper took ${tookMs} ms`);
      assert.equal(existsSync(log), false, 'the command did not run');
      assert.deepEqual(
        lockEntries(folder),
        ['lock'],
        'a live holder keeps its lock',
      );
    },
  );

  it(
    'a port the spec listens on makes the wrapper exit 75 naming it, and releases the lock',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      // An ephemeral 127.0.0.1 port of the spec's own, never an emulator's.
      const server = createServer((socket) => socket.destroy());
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      const log = join(folder, 'log');
      try {
        const result = await run([
          `--lock-dir=${lock}`,
          `--ports=${port}`,
          ...appendLine(log, 'ran'),
        ]);
        assert.equal(result.code, 75, result.stderr);
        says(
          result.stderr,
          `design check not run: port ${port} is in use; stop what holds it`,
        );
        assert.equal(existsSync(log), false, 'the command did not run');
        assert.deepEqual(lockEntries(folder), []);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    },
  );

  it(
    'a plain file at the lock path makes the wrapper exit 75 with the error, and the command does not run',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      writeFileSync(lock, 'not a lock\n');
      const log = join(folder, 'log');
      const result = await run([
        `--lock-dir=${lock}`,
        '--poll-ms=50',
        ...appendLine(log, 'ran'),
      ]);
      assert.equal(result.code, 75, result.stderr);
      says(
        result.stderr,
        `design check not run: the lock at ${lock} could not be taken: `,
      );
      assert.equal(existsSync(log), false, 'the command did not run');
      assert.deepEqual(
        lockEntries(folder),
        ['lock'],
        'the file stays, and nothing is left beside it',
      );
      assert.equal(readFileSync(lock, 'utf8'), 'not a lock\n');
    },
  );

  it(
    'a usage error (an unknown option) makes the wrapper exit 2, and it takes no lock',
    CASE,
    async () => {
      const { folder, lock } = caseFolder();
      const log = join(folder, 'log');
      const result = await run([
        `--lock-dir=${lock}`,
        '--colour=red',
        ...appendLine(log, 'ran'),
      ]);
      assert.equal(result.code, 2, result.stderr);
      says(result.stderr, 'with-lock: unknown option --colour');
      says(
        result.stderr,
        'usage: node tools/verify/design-check/with-lock.mjs',
      );
      assert.equal(existsSync(log), false, 'the command did not run');
      assert.deepEqual(lockEntries(folder), []);
    },
  );

  it(
    'a lock it cannot release once the command has run is reported, and the command’s code stands',
    {
      ...CASE,
      // Root writes into a read-only folder, so the release cannot fail.
      skip:
        process.getuid?.() === 0 ? 'root ignores folder permissions' : false,
    },
    async () => {
      const { folder, lock } = caseFolder();
      try {
        // The command makes the case's folder read-only, so the wrapper
        // cannot move its lock aside to release it, and exits 3.
        const result = await run([
          `--lock-dir=${lock}`,
          NODE,
          '-e',
          `require('node:fs').chmodSync(${literal(folder)}, 0o555); process.exit(3);`,
        ]);
        assert.equal(result.code, 3, result.stderr);
        says(result.stderr, `design check lock: could not release ${lock}: `);
        assert.match(
          result.stderr,
          /design check lock: waited \d+ s, held \d+ s/,
        );
        assert.deepEqual(lockEntries(folder), ['lock']);
      } finally {
        chmodSync(folder, 0o755);
      }
    },
  );
});
