import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import type { Role } from '@creativo/domains/identity/components';
import {
  axeViolations,
  describeViolation,
  routeWaivers,
  WEB_OVERLAY_WAIVERS,
  type AxeViolation,
  type AxeWaiver,
} from '@creativo/shared/axe-scan';
import { settlePage, settleShowcasePage } from '../../support/settle';
import { signInAs } from '../../support/sign-in';
import { pinBrowserClock } from '../../support/suite-clock';
import { pinTheme } from '../../support/theme';
import { accountFor, type ScreenInputs } from './inputs';
import {
  firstLine,
  frameTimingFinding,
  keyboardSet,
  measureFrames,
  measureFrameTiming,
  reducedMotionSample,
  tail,
  text200,
  waitForIdle,
  waitMs,
  type Measured,
} from './measures';
import {
  PROJECT_VIEWPORTS,
  PROJECTS,
  type AppliedWaiver,
  type Finding,
  type FindingPlace,
  type FramesMode,
  type FrameTiming,
  type PageState,
  type ProjectName,
  type ProjectResult,
  type Theme,
} from './report';
import {
  describeStep,
  runSteps,
  stepsFor,
  type Step,
  type StepsRun,
} from './steps';

/**
 * THE DESIGN CHECK'S SEQUENCE for one project: six passes, each its own
 * browser context with one page (light, dark, the keyboard at rest, frames,
 * frame timing and the video), and every measure of `measures.ts` in its
 * place. `runDesignCheck` never throws and never asserts: what fails is a
 * finding, and the caller writes the report and makes the one assertion.
 * `screen.check.ts` runs it on one screen; `self-test.check.ts` on the
 * fixture pages.
 */

/** The page a design check opens. */
export type DesignCheckTarget =
  | {
      readonly targetApp: 'web';
      readonly path: string;
      /** The account to sign in as, or `null` signed out. */
      readonly account: {
        readonly uid: string;
        readonly roles: readonly [Role, ...Role[]];
      } | null;
      /** A selector visible once the page has drawn; the default otherwise. */
      readonly ready: string | null;
    }
  | { readonly targetApp: 'showcase'; readonly path: string }
  | { readonly targetApp: 'fixture'; readonly url: string };

export interface DesignCheckOptions {
  readonly browser: Browser;
  readonly project: ProjectName;
  readonly deviceScaleFactor: number;
  readonly target: DesignCheckTarget;
  /** The steps file's steps, `none`, or `missing` when none were given. */
  readonly steps: readonly Step[] | 'none' | 'missing';
  /** Where the screenshots and the video go. */
  readonly folder: string;
}

/** What one project's sequence found, filled in as it runs. */
export interface ProjectRun {
  readonly project: ProjectName;
  finished: boolean;
  readonly screenshots: string[];
  video: string | null;
  readonly frames: FramesMode;
  frameTiming: FrameTiming | null;
  readonly failures: Finding[];
  readonly warnings: Finding[];
  readonly waivers: AppliedWaiver[];
}

/**
 * The default readiness: the schedule, team and analytics pages say on
 * `main[data-load]` that their data has arrived, and on a day with no
 * visits the schedule draws no heading.
 */
export const DEFAULT_READY =
  'main[data-load="READY"], body:not(:has(main[data-load])) h1:visible, body:not(:has(main[data-load])) h2:visible';

/** The project a test runs in, from its name. */
export function projectNameOf(name: string): ProjectName {
  const project = PROJECTS.find((candidate) => candidate === name);
  if (project === undefined) {
    throw new Error(
      `design check: no project "${name}"; the projects are ${PROJECTS.join(' and ')}`,
    );
  }
  return project;
}

/** The project's device scale factor, as the `deviceScaleFactor` option gives it. */
export const scaleOf = (deviceScaleFactor: number | undefined): number =>
  deviceScaleFactor ?? 1;

/** The page the inputs name, with the account `accountFor` picks. */
export function targetFor(inputs: ScreenInputs): DesignCheckTarget {
  if (inputs.app === 'showcase') {
    return { targetApp: 'showcase', path: inputs.path };
  }
  const uid = accountFor(inputs);
  const [first, ...rest] = inputs.roles;
  return {
    targetApp: 'web',
    path: inputs.path,
    account:
      uid === null || first === undefined
        ? null
        : { uid, roles: [first, ...rest] },
    ready: inputs.ready,
  };
}

/** This project's steps, from the steps as given. */
const projectSteps = (
  steps: DesignCheckOptions['steps'],
  project: ProjectName,
): readonly Step[] =>
  Array.isArray(steps) ? stepsFor(steps, project).map(({ step }) => step) : [];

/** A fresh run for a project, its frames mode set from the steps. */
export function newProjectRun(
  project: ProjectName,
  steps: DesignCheckOptions['steps'],
): ProjectRun {
  return {
    project,
    finished: false,
    screenshots: [],
    video: null,
    frames:
      steps === 'missing'
        ? 'no-steps'
        : projectSteps(steps, project).length > 0
          ? 'measured'
          : 'none',
    frameTiming: null,
    failures: [],
    warnings: [],
    waivers: [],
  };
}

/** The project's result, as the report holds it. */
export function projectResultOf(run: ProjectRun): ProjectResult {
  return {
    project: run.project,
    finished: run.finished,
    viewport: PROJECT_VIEWPORTS[run.project],
    screenshots: [...run.screenshots],
    video: run.video,
    frames: run.frames,
    frameTiming: run.frameTiming,
  };
}

/**
 * A pass: its name (which a `ready` or `landing` failure names, so the
 * same failure in two passes reads as two), its theme, and whether its
 * clock is pinned (reduced motion) or live (full motion).
 */
interface Pass {
  readonly name: string;
  readonly theme: Theme;
  readonly clock: 'pinned' | 'live';
}

const LIGHT: Pass = { name: 'light', theme: 'light', clock: 'pinned' };
const DARK: Pass = { name: 'dark', theme: 'dark', clock: 'pinned' };
const KEYBOARD_AT_REST: Pass = {
  name: 'keyboard at rest',
  theme: 'light',
  clock: 'pinned',
};
const FRAMES: Pass = { name: 'frames', theme: 'light', clock: 'live' };
const FRAME_TIMING: Pass = {
  name: 'frame timing',
  theme: 'light',
  clock: 'live',
};
const VIDEO: Pass = { name: 'video', theme: 'light', clock: 'live' };

/** One project's sequence as it runs. */
interface Sequence {
  readonly options: DesignCheckOptions;
  readonly run: ProjectRun;
  /** This project's steps; empty when it has none. */
  readonly steps: readonly Step[];
}

interface Opened {
  readonly context: BrowserContext;
  readonly page: Page;
}

const placeOf = (
  sequence: Sequence,
  theme: Theme,
  state?: PageState,
): FindingPlace =>
  state === undefined
    ? { project: sequence.options.project, theme }
    : { project: sequence.options.project, theme, state };

const record = (sequence: Sequence, found: Measured): void => {
  sequence.run.failures.push(...found.failures);
  sequence.run.warnings.push(...found.warnings);
};

/** Runs a measure; one that throws is a `run` failure, and the sequence goes on. */
async function guard(
  sequence: Sequence,
  place: FindingPlace,
  what: string,
  measure: () => Promise<Measured>,
): Promise<void> {
  try {
    record(sequence, await measure());
  } catch (error) {
    sequence.run.failures.push({
      ...place,
      check: 'run',
      message: `${what} stopped: ${firstLine(error)}`,
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

const pathnameOf = (page: Page): string => new URL(page.url()).pathname;

const addressOf = (target: DesignCheckTarget): string =>
  target.targetApp === 'fixture' ? target.url : target.path;

const expectedPathname = (target: DesignCheckTarget): string =>
  target.targetApp === 'fixture'
    ? new URL(target.url).pathname
    : new URL(target.path, 'http://design-check.invalid').pathname;

/**
 * A pass's context and page, pinned and at the address: the theme, on the
 * web the clock (pinned passes) and the sign-in, then the page itself.
 * `null` when the page cannot be reached (the sign-in failed or `goto`
 * threw), which ends the sequence.
 */
async function open(
  sequence: Sequence,
  pass: Pass,
  place: FindingPlace,
): Promise<Opened | null> {
  const { browser, target } = sequence.options;
  const context = await browser.newContext({
    colorScheme: pass.theme,
    reducedMotion: pass.clock === 'pinned' ? 'reduce' : 'no-preference',
  });
  const refuse = async (finding: Finding): Promise<null> => {
    sequence.run.failures.push(finding);
    await context.close();
    return null;
  };
  try {
    const page = await context.newPage();
    if (target.targetApp === 'web') {
      await pinTheme(page, pass.theme);
      if (pass.clock === 'pinned') await pinBrowserClock(page);
      if (target.account !== null) {
        try {
          await signInAs(page, target.account.uid, target.account.roles);
        } catch (error) {
          return await refuse({
            ...place,
            check: 'run',
            message: `signing in as ${target.account.uid} failed: ${firstLine(error)}`,
          });
        }
      }
    } else if (target.targetApp === 'showcase') {
      // The showcase reads its own key, never the web's `ui-theme`.
      await page.addInitScript((theme) => {
        window.localStorage.setItem('showcase-theme', theme);
      }, pass.theme);
    }
    try {
      await page.goto(addressOf(target));
    } catch (error) {
      return await refuse({
        ...place,
        check: 'ready',
        message: `the page could not be opened: ${firstLine(error)}`,
      });
    }
    return { context, page };
  } catch (error) {
    await context.close();
    throw error;
  }
}

/** The page's drawn theme, `html[data-theme]`. */
const drawnTheme = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.documentElement.getAttribute('data-theme'));

/** Waits until the page has drawn, for each kind of page. */
async function ready(
  sequence: Sequence,
  page: Page,
  pass: Pass,
  place: FindingPlace,
): Promise<void> {
  const { target } = sequence.options;
  if (target.targetApp === 'web') {
    await settlePage(page, { ready: target.ready ?? DEFAULT_READY });
    return;
  }
  if (target.targetApp === 'fixture') {
    await page
      .locator('h1')
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    return;
  }
  try {
    await settleShowcasePage(page, pass.theme);
  } catch (error) {
    // A page that drew under the other theme is the design check's own
    // fault, never the page's; anything else is a page that never drew.
    const headed = await page
      .getByRole('heading', { level: 1 })
      .isVisible()
      .catch(() => false);
    const drawn = await drawnTheme(page).catch(() => null);
    if (!headed || drawn === pass.theme) throw error;
    sequence.run.failures.push({
      ...place,
      check: 'run',
      message: `the page drew the ${drawn ?? 'unset'} theme, not ${pass.theme}: the theme pin did not hold`,
    });
  }
}

/**
 * Ready, then the landing: the page must be at the input path. On a
 * pinned web page the drawn theme must be the pass's; a live page then
 * waits for idle. False when the page never drew or landed elsewhere: the
 * failure names the pass, the pass skips its measures, and the next pass
 * runs.
 */
async function arrive(
  sequence: Sequence,
  page: Page,
  pass: Pass,
  place: FindingPlace,
): Promise<boolean> {
  const { target } = sequence.options;
  try {
    await ready(sequence, page, pass, place);
  } catch (error) {
    sequence.run.failures.push({
      ...place,
      check: 'ready',
      message: `the page never became ready at ${pathnameOf(page)} in the ${pass.name} pass: ${firstLine(error)}`,
    });
    return false;
  }
  const landed = pathnameOf(page);
  const expected = expectedPathname(target);
  if (landed !== expected) {
    sequence.run.failures.push({
      ...place,
      check: 'landing',
      message: `the page landed on ${landed}, not ${expected}, in the ${pass.name} pass`,
    });
    return false;
  }
  if (pass.clock === 'pinned' && target.targetApp === 'web') {
    const drawn = await drawnTheme(page);
    if (drawn !== pass.theme) {
      sequence.run.failures.push({
        ...place,
        check: 'run',
        message: `the page drew the ${drawn ?? 'unset'} theme, not ${pass.theme}: the theme pin did not hold`,
      });
    }
  }
  if (pass.clock === 'live') await waitForIdle(page);
  return true;
}

/**
 * A pass from its context to its close: `body` runs on the arrived page,
 * and a page that never arrived skips it. False only when the page cannot
 * be reached, which ends the sequence.
 */
async function inPass(
  sequence: Sequence,
  pass: Pass,
  body: (page: Page, place: FindingPlace) => Promise<void>,
  before?: (page: Page, place: FindingPlace) => Promise<void>,
): Promise<boolean> {
  const place = placeOf(sequence, pass.theme);
  const opened = await open(sequence, pass, place);
  if (opened === null) return false;
  try {
    if (before !== undefined) await before(opened.page, place);
    if (await arrive(sequence, opened.page, pass, place)) {
      await body(opened.page, place);
    }
    return true;
  } finally {
    await opened.context.close();
  }
}

/** A viewport screenshot into the folder, listed by its name. */
async function shoot(
  sequence: Sequence,
  page: Page,
  name: string,
): Promise<void> {
  try {
    await page.screenshot({
      path: join(sequence.options.folder, name),
      animations: 'disabled',
      caret: 'hide',
    });
    sequence.run.screenshots.push(name);
  } catch (error) {
    sequence.run.failures.push({
      project: sequence.options.project,
      check: 'run',
      message: `the screenshot ${name} failed: ${firstLine(error)}`,
    });
  }
}

/** The nodes of an axe finding, for its detail. */
const axeDetail = (violation: AxeViolation) => ({
  rule: violation.id,
  impact: violation.impact ?? null,
  nodes: violation.nodes.map((node) => ({
    target: node.target
      .map((part) => (Array.isArray(part) ? part.join(' >>> ') : part))
      .join(' '),
    html: node.html,
    failureSummary: node.failureSummary ?? '',
  })),
});

/**
 * axe on the page as it stands, with the decided waivers of its route and
 * of every open overlay: a violation is a failure; what a waiver forgave,
 * on the elements it names, is a warning with its reason.
 */
async function scan(
  sequence: Sequence,
  page: Page,
  place: FindingPlace,
): Promise<void> {
  const { target } = sequence.options;
  try {
    const waivers: { readonly pattern: string; readonly waiver: AxeWaiver }[] =
      [];
    const route =
      target.targetApp === 'fixture'
        ? null
        : routeWaivers(target.targetApp, pathnameOf(page));
    if (route !== null) {
      for (const waiver of route.waivers) {
        waivers.push({ pattern: route.key, waiver });
      }
    }
    if (target.targetApp === 'web') {
      for (const overlay of WEB_OVERLAY_WAIVERS) {
        if (!(await page.locator(overlay.opened).first().isVisible())) continue;
        for (const waiver of overlay.waivers) {
          waivers.push({ pattern: overlay.opened, waiver });
        }
      }
    }
    const { violations, waived } = await axeViolations(page, {
      waivers: waivers.map(({ waiver }) => waiver),
    });
    for (const violation of violations) {
      sequence.run.failures.push({
        ...place,
        check: 'axe',
        message: describeViolation(violation),
        detail: axeDetail(violation),
      });
    }
    for (const { waiver, violation } of waived) {
      sequence.run.warnings.push({
        ...place,
        check: 'axe',
        message: `${describeViolation(violation)} (decided waiver: ${waiver.reason})`,
        detail: axeDetail(violation),
      });
    }
    for (const { pattern, waiver } of waivers) {
      sequence.run.waivers.push({
        pattern,
        rule: waiver.rule,
        reason: waiver.reason,
      });
    }
  } catch (error) {
    sequence.run.failures.push({
      ...place,
      check: 'run',
      message: `the axe scan stopped: ${firstLine(error)}`,
    });
  }
}

/** A step that could not run, as a `steps` failure. */
function noteSteps(
  sequence: Sequence,
  place: FindingPlace,
  run: StepsRun,
): void {
  if (run.failure === null) return;
  const { step } = run.failure;
  sequence.run.failures.push({
    ...place,
    check: 'steps',
    message: `${describeStep(run.failure)} failed: ${firstLine(run.failure.message)}`,
    selector: 'target' in step ? step.target : undefined,
    detail: run.failure.message,
  });
}

/** This project's steps on a page, a failing step noted. */
async function runPassSteps(
  sequence: Sequence,
  page: Page,
  place: FindingPlace,
): Promise<void> {
  const allSteps = sequence.options.steps;
  if (!Array.isArray(allSteps)) return;
  noteSteps(
    sequence,
    place,
    await runSteps(page, allSteps, sequence.options.project),
  );
}

/** The frames-not-measured finding, when this project has no steps. */
function noteFramesMode(sequence: Sequence): void {
  const { project } = sequence.options;
  const given = sequence.options.steps;
  if (given === 'missing') {
    sequence.run.failures.push({
      project,
      check: 'frames',
      message: 'not measured: no steps given',
    });
  } else if (given === 'none') {
    sequence.run.warnings.push({
      project,
      check: 'frames',
      message: 'not measured: DESIGN_CHECK_STEPS=none',
    });
  } else if (sequence.steps.length === 0) {
    sequence.run.warnings.push({
      project,
      check: 'frames',
      message: `not measured: no step runs on the ${project}`,
    });
  }
}

/** The keyboard set, then on the phone the 200% text test: last, as it changes the layout. */
async function keyboardThen200(
  sequence: Sequence,
  page: Page,
  place: FindingPlace,
): Promise<void> {
  await guard(sequence, place, 'the keyboard set', () =>
    keyboardSet(page, place, sequence.options.deviceScaleFactor),
  );
  if (sequence.options.project === 'phone') {
    await guard(sequence, place, 'the 200% text test', () =>
      text200(page, place),
    );
  }
}

/** 1. Light: pinned, reduced motion; screenshots and axe at rest and at the end; the keyboard set; 200% text. */
const lightPass = (sequence: Sequence): Promise<boolean> =>
  inPass(
    sequence,
    LIGHT,
    async (page, place) => {
      const { project } = sequence.options;
      const rest = { ...place, state: 'rest' as const };
      await shoot(sequence, page, `${project}-light-rest.png`);
      await scan(sequence, page, rest);
      if (sequence.steps.length === 0) {
        await keyboardThen200(sequence, page, rest);
        return;
      }
      const end = { ...place, state: 'end' as const };
      await runPassSteps(sequence, page, end);
      await waitMs(page, 100);
      await guard(sequence, end, 'the reduced-motion sample', () =>
        reducedMotionSample(page, end),
      );
      await shoot(sequence, page, `${project}-light-end.png`);
      await scan(sequence, page, end);
      await keyboardThen200(sequence, page, end);
    },
    // The first reduced-motion sample, 100 ms after `goto` resolved.
    async (page, place) => {
      const rest = { ...place, state: 'rest' as const };
      await waitMs(page, 100);
      await guard(sequence, rest, 'the reduced-motion sample', () =>
        reducedMotionSample(page, rest),
      );
    },
  );

/** 2. Dark: pinned, reduced motion; screenshots and axe at rest and at the end. */
const darkPass = (sequence: Sequence): Promise<boolean> =>
  inPass(sequence, DARK, async (page, place) => {
    const { project } = sequence.options;
    const rest = { ...place, state: 'rest' as const };
    await shoot(sequence, page, `${project}-dark-rest.png`);
    await scan(sequence, page, rest);
    if (sequence.steps.length === 0) return;
    const end = { ...place, state: 'end' as const };
    await runPassSteps(sequence, page, end);
    await shoot(sequence, page, `${project}-dark-end.png`);
    await scan(sequence, page, end);
  });

/** 3. The keyboard at rest: pinned, reduced motion, light; the keyboard set; 200% text. */
const keyboardAtRestPass = (sequence: Sequence): Promise<boolean> =>
  inPass(sequence, KEYBOARD_AT_REST, (page, place) =>
    keyboardThen200(sequence, page, { ...place, state: 'rest' }),
  );

/** 4. Frames: live, full motion, light; long animation frames during the steps. */
const framesPass = (sequence: Sequence): Promise<boolean> =>
  inPass(sequence, FRAMES, async (page, place) => {
    const allSteps = sequence.options.steps;
    if (!Array.isArray(allSteps)) return;
    try {
      const { found, stepsRun } = await measureFrames(page, allSteps, place);
      record(sequence, found);
      noteSteps(sequence, place, stepsRun);
    } catch (error) {
      sequence.run.failures.push({
        ...place,
        check: 'run',
        message: `the frames measure stopped: ${firstLine(error)}`,
      });
    }
  });

/** 5. Frame timing: live, full motion, light; a warning whatever its figures. */
const frameTimingPass = (sequence: Sequence): Promise<boolean> =>
  inPass(sequence, FRAME_TIMING, async (page, place) => {
    const allSteps = sequence.options.steps;
    if (!Array.isArray(allSteps)) return;
    try {
      const { timing, stepsRun } = await measureFrameTiming(
        page,
        allSteps,
        sequence.options.project,
      );
      sequence.run.frameTiming = timing;
      sequence.run.warnings.push(frameTimingFinding(place, timing));
      noteSteps(sequence, place, stepsRun);
    } catch (error) {
      sequence.run.failures.push({
        ...place,
        check: 'run',
        message: `the frame-timing measure stopped: ${firstLine(error)}`,
      });
    }
  });

/** The phone's video of the steps, the size of its viewport. */
const VIDEO_FILE = 'phone-steps.webm';

/** 6. Video, on the phone: live, full motion, light, the CPU at its own speed; the steps and their tail. */
const videoPass = (sequence: Sequence): Promise<boolean> =>
  inPass(sequence, VIDEO, async (page, place) => {
    const allSteps = sequence.options.steps;
    if (!Array.isArray(allSteps)) return;
    try {
      await page.screencast.start({
        path: join(sequence.options.folder, VIDEO_FILE),
        size: PROJECT_VIEWPORTS.phone,
      });
      try {
        noteSteps(
          sequence,
          place,
          await runSteps(page, allSteps, sequence.options.project),
        );
        // At least 800 ms, so a 740 ms spring ends on screen.
        await tail(page, 800);
      } finally {
        await page.screencast.stop();
      }
      sequence.run.video = VIDEO_FILE;
    } catch (error) {
      sequence.run.failures.push({
        ...place,
        check: 'run',
        message: `the video stopped: ${firstLine(error)}`,
      });
    }
  });

/**
 * One project's design check. Never throws: a page that cannot be reached
 * ends the sequence with its finding; a page that never became ready or
 * landed elsewhere skips that pass's measures, and the next pass runs; and
 * every other failure lets the rest run.
 */
export async function runDesignCheck(
  options: DesignCheckOptions,
  run: ProjectRun,
): Promise<void> {
  const sequence: Sequence = {
    options,
    run,
    steps: projectSteps(options.steps, options.project),
  };
  try {
    await mkdir(options.folder, { recursive: true });
    noteFramesMode(sequence);
    const passes = [lightPass, darkPass];
    if (sequence.steps.length > 0) {
      passes.push(keyboardAtRestPass, framesPass, frameTimingPass);
      if (options.project === 'phone') passes.push(videoPass);
    }
    for (const pass of passes) {
      if (!(await pass(sequence))) break;
    }
  } catch (error) {
    run.failures.push({
      project: options.project,
      check: 'run',
      message: `the design check stopped: ${firstLine(error)}`,
      detail: error instanceof Error ? error.stack : String(error),
    });
  } finally {
    run.finished = true;
  }
}
