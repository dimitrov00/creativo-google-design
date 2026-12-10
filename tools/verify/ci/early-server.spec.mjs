// node --test tools/verify/ci/early-server.spec.mjs
//
// The dev server a browser job starts ahead of its suite (early-server.mjs,
// serve-early.mjs), on real processes, and the three places that have to
// agree for it to save any time without letting a run through:
//
// - the tool: a started server outlives its starter and keeps everything it
//   prints; following it hands all of that on and ends when the server has
//   gone; and a run told to wait for a server that was never started is
//   refused instead of waiting for nothing;
// - the workflow: each browser suite's job starts its own app's server as
//   the first thing it runs, and sets the switch on the suite itself;
// - the configs: the switch is closed — unset, Playwright starts the server
//   the workflow would have; `started`, it follows that one and starts none;
//   anything else stops the run — and the suite is the same either way. The
//   product suite stays one test at a time on CI; the showcase's scans, which
//   share nothing, run side by side.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { filesOf, follow, isAlive, start, startedOf } from './early-server.mjs';
import {
  SERVER_SWITCH,
  SHOWCASE_CONFIG_PATH,
  WEB_CONFIG_PATH,
  listRun,
  listing,
} from './e2e-listing.mjs';
import {
  jobsOf,
  occurrences,
  runsOf,
  withoutComments,
} from './workflow-text.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const CLI = join(HERE, 'serve-early.mjs');

const SCRATCH = mkdtempSync(join(tmpdir(), 'early-server-spec-'));
const STARTED = [];
after(() => {
  for (const pid of STARTED) {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
  rmSync(SCRATCH, { recursive: true, force: true });
});

let folders = 0;
const folder = () => join(SCRATCH, `servers-${folders++}`);

/** Starts `script` (node source) as the server `name` in a new folder. */
async function started(script, name = 'app', dir = folder()) {
  const pid = await start({
    dir,
    name,
    command: process.execPath,
    args: ['-e', script],
    cwd: SCRATCH,
  });
  STARTED.push(pid);
  return { dir, name, pid };
}

/** Waits until `check` holds, or fails after two seconds. */
async function until(check, what) {
  for (let waited = 0; waited < 2000; waited += 20) {
    if (check()) return;
    await pause(20);
  }
  assert.fail(`timed out waiting until ${what}`);
}

/** A server that prints `line` and then stays up. */
const STAYS_UP = (line) =>
  `console.log(${JSON.stringify(line)}); setInterval(() => {}, 1000);`;

/** Everything `follow` hands on, as text. */
function collector() {
  const chunks = [];
  return {
    write: (chunk) => chunks.push(Buffer.from(chunk)),
    text: () => Buffer.concat(chunks).toString('utf8'),
  };
}

describe('a server started ahead of its suite', () => {
  it('outlives its starter, with its process id and everything it prints kept', async () => {
    const { dir, name, pid } = await started(
      'console.log("to stdout"); console.error("to stderr"); setInterval(() => {}, 1000);',
    );
    assert.deepEqual(startedOf(dir, name), {
      pid,
      command: [
        process.execPath,
        '-e',
        'console.log("to stdout"); console.error("to stderr"); setInterval(() => {}, 1000);',
      ],
    });
    assert.ok(isAlive(pid), 'the server runs');
    const { log } = filesOf(dir, name);
    await until(
      () => /to stdout/.test(readFileSync(log, 'utf8')),
      'the log holds what it printed',
    );
    await until(
      () => /to stderr/.test(readFileSync(log, 'utf8')),
      'the log holds its errors too',
    );
  });

  it('is its own process group, so the step that started it can end', async () => {
    const { pid } = await started(STAYS_UP('up'));
    // A group of its own is signalled by its own id: nothing else is in it.
    process.kill(-pid, 'SIGKILL');
    await until(() => !isAlive(pid), 'the group is gone');
  });

  it('is one a name: a second is refused while the first runs, and takes its place once it has gone', async () => {
    const { dir, name, pid } = await started(STAYS_UP('first'));
    await assert.rejects(
      start({ dir, name, command: process.execPath, args: ['-e', ''] }),
      /already running/,
    );
    process.kill(-pid, 'SIGKILL');
    await until(() => !isAlive(pid), 'the first is gone');
    const second = await started(STAYS_UP('second'), name, dir);
    assert.notEqual(second.pid, pid);
    await until(
      () => readFileSync(filesOf(dir, name).log, 'utf8') === 'second\n',
      'the log is the second server’s alone',
    );
  });

  it('rejects a command that cannot be run, and leaves nothing started', async () => {
    const dir = folder();
    await assert.rejects(
      start({ dir, name: 'app', command: join(SCRATCH, 'no-such-command') }),
      /ENOENT/,
    );
    assert.equal(startedOf(dir, 'app'), null);
  });

  it('takes a name that names two files and nothing else', () => {
    for (const name of ['', '.', '..', '../x', 'a/b', 'A', '1a', 'a b']) {
      assert.throws(() => filesOf(SCRATCH, name), /not a server name/, name);
    }
    assert.deepEqual(filesOf('/d', 'web-2'), {
      log: '/d/web-2.log',
      state: '/d/web-2.json',
    });
  });
});

describe('following a started server', () => {
  it('hands on everything it printed, what came first included, and ends when it has gone', async () => {
    const { dir, name } = await started(
      'console.log("built"); setTimeout(() => { console.log("served"); }, 150);',
    );
    await until(
      () => /built/.test(readFileSync(filesOf(dir, name).log, 'utf8')),
      'the server printed before it was followed',
    );
    const seen = collector();
    await follow({ dir, name, write: seen.write, lookEvery: 10 });
    assert.equal(seen.text(), 'built\nserved\n');
  });

  it('goes on while the server runs, and stops when told with the log so far', async () => {
    const { dir, name, pid } = await started(STAYS_UP('listening'));
    const seen = collector();
    const stop = new AbortController();
    let ended = false;
    const following = follow({
      dir,
      name,
      write: seen.write,
      signal: stop.signal,
      lookEvery: 10,
    }).then(() => {
      ended = true;
    });
    await until(() => seen.text() === 'listening\n', 'the line is handed on');
    await pause(60);
    assert.equal(ended, false, 'a running server is followed on');
    stop.abort();
    await following;
    assert.ok(isAlive(pid), 'the server is not the follower’s to stop');
  });

  it('ends at once on a server that has stopped, with its last words', async () => {
    const { dir, name, pid } = await started(
      'console.error("port in use"); process.exit(3);',
    );
    await until(() => !isAlive(pid), 'the server has stopped');
    const seen = collector();
    await follow({ dir, name, write: seen.write, lookEvery: 10 });
    assert.equal(seen.text(), 'port in use\n');
  });

  it('refuses when no such server was started', async () => {
    const seen = collector();
    await assert.rejects(
      follow({ dir: folder(), name: 'app', write: seen.write }),
      /no app server was started/,
    );
    assert.equal(seen.text(), '', 'and nothing is handed on');
  });

  it('refuses a state file that names no process', async () => {
    const dir = folder();
    await started(STAYS_UP('up'), 'app', dir);
    writeFileSync(filesOf(dir, 'app').state, '{"pid":"1","command":[]}');
    assert.throws(() => startedOf(dir, 'app'), /not a started server/);
  });
});

describe('the command', () => {
  const run = (...args) =>
    spawnSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 30_000,
    });

  it('explains itself on anything but its two verbs, and runs nothing', () => {
    for (const args of [
      [],
      ['start'],
      ['start', 'web'],
      ['start', 'web', '--'],
      ['start', 'web', 'pnpm', 'exec'],
      ['follow'],
      ['follow', 'web', 'extra'],
      ['stop', 'web'],
    ]) {
      const result = run(...args);
      assert.equal(result.status, 2, args.join(' '));
      assert.match(result.stderr, /^usage: /);
    }
  });

  it('fails a follow of a server nobody started', () => {
    const result = run('follow', 'never-started-by-anyone');
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^FAIL {2}no never-started-by-anyone server/);
  });
});

/** The jobs that start a dev server, the app each serves and its config. */
const SUITES = [
  ['e2e-web', 'web', WEB_CONFIG_PATH],
  ['e2e-showcase', 'showcase', SHOWCASE_CONFIG_PATH],
];

describe('the browser jobs and their configs', () => {
  const WORKFLOW = read('.github/workflows/ci.yml');
  const CODE = withoutComments(WORKFLOW);
  const JOBS = jobsOf(WORKFLOW);

  it('start each suite’s own server as the first thing the job runs', () => {
    for (const [job, app] of SUITES) {
      const runs = runsOf(JOBS.get(job));
      assert.equal(
        runs[0],
        `node tools/verify/ci/serve-early.mjs start ${app} -- pnpm exec nx run ${app}:serve`,
        `${job} starts the ${app} server first`,
      );
      assert.equal(
        occurrences(JOBS.get(job), 'serve-early.mjs'),
        1,
        `${job} starts one server`,
      );
    }
    assert.equal(occurrences(CODE, 'serve-early.mjs'), SUITES.length);
  });

  it('set the switch on the suite, in those jobs alone', () => {
    for (const [job] of SUITES) {
      const body = JOBS.get(job);
      assert.equal(occurrences(body, SERVER_SWITCH), 1, job);
      // The step that runs the suite, its `env:` and the variables under it.
      const lines = body.split('\n');
      const suite = lines.findIndex((line) =>
        line.startsWith('      - run: pnpm run e2e:'),
      );
      assert.ok(suite >= 0, `${job} runs its suite`);
      assert.equal(lines[suite + 1], '        env:', `${job}'s suite has env`);
      const set = [];
      for (const line of lines.slice(suite + 2)) {
        if (!line.startsWith('          ')) break;
        set.push(line.trim());
      }
      assert.ok(
        set.includes(`${SERVER_SWITCH}: started`),
        `${job} sets the switch on its suite`,
      );
    }
    assert.equal(occurrences(CODE, SERVER_SWITCH), SUITES.length);
  });

  it('agree with the configs on the server and on who follows it', () => {
    for (const [job, app, path] of SUITES) {
      const config = read(path);
      assert.equal(
        occurrences(config, `process.env['${SERVER_SWITCH}']`),
        1,
        `${path} reads the switch once`,
      );
      assert.equal(
        occurrences(config, `command: 'pnpm nx run ${app}:serve'`),
        1,
        `${path} starts what ${job} starts`,
      );
      assert.equal(
        occurrences(
          config,
          `command: 'node tools/verify/ci/serve-early.mjs follow ${app}'`,
        ),
        1,
        `${path} follows the server ${job} started`,
      );
      // Its own server is never a stale one; a followed one is never a second.
      assert.equal(occurrences(config, 'reuseExistingServer: false'), 1, path);
      assert.equal(occurrences(config, 'reuseExistingServer: true'), 1, path);
      assert.equal(occurrences(config, 'webServer: webServerFromEnv()'), 1);
    }
  });

  // On the web's suite alone: listing the showcase's would load the showcase
  // app's own catalogue, and this spec's cache would then have to hash it.
  it('list the same suite whoever starts the server', () => {
    const own = listing().all;
    const followed = listing({ [SERVER_SWITCH]: 'started' }).all;
    assert.ok(own.size > 0, 'the web config lists its suite');
    assert.deepEqual([...followed].sort(), [...own].sort());
  });

  it('keep the product suite to one test at a time, and take the showcase scans side by side', () => {
    // P3-RU-35: the web config keeps the preset's CI policy — its tests
    // share one set of emulators. The showcase's share nothing.
    assert.equal(occurrences(read(WEB_CONFIG_PATH), 'workers:'), 0);
    assert.equal(
      occurrences(
        read(SHOWCASE_CONFIG_PATH),
        "workers: process.env['CI'] ? '75%' : undefined,",
      ),
      1,
    );
  });

  it('stop the run on any other word', () => {
    for (const [, , path] of SUITES) {
      for (const value of ['', 'start', 'Started', 'started ', 'true', '1']) {
        const result = listRun({ [SERVER_SWITCH]: value }, path);
        assert.notEqual(result.status, 0, `${path}: "${value}" is refused`);
        assert.ok(
          `${result.stderr}${JSON.stringify(result.report ?? '')}`.includes(
            SERVER_SWITCH,
          ),
          `${path}: the refusal of "${value}" names the switch`,
        );
      }
    }
  });
});
