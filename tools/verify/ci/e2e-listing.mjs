// Playwright's own listing of an e2e suite — the web's, unless a spec names
// the showcase's — for the specs in this folder that prove a switch of a
// Playwright config on it (e2e-screenshot-tag.spec.mjs, e2e-shard.spec.mjs,
// early-server.spec.mjs) and for the tool that weighs the shards
// (weigh-shards.mjs). `--list` loads the specs; it starts no server, no
// emulator and no browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const WEB_CONFIG_PATH = 'apps/web/playwright.config.mts';
export const SHOWCASE_CONFIG_PATH = 'apps/showcase/playwright.config.mts';
/** Drops the `@screenshot` tests when it is exactly `skip`. */
export const SCREENSHOT_SWITCH = 'CREATIVO_E2E_SCREENSHOTS';
/** One machine's share of the suite: `<n>/<total>`. */
export const SHARD_SWITCH = 'CREATIVO_E2E_SHARD';
/** Who starts the dev server: unset, Playwright; `started`, the job did. */
export const SERVER_SWITCH = 'CREATIVO_E2E_SERVER';
/**
 * How large each machine's share is: `56:41:56`, one weight per machine, in
 * dealing order (shard-weights.mjs). Playwright's own variable, read by its
 * CLI and not by our config, and not in its documentation:
 * e2e-shard.spec.mjs fails when a new Playwright stops reading it.
 */
export const SHARD_WEIGHTS = 'PWTEST_SHARD_WEIGHTS';

/** The Playwright CLI the workspace pins (`@playwright/test`). */
export const PLAYWRIGHT_CLI = createRequire(import.meta.url).resolve(
  '@playwright/test/cli',
);

/**
 * One `playwright test --list` of `config` (the web's, by default) with the
 * switches in `set` and no other: the environment is cleaned of anything
 * that would steer the run — CI, every switch and Playwright's own variables
 * (a JSON output file name would take the listing off stdout). Returns the
 * exit status, stderr and the JSON report (`null` when none was printed).
 */
export function listRun(set = {}, config = WEB_CONFIG_PATH) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (
      key === 'CI' ||
      key === SCREENSHOT_SWITCH ||
      key === SHARD_SWITCH ||
      key === SERVER_SWITCH ||
      /^(PLAYWRIGHT|PW|PWTEST)_/.test(key)
    ) {
      delete env[key];
    }
  }
  Object.assign(env, set);
  const run = spawnSync(
    process.execPath,
    [PLAYWRIGHT_CLI, 'test', '--list', '--reporter=json', '--config', config],
    {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120_000,
    },
  );
  // A spec that fails to load exits 1 with its error in the JSON, not on stderr.
  let report = null;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    report = null;
  }
  return { status: run.status, stderr: run.stderr, report };
}

/**
 * Every test of a Playwright JSON report, in the report's order, each with
 * a key that names it in any listing of the suite: its project, its file
 * and its titles from the outermost `describe` in. The report's own
 * `spec.id` is no such name — it is the id of the spec's first listed
 * project, so the same tablet test has one id in the whole suite and
 * another in a share that holds no phone run of it.
 */
export function testsOf(report) {
  const tests = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? []) {
      const name = [...titles, spec.title].join(' › ');
      for (const test of spec.tests) {
        tests.push({
          key: `${test.projectName}|${spec.file}|${name}`,
          project: test.projectName,
          spec,
          test,
        });
      }
    }
    for (const child of suite.suites ?? []) {
      walk(child, [...titles, child.title]);
    }
  };
  for (const suite of report.suites) walk(suite, []);
  return tests;
}

/**
 * The listing of `config` with the switches in `set`, asserted to load — one
 * key per test (see `testsOf`), and which of them (and of their files) carry
 * `tag` (spelled without its `@`).
 */
export function listing(set = {}, tag = '', config = WEB_CONFIG_PATH) {
  const { status, stderr, report } = listRun(set, config);
  const loadErrors = (report?.errors ?? []).map((error) => error.message);
  assert.equal(
    status,
    0,
    `playwright --list exited ${status}\n${stderr}\n${loadErrors.join('\n')}`,
  );
  assert.ok(report, 'playwright --list printed its JSON report');
  assert.deepEqual(loadErrors, [], 'the specs load');
  const all = new Set();
  const tagged = new Set();
  const taggedFiles = new Set();
  const tests = testsOf(report);
  for (const { key, spec } of tests) {
    all.add(key);
    if (tag !== '' && spec.tags.includes(tag)) {
      tagged.add(key);
      taggedFiles.add(spec.file);
    }
  }
  assert.equal(all.size, tests.length, 'every test has a key of its own');
  return { all, tagged, taggedFiles };
}
