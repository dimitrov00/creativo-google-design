import {
  accountFor,
  parseDesignCheckInputs,
  runFolderName,
  utcStamp,
  type DesignCheckEnv,
  type ScreenInputs,
} from '../../e2e/design-check/support/inputs';
import {
  DID_NOT_FINISH,
  findingLine,
  mergeReports,
  PROJECT_VIEWPORTS,
  projectReport,
  reportMarkdown,
  type Finding,
  type ProjectName,
  type ProjectResult,
  type ReportHeader,
} from '../../e2e/design-check/support/report';
import { parseSteps } from '../../e2e/design-check/support/steps';

/**
 * The design check's PURE half (`apps/web/e2e/design-check/support/`): the
 * steps grammar, the inputs read from the environment, the account a run
 * signs in as, the run folder's name, and the merge of the two projects'
 * reports. The browser half runs only in `pnpm design:check:self-test`, which
 * CI does not run; this spec is what CI holds the design check to, as
 * `e2e-suite-clock.spec.ts` holds the e2e clock's pure half. Nothing here
 * reads the wall clock or the real environment.
 */

// `test` rather than `it`, and loops rather than `each`: apps/web lints with
// eslint-plugin-playwright, whose `no-standalone-expect` recognises `test()`
// only (as `e2e-suite-clock.spec.ts` does).

/** A steps file's text: a good first step, then the step under test. */
const withSecond = (step: unknown): string =>
  JSON.stringify([{ action: 'click', target: '#first' }, step]);

describe('parseSteps — the steps grammar', () => {
  test('reads each action, with and without its optional fields', () => {
    const steps = [
      { action: 'click', target: '[data-testid="staff-scope-trigger"]' },
      { action: 'fill', target: '#name', value: 'Ivan' },
      { action: 'press', value: 'Escape' },
      { action: 'press', value: 'ArrowDown', target: '#list' },
      { action: 'wait', value: '0' },
      { action: 'wait', value: '10000' },
      { action: 'wait', target: '#done', projects: ['phone'] },
      { action: 'click', target: 'text=Save', projects: ['phone', 'desktop'] },
    ];
    expect(parseSteps(JSON.stringify(steps))).toEqual(steps);
  });

  for (const [what, text, reason] of [
    ['not JSON', '[{ "action": "click"', /^not JSON: /],
    [
      'not an array',
      '{ "action": "click", "target": "#a" }',
      /^not an array: /,
    ],
    ['an empty array', '[]', /^an empty array: .*DESIGN_CHECK_STEPS=none/],
  ] as const) {
    test(`refuses a file that is ${what}`, () => {
      expect(() => parseSteps(text)).toThrow(reason);
    });
  }

  for (const [step, reason] of [
    ['click', 'a step is a JSON object'],
    [{ target: '#a' }, 'missing field "action"'],
    [{ action: 'hover', target: '#a' }, 'unknown action "hover"'],
    [{ action: 'click' }, 'missing field "target" on a click step'],
    [{ action: 'fill', target: '#a' }, 'missing field "value" on a fill step'],
    [{ action: 'press' }, 'missing field "value" on a press step'],
    [
      { action: 'click', target: '#a', value: 'x' },
      'extra key "value" on a click step',
    ],
    [
      { action: 'wait', value: '1', note: 'x' },
      'extra key "note" on a wait step',
    ],
    [{ action: 'wait', value: 800 }, '"value" must be a JSON string'],
    [{ action: 'click', target: ['#a'] }, '"target" must be a JSON string'],
    [{ action: 'click', target: '  ' }, '"target" is empty'],
    [{ action: 'press', value: ' ' }, '"value" is empty'],
    [
      { action: 'wait', value: '1', target: '#a' },
      'a wait takes exactly one of "value" and "target"',
    ],
    [{ action: 'wait' }, 'a wait takes exactly one of "value" and "target"'],
    [{ action: 'wait', value: '10001' }, 'a wait of 10001 ms is over 10000 ms'],
    [
      { action: 'wait', value: '1.5' },
      'a wait\'s "value" is whole milliseconds from 0 to 10000, not "1.5"',
    ],
    [
      { action: 'click', target: '#a', projects: [] },
      '"projects" must be a non-empty array of phone and desktop',
    ],
    [
      { action: 'click', target: '#a', projects: ['tablet'] },
      'unknown project "tablet"',
    ],
  ] as const) {
    test(`names the bad step and its reason: ${reason}`, () => {
      expect(() => parseSteps(withSecond(step))).toThrow(`step 2: ${reason}`);
    });
  }
});

/** The variables of a web run, with `extra` on top. */
const webEnv = (extra: DesignCheckEnv): DesignCheckEnv => ({
  DESIGN_CHECK_APP: 'web',
  DESIGN_CHECK_PATH: '/staff/schedule',
  ...extra,
});

/** The inputs of a screen run, which these cases always are. */
function screen(env: DesignCheckEnv): ScreenInputs {
  const inputs = parseDesignCheckInputs(env);
  if (inputs.checkMode !== 'screen') throw new Error('not a screen run');
  return inputs;
}

describe('parseDesignCheckInputs — the variables, checked once', () => {
  test('trims the roles, drops repeats and sorts them', () => {
    expect(
      screen(webEnv({ DESIGN_CHECK_ROLES: ' barber, admin,admin ' })).roles,
    ).toEqual(['admin', 'barber']);
  });

  test('refuses a role that does not exist, naming it', () => {
    expect(() =>
      parseDesignCheckInputs(webEnv({ DESIGN_CHECK_ROLES: 'client,ghost' })),
    ).toThrow(/DESIGN_CHECK_ROLES: "ghost" is not a role/);
  });

  test('refuses roles for the showcase, which has no sign-in', () => {
    expect(() =>
      parseDesignCheckInputs({
        DESIGN_CHECK_APP: 'showcase',
        DESIGN_CHECK_PATH: '/controls/chip',
        DESIGN_CHECK_ROLES: 'client',
      }),
    ).toThrow(/DESIGN_CHECK_ROLES must be empty for the showcase/);
  });

  test('refuses DESIGN_CHECK_READY for the showcase, and reads it trimmed on the web', () => {
    expect(() =>
      parseDesignCheckInputs({
        DESIGN_CHECK_APP: 'showcase',
        DESIGN_CHECK_PATH: '/controls/chip',
        DESIGN_CHECK_READY: 'h1',
      }),
    ).toThrow(/DESIGN_CHECK_READY is for the web app only/);
    expect(
      screen(webEnv({ DESIGN_CHECK_READY: ' [data-testid="staff-week"] ' }))
        .ready,
    ).toBe('[data-testid="staff-week"]');
    expect(screen(webEnv({})).ready).toBeNull();
  });

  test('refuses a UID with no roles', () => {
    expect(() =>
      parseDesignCheckInputs(webEnv({ DESIGN_CHECK_UID: 'dev-client-8' })),
    ).toThrow(/DESIGN_CHECK_UID needs DESIGN_CHECK_ROLES/);
  });

  test('refuses an unset DESIGN_CHECK_APP, naming it, unless the run is the self-test', () => {
    expect(() =>
      parseDesignCheckInputs({ DESIGN_CHECK_PATH: '/staff/schedule' }),
    ).toThrow(/DESIGN_CHECK_APP must be web or showcase/);
    expect(parseDesignCheckInputs({ DESIGN_CHECK_SELF_TEST: '1' })).toEqual({
      checkMode: 'self-test',
    });
  });

  test('gives a path its leading slash', () => {
    expect(
      screen({
        DESIGN_CHECK_APP: 'showcase',
        DESIGN_CHECK_PATH: 'controls/person-tile',
      }).path,
    ).toBe('/controls/person-tile');
  });

  test('reads the steps as missing when unset, none, or a file', () => {
    expect(screen(webEnv({})).steps).toBe('missing');
    expect(screen(webEnv({ DESIGN_CHECK_STEPS: 'none' })).steps).toBe('none');
    expect(
      screen(
        webEnv({
          DESIGN_CHECK_STEPS: 'dist/design-check/steps/staff-schedule.json',
        }),
      ).steps,
    ).toEqual({ file: 'dist/design-check/steps/staff-schedule.json' });
  });
});

describe('accountFor — the account a screen is checked as', () => {
  for (const [roles, uid, account] of [
    ['client', '', 'dev-client-1'],
    ['admin,barber', '', 'dev-staff-ivan'],
    ['barber,admin', '', 'dev-staff-ivan'],
    ['admin', '', 'design-check-admin'],
    ['admin,content_manager', '', 'design-check-admin-content_manager'],
    ['client', 'dev-client-8', 'dev-client-8'],
    ['', '', null],
  ] as const) {
    const withUid = uid === '' ? '' : ` with the UID ${uid}`;
    const who = account ?? 'nobody';
    test(`roles "${roles}"${withUid} sign in as ${who}`, () => {
      expect(
        accountFor(
          screen(webEnv({ DESIGN_CHECK_ROLES: roles, DESIGN_CHECK_UID: uid })),
        ),
      ).toBe(account);
    });
  }
});

describe('runFolderName — one folder per run', () => {
  const stamp = utcStamp(Date.UTC(2026, 11, 6, 9, 5, 7));

  test('stamps the run in UTC, to the second', () => {
    expect(stamp).toBe('20261206T090507Z');
  });

  test('names the root path root', () => {
    expect(runFolderName('web', '/', stamp)).toBe(`web-root-${stamp}`);
  });

  test('turns a path and its query into one safe name', () => {
    expect(
      runFolderName('web', '/account/appointments?visit=appt-dev-8', stamp),
    ).toBe(`web-account-appointments-visit-appt-dev-8-${stamp}`);
  });

  test('names a self-test by its mode alone', () => {
    expect(runFolderName('self-test', '', stamp)).toBe(`self-test-${stamp}`);
  });
});

const HEADER: ReportHeader = {
  app: 'web',
  path: '/staff/schedule',
  roles: ['admin', 'barber'],
  account: { uid: 'dev-staff-ivan', origin: 'seed' },
  steps: {
    file: 'dist/design-check/steps/staff-schedule.json',
    content: [{ action: 'wait', value: '800' }],
  },
  run: '/workspace/dist/design-check/web-staff-schedule-20261206T090507Z',
};

const resultOf = (project: ProjectName): ProjectResult => ({
  project,
  finished: true,
  viewport: PROJECT_VIEWPORTS[project],
  screenshots: [`${project}-light-rest.png`],
  video: project === 'phone' ? 'phone-steps.webm' : null,
  frames: 'measured',
  frameTiming: { frames: 90, p95Ms: 18.4, over16_7: 7 },
});

const FAILURE: Finding = {
  project: 'desktop',
  theme: 'light',
  state: 'rest',
  check: 'focus-visible',
  message: 'focus does not show',
  selector: '#save',
};

const WARNING: Finding = {
  project: 'phone',
  check: 'frame-timing',
  message: '90 frames, 95th percentile 18.4 ms, 7 over 16.7 ms',
};

const partOf = (
  project: ProjectName,
  failures: readonly Finding[],
  warnings: readonly Finding[],
) =>
  projectReport(HEADER, resultOf(project), { failures, warnings, waivers: [] });

describe('mergeReports and reportMarkdown — the report a person reads', () => {
  test('merges two parts into one report that holds both projects', () => {
    const report = mergeReports(HEADER, {
      phone: partOf('phone', [], [WARNING]),
      desktop: partOf('desktop', [], []),
    });
    expect(report.projects.map(({ project }) => project)).toEqual([
      'phone',
      'desktop',
    ]);
    expect(report.projects.every(({ finished }) => finished)).toBe(true);
    expect(report.warnings).toEqual([WARNING]);
    expect(report.passed).toBe(true);
  });

  test('reads a missing part as a project that did not finish, with its failure', () => {
    const report = mergeReports(HEADER, {
      phone: partOf('phone', [], []),
      desktop: null,
    });
    expect(report.projects[1]).toMatchObject({
      project: 'desktop',
      finished: false,
      frames: 'measured',
    });
    expect(report.failures).toEqual([
      { project: 'desktop', check: 'run', message: DID_NOT_FINISH },
    ]);
    expect(report.passed).toBe(false);
  });

  test('fails the report on any failure', () => {
    const report = mergeReports(HEADER, {
      phone: partOf('phone', [], [WARNING]),
      desktop: partOf('desktop', [FAILURE], []),
    });
    expect(report.failures).toEqual([FAILURE]);
    expect(report.passed).toBe(false);
  });

  test('lists the failures before the warnings, each under its own heading', () => {
    const markdown = reportMarkdown(
      mergeReports(HEADER, {
        phone: partOf('phone', [], [WARNING]),
        desktop: partOf('desktop', [FAILURE], []),
      }),
    );
    // The finding lines themselves: the warning's figures also appear on
    // the phone's line under «## Frame timing», which comes last.
    const failures = markdown.indexOf('## Failures');
    const failure = markdown.indexOf(`- ${findingLine(FAILURE)}\n`);
    const warnings = markdown.indexOf('## Warnings');
    const warning = markdown.indexOf(`- ${findingLine(WARNING)}\n`);
    const waivers = markdown.indexOf('## Decided waivers applied');
    expect(
      markdown.startsWith('# Design check: web /staff/schedule — FAILED'),
    ).toBe(true);
    expect(failures).toBeGreaterThan(-1);
    expect(failure).toBeGreaterThan(failures);
    expect(warnings).toBeGreaterThan(failure);
    expect(warning).toBeGreaterThan(warnings);
    expect(waivers).toBeGreaterThan(warning);
  });
});
