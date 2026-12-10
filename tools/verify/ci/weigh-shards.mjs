#!/usr/bin/env node
/**
 * Prints the weights line for CI's `e2e-web` job (shard-weights.mjs says why
 * the machines take unequal shares) from the reports of one run, or of a
 * few — one folder a run:
 *
 *   gh run download <run id> --pattern 'e2e-report-*' --dir <reports>
 *   node tools/verify/ci/weigh-shards.mjs <reports> [<reports> …] [--machines=<n>] [--weights=<line>]
 *
 * It merges each run's reports with Playwright's own `merge-reports`, takes
 * a test's time as the mean of the runs (one run's machines are not equally
 * fast, so one run alone sizes the shares to its slow machines), lines the
 * tests up in the order Playwright deals the suite, and deals that to the
 * machines so each has about the same work.
 * Then it asks Playwright to list every share under those weights and prints
 * what each machine really gets: that listing, not this script's arithmetic,
 * is the answer. The two can differ a little. The order here is the
 * listing's own (project by project, file by file), and a file whose tests
 * run one after another goes whole to the machine its first test falls on.
 *
 * `--machines` defaults to the job's own matrix. `--weights` weighs a line
 * of your own in place of the computed one — the job's present line, to see
 * how far it has drifted, or the computed one moved by hand where a whole
 * file landed on one machine. A test no report holds (added since those
 * runs) counts as a typical one, and is named in the output. Nothing is
 * written: copy the line into .github/workflows/ci.yml.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PLAYWRIGHT_CLI,
  SCREENSHOT_SWITCH,
  SHARD_SWITCH,
  SHARD_WEIGHTS,
  listRun,
  listing,
  testsOf,
} from './e2e-listing.mjs';
import {
  meanSeconds,
  weightsFrom,
  weightsLine,
  weightsOf,
} from './shard-weights.mjs';
import { jobsOf, shardsOf } from './workflow-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const JOB = 'e2e-web';

function fail(message) {
  console.error(`FAIL  ${message}`);
  process.exit(1);
}

/** `--name=value` from the command line, or `fallback`. */
function option(name, fallback) {
  const prefix = `--${name}=`;
  const given = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return given ? given.slice(prefix.length) : fallback;
}

/** `2m16s`. */
function clock(seconds) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, '0')}s`;
}

/** Every machine's blob report under `folder`. */
function blobsUnder(folder) {
  return readdirSync(folder, { recursive: true })
    .filter(
      (entry) =>
        entry.endsWith('.zip') && basename(dirname(entry)) === 'blob-report',
    )
    .map((entry) => join(folder, entry))
    .sort();
}

/** A test's key → the seconds of its last attempt, from the merged reports. */
function measured(blobs) {
  const dir = mkdtempSync(join(tmpdir(), 'weigh-shards-'));
  try {
    blobs.forEach((blob, index) =>
      copyFileSync(blob, join(dir, `${index}-${basename(blob)}`)),
    );
    const merged = join(dir, 'merged.json');
    const run = spawnSync(
      process.execPath,
      [PLAYWRIGHT_CLI, 'merge-reports', '--reporter=json', dir],
      {
        cwd: dir,
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: merged },
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    if (run.status !== 0) {
      fail(`playwright merge-reports exited ${run.status}\n${run.stderr}`);
    }
    const seconds = new Map();
    for (const { key, test } of testsOf(
      JSON.parse(readFileSync(merged, 'utf8')),
    )) {
      const last = test.results.at(-1);
      if (last !== undefined) seconds.set(key, last.duration / 1000);
    }
    return seconds;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The suite as CI runs it, in dealing order: project by project, file by file, as listed. */
function dealingOrder() {
  const { status, stderr, report } = listRun({ [SCREENSHOT_SWITCH]: 'skip' });
  if (status !== 0 || report === null) {
    fail(`playwright --list exited ${status}\n${stderr}`);
  }
  const projects = report.config.projects.map((project) => project.name);
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return testsOf(report)
    .map(({ key, project, spec }, listed) => ({
      key,
      project: projects.indexOf(project),
      file: spec.file,
      listed,
    }))
    .sort(
      (a, b) =>
        a.project - b.project || byName(a.file, b.file) || a.listed - b.listed,
    )
    .map((test) => test.key);
}

/** What each machine gets when Playwright deals the suite, by `line` or by count. */
function dealt(machines, line, secondsOf) {
  const loads = [];
  for (let shard = 1; shard <= machines; shard += 1) {
    const share = listing({
      [SCREENSHOT_SWITCH]: 'skip',
      [SHARD_SWITCH]: `${shard}/${machines}`,
      ...(line === null ? {} : { [SHARD_WEIGHTS]: line }),
    }).all;
    let seconds = 0;
    for (const key of share) seconds += secondsOf(key);
    loads.push({ tests: share.size, seconds });
  }
  return loads;
}

const folders = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
if (folders.length === 0) {
  fail(
    "name the folder that holds a run's reports (one folder a run):\n" +
      "      gh run download <run id> --pattern 'e2e-report-*' --dir <reports>\n" +
      '      node tools/verify/ci/weigh-shards.mjs <reports>',
  );
}
const runs = folders.map((folder) => {
  const blobs = blobsUnder(folder);
  if (blobs.length === 0) {
    fail(
      `${folder} holds no blob-report/*.zip: download a run's e2e-report-* artifacts into it`,
    );
  }
  return blobs;
});

const matrix = shardsOf(
  jobsOf(readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8')).get(
    JOB,
  ) ?? '',
);
const machines = Number(option('machines', matrix?.length));
if (!Number.isInteger(machines) || machines < 1) {
  fail(
    `--machines is a positive whole number (the ${JOB} job has no shard matrix to take it from)`,
  );
}

const seconds = meanSeconds(runs.map(measured));
const order = dealingOrder();
const known = [...seconds.values()].sort((a, b) => a - b);
if (known.length === 0) fail('the reports hold no test');
const typical = known[Math.floor(known.length / 2)];
const secondsOf = (key) => seconds.get(key) ?? typical;
const unmeasured = order.filter((key) => !seconds.has(key));
const gone = [...seconds.keys()].filter((key) => !order.includes(key));

const durations = order.map(secondsOf);
const total = durations.reduce((sum, duration) => sum + duration, 0);
const given = option('weights', null);
if (given !== null && weightsFrom(given)?.length !== machines) {
  fail(
    `--weights is one weight a machine, ${machines} of them, as \`1:2:3\`; got "${given}"`,
  );
}
const line = given ?? weightsLine(weightsOf(durations, machines));
const weighed = dealt(machines, line, secondsOf);
const counted = dealt(machines, null, secondsOf);
const heaviest = (loads) => Math.max(...loads.map((load) => load.seconds));

console.log(
  `${order.length} tests and ${clock(total)} of test time, from ${runs.flat().length} reports of ${runs.length === 1 ? 'one run' : `${runs.length} runs`}`,
);
if (unmeasured.length > 0) {
  console.log(
    `${unmeasured.length} of them are not in the reports and count as ${typical.toFixed(1)}s each`,
  );
}
if (gone.length > 0) {
  console.log(`${gone.length} tests of the reports are no longer in the suite`);
}
console.log('');
console.log('machine  tests  test time   by count');
weighed.forEach((load, index) => {
  const equal = counted[index];
  console.log(
    `${String(index + 1).padStart(7)}  ${String(load.tests).padStart(5)}  ${clock(load.seconds).padStart(9)}   ${String(equal.tests).padStart(3)} ${clock(equal.seconds).padStart(6)}`,
  );
});
console.log('');
console.log(
  `the busiest machine: ${clock(heaviest(weighed))} of tests (dealt by count: ${clock(heaviest(counted))}; a perfect deal: ${clock(total / machines)})`,
);
console.log('');
console.log(`          ${SHARD_WEIGHTS}: '${line}'`);
