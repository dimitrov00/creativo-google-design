// What one CI run has to run (the `plan` job of .github/workflows/ci.yml).
//
// Pure: Nx's affected projects and the changed files in, the plan out.
// plan-ci.mjs is the CLI that gathers the two and writes the job's outputs;
// ci-plan.spec.mjs pins every rule on plain values.
//
// A run is as slow as its slowest job, and the slow ones are the browser
// suites and the unit tests. So the plan does two things and no more:
//
// - it deals the affected unit tests into bins, one machine each;
// - it says which browser suite a change cannot reach, so that one is not
//   started.
//
// The second is the only place CI ever runs LESS than everything, so it fails
// closed. A suite is skipped only on a pull request, only when every changed
// file lies in a project or is prose, and only when the projects Nx calls
// affected leave the suite's app untouched. Anything else — a push (the run
// `nx-set-shas` later reads as the last green base), a workflow, a root
// config, a lockfile, a file this module cannot place — runs it all. The
// value for "do not start" is the one word `skip`; the workflow starts a
// suite on any other value, a missing one included.

export const RUN = 'run';
export const SKIP = 'skip';

/** The event whose runs may skip a suite. Every other event is the full gate. */
export const PULL_REQUEST = 'pull_request';

/** The showcase app: its accessibility scan runs when Nx calls it affected. */
export const SHOWCASE = 'showcase';

/**
 * The projects the product's e2e never loads: the showcase app and the
 * generators that write its pages. A change Nx confines to these skips
 * `e2e-web`; every other project, a new one included, runs it. The list is
 * the exception, so forgetting to extend it only costs machine time.
 */
export const APART_FROM_WEB = [SHOWCASE, 'ui-index-tools'];

/**
 * Changed files that belong to no project and still cannot change what a
 * browser suite does: prose, and the agent harnesses' own folders.
 */
export const INERT = [
  /^docs\//,
  /\.md$/,
  /^\.(agents|claude|cursor|opencode)\//,
  /^\.github\/skills\//,
];

/** How many projects' unit tests one machine takes before another is added. */
export const BIN_SIZE = 12;
/** The most machines the unit tests are dealt across. */
export const MAX_BINS = 4;

/** A project name as it may reach a shell line and a matrix value. */
const PROJECT_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** The matrix entry of a run with no unit test to run: never started. */
export const NO_BIN = { bin: 0, of: 0, projects: '' };

/** `1 project`, `3 projects`. */
const counted = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** Whether `file` lies inside one of the project `roots`. */
export function inProject(file, roots) {
  return roots.some((root) => file.startsWith(`${root}/`));
}

/**
 * `projects` dealt into bins of at most BIN_SIZE (MAX_BINS at most), in name
 * order, round-robin — so the same projects always give the same bins, and
 * no two bins differ by more than one project.
 */
export function binsOf(projects) {
  const names = [...new Set(projects)].sort();
  for (const name of names) {
    if (!PROJECT_NAME.test(name)) {
      throw new Error(`not a project name: ${JSON.stringify(name)}`);
    }
  }
  if (names.length === 0) return [];
  const count = Math.min(MAX_BINS, Math.ceil(names.length / BIN_SIZE));
  const bins = Array.from({ length: count }, () => []);
  names.forEach((name, index) => bins[index % count].push(name));
  return bins.map((members, index) => ({
    bin: index + 1,
    of: count,
    projects: members.join(','),
  }));
}

/**
 * The plan of one run.
 *
 * - `event`: the workflow event (`pull_request`, `push`, …).
 * - `affected`: the projects Nx calls affected.
 * - `testable`: those of them with a `test` target.
 * - `roots`: every project's root folder.
 * - `files`: the changed files, repository-relative.
 */
export function planOf({ event, affected, testable, roots, files }) {
  if (roots.length === 0 || roots.some((root) => root === '.' || root === '')) {
    // A project at the repository root would own every file: no file could
    // then be "outside every project", and the closed rule would never fire.
    throw new Error('the plan needs every project in its own folder');
  }
  const strays = files.filter(
    (file) => !inProject(file, roots) && !INERT.some((rule) => rule.test(file)),
  );
  let whole = null;
  if (event !== PULL_REQUEST) {
    whole = `a ${event ?? 'run without an event'} run is the full gate`;
  } else if (strays.length > 0) {
    const more = strays.length > 1 ? ` (and ${strays.length - 1} more)` : '';
    whole = `${strays[0]} is in no project${more}`;
  }
  const reachesWeb = affected.filter((name) => !APART_FROM_WEB.includes(name));
  const reachesShowcase = affected.includes(SHOWCASE);

  const bins = binsOf(testable);
  return {
    e2eWeb: whole === null && reachesWeb.length === 0 ? SKIP : RUN,
    e2eShowcase: whole === null && !reachesShowcase ? SKIP : RUN,
    tests: bins.length > 0 ? RUN : SKIP,
    testBins: bins.length > 0 ? bins : [NO_BIN],
    why: {
      e2eWeb:
        whole ??
        (reachesWeb.length === 0
          ? `the change stays inside ${APART_FROM_WEB.join(', ')}`
          : `${reachesWeb[0]} is affected`),
      e2eShowcase:
        whole ??
        (reachesShowcase
          ? `${SHOWCASE} is affected`
          : `${SHOWCASE} is not affected`),
      tests:
        bins.length > 0
          ? `${counted(new Set(testable).size, 'project')} on ${counted(bins.length, 'machine')}`
          : 'no affected project has unit tests',
    },
  };
}

/** The plan as the `plan` job's outputs: `name=value` lines, one each. */
export function outputsOf(plan) {
  return [
    `e2e_web=${plan.e2eWeb}`,
    `e2e_showcase=${plan.e2eShowcase}`,
    `tests=${plan.tests}`,
    `test_bins=${JSON.stringify(plan.testBins)}`,
  ];
}

/** The plan as the run's summary: one row per decision, with its reason. */
export function summaryOf(plan) {
  return [
    '| Job | Plan | Why |',
    '| --- | --- | --- |',
    `| \`e2e-web\` | ${plan.e2eWeb} | ${plan.why.e2eWeb} |`,
    `| \`e2e-showcase\` | ${plan.e2eShowcase} | ${plan.why.e2eShowcase} |`,
    `| \`test\` | ${plan.tests} | ${plan.why.tests} |`,
  ].join('\n');
}
