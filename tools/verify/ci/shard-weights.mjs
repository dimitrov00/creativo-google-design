// How CI's `e2e-web` machines share the product's e2e suite.
//
// Playwright deals a suite to machines in order: the first machine takes the
// first tests, the next one the tests after those. Dealt by count, the
// machines run for very different lengths of time, because the suite opens
// with a hundred quick accessibility scans and ends with the slow flows: on
// the first sharded run the last of four machines had 339 seconds of tests
// and the first 136. A run is as slow as its slowest machine.
//
// So the workflow hands Playwright a weight per machine
// (PWTEST_SHARD_WEIGHTS): the share of the tests each one takes, in that
// same order, sized so every machine has about the same seconds of work.
//
// Pure: each test's measured seconds in dealing order in, the weights out.
// weigh-shards.mjs is the CLI that reads the reports of one run or several
// and prints the line; shard-weights.spec.mjs pins the dealing.

/**
 * Each test's seconds over several runs: the mean of the runs that hold it.
 * One run's machines are not equally fast, so a line sized on one run alone
 * follows that run's slow machines; the mean of a few does not.
 */
export function meanSeconds(runs) {
  const sums = new Map();
  for (const run of runs) {
    for (const [key, seconds] of run) {
      const sum = sums.get(key) ?? { total: 0, runs: 0 };
      sums.set(key, { total: sum.total + seconds, runs: sum.runs + 1 });
    }
  }
  return new Map([...sums].map(([key, sum]) => [key, sum.total / sum.runs]));
}

/**
 * How many tests each of `machines` takes, front to back, so that the
 * machine with the most work has as little as a deal in order allows.
 * Every machine takes at least one test.
 */
export function weightsOf(durations, machines) {
  if (!Number.isInteger(machines) || machines < 1) {
    throw new Error(`machines is a positive whole number; got ${machines}`);
  }
  const count = durations.length;
  if (count < machines) {
    throw new Error(
      `${machines} machines need ${machines} tests or more; got ${count}`,
    );
  }
  for (const duration of durations) {
    if (!Number.isFinite(duration) || duration < 0) {
      throw new Error(`a duration is a number, zero or more; got ${duration}`);
    }
  }
  // before[j]: the work in the first j tests.
  const before = [0];
  for (const duration of durations) before.push(before.at(-1) + duration);
  // least[k][j]: the lightest "heaviest machine" when k machines take the
  // first j tests. cut[k][j]: where the last of those machines starts.
  const least = [];
  const cut = [];
  for (let k = 0; k <= machines; k += 1) {
    least.push(new Array(count + 1).fill(Infinity));
    cut.push(new Array(count + 1).fill(0));
  }
  least[0][0] = 0;
  for (let k = 1; k <= machines; k += 1) {
    for (let j = k; j <= count; j += 1) {
      for (let i = k - 1; i < j; i += 1) {
        const heaviest = Math.max(least[k - 1][i], before[j] - before[i]);
        if (heaviest < least[k][j]) {
          least[k][j] = heaviest;
          cut[k][j] = i;
        }
      }
    }
  }
  const weights = [];
  let end = count;
  for (let k = machines; k >= 1; k -= 1) {
    const start = cut[k][end];
    weights.unshift(end - start);
    end = start;
  }
  return weights;
}

/** The work each machine gets when the tests are dealt in order by `weights`. */
export function loadsOf(durations, weights) {
  const loads = [];
  let start = 0;
  for (const weight of weights) {
    let load = 0;
    for (const duration of durations.slice(start, start + weight)) {
      load += duration;
    }
    loads.push(load);
    start += weight;
  }
  return loads;
}

/** `1:2:3` — the form Playwright reads the weights in. */
export const weightsLine = (weights) => weights.join(':');

/** The weights of a `1:2:3` line, or `null` when it is not one. */
export function weightsFrom(line) {
  if (!/^[1-9]\d*(:[1-9]\d*)*$/.test(line)) return null;
  return line.split(':').map(Number);
}
