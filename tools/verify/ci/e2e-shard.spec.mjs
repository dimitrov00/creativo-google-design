// node --test tools/verify/ci/e2e-shard.spec.mjs
//
// The e2e shards. CI's `e2e-web` job deals the product's e2e suite across
// machines through the config's shard switch, and `e2e-showcase` deals the
// accessibility scan through Playwright's own `--shard`. That only runs the
// suite while:
//
// - the shares the workflow asks for are 1…N of N, N written once per job —
//   a matrix of four that asks for thirds would silently drop a quarter;
// - the shares together are the whole suite, each test in exactly one
//   (proved on Playwright's own listing, as the screenshot switch is);
// - the switch is closed — unset runs everything, a well-formed share runs
//   that share, and anything else stops the run instead of reading as one
//   or the other.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SCREENSHOT_SWITCH,
  SHARD_SWITCH,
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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const WORKFLOW = read('.github/workflows/ci.yml');
const JOBS = jobsOf(WORKFLOW);

/** The `shard: [1, 2, …]` matrix of a job, as numbers. */
function shardsOf(name) {
  const body = JOBS.get(name);
  assert.ok(body, `the workflow has a \`${name}\` job`);
  const matrix = /^ {8}shard: \[([\d, ]+)\]\s*$/m.exec(body);
  assert.ok(matrix, `${name} has a shard matrix`);
  return matrix[1].split(',').map((entry) => Number(entry.trim()));
}

/** 1…count. */
const upTo = (count) => Array.from({ length: count }, (_, index) => index + 1);

/** CI's listing: the suite as the e2e-web job runs it, or one share of it. */
const ciListing = (shard) =>
  listing({
    [SCREENSHOT_SWITCH]: 'skip',
    ...(shard === undefined ? {} : { [SHARD_SWITCH]: shard }),
  }).all;

describe('the e2e shards', () => {
  it('asks e2e-web for shares 1…N of N through the switch, N written once', () => {
    const shards = shardsOf('e2e-web');
    assert.ok(shards.length > 1, 'the suite is dealt across machines');
    assert.deepEqual(shards, upTo(shards.length));
    assert.match(
      JOBS.get('e2e-web'),
      new RegExp(
        `^\\s+${SHARD_SWITCH}: \\$\\{\\{ matrix\\.shard \\}\\}/${shards.length}\\s*$`,
        'm',
      ),
    );
    assert.equal(
      occurrences(withoutComments(WORKFLOW), SHARD_SWITCH),
      1,
      'the switch is set in one job',
    );
    assert.equal(
      occurrences(read(WEB_CONFIG_PATH), `process.env['${SHARD_SWITCH}']`),
      1,
      'the config reads the switch once',
    );
  });

  it('asks e2e-showcase for shares 1…N of N on the command line', () => {
    const shards = shardsOf('e2e-showcase');
    assert.ok(shards.length > 1, 'the scan is dealt across machines');
    assert.deepEqual(shards, upTo(shards.length));
    assert.ok(
      runsOf(JOBS.get('e2e-showcase')).includes(
        `pnpm run e2e:showcase:a11y --shard=\${{ matrix.shard }}/${shards.length}`,
      ),
    );
    assert.equal(occurrences(withoutComments(WORKFLOW), '--shard='), 1);
  });

  it('keeps every machine going when one fails, so every report is kept', () => {
    for (const name of ['e2e-web', 'e2e-showcase']) {
      assert.match(JOBS.get(name), /^ {6}fail-fast: false\s*$/m, name);
    }
    assert.match(
      JOBS.get('e2e-web'),
      /^\s+name: e2e-report-\$\{\{ matrix\.shard \}\}\s*$/m,
      'each machine uploads its own report',
    );
  });

  it('deals the whole suite: every test in exactly one share', () => {
    const whole = ciListing();
    assert.ok(whole.size > 0, 'the suite lists tests');
    const total = shardsOf('e2e-web').length;
    const dealt = new Map();
    for (const shard of upTo(total)) {
      const share = ciListing(`${shard}/${total}`);
      assert.ok(share.size > 0, `share ${shard}/${total} holds tests`);
      for (const key of share) {
        assert.ok(!dealt.has(key), `${key} is in one share only`);
        dealt.set(key, shard);
      }
    }
    assert.deepEqual([...dealt.keys()].sort(), [...whole].sort());
  });

  it('runs everything with the switch unset, and one share of one is everything too', () => {
    const whole = ciListing();
    assert.deepEqual([...ciListing('1/1')].sort(), [...whole].sort());
  });

  it('stops the run on anything but <n>/<total> with 1 ≤ n ≤ total', () => {
    for (const value of [
      '0/4',
      '5/4',
      '1/0',
      '2',
      'x/4',
      '1/4/2',
      ' 1/4',
      '',
    ]) {
      const run = listRun({
        [SCREENSHOT_SWITCH]: 'skip',
        [SHARD_SWITCH]: value,
      });
      assert.notEqual(run.status, 0, `${SHARD_SWITCH}="${value}" is refused`);
      assert.match(
        `${run.stderr}${JSON.stringify(run.report ?? '')}`,
        new RegExp(SHARD_SWITCH),
        `the refusal of "${value}" names the switch`,
      );
    }
  });
});
