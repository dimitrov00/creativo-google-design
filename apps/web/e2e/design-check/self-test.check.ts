import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { workspaceRoot } from '@nx/devkit';
import { expect, test } from '@playwright/test';
import { routeWaivers, SHOWCASE_PAGE_WAIVERS } from '@creativo/shared/axe-scan';
import { designCheckRunOf } from './support/inputs';
import type { Finding, ProjectName } from './support/report';
import {
  newProjectRun,
  projectNameOf,
  runDesignCheck,
  scaleOf,
  type ProjectRun,
} from './support/sequence';
import { parseSteps } from './support/steps';

/**
 * THE DESIGN CHECK'S SELF-TEST, run by `pnpm design:check:self-test`: the
 * whole sequence on two fixture pages opened from disk, in both projects.
 * `pass.html` holds the patterns the house builds and must report nothing
 * but its warnings; `fail.html` breaks each measure once. The findings,
 * reduced to distinct rows, must equal the table below exactly. A false
 * alarm fixed later adds its case to `pass.html` and its row here.
 */

const FIXTURES_DIR = join(
  workspaceRoot,
  'apps',
  'web',
  'e2e',
  'design-check',
  '__fixtures__',
);

const FIXTURES = ['pass', 'fail'] as const;
type Fixture = (typeof FIXTURES)[number];

type Result = 'failure' | 'warning';

interface Row {
  readonly fixture: Fixture | 'both';
  /** The `id` of the element at fault; for frames, the one in the failing step's target. */
  readonly element: string;
  readonly check: string;
  readonly result: Result;
  readonly projects: readonly ProjectName[];
}

const BOTH: readonly ProjectName[] = ['phone', 'desktop'];
const PHONE: readonly ProjectName[] = ['phone'];

/** What the two fixtures must report, and nothing else. */
const EXPECTED: readonly Row[] = [
  {
    fixture: 'fail',
    element: 'unnamed',
    check: 'axe button-name',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'unnamed',
    check: 'names',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'code-block',
    check: 'names',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'small-target',
    check: 'axe target-size',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'small-target',
    check: 'targets',
    result: 'warning',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'busy',
    check: 'frames',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'deferred',
    check: 'frames',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'endless',
    check: 'reduced-motion',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'fixed-row',
    check: 'text-200',
    result: 'failure',
    projects: PHONE,
  },
  {
    fixture: 'fail',
    element: 'no-ring',
    check: 'focus-visible',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'glow-less',
    check: 'focus-visible',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'skipped',
    check: 'keyboard',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'jumps',
    check: 'reading-order',
    result: 'warning',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'covered',
    check: 'covered',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'covered',
    check: 'focus-visible',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'covered',
    check: 'targets',
    result: 'warning',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'under-dock',
    check: 'covered',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'under-dock',
    check: 'focus-visible',
    result: 'failure',
    projects: BOTH,
  },
  {
    fixture: 'fail',
    element: 'under-dock',
    check: 'targets',
    result: 'warning',
    projects: BOTH,
  },
  {
    fixture: 'pass',
    element: 'truncating',
    check: 'text-200',
    result: 'warning',
    projects: PHONE,
  },
  {
    fixture: 'pass',
    element: 'clamped',
    check: 'text-200',
    result: 'warning',
    projects: PHONE,
  },
  {
    fixture: 'both',
    element: 'none',
    check: 'frame-timing',
    result: 'warning',
    projects: BOTH,
  },
];

const rowText = (
  fixture: Fixture,
  element: string,
  check: string,
  result: Result,
): string => `${fixture} | ${element} | ${check} | ${result}`;

/** The table's rows for one project, as text, sorted. */
function expectedRows(project: ProjectName): string[] {
  return EXPECTED.filter((row) => row.projects.includes(project))
    .flatMap((row) =>
      (row.fixture === 'both' ? FIXTURES : [row.fixture]).map((fixture) =>
        rowText(fixture, row.element, row.check, row.result),
      ),
    )
    .sort();
}

/** `#busy` → `busy`; any other selector as it stands. */
const idOf = (selector: string): string =>
  /^#([\w-]+)$/.exec(selector.trim())?.[1] ?? selector;

/** The rule and node targets of an axe finding's detail. */
function axeNodesOf(detail: unknown): {
  readonly rule: string;
  readonly targets: readonly string[];
} {
  if (typeof detail !== 'object' || detail === null) {
    return { rule: 'unknown', targets: [] };
  }
  const { rule, nodes } = detail as { rule?: unknown; nodes?: unknown };
  const targets = Array.isArray(nodes)
    ? nodes.map((node: unknown) =>
        typeof node === 'object' && node !== null
          ? String((node as { target?: unknown }).target)
          : 'unknown',
      )
    : [];
  return { rule: String(rule), targets };
}

/** A fixture's findings as rows: fixture, element, check and result. */
function rowsOf(fixture: Fixture, run: ProjectRun): string[] {
  const rows: string[] = [];
  const add = (finding: Finding, result: Result): void => {
    if (finding.check === 'axe') {
      const { rule, targets } = axeNodesOf(finding.detail);
      for (const target of targets) {
        rows.push(rowText(fixture, idOf(target), `axe ${rule}`, result));
      }
      return;
    }
    const element =
      finding.selector === undefined ? 'none' : idOf(finding.selector);
    rows.push(rowText(fixture, element, finding.check, result));
  };
  for (const finding of run.failures) add(finding, 'failure');
  for (const finding of run.warnings) add(finding, 'warning');
  return rows;
}

/** The evidence each fixture's run leaves in a project. */
const evidenceOf = (project: ProjectName): string[] => [
  `${project}-light-rest.png`,
  `${project}-light-end.png`,
  `${project}-dark-rest.png`,
  `${project}-dark-end.png`,
  ...(project === 'phone' ? ['phone-steps.webm'] : []),
];

test('the design check finds every fixture case, and nothing else', async ({
  browser,
  deviceScaleFactor,
}, testInfo) => {
  const { runFolder } = designCheckRunOf(testInfo.config.metadata);
  const project = projectNameOf(testInfo.project.name);
  const found = new Set<string>();
  const files: string[] = [];
  for (const fixture of FIXTURES) {
    const folder = join(runFolder, fixture);
    const steps = parseSteps(
      await readFile(join(FIXTURES_DIR, `${fixture}.steps.json`), 'utf8'),
    );
    const run = newProjectRun(project, steps);
    await runDesignCheck(
      {
        browser,
        project,
        deviceScaleFactor: scaleOf(deviceScaleFactor),
        target: {
          targetApp: 'fixture',
          url: pathToFileURL(join(FIXTURES_DIR, `${fixture}.html`)).href,
        },
        steps,
        folder,
      },
      run,
    );
    // What the run found, for reading when the rows differ.
    await writeFile(
      join(folder, `findings-${project}.json`),
      `${JSON.stringify(run, null, 2)}\n`,
    );
    for (const row of rowsOf(fixture, run)) found.add(row);
    files.push(...evidenceOf(project).map((name) => join(folder, name)));
  }
  expect(
    [...found].sort(),
    `the fixtures' findings differ from the table: read ${runFolder}`,
  ).toEqual(expectedRows(project));
  for (const file of files) {
    expect((await stat(file)).size, file).toBeGreaterThan(0);
  }
});

test('routeWaivers finds the decided waivers of a path', () => {
  expect(routeWaivers('web', '/staff/analytics/takings')?.key).toBe(
    'staff/analytics/:card',
  );
  expect(
    routeWaivers('web', '/staff/schedule')?.waivers.map(({ rule }) => rule),
  ).toEqual(['color-contrast']);
  expect(routeWaivers('web', '/account')).toBeNull();
  expect(routeWaivers('showcase', '/controls/chip')?.waivers).toEqual(
    SHOWCASE_PAGE_WAIVERS['controls/chip'],
  );
});
