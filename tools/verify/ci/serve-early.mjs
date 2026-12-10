#!/usr/bin/env node
/**
 * Starts a browser suite's dev server ahead of the suite, and stands in for
 * it when Playwright asks for one (early-server.mjs says why):
 *
 *   node tools/verify/ci/serve-early.mjs start <name> -- <command> [args…]
 *   node tools/verify/ci/serve-early.mjs follow <name>
 *
 * `start` returns as soon as the server runs; its log and process id are
 * kept under dist/.early-server. `follow` prints that log as it grows and
 * never ends while the server runs — Playwright stops it when the suite is
 * done — and fails when the server has stopped or was never started.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { follow, start } from './early-server.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIR = join(ROOT, 'dist', '.early-server');

const USAGE =
  'usage: serve-early.mjs start <name> -- <command> [args…] | serve-early.mjs follow <name>';

const [verb, name, ...rest] = process.argv.slice(2);

try {
  if (verb === 'start' && name && rest[0] === '--' && rest.length > 1) {
    const [command, ...args] = rest.slice(1);
    const pid = await start({ dir: DIR, name, command, args, cwd: ROOT });
    console.log(
      `the ${name} server builds meanwhile (process ${pid}): ${rest.slice(1).join(' ')}`,
    );
  } else if (verb === 'follow' && name && rest.length === 0) {
    // Playwright ends the stand-in when the suite is done: that is no failure.
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.on(signal, () => process.exit(0));
    }
    await follow({
      dir: DIR,
      name,
      write: (chunk) => process.stdout.write(chunk),
    });
    console.error(`FAIL  the ${name} server has stopped: its log is above`);
    process.exit(1);
  } else {
    console.error(USAGE);
    process.exit(2);
  }
} catch (error) {
  console.error(`FAIL  ${error.message}`);
  process.exit(1);
}
