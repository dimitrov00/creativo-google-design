// node --test tools/verify/ci/ci-plan.spec.mjs
//
// The CI plan (ci-plan.mjs), held to its rules on plain values: a browser
// suite is skipped only where the rule is certain, everything else runs it,
// and the unit tests are dealt into bins that lose and repeat no project.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  APART_FROM_WEB,
  BIN_SIZE,
  INERT,
  MAX_BINS,
  NO_BIN,
  PULL_REQUEST,
  RUN,
  SHOWCASE,
  SKIP,
  binsOf,
  inProject,
  outputsOf,
  planOf,
  summaryOf,
} from './ci-plan.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

/** A workspace in miniature: an app, a feature, a nested tool project. */
const ROOTS = [
  'apps/web',
  'apps/showcase',
  'libs/ui/controls',
  'libs/features/client/booking',
  'tools',
  'tools/ui-index',
  'tools/verify',
];

/** A pull request's plan, from what it changed and what Nx made of it. */
const plan = (input) =>
  planOf({
    event: PULL_REQUEST,
    affected: [],
    testable: [],
    roots: ROOTS,
    files: [],
    ...input,
  });

/** `count` project names, in an order that is not the sorted one. */
const names = (count) =>
  Array.from({ length: count }, (_, index) => `lib-${index}`).reverse();

describe('the CI plan: which browser suite a change can reach', () => {
  it('skips the product e2e for a change Nx confines to the showcase and its generators', () => {
    const made = plan({
      affected: [SHOWCASE, 'ui-index-tools'],
      testable: [SHOWCASE, 'ui-index-tools'],
      files: [
        'apps/showcase/src/app/app.routes.ts',
        'tools/ui-index/build-ui-index.mjs',
      ],
    });
    assert.equal(made.e2eWeb, SKIP);
    assert.equal(made.e2eShowcase, RUN);
    assert.equal(made.tests, RUN);
  });

  it('runs the product e2e as soon as one other project is affected, a new one included', () => {
    for (const other of ['web', 'controls', 'functions', 'never-seen-before']) {
      const made = plan({
        affected: [SHOWCASE, other],
        files: ['apps/showcase/src/main.ts'],
      });
      assert.equal(made.e2eWeb, RUN, other);
    }
  });

  it('skips the showcase scan when the showcase is not affected, and only then', () => {
    const feature = plan({
      affected: ['client-booking', 'web'],
      files: ['libs/features/client/booking/src/index.ts'],
    });
    assert.equal(feature.e2eShowcase, SKIP);
    assert.equal(feature.e2eWeb, RUN);

    const shared = plan({
      affected: ['controls', 'web', SHOWCASE],
      files: ['libs/ui/controls/src/index.ts'],
    });
    assert.equal(shared.e2eShowcase, RUN);
    assert.equal(shared.e2eWeb, RUN);
  });

  it('skips both suites and the unit tests for a change that is prose alone', () => {
    const made = plan({
      files: [
        'docs/architecture/CURRENT-STATE.md',
        'CLAUDE.md',
        'AGENTS.md',
        '.claude/rules/angular-ui.md',
        '.github/skills/creativo-design/SKILL.md',
      ],
    });
    assert.equal(made.e2eWeb, SKIP);
    assert.equal(made.e2eShowcase, SKIP);
    assert.equal(made.tests, SKIP);
    assert.deepEqual(made.testBins, [NO_BIN]);
  });

  it('runs everything when one changed file is in no project and is not prose', () => {
    for (const stray of [
      '.github/workflows/ci.yml',
      '.github/actions/setup-workspace/action.yml',
      'package.json',
      'pnpm-lock.yaml',
      'tsconfig.base.json',
      'nx.json',
      'firebase.json',
      'firestore.rules',
      'eslint.config.mjs',
      '.nvmrc',
      'a-file-nobody-listed',
    ]) {
      const made = plan({
        affected: [SHOWCASE],
        files: ['apps/showcase/src/main.ts', stray],
      });
      assert.equal(made.e2eWeb, RUN, stray);
      assert.equal(made.e2eShowcase, RUN, stray);
      assert.match(made.why.e2eWeb, /is in no project/, stray);
    }
    // Without the showcase affected either: the stray still starts its scan.
    const alone = plan({ files: ['firebase.json'] });
    assert.equal(alone.e2eShowcase, RUN);
    assert.equal(alone.e2eWeb, RUN);
  });

  it('runs everything on any event but a pull request', () => {
    for (const event of [
      'push',
      'merge_group',
      'workflow_dispatch',
      undefined,
    ]) {
      const made = planOf({
        event,
        affected: [SHOWCASE],
        testable: [SHOWCASE],
        roots: ROOTS,
        files: ['apps/showcase/src/main.ts'],
      });
      assert.equal(made.e2eWeb, RUN, String(event));
      assert.equal(made.e2eShowcase, RUN, String(event));
    }
    // Prose alone on a push: the suites still run; no test is invented.
    const prose = planOf({
      event: 'push',
      affected: [],
      testable: [],
      roots: ROOTS,
      files: ['docs/x.md'],
    });
    assert.equal(prose.e2eWeb, RUN);
    assert.equal(prose.e2eShowcase, RUN);
    assert.equal(prose.tests, SKIP);
  });

  it('places a file by its folder, a nested project’s included, never by a name that only starts alike', () => {
    assert.ok(inProject('tools/verify/ci/ci-plan.mjs', ROOTS));
    assert.ok(inProject('tools/loose-script.mjs', ROOTS));
    assert.ok(inProject('apps/web/e2e/landing.spec.ts', ROOTS));
    assert.ok(!inProject('apps/web-old/src/main.ts', ROOTS));
    assert.ok(!inProject('apps/README.md', ROOTS));
    assert.ok(!inProject('toolsmith.json', ROOTS));
  });

  it('calls prose and the harness folders inert, and nothing that runs', () => {
    const inert = (file) => INERT.some((rule) => rule.test(file));
    for (const file of [
      'docs/production-deploy.md',
      'docs/designs/a.png',
      'README.md',
      'CHANGELOG.md',
      '.claude/settings.json',
      '.cursor/skills/x/SKILL.md',
      '.opencode/skills/x/SKILL.md',
      '.agents/skills/x/SKILL.md',
      '.github/skills/x/SKILL.md',
    ]) {
      assert.ok(inert(file), file);
    }
    for (const file of [
      '.github/workflows/ci.yml',
      '.github/actions/setup-workspace/action.yml',
      '.husky/pre-commit',
      'package.json',
      'firebase.json',
      'docs.config.mjs',
    ]) {
      assert.ok(!inert(file), file);
    }
  });

  it('refuses a workspace whose root is itself a project: no file could then be a stray', () => {
    for (const roots of [[], ['.'], ['apps/web', '.'], ['']]) {
      assert.throws(() => plan({ roots }), /every project in its own folder/);
    }
  });

  it('names real projects in its exceptions', () => {
    const nameOf = (path) => JSON.parse(read(path)).name;
    assert.equal(nameOf('apps/showcase/project.json'), SHOWCASE);
    assert.deepEqual(
      [...APART_FROM_WEB].sort(),
      [SHOWCASE, nameOf('tools/ui-index/project.json')].sort(),
    );
  });
});

describe('the CI plan: the unit tests dealt across machines', () => {
  it('gives no bin to no project, and one machine up to a full bin', () => {
    assert.deepEqual(binsOf([]), []);
    assert.deepEqual(binsOf(['web']), [{ bin: 1, of: 1, projects: 'web' }]);
    assert.equal(binsOf(names(BIN_SIZE)).length, 1);
    assert.equal(binsOf(names(BIN_SIZE + 1)).length, 2);
  });

  it('never deals past the most machines, however many projects', () => {
    assert.equal(binsOf(names(BIN_SIZE * MAX_BINS)).length, MAX_BINS);
    assert.equal(binsOf(names(BIN_SIZE * MAX_BINS * 3)).length, MAX_BINS);
  });

  it('puts every project in exactly one bin, the bins level to within one', () => {
    for (const count of [1, 5, 12, 13, 26, 49, 52, 200]) {
      const bins = binsOf(names(count));
      const dealt = bins.flatMap((bin) => bin.projects.split(','));
      assert.deepEqual([...dealt].sort(), names(count).sort(), `${count}`);
      const sizes = bins.map((bin) => bin.projects.split(',').length);
      assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1, `${count}`);
      assert.deepEqual(
        bins.map((bin) => [bin.bin, bin.of]),
        bins.map((_, index) => [index + 1, bins.length]),
      );
    }
  });

  it('deals the same projects the same way, whatever order or repeats they arrive in', () => {
    const once = binsOf(names(30));
    assert.deepEqual(binsOf([...names(30)].reverse()), once);
    assert.deepEqual(binsOf([...names(30), ...names(30)]), once);
  });

  it('refuses a name that is not a project name before it can reach a shell line', () => {
    for (const name of ['a b', 'a;b', '$(id)', 'A', '', '-x', 'a,b']) {
      assert.throws(() => binsOf([name]), /not a project name/, name);
    }
  });
});

describe('the CI plan: what the job hands on', () => {
  const made = plan({
    affected: [SHOWCASE],
    testable: [SHOWCASE],
    files: ['apps/showcase/src/main.ts'],
  });

  it('writes one output per decision, the bins as one line of JSON', () => {
    const outputs = outputsOf(made);
    assert.deepEqual(
      outputs.map((line) => line.slice(0, line.indexOf('='))),
      ['e2e_web', 'e2e_showcase', 'tests', 'test_bins'],
    );
    assert.ok(outputs.every((line) => !line.includes('\n')));
    assert.equal(outputs[0], `e2e_web=${SKIP}`);
    assert.equal(outputs[1], `e2e_showcase=${RUN}`);
    assert.equal(outputs[2], `tests=${RUN}`);
    assert.deepEqual(JSON.parse(outputs[3].slice('test_bins='.length)), [
      { bin: 1, of: 1, projects: SHOWCASE },
    ]);
  });

  it('says the two words the workflow reads, and no other', () => {
    assert.equal(RUN, 'run');
    assert.equal(SKIP, 'skip');
    for (const value of [made.e2eWeb, made.e2eShowcase, made.tests]) {
      assert.ok(value === RUN || value === SKIP);
    }
  });

  it('gives every decision its reason in the summary', () => {
    const summary = summaryOf(made);
    assert.match(summary, /`e2e-web` \| skip \| the change stays inside/);
    assert.match(summary, /`e2e-showcase` \| run \| showcase is affected/);
    assert.match(summary, /`test` \| run \| 1 project on 1 machine/);
  });
});
