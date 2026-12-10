// node --test tools/verify/ci/shard-weights.spec.mjs
//
// The dealing behind PWTEST_SHARD_WEIGHTS (shard-weights.mjs), on plain
// numbers: every test is dealt once, in order, and no other deal in order
// leaves the busiest machine with less work.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  loadsOf,
  meanSeconds,
  weightsFrom,
  weightsLine,
  weightsOf,
} from './shard-weights.mjs';

const sum = (values) => values.reduce((total, value) => total + value, 0);
const heaviest = (durations, weights) =>
  Math.max(...loadsOf(durations, weights));

/** Every way to deal `count` tests in order to `machines`, one or more each. */
function everyDeal(count, machines) {
  if (machines === 1) return [[count]];
  const deals = [];
  for (let first = 1; first <= count - (machines - 1); first += 1) {
    for (const rest of everyDeal(count - first, machines - 1)) {
      deals.push([first, ...rest]);
    }
  }
  return deals;
}

describe('the shard weights', () => {
  it('deals equal tests equally', () => {
    assert.deepEqual(weightsOf(new Array(12).fill(3), 4), [3, 3, 3, 3]);
    assert.deepEqual(weightsOf([5], 1), [1]);
  });

  it('gives the machine with the slow tests fewer of them', () => {
    // Eight quick scans, then four slow flows: the suite's own shape.
    const durations = [1, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 4];
    const weights = weightsOf(durations, 3);
    assert.deepEqual(weights, [8, 2, 2]);
    assert.deepEqual(loadsOf(durations, weights), [8, 8, 8]);
    // Dealt by count, the last machine would carry twice the work.
    assert.deepEqual(loadsOf(durations, [4, 4, 4]), [4, 4, 16]);
  });

  it('deals every test once and every machine at least one', () => {
    const durations = [9, 1, 1, 1, 30, 2, 2, 7, 7, 1, 1, 1, 12];
    for (let machines = 1; machines <= durations.length; machines += 1) {
      const weights = weightsOf(durations, machines);
      assert.equal(weights.length, machines);
      assert.equal(sum(weights), durations.length);
      assert.ok(weights.every((weight) => weight >= 1));
      assert.equal(sum(loadsOf(durations, weights)), sum(durations));
    }
  });

  it('leaves the busiest machine no more work than any other deal in order', () => {
    const suites = [
      [9, 1, 1, 1, 30, 2, 2, 7, 7, 1],
      [1, 1, 1, 1, 1, 1, 1, 1, 20, 20],
      [22, 20, 1, 1, 1, 1, 6, 6, 6],
      [0, 0, 5, 0, 0, 5, 0],
    ];
    for (const durations of suites) {
      for (let machines = 1; machines <= 4; machines += 1) {
        const best = Math.min(
          ...everyDeal(durations.length, machines).map((deal) =>
            heaviest(durations, deal),
          ),
        );
        assert.equal(
          heaviest(durations, weightsOf(durations, machines)),
          best,
          `${durations.join(',')} on ${machines}`,
        );
      }
    }
  });

  it('is pure: the same tests give the same weights, and are left as they were', () => {
    const durations = [3, 1, 4, 1, 5, 9, 2, 6];
    const copy = [...durations];
    assert.deepEqual(weightsOf(durations, 3), weightsOf(durations, 3));
    assert.deepEqual(durations, copy);
  });

  it('refuses a deal that cannot be made', () => {
    assert.throws(() => weightsOf([1, 2], 3), /3 machines need 3 tests/);
    assert.throws(() => weightsOf([1, 2], 0), /positive whole number/);
    assert.throws(() => weightsOf([1, 2], 1.5), /positive whole number/);
    assert.throws(() => weightsOf([1, Number.NaN], 1), /a duration is/);
    assert.throws(() => weightsOf([1, -1], 1), /a duration is/);
  });

  it('takes a test as the mean of the runs that hold it', () => {
    const first = new Map([
      ['a', 2],
      ['b', 10],
    ]);
    const second = new Map([
      ['a', 4],
      ['c', 6],
    ]);
    assert.deepEqual(
      [...meanSeconds([first, second])],
      [
        ['a', 3],
        ['b', 10],
        ['c', 6],
      ],
    );
    assert.deepEqual([...meanSeconds([first])], [...first]);
    assert.deepEqual([...meanSeconds([])], []);
    assert.deepEqual(
      [...first],
      [
        ['a', 2],
        ['b', 10],
      ],
      'the runs are left as they were',
    );
  });

  it('writes and reads the line Playwright takes', () => {
    assert.equal(weightsLine([56, 41, 56]), '56:41:56');
    assert.deepEqual(weightsFrom('56:41:56'), [56, 41, 56]);
    assert.deepEqual(weightsFrom('7'), [7]);
    for (const line of ['', '1:', ':1', '1::2', '0:1', '1:x', '1.5:2', ' 1']) {
      assert.equal(weightsFrom(line), null, `"${line}"`);
    }
  });
});
