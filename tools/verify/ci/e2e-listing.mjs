// Playwright's own listing of the web e2e suite, for the specs in this
// folder that prove a switch of apps/web/playwright.config.mts on it
// (e2e-screenshot-tag.spec.mjs, e2e-shard.spec.mjs). `--list` loads the
// specs; it starts no server, no emulator and no browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const WEB_CONFIG_PATH = 'apps/web/playwright.config.mts';
/** Drops the `@screenshot` tests when it is exactly `skip`. */
export const SCREENSHOT_SWITCH = 'CREATIVO_E2E_SCREENSHOTS';
/** One machine's share of the suite: `<n>/<total>`. */
export const SHARD_SWITCH = 'CREATIVO_E2E_SHARD';

/** The Playwright CLI the workspace pins (`@playwright/test`). */
const PLAYWRIGHT_CLI = createRequire(import.meta.url).resolve(
  '@playwright/test/cli',
);

/**
 * One `playwright test --list` of the web config with the switches in `set`
 * and no other: the environment is cleaned of anything that would steer the
 * run — CI, both switches and Playwright's own variables (a JSON output file
 * name would take the listing off stdout). Returns the exit status, stderr
 * and the JSON report (`null` when none was printed).
 */
export function listRun(set = {}) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (
      key === 'CI' ||
      key === SCREENSHOT_SWITCH ||
      key === SHARD_SWITCH ||
      /^(PLAYWRIGHT|PW)_/.test(key)
    ) {
      delete env[key];
    }
  }
  Object.assign(env, set);
  const run = spawnSync(
    process.execPath,
    [
      PLAYWRIGHT_CLI,
      'test',
      '--list',
      '--reporter=json',
      '--config',
      WEB_CONFIG_PATH,
    ],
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
 * The listing with the switches in `set`, asserted to load —
 * `projectName|testId` keys, and which of them (and of their files) carry
 * `tag` (spelled without its `@`).
 */
export function listing(set = {}, tag = '') {
  const { status, stderr, report } = listRun(set);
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
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        const key = `${test.projectName}|${spec.id}`;
        all.add(key);
        if (tag !== '' && spec.tags.includes(tag)) {
          tagged.add(key);
          taggedFiles.add(spec.file);
        }
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites) walk(suite);
  return { all, tagged, taggedFiles };
}
