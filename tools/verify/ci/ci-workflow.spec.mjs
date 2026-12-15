// node --test tools/verify/ci/ci-workflow.spec.mjs
//
// The CI workflow (audit hardening Phase 3, WS-E — P3-DEP-24), held to its
// contract at the text level: the file is read as lines, never through a
// YAML package (no new dependency). What it pins: every job is bounded in
// time, every action is pinned, nothing is granted `write` and no secret but
// GITHUB_TOKEN is named; the emulator jobs carry JDK 21 and the jar cache;
// every command of the full gate (HANDOFF §4) runs exactly once, in the job
// the plan gives it; and no step updates or ignores a snapshot, deploys,
// reaches gcloud, runs the production preflight or swallows a failure. One
// thing only is carried from run to run beside the tool downloads: the
// typecheck job's task store, read by every run, written by a push to main.
//
// And the shape that keeps a run short without letting anything through:
// the names the ruleset requires are all jobs here; every other job is stood
// for by a gate among them; a job is left out only on the plan's exact word
// `skip` — never the product's e2e, which waits for no plan; and a gate
// passes only on what its jobs really did.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  isPinned,
  jobsOf,
  occurrences,
  runsOf,
  usesOf,
  valuesOf,
  withoutComments,
} from './workflow-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const WORKFLOW_PATH = '.github/workflows/ci.yml';
const LOCAL_ACTION = './.github/actions/setup-workspace';
const LOCAL_ACTION_PATH = '.github/actions/setup-workspace/action.yml';

const WORKFLOW = read(WORKFLOW_PATH);
const CODE = withoutComments(WORKFLOW);
const JOBS = jobsOf(WORKFLOW);
const ACTION = read(LOCAL_ACTION_PATH);
const ACTION_CODE = withoutComments(ACTION);

/** The job of `name`, asserted present. */
function job(name) {
  assert.ok(JOBS.has(name), `the workflow has a \`${name}\` job`);
  return JOBS.get(name);
}

/**
 * The checks the ruleset on `main` requires by name (P3-L-15; listed in
 * docs/architecture/CURRENT-STATE.md): renaming one means changing the
 * ruleset in the same change.
 */
const REQUIRED = [
  'main',
  'static',
  'runbook-gates',
  'coverage',
  'emulators',
  'e2e',
  'csp-smoke',
];

/**
 * The two required checks that are gates, and the jobs each stands for. A
 * gate runs nothing of its own: it reads what became of its jobs.
 */
const GATES = new Map([
  ['main', ['plan', 'build', 'typecheck', 'test']],
  ['e2e', ['plan', 'e2e-web', 'e2e-showcase']],
]);

/**
 * The jobs the plan may leave out, and the output that says so. The
 * product's e2e is not among them: the longest job starts with the run.
 */
const PLANNED = new Map([
  ['test', 'tests'],
  ['e2e-showcase', 'e2e_showcase'],
]);

/** Every job of the workflow. */
const JOB_NAMES = [...new Set([...REQUIRED, ...[...GATES.values()].flat()])];

/** The full gate's commands this workflow runs, and the job each runs in. */
const GATE = [
  ['nx sync:check', 'static'],
  // Not `affected`: nothing in the graph links a lint rule to what it judges.
  ['run-many -t lint', 'static'],
  ['verify-tools:layering', 'static'],
  ['check-out-dirs.mjs', 'static'],
  // The ops scripts, before anyone runs them with --apply (next pass).
  ['shellcheck', 'static'],
  ['typecheck seed-tools', 'static'],
  ['test lint-rules', 'static'],
  ['lint:styles', 'static'],
  ['verify:bundle', 'static'],
  ['check-functions-deps.mjs', 'static'],
  // Every project, through the job's task store; then what a replay rests on.
  ['run-many -t typecheck', 'typecheck'],
  ['check-task-inputs.mjs', 'typecheck'],
  ['ui:docs:check', 'build'],
  ['showcase:code:check', 'build'],
  ['showcase:tokens:check', 'build'],
  ['--coverage', 'coverage'],
  ['verify-tools:runbook-gates', 'runbook-gates'],
  ['test:emulator', 'emulators'],
  ['verify:p0', 'emulators'],
  // security hardening S-DEP-14: the App Check journey, after verify:p0.
  ['verify:appcheck', 'emulators'],
  ['e2e:web', 'e2e-web'],
  ['e2e:showcase:a11y', 'e2e-showcase'],
  ['verify:csp', 'csp-smoke'],
];

/** The jobs that start the emulators: JDK 21 and the jar cache. */
const EMULATOR_JOBS = ['emulators', 'e2e-web', 'csp-smoke'];
/** The jobs that drive a browser. */
const BROWSER_JOBS = [
  ['e2e-web', 'pnpm run e2e:web'],
  ['e2e-showcase', 'pnpm run e2e:showcase:a11y --shard=${{ matrix.shard }}/2'],
  ['csp-smoke', 'pnpm run verify:csp'],
];

/**
 * Microsoft's apt repository answered the runner 403 on 2026-12-15 and failed
 * `playwright install --with-deps`; no browser job installs anything from it.
 */
const DROP_MICROSOFT_APT =
  "sudo find /etc/apt/sources.list.d -type f -exec grep -q packages.microsoft.com {} ';' -print -delete";

/** Text no step may hold (the skips, the deploys, the swallowed failures). */
const FORBIDDEN = [
  '--update-snapshots',
  '--ignore-snapshots',
  'updateSnapshots',
  'ignoreSnapshots',
  'firebase deploy',
  'gcloud',
  'preflight',
  'continue-on-error',
  '|| true',
  'pull_request_target',
  'workflow_run',
];

/** The one folder carried from run to run that holds results, and who may write it. */
const STORE = '~/.cache/typecheck-store';
const ON_MAIN =
  "github.event_name == 'push' && github.ref == 'refs/heads/main'";
const STORE_KEY =
  'typecheck-store-${{ runner.os }}-${{ github.run_id }}-${{ github.run_attempt }}';
const STORE_SAVED = `\${{ ${ON_MAIN} && steps.typecheck.outputs.store == 'changed' }}`;

describe('the CI workflow', () => {
  it('runs on pushes to main and to release branches and on pull requests, the stale PR run cancelled, never main', () => {
    assert.match(
      CODE,
      /^on:\n {2}push:\n {4}branches:\n {6}- main\n(?:\n)* {6}- 'release\/\*\*'\n {2}pull_request:\s*$/m,
    );
    assert.match(
      CODE,
      /^concurrency:\n {2}group: ci-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}\n {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/m,
    );
  });

  it('has exactly its jobs, every name the ruleset requires among them', () => {
    assert.deepEqual([...JOBS.keys()].sort(), [...JOB_NAMES].sort());
    for (const name of REQUIRED) job(name);
    const listed = /Required CI jobs on `main`: ([^.]+)\./.exec(
      read('docs/architecture/CURRENT-STATE.md'),
    );
    assert.ok(listed, 'CURRENT-STATE.md lists the required jobs');
    assert.deepEqual(
      [...listed[1].matchAll(/`([a-z0-9-]+)`/g)].map((match) => match[1]),
      REQUIRED,
      'the list here is the documented one',
    );
  });

  it('stands a required gate over every job the ruleset does not name', () => {
    const stoodFor = new Set([...GATES.values()].flat());
    for (const name of JOB_NAMES) {
      assert.ok(
        REQUIRED.includes(name) || stoodFor.has(name),
        `${name} is required, or a gate stands for it`,
      );
    }
    for (const gate of GATES.keys()) {
      assert.ok(REQUIRED.includes(gate), `${gate} is a required check`);
    }
  });

  it('makes a gate run whatever became of its jobs, and pass only on what they did', () => {
    for (const [gate, needs] of GATES) {
      const body = job(gate);
      assert.match(
        body,
        new RegExp(`^ {4}needs: \\[${needs.join(', ')}\\]\\s*$`, 'm'),
        `${gate} needs ${needs.join(', ')}`,
      );
      // Not `!cancelled()`: a gate that is itself skipped reports success.
      assert.match(body, /^ {4}if: \$\{\{ always\(\) \}\}\s*$/m, gate);
      assert.deepEqual(usesOf(body), [], `${gate} uses no action`);
      const runs = runsOf(body);
      assert.equal(runs.length, 2, `${gate} prints, then judges`);
      assert.match(runs[0], /^echo "/);
      assert.equal(runs[1], 'exit 1');

      const judged = /^ {6}- if: \$\{\{ (.+) \}\}\n {8}run: exit 1\s*$/m.exec(
        body,
      );
      assert.ok(judged, `${gate} fails on one condition`);
      const clauses = needs.map((name) => {
        const result = `needs.${name}.result`;
        const output = PLANNED.get(name);
        return output === undefined
          ? `${result} != 'success'`
          : `(${result} != 'success' && !(${result} == 'skipped' && needs.plan.outputs.${output} == 'skip'))`;
      });
      assert.equal(judged[1], clauses.join(' || '), `${gate}'s condition`);
    }
  });

  it('leaves a job out only on the plan’s exact word, and only the planned jobs', () => {
    const conditional = [...JOBS]
      .filter(([, body]) => /^ {4}if: /m.test(body))
      .map(([name]) => name)
      .filter((name) => !GATES.has(name));
    assert.deepEqual(conditional.sort(), [...PLANNED.keys()].sort());
    const plan = job('plan');
    for (const [name, output] of PLANNED) {
      const body = job(name);
      assert.match(body, /^ {4}needs: plan\s*$/m, `${name} waits for the plan`);
      assert.match(
        body,
        new RegExp(
          `^ {4}if: \\$\\{\\{ needs\\.plan\\.outputs\\.${output} != 'skip' \\}\\}\\s*$`,
          'm',
        ),
        `${name} runs unless the plan says skip`,
      );
      assert.match(
        plan,
        new RegExp(
          `^ {6}${output}: \\$\\{\\{ steps\\.plan\\.outputs\\.${output} \\}\\}\\s*$`,
          'm',
        ),
        `the plan hands on ${output}`,
      );
    }
    // No step-level escape either: a step condition names a run's state
    // only — but for the one step that checks nothing, the store's save.
    for (const line of CODE.split('\n')) {
      const step = /^ {6,}(?:- )?if: (.+)$/.exec(line);
      if (!step || /^ {6}- if: \$\{\{ needs\./.test(line)) continue;
      if (step[1] === STORE_SAVED) continue;
      assert.match(step[1], /^(failure\(\)|\$\{\{ !cancelled\(\) \}\})$/, line);
    }
    assert.equal(occurrences(CODE, `if: ${STORE_SAVED}`), 1);
  });

  it('starts the product e2e with the run: it waits for no job and no word', () => {
    const body = job('e2e-web');
    assert.doesNotMatch(body, /^ {4}needs:/m, 'e2e-web needs no job');
    assert.doesNotMatch(body, /^ {4}if:/m, 'e2e-web has no condition');
    assert.doesNotMatch(CODE, /e2e_web/, 'the plan has no word for it');
    // Its gate takes nothing but success from it: no `skipped` passes.
    assert.ok(
      job('e2e').includes(" || needs.e2e-web.result != 'success' || "),
      'the e2e gate fails on anything but its success',
    );
  });

  it('plans from Nx’s affected range, and deals the unit tests the plan binned', () => {
    const plan = job('plan');
    assert.match(plan, /uses: nrwl\/nx-set-shas@v\d+\s*$/m);
    assert.deepEqual(runsOf(plan), ['node tools/verify/ci/plan-ci.mjs']);
    assert.match(plan, /^ {6}- id: plan\s*$/m);
    assert.match(
      plan,
      /^ {6}test_bins: \$\{\{ steps\.plan\.outputs\.test_bins \}\}\s*$/m,
    );

    const test = job('test');
    assert.match(
      test,
      /^ {8}include: \$\{\{ fromJSON\(needs\.plan\.outputs\.test_bins\) \}\}\s*$/m,
    );
    assert.match(test, /^ {6}fail-fast: false\s*$/m);
    // The bin reaches the shell as a variable, never as text in the line.
    assert.deepEqual(runsOf(test), [
      'pnpm exec nx run-many -t test --projects="$PROJECTS"',
    ]);
    assert.match(test, /^ {10}PROJECTS: \$\{\{ matrix\.projects \}\}\s*$/m);
  });

  it('bounds every job in time', () => {
    for (const [name, body] of JOBS) {
      const timeout = /^ {4}timeout-minutes: (\d+)\s*$/m.exec(body);
      assert.ok(timeout, `${name} has a timeout-minutes`);
      assert.ok(Number(timeout[1]) > 0, `${name}'s timeout is positive`);
    }
  });

  it('pins every action to a major tag or a full sha; the one local action exists', () => {
    const uses = [...usesOf(WORKFLOW), ...usesOf(ACTION)];
    assert.ok(uses.length > 0, 'the workflow uses actions');
    for (const ref of uses) {
      if (ref === LOCAL_ACTION) continue;
      assert.ok(isPinned(ref), `${ref} is pinned`);
    }
    assert.ok(existsSync(join(ROOT, LOCAL_ACTION_PATH)), LOCAL_ACTION_PATH);
    assert.ok(
      uses.every((ref) => !ref.startsWith('./') || ref === LOCAL_ACTION),
      'no other local action',
    );
  });

  it('grants nothing but read', () => {
    assert.match(
      CODE.slice(0, CODE.indexOf('\njobs:')),
      /^permissions:\n {2}contents: read\s*$/m,
      'the workflow default is contents: read',
    );
    for (const text of [CODE, ACTION_CODE]) {
      assert.doesNotMatch(text, /:\s*write\s*$/m);
      assert.doesNotMatch(text, /write-all/);
    }
  });

  it('names no secret but GITHUB_TOKEN', () => {
    const named = [...CODE.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map(
      (match) => match[1],
    );
    assert.ok(named.length > 0, 'gitleaks still reads GITHUB_TOKEN');
    assert.deepEqual([...new Set(named)], ['GITHUB_TOKEN']);
    assert.doesNotMatch(CODE, /secrets:\s*inherit/);
    assert.doesNotMatch(ACTION_CODE, /secrets\./);
  });

  it('gives every emulator job JDK 21 and the emulator jar cache', () => {
    for (const name of EMULATOR_JOBS) {
      const body = job(name);
      assert.match(body, /uses: actions\/setup-java@v\d+\s*$/m, name);
      assert.match(body, /^\s+java-version: '21'\s*$/m, name);
      assert.match(
        body,
        /^\s+path: ~\/\.cache\/firebase\/emulators\s*$/m,
        name,
      );
    }
  });

  it('installs the Playwright chromium with its system dependencies before a browser runs', () => {
    for (const [name, command] of BROWSER_JOBS) {
      const runs = runsOf(job(name));
      const install = runs.indexOf(
        'pnpm exec playwright install --with-deps chromium',
      );
      assert.ok(install >= 0, `${name} installs the browser`);
      assert.ok(runs.indexOf(command) > install, `${name} installs it first`);
      const drop = runs.indexOf(DROP_MICROSOFT_APT);
      assert.ok(
        drop >= 0 && drop < install,
        `${name} drops Microsoft's apt repository before apt is updated`,
      );
    }
  });

  it('runs every command of the full gate exactly once, in its job', () => {
    for (const [command, home] of GATE) {
      assert.equal(occurrences(CODE, command), 1, `${command} runs once`);
      assert.equal(
        occurrences(job(home), command),
        1,
        `${command} runs in ${home}`,
      );
    }
    const emulators = runsOf(job('emulators'));
    assert.ok(
      emulators.indexOf('pnpm run verify:p0') >
        emulators.indexOf('pnpm run test:emulator'),
      'the two emulator journeys run one after the other (they share ports)',
    );
    assert.ok(
      emulators.indexOf('pnpm run verify:appcheck') >
        emulators.indexOf('pnpm run verify:p0'),
      'the App Check journey runs after verify:p0 (S-DEP-14)',
    );
  });

  it('keeps the affected run for the tests and the builds, and the static CSP gate', () => {
    // P3-RU-32: affected test and build; lint runs whole in static, and so
    // does typecheck in its own job, since a replay costs what a skip did.
    const build = runsOf(job('build'));
    assert.ok(
      build.includes(
        'pnpm exec nx affected -t build --base=$NX_BASE --head=$NX_HEAD',
      ),
    );
    assert.ok(
      build.includes(
        'pnpm exec nx format:check --base=$NX_BASE --head=$NX_HEAD',
      ),
    );
    assert.ok(build.includes('node tools/verify/csp/check-csp.mjs'));
    assert.ok(
      build.indexOf('node tools/verify/csp/check-csp.mjs') >
        build.indexOf('pnpm exec nx build web'),
      'the CSP gate reads the build before it',
    );
    assert.match(job('build'), /uses: gitleaks\/gitleaks-action@v\d+\s*$/m);
    // The two that ask Nx for the affected range have it set, on full history.
    for (const name of ['plan', 'build']) {
      assert.match(job(name), /uses: nrwl\/nx-set-shas@v\d+\s*$/m, name);
      assert.match(job(name), /^ {10}fetch-depth: 0\s*$/m, name);
      assert.match(job(name), /^ {6}actions: read\s*$/m, name);
    }
    assert.equal(occurrences(CODE, 'nx affected'), 1);
    assert.equal(occurrences(CODE, 'nrwl/nx-set-shas'), 2);
  });

  it('typechecks every project through the task store, then holds each to its inputs', () => {
    const typecheck = job('typecheck');
    assert.deepEqual(runsOf(typecheck), [
      `node tools/verify/ci/with-task-store.mjs ${STORE} -- pnpm exec nx run-many -t typecheck --parallel=4`,
      'node tools/verify/typecheck/check-task-inputs.mjs',
    ]);
    const uses = usesOf(typecheck);
    assert.equal(uses.length, 4);
    assert.match(uses[2], /^actions\/cache\/restore@v\d+$/);
    assert.match(uses[3], /^actions\/cache\/save@v\d+$/);
    // In order: restore, typecheck, the input check, and only then the save.
    const order = [
      'uses: actions/cache/restore@',
      'with-task-store.mjs',
      'check-task-inputs.mjs',
      'uses: actions/cache/save@',
    ].map((step) => typecheck.indexOf(step));
    assert.ok(order.every((at) => at >= 0));
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
    );
    assert.match(typecheck, /^ {6}- id: typecheck\s*$/m);
  });

  it('lets only a push to main write the store, and every run read it', () => {
    const typecheck = job('typecheck');
    // One store, one key shape: restored by prefix, saved under this run's.
    assert.deepEqual(valuesOf(typecheck, 'path'), [STORE, STORE]);
    assert.deepEqual(valuesOf(typecheck, 'key'), [STORE_KEY, STORE_KEY]);
    assert.deepEqual(valuesOf(typecheck, 'restore-keys'), [
      'typecheck-store-${{ runner.os }}-',
    ]);
    // The command keeps a result on the exact word `write`, said on main only.
    assert.deepEqual(valuesOf(typecheck, 'CREATIVO_TASK_STORE'), [
      `\${{ ${ON_MAIN} && 'write' || 'read' }}`,
    ]);
    // The condition is on the save: the line after the step's `uses`.
    const lines = typecheck.split('\n').map((line) => line.trimEnd());
    const save = lines.findIndex((line) =>
      /^ {6}- uses: actions\/cache\/save@v\d+$/.test(line),
    );
    assert.equal(lines[save + 1], `        if: ${STORE_SAVED}`);
    // Nowhere else: no other job reads or writes a store, or saves a cache
    // by a step of its own.
    for (const needle of [
      'typecheck-store',
      'with-task-store.mjs',
      'CREATIVO_TASK_STORE',
      'actions/cache/restore@',
      'actions/cache/save@',
      'NX_SELF_HOSTED_REMOTE_CACHE',
    ]) {
      assert.equal(
        occurrences(CODE, needle),
        occurrences(typecheck, needle),
        `${needle} is the typecheck job's alone`,
      );
    }
    assert.equal(occurrences(CODE, 'actions/cache/save@'), 1);
    assert.equal(occurrences(CODE, 'NX_SELF_HOSTED_REMOTE_CACHE'), 0);
    assert.doesNotMatch(
      read('nx.json'),
      /nxCloud|accessToken|tasksRunnerOptions/,
    );
  });

  it('runs every check of `pnpm ui:check` as a step of `build`, so the one local command and CI cannot drift', () => {
    const checks = JSON.parse(read('package.json'))
      .scripts['ui:check'].split('&&')
      .map((part) => part.trim());
    const build = runsOf(job('build'));
    assert.ok(checks.length >= 3, 'ui:check runs the generated-file checks');
    for (const check of checks) {
      assert.match(check, /^pnpm [a-z:]+:check$/, `${check} is one check`);
      assert.ok(build.includes(check), `build runs \`${check}\``);
    }
  });

  it('sets up every job that runs something through the shared action, after its checkout', () => {
    for (const name of JOB_NAMES.filter((jobName) => !GATES.has(jobName))) {
      const uses = usesOf(job(name));
      assert.match(
        uses[0],
        /^actions\/checkout@v\d+$/,
        `${name} checks out first`,
      );
      assert.equal(uses[1], LOCAL_ACTION, `${name} sets up second`);
    }
    assert.match(ACTION_CODE, /^\s+using: composite\s*$/m);
    assert.match(ACTION_CODE, /node-version-file: '\.nvmrc'/);
    assert.deepEqual(runsOf(ACTION), ['pnpm install --frozen-lockfile']);
    assert.equal(
      occurrences(ACTION_CODE, 'shell: bash'),
      runsOf(ACTION).length,
      'a composite run step names its shell',
    );
  });

  it('installs only from the frozen lockfile and restores no Nx cache folder', () => {
    for (const command of [...runsOf(WORKFLOW), ...runsOf(ACTION)]) {
      if (/\bpnpm (install|i|add)\b/.test(command)) {
        assert.equal(command, 'pnpm install --frozen-lockfile');
      }
    }
    // What a run brings from an earlier one: two tool downloads, keyed on
    // the lockfile, and the typecheck job's store.
    const cached = [...CODE.matchAll(/^\s+path: (\S+)\s*$/gm)]
      .map((match) => match[1])
      .filter((path) => path.startsWith('~'));
    assert.deepEqual([...new Set(cached)].sort(), [
      '~/.cache/firebase/emulators',
      '~/.cache/ms-playwright',
      STORE,
    ]);
    assert.doesNotMatch(CODE, /\.nx\b/);
    assert.doesNotMatch(ACTION_CODE, /\.nx\b|actions\/cache/);
  });

  it('holds no step that updates or ignores a snapshot, deploys, reaches gcloud, runs the preflight or swallows a failure', () => {
    for (const text of [CODE, ACTION_CODE]) {
      for (const needle of FORBIDDEN) {
        assert.equal(occurrences(text, needle), 0, needle);
      }
      for (const command of runsOf(text)) {
        assert.doesNotMatch(command, /(^|\s)-u(\s|$)/, command);
      }
    }
  });

  it('sets the screenshot switch in the e2e-web job only, to skip', () => {
    assert.equal(occurrences(WORKFLOW, 'CREATIVO_E2E_SCREENSHOTS'), 1);
    assert.match(job('e2e-web'), /^\s+CREATIVO_E2E_SCREENSHOTS: skip\s*$/m);
  });
});
