/**
 * A store of finished Nx tasks: a folder of archives, one file per task
 * hash, answered over the protocol Nx speaks to a remote cache it is pointed
 * at (`NX_SELF_HOSTED_REMOTE_CACHE_SERVER` — `GET` and `PUT
 * /v1/cache/<hash>`, the body an archive Nx packs and unpacks itself).
 *
 * Why a server and not the folder: Nx's own cache folder is indexed by a
 * database keyed to the machine that wrote it, so a folder restored on
 * another machine holds nothing Nx will use ("unrecognized artifacts"). A
 * remote cache is what Nx reads from another machine, and this is the
 * smallest one — no package, no service, no account: it lives on the
 * loopback interface for the life of one command (with-task-store.mjs), and
 * the folder travels between runs however the caller carries it.
 *
 * What it holds to:
 *  - a hash is letters and digits, so a request can never name a path;
 *  - every request carries the token made for this command;
 *  - a store opened to read answers a `PUT` with 403 and keeps nothing;
 *  - an archive is written beside its name and moved into place, so a
 *    half-written one is never served;
 *  - it remembers every hash it served or kept, and `prune` drops the rest:
 *    after a run of every task the folder holds that run's tasks, no more.
 */
import { randomBytes } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

/** A task hash as a file name: letters and digits, nothing a path is made of. */
export const HASH = /^[A-Za-z0-9]{1,128}$/;

const ROUTE = /^\/v1\/cache\/([^/?#]+)$/;

/** The hash a request path names, or `null` when it names none. */
export function hashOf(path) {
  const route = ROUTE.exec(path ?? '');
  return route !== null && HASH.test(route[1]) ? route[1] : null;
}

/** The size of the archive at `file`, or `null` when there is none. */
function sizeOf(file) {
  try {
    const stat = statSync(file);
    return stat.isFile() ? stat.size : null;
  } catch {
    return null;
  }
}

/**
 * Opens the store in `dir`. `writable` is whether a `PUT` is kept; `token`
 * is the bearer token every request must carry.
 *
 * Returns the request `handle`r, the `counts` of what it answered, the
 * `touched` hashes (served or kept) and `prune()`, which removes every other
 * file of the folder and returns the names it removed.
 */
export function openStore({ dir, writable, token }) {
  mkdirSync(dir, { recursive: true });
  const counts = { replayed: 0, missed: 0, kept: 0, refused: 0 };
  const touched = new Set();

  const answer = (response, status) => {
    response.writeHead(status).end();
  };

  async function handle(request, response) {
    if (request.headers['authorization'] !== `Bearer ${token}`) {
      request.resume();
      return answer(response, 401);
    }
    const name = hashOf(request.url);
    if (name === null) {
      request.resume();
      return answer(response, 404);
    }
    const file = join(dir, name);

    if (request.method === 'GET') {
      const size = sizeOf(file);
      if (size === null) {
        counts.missed += 1;
        return answer(response, 404);
      }
      counts.replayed += 1;
      touched.add(name);
      response.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': size,
      });
      return pipeline(createReadStream(file), response);
    }

    if (request.method === 'PUT') {
      if (!writable) {
        request.resume();
        counts.refused += 1;
        return answer(response, 403);
      }
      const partial = join(dir, `.${name}.${randomBytes(6).toString('hex')}`);
      try {
        await pipeline(request, createWriteStream(partial));
        renameSync(partial, file);
      } catch (error) {
        rmSync(partial, { force: true });
        throw error;
      }
      counts.kept += 1;
      touched.add(name);
      return answer(response, 200);
    }

    request.resume();
    return answer(response, 405);
  }

  function prune() {
    const removed = [];
    for (const name of readdirSync(dir)) {
      if (touched.has(name)) continue;
      rmSync(join(dir, name), { recursive: true, force: true });
      removed.push(name);
    }
    return removed.sort();
  }

  return { handle, counts, touched, prune };
}

/**
 * Serves `store` on the loopback interface, on a port the system picks.
 * Resolves to the address and a `close()`.
 */
export function serve(store) {
  const server = createServer((request, response) => {
    store.handle(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    });
  });
}

/**
 * What a run did with the store, in one line: the tasks it replayed, the
 * tasks the store did not hold (so they ran), and for a writing run what it
 * kept and dropped.
 */
export function summaryOf({ writable, counts, removed }) {
  const parts = [`${counts.replayed} replayed`, `${counts.missed} run`];
  if (writable) {
    parts.push(`${counts.kept} kept`, `${removed.length} dropped`);
  }
  return `task store (${writable ? 'write' : 'read'}): ${parts.join(', ')}`;
}
