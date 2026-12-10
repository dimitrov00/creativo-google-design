// node --test tools/verify/ci/task-store.spec.mjs
//
// The task store (task-store.mjs) over real requests on the loopback
// interface, and the command that runs with it (with-task-store.mjs): what
// is kept comes back byte for byte; a request without the run's token, a
// name that is not a hash and a write to a store opened to read are all
// refused; and a writing run that passed leaves the folder holding exactly
// what it asked for.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hashOf, openStore, serve, summaryOf } from './task-store.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOKEN = 'the-token-of-this-run';
const SCRATCH = mkdtempSync(join(tmpdir(), 'task-store-spec-'));
after(() => rmSync(SCRATCH, { recursive: true, force: true }));

let folders = 0;
const folder = () => join(SCRATCH, `store-${folders++}`);

/** A store in a new folder, served; `ask(method, path, body?, token?)` requests it. */
async function served({ writable, files = {} }) {
  const dir = folder();
  const store = openStore({ dir, writable, token: TOKEN });
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(dir, name), text);
  }
  const server = await serve(store);
  const ask = (method, path, body, token = TOKEN) =>
    fetch(`${server.url}${path}`, {
      method,
      body,
      headers: token === null ? {} : { authorization: `Bearer ${token}` },
    });
  return { dir, store, ask, close: server.close };
}

/** Every byte value, twice over: an archive is not text. */
const ARCHIVE = Uint8Array.from({ length: 512 }, (_, index) => index % 256);

describe('the task store', () => {
  it('reads a hash off the one path, and nothing that could be a path', () => {
    assert.equal(
      hashOf('/v1/cache/15110115720677544614'),
      '15110115720677544614',
    );
    assert.equal(hashOf('/v1/cache/abcDEF012'), 'abcDEF012');
    for (const path of [
      '/v1/cache/',
      '/v1/cache/..',
      '/v1/cache/a/b',
      '/v1/cache/..%2F..%2Fetc',
      '/v1/cache/.partial',
      '/v1/cache/a.b',
      '/v1/cache/abc?x=1',
      '/v2/cache/abc',
      '/abc',
      '',
      undefined,
    ]) {
      assert.equal(hashOf(path), null, String(path));
    }
    assert.equal(hashOf(`/v1/cache/${'a'.repeat(129)}`), null);
  });

  it('keeps an archive and replays it byte for byte', async () => {
    const { dir, store, ask, close } = await served({ writable: true });
    try {
      assert.equal((await ask('GET', '/v1/cache/123')).status, 404);
      assert.equal((await ask('PUT', '/v1/cache/123', ARCHIVE)).status, 200);
      const replayed = await ask('GET', '/v1/cache/123');
      assert.equal(replayed.status, 200);
      assert.equal(
        replayed.headers.get('content-type'),
        'application/octet-stream',
      );
      assert.deepEqual(new Uint8Array(await replayed.arrayBuffer()), ARCHIVE);
      assert.deepEqual(readdirSync(dir), ['123'], 'no partial file is left');
      assert.deepEqual(store.counts, {
        replayed: 1,
        missed: 1,
        kept: 1,
        refused: 0,
      });
      assert.deepEqual([...store.touched], ['123']);
    } finally {
      await close();
    }
  });

  it('refuses a request without this run’s token, and keeps nothing of it', async () => {
    const { dir, store, ask, close } = await served({
      writable: true,
      files: { 123: 'held' },
    });
    try {
      for (const token of [null, 'another-token', '']) {
        assert.equal(
          (await ask('GET', '/v1/cache/123', undefined, token)).status,
          401,
        );
        assert.equal(
          (await ask('PUT', '/v1/cache/456', ARCHIVE, token)).status,
          401,
        );
      }
      assert.deepEqual(readdirSync(dir), ['123']);
      assert.deepEqual(store.counts, {
        replayed: 0,
        missed: 0,
        kept: 0,
        refused: 0,
      });
    } finally {
      await close();
    }
  });

  it('opened to read, replays what it holds and refuses every write', async () => {
    const { dir, store, ask, close } = await served({
      writable: false,
      files: { 123: 'held' },
    });
    try {
      assert.equal(await (await ask('GET', '/v1/cache/123')).text(), 'held');
      assert.equal((await ask('PUT', '/v1/cache/456', ARCHIVE)).status, 403);
      assert.equal((await ask('PUT', '/v1/cache/123', ARCHIVE)).status, 403);
      assert.deepEqual(readdirSync(dir), ['123']);
      assert.equal(readFileSync(join(dir, '123'), 'utf8'), 'held');
      assert.equal(store.counts.refused, 2);
      assert.equal(store.counts.kept, 0);
    } finally {
      await close();
    }
  });

  it('answers a name that is not a hash with 404, and writes nothing for it', async () => {
    const { dir, ask, close } = await served({
      writable: true,
      files: { '.123.abcdef': 'a half-written archive' },
    });
    try {
      for (const path of [
        '/v1/cache/..%2Foutside',
        '/v1/cache/.123.abcdef',
        '/v1/cache/a/b',
        '/elsewhere',
      ]) {
        assert.equal((await ask('GET', path)).status, 404, path);
        assert.equal((await ask('PUT', path, ARCHIVE)).status, 404, path);
      }
      assert.deepEqual(readdirSync(dir), ['.123.abcdef']);
      assert.deepEqual(readdirSync(SCRATCH).includes('outside'), false);
      assert.equal((await ask('DELETE', '/v1/cache/123')).status, 405);
    } finally {
      await close();
    }
  });

  it('drops, on prune, everything the run neither replayed nor kept', async () => {
    const { dir, store, ask, close } = await served({
      writable: true,
      files: {
        100: 'asked for',
        200: 'stale',
        300: 'stale',
        '.400.ab': 'torn',
      },
    });
    try {
      await (await ask('GET', '/v1/cache/100')).arrayBuffer();
      await ask('GET', '/v1/cache/999');
      await ask('PUT', '/v1/cache/500', ARCHIVE);
      assert.deepEqual(store.prune(), ['.400.ab', '200', '300']);
      assert.deepEqual(readdirSync(dir).sort(), ['100', '500']);
      assert.deepEqual(store.prune(), [], 'a second prune finds nothing');
    } finally {
      await close();
    }
  });

  it('says in one line what a run did', () => {
    const counts = { replayed: 43, missed: 3, kept: 3, refused: 0 };
    assert.equal(
      summaryOf({ writable: true, counts, removed: ['1', '2'] }),
      'task store (write): 43 replayed, 3 run, 3 kept, 2 dropped',
    );
    assert.equal(
      summaryOf({
        writable: false,
        counts: { ...counts, kept: 0, refused: 3 },
        removed: [],
      }),
      'task store (read): 43 replayed, 3 run',
    );
  });
});

/**
 * A command for the wrapper to run: it asks the store for `held`, offers
 * `made`, and exits with `code` — what Nx does with a task it has and a task
 * it had to run.
 */
const CLIENT = `
  const base = process.env.NX_SELF_HOSTED_REMOTE_CACHE_SERVER + '/v1/cache/';
  const headers = { authorization: 'Bearer ' + process.env.NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN };
  const held = await fetch(base + 'held', { headers });
  const made = await fetch(base + 'made', { method: 'PUT', headers, body: 'a new result' });
  console.log('held ' + held.status + ' made ' + made.status);
  process.exit(Number(process.argv[1]));
`;

/** Runs the wrapper over CLIENT in a folder holding `held` and `stale`. */
function wrapped({ mode, code }) {
  const dir = folder();
  const outputs = join(SCRATCH, `outputs-${folders++}`);
  openStore({ dir, writable: true, token: TOKEN });
  writeFileSync(join(dir, 'held'), 'an old result');
  writeFileSync(join(dir, 'stale'), 'nobody asks for this');
  writeFileSync(outputs, '');
  const env = { ...process.env, GITHUB_OUTPUT: outputs };
  delete env['GITHUB_STEP_SUMMARY'];
  if (mode === undefined) delete env['CREATIVO_TASK_STORE'];
  else env['CREATIVO_TASK_STORE'] = mode;
  const run = spawnSync(
    process.execPath,
    [
      join(HERE, 'with-task-store.mjs'),
      dir,
      '--',
      process.execPath,
      '--input-type=module',
      '-e',
      CLIENT,
      String(code),
    ],
    { encoding: 'utf8', env },
  );
  return {
    status: run.status,
    stdout: run.stdout,
    held: readdirSync(dir).sort(),
    output: readFileSync(outputs, 'utf8').trim(),
  };
}

describe('a command run with the task store', () => {
  it('reads unless told the exact word: the new result is refused, the folder left as found', () => {
    for (const mode of [undefined, 'read', 'true', 'WRITE', 'write ']) {
      const run = wrapped({ mode, code: 0 });
      assert.equal(run.status, 0, String(mode));
      assert.match(run.stdout, /^held 200 made 403$/m, String(mode));
      assert.match(run.stdout, /^task store \(read\): 1 replayed, 0 run$/m);
      assert.deepEqual(run.held, ['held', 'stale'], String(mode));
      assert.equal(run.output, 'store=unchanged', String(mode));
    }
  });

  it('told to write, keeps the new result and drops what the run did not ask for', () => {
    const run = wrapped({ mode: 'write', code: 0 });
    assert.equal(run.status, 0);
    assert.match(run.stdout, /^held 200 made 200$/m);
    assert.match(
      run.stdout,
      /^task store \(write\): 1 replayed, 0 run, 1 kept, 1 dropped$/m,
    );
    assert.deepEqual(run.held, ['held', 'made']);
    assert.equal(run.output, 'store=changed');
  });

  it('exits as the command did, and drops nothing after a failure', () => {
    const run = wrapped({ mode: 'write', code: 7 });
    assert.equal(run.status, 7);
    assert.deepEqual(run.held, ['held', 'made', 'stale']);
    assert.equal(run.output, 'store=unchanged');
  });

  it('refuses to run without a folder and a command', () => {
    for (const args of [[], [folder()], [folder(), '--'], ['--', 'node']]) {
      const run = spawnSync(
        process.execPath,
        [join(HERE, 'with-task-store.mjs'), ...args],
        { encoding: 'utf8' },
      );
      assert.equal(run.status, 1, args.join(' '));
      assert.match(run.stderr, /^FAIL {2}usage: /);
    }
  });
});
