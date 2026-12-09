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
// - the weights that size the e2e-web shares (shard-weights.mjs) are one a
//   machine, and Playwright still reads them — the variable is its own and
//   undocumented, and without it the deal is by count again: whole, but
//   with one machine carrying twice the work;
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
  SHARD_WEIGHTS,
  WEB_CONFIG_PATH,
  listRun,
  listing,
} from './e2e-listing.mjs';
import { weightsFrom } from './shard-weights.mjs';
import {
  jobsOf,
  occurrences,
  runsOf,
  shardsOf as matrixOf,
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
  const shards = matrixOf(body);
  assert.ok(shards, `${name} has a shard matrix`);
  return shards;
}

/** The weights line the e2e-web job hands Playwright, as written. */
function weightsLine() {
  const line = new RegExp(`^\\s+${SHARD_WEIGHTS}: '([^']*)'\\s*$`, 'm').exec(
    JOBS.get('e2e-web'),
  );
  assert.ok(line, `e2e-web sets ${SHARD_WEIGHTS}, in quotes`);
  return line[1];
}

/** 1…count. */
const upTo = (count) => Array.from({ length: count }, (_, index) => index + 1);

const LISTINGS = new Map();
/**
 * CI's listing: the suite as the e2e-web job runs it, or one share of it,
 * dealt by `weights` or — with none — by count. Listed once each.
 */
function ciListing(shard, weights) {
  const id = `${shard}|${weights}`;
  if (!LISTINGS.has(id)) {
    LISTINGS.set(
      id,
      listing({
        [SCREENSHOT_SWITCH]: 'skip',
        ...(shard === undefined ? {} : { [SHARD_SWITCH]: shard }),
        ...(weights === undefined ? {} : { [SHARD_WEIGHTS]: weights }),
      }).all,
    );
  }
  return LISTINGS.get(id);
}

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

  it('weighs the e2e-web shares: one weight a machine, in quotes', () => {
    // Bare, `56:41:56` is a base-60 number to a YAML 1.1 reader.
    const line = weightsLine();
    const weights = weightsFrom(line);
    assert.ok(weights, `"${line}" is whole numbers joined by colons`);
    assert.equal(
      weights.length,
      shardsOf('e2e-web').length,
      'one weight for each machine',
    );
    assert.ok(
      new Set(weights).size > 1,
      'equal weights are a deal by count: drop the variable instead',
    );
    assert.equal(
      occurrences(withoutComments(WORKFLOW), SHARD_WEIGHTS),
      1,
      'the weights are set in one job',
    );
  });

  it('deals the whole suite: every test in exactly one share', () => {
    const whole = ciListing();
    assert.ok(whole.size > 0, 'the suite lists tests');
    const total = shardsOf('e2e-web').length;
    const weights = weightsLine();
    const dealt = new Map();
    for (const shard of upTo(total)) {
      const share = ciListing(`${shard}/${total}`, weights);
      assert.ok(share.size > 0, `share ${shard}/${total} holds tests`);
      for (const key of share) {
        assert.ok(!dealt.has(key), `${key} is in one share only`);
        dealt.set(key, shard);
      }
    }
    assert.deepEqual([...dealt.keys()].sort(), [...whole].sort());
  });

  it('deals the whole suite by count too, whatever the weights', () => {
    const whole = ciListing();
    const total = shardsOf('e2e-web').length;
    const dealt = new Set();
    let count = 0;
    for (const shard of upTo(total)) {
      const share = ciListing(`${shard}/${total}`);
      count += share.size;
      for (const key of share) dealt.add(key);
    }
    assert.equal(count, whole.size, 'no test is in two shares');
    assert.deepEqual([...dealt].sort(), [...whole].sort());
  });

  it('is still read by Playwright: the weights change the deal', () => {
    // The share whose weight is furthest from an equal one must not be the
    // share a deal by count gives that machine.
    const line = weightsLine();
    const weights = weightsFrom(line);
    const equal =
      weights.reduce((sum, weight) => sum + weight, 0) / weights.length;
    const distance = weights.map((weight) => Math.abs(weight - equal));
    const shard = `${distance.indexOf(Math.max(...distance)) + 1}/${weights.length}`;
    assert.notDeepEqual(
      [...ciListing(shard, line)].sort(),
      [...ciListing(shard)].sort(),
      `Playwright deals share ${shard} the same with and without ${SHARD_WEIGHTS}: ` +
        'it no longer reads the variable, and the shards are dealt by count again',
    );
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
