#!/usr/bin/env node
/**
 * Runs one command with a task store behind Nx (see task-store.mjs): a task
 * whose hash the store holds is replayed, not run.
 *
 *   node tools/verify/ci/with-task-store.mjs <store folder> -- <command> [args…]
 *
 * `CREATIVO_TASK_STORE` is the switch, and it is closed: only the exact word
 * `write` keeps what the command ran and, when the command passed, drops
 * every archive it did not ask for — so after a run of every task the folder
 * holds exactly that run's tasks. Anything else reads: a new result is
 * refused, and the folder is left as it was found.
 *
 * It exits as the command did. In CI it also says, as the step's `store`
 * output, whether the folder is worth saving: `changed` only for a writing
 * run that passed and kept or dropped something.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { openStore, serve, summaryOf } from './task-store.mjs';

const argv = process.argv.slice(2);
const split = argv.indexOf('--');
const [dir] = argv;
const command = split < 0 ? [] : argv.slice(split + 1);
if (split !== 1 || !dir || command.length === 0) {
  console.error(
    'FAIL  usage: with-task-store.mjs <store folder> -- <command> [args…]',
  );
  process.exit(1);
}

const writable = process.env['CREATIVO_TASK_STORE'] === 'write';
const token = randomBytes(24).toString('hex');
const store = openStore({ dir, writable, token });
const server = await serve(store);

const child = spawn(command[0], command.slice(1), {
  stdio: 'inherit',
  env: {
    ...process.env,
    NX_SELF_HOSTED_REMOTE_CACHE_SERVER: server.url,
    NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN: token,
  },
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}
const code = await new Promise((resolve) => {
  child.once('error', (error) => {
    console.error(`FAIL  ${command[0]}: ${error.message}`);
    resolve(1);
  });
  child.once('exit', (status, signal) => resolve(signal ? 1 : (status ?? 1)));
});
await server.close();

// A failed run asked for only some of its tasks: nothing is dropped on it.
const removed = writable && code === 0 ? store.prune() : [];
const changed =
  writable && code === 0 && (store.counts.kept > 0 || removed.length > 0);
const summary = summaryOf({ writable, counts: store.counts, removed });
console.log(summary);
if (process.env['GITHUB_OUTPUT']) {
  appendFileSync(
    process.env['GITHUB_OUTPUT'],
    `store=${changed ? 'changed' : 'unchanged'}\n`,
  );
}
if (process.env['GITHUB_STEP_SUMMARY']) {
  appendFileSync(process.env['GITHUB_STEP_SUMMARY'], `${summary}\n`);
}
process.exit(code);
