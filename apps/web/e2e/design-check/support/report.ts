import { accountFor, accountOrigin, type DesignCheckRun } from './inputs';
import { type Step, type StepProject, stepsFor } from './steps';

/**
 * THE DESIGN CHECK'S REPORT, pure: its types, the merge of the two projects'
 * parts and the Markdown a person reads. Each project's test writes
 * `report-<project>.json`, a report of that project alone; the global
 * teardown merges them into `report.json` and `report.md`. File names in a
 * report are relative to the run folder.
 */

export type ProjectName = StepProject;
export type Theme = 'light' | 'dark';
export type PageState = 'rest' | 'end';

export type Check =
  | 'axe'
  | 'keyboard'
  | 'covered'
  | 'focus-visible'
  | 'names'
  | 'reading-order'
  | 'targets'
  | 'text-200'
  | 'reduced-motion'
  | 'frames'
  | 'frame-timing'
  | 'steps'
  | 'ready'
  | 'landing'
  | 'run';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where a finding was made: the project, and the page's theme and state when they apply. */
export interface FindingPlace {
  readonly project: ProjectName;
  readonly theme?: Theme;
  readonly state?: PageState;
}

/** One thing a measure found: a failure or a warning, by the list it is in. */
export interface Finding extends FindingPlace {
  readonly check: Check;
  readonly message: string;
  readonly selector?: string;
  readonly name?: string;
  readonly box?: Box;
  readonly measured?: number;
  readonly limit?: number;
  readonly detail?: unknown;
}

/** Whether a project's frames were measured: it had steps, `none` left it none, or no steps were given. */
export type FramesMode = 'measured' | 'none' | 'no-steps';

export interface FrameTiming {
  readonly frames: number;
  readonly p95Ms: number;
  readonly over16_7: number;
}

export interface ProjectResult {
  readonly project: ProjectName;
  /** The project's sequence ran to its end; false when its part is missing or was cut off. */
  readonly finished: boolean;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly screenshots: readonly string[];
  readonly video: string | null;
  readonly frames: FramesMode;
  readonly frameTiming: FrameTiming | null;
}

/** A decided waiver a scan applied: the route key or overlay it matched, its rule and reason. */
export interface AppliedWaiver {
  readonly pattern: string;
  readonly rule: string;
  readonly reason: string;
}

export interface ReportAccount {
  readonly uid: string;
  readonly origin: 'seed' | 'written';
}

/** The steps as given: a file and its steps, `none`, or `null` when unset. */
export type ReportSteps =
  { readonly file: string; readonly content: readonly Step[] } | 'none' | null;

export interface ReportHeader {
  readonly app: 'web' | 'showcase';
  readonly path: string;
  readonly roles: readonly string[];
  readonly account: ReportAccount | null;
  readonly steps: ReportSteps;
  /** The run folder, absolute. */
  readonly run: string;
}

export interface DesignCheckReport extends ReportHeader {
  readonly passed: boolean;
  readonly projects: readonly ProjectResult[];
  readonly failures: readonly Finding[];
  readonly warnings: readonly Finding[];
  readonly waivers: readonly AppliedWaiver[];
}

/** The two projects, in the order a report lists them. */
export const PROJECTS: readonly ProjectName[] = ['phone', 'desktop'];

/** Each project's viewport, as the config sets it. */
export const PROJECT_VIEWPORTS: Readonly<
  Record<ProjectName, { readonly width: number; readonly height: number }>
> = {
  phone: { width: 390, height: 844 },
  desktop: { width: 1280, height: 800 },
};

/** The part a project's test writes: `report-<project>.json`. */
export const partFileName = (project: ProjectName): string =>
  `report-${project}.json`;

/** Whether a project's frames are measured, from the steps as given. */
export function framesModeFor(
  steps: ReportSteps,
  project: ProjectName,
): FramesMode {
  if (steps === null) return 'no-steps';
  if (steps === 'none') return 'none';
  return stepsFor(steps.content, project).length > 0 ? 'measured' : 'none';
}

/** The header of a screen run's report, from the run as the config read it. */
export function headerOf(run: DesignCheckRun): ReportHeader {
  const { inputs } = run;
  if (inputs.checkMode !== 'screen') {
    throw new Error('design check: a self-test run writes no report');
  }
  const uid = accountFor(inputs);
  const steps: ReportSteps =
    inputs.steps === 'missing' || run.steps === 'missing'
      ? null
      : inputs.steps === 'none' || run.steps === 'none'
        ? 'none'
        : { file: inputs.steps.file, content: run.steps };
  return {
    app: inputs.app,
    path: inputs.path,
    roles: inputs.roles,
    account: uid === null ? null : { uid, origin: accountOrigin(uid) },
    steps,
    run: run.runFolder,
  };
}

/** What one project found. */
export interface ProjectFindings {
  readonly failures: readonly Finding[];
  readonly warnings: readonly Finding[];
  readonly waivers: readonly AppliedWaiver[];
}

/** One project's part, `report-<project>.json`: the header and that project alone. */
export function projectReport(
  header: ReportHeader,
  result: ProjectResult,
  found: ProjectFindings,
): DesignCheckReport {
  return {
    ...header,
    passed: found.failures.length === 0,
    projects: [result],
    failures: [...found.failures],
    warnings: [...found.warnings],
    waivers: distinctWaivers(found.waivers),
  };
}

/** The message of a project whose part is missing. */
export const DID_NOT_FINISH = 'did not finish: see the terminal output';

const sameWaiver = (a: AppliedWaiver, b: AppliedWaiver): boolean =>
  a.pattern === b.pattern && a.rule === b.rule && a.reason === b.reason;

/** Each applied waiver once, in the order first met. */
export function distinctWaivers(
  waivers: readonly AppliedWaiver[],
): AppliedWaiver[] {
  const kept: AppliedWaiver[] = [];
  for (const waiver of waivers) {
    if (!kept.some((seen) => sameWaiver(seen, waiver))) kept.push(waiver);
  }
  return kept;
}

/**
 * One report from the projects' parts. A missing part is a project that did
 * not finish, with a `run` failure; the header is the first part's, or
 * `header` (read from the inputs) when no part exists.
 */
export function mergeReports(
  header: ReportHeader,
  parts: Readonly<Partial<Record<ProjectName, DesignCheckReport | null>>>,
): DesignCheckReport {
  const present = PROJECTS.flatMap((project) => {
    const part = parts[project];
    return part === undefined || part === null ? [] : [part];
  });
  const first = present[0];
  const base: ReportHeader =
    first === undefined
      ? header
      : {
          app: first.app,
          path: first.path,
          roles: first.roles,
          account: first.account,
          steps: first.steps,
          run: first.run,
        };
  const projects: ProjectResult[] = [];
  const failures: Finding[] = [];
  const warnings: Finding[] = [];
  const waivers: AppliedWaiver[] = [];
  for (const project of PROJECTS) {
    const part = parts[project] ?? null;
    if (part === null) {
      projects.push({
        project,
        finished: false,
        viewport: PROJECT_VIEWPORTS[project],
        screenshots: [],
        video: null,
        frames: framesModeFor(base.steps, project),
        frameTiming: null,
      });
      failures.push({ project, check: 'run', message: DID_NOT_FINISH });
      continue;
    }
    projects.push(...part.projects);
    failures.push(...part.failures);
    warnings.push(...part.warnings);
    waivers.push(...part.waivers);
  }
  return {
    ...base,
    passed: failures.length === 0,
    projects,
    failures,
    warnings,
    waivers: distinctWaivers(waivers),
  };
}

/**
 * One finding as a line:
 * `[<project> · <theme> · <state>] <check>: <message> — <selector> «<name>» (<measured> against <limit>)`,
 * each part present only when the finding has it.
 */
export function findingLine(finding: Finding): string {
  const where = [finding.project, finding.theme, finding.state]
    .filter((part) => part !== undefined)
    .join(' · ');
  const subject = [
    finding.selector,
    finding.name === undefined ? undefined : `«${finding.name}»`,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
  const figures =
    finding.measured === undefined
      ? ''
      : finding.limit === undefined
        ? ` (${finding.measured})`
        : ` (${finding.measured} against ${finding.limit})`;
  return `[${where}] ${finding.check}: ${finding.message}${subject === '' ? '' : ` — ${subject}`}${figures}`;
}

const listOr = (lines: readonly string[], empty: string): string[] =>
  lines.length === 0 ? [empty] : lines.map((line) => `- ${line}`);

/** The report as a person reads it: the verdict first, failures before warnings. */
export function reportMarkdown(report: DesignCheckReport): string {
  const roles =
    report.roles.length === 0 ? 'none (signed out)' : report.roles.join(', ');
  const account =
    report.account === null
      ? 'none'
      : `${report.account.uid} (${report.account.origin === 'seed' ? 'seeded' : 'written by the design check'})`;
  const steps =
    report.steps === null
      ? 'not given'
      : report.steps === 'none'
        ? 'none'
        : report.steps.file;
  const files = report.projects.flatMap((project) => [
    ...project.screenshots,
    ...(project.video === null ? [] : [project.video]),
  ]);
  const timing = report.projects.map((project) =>
    project.frameTiming === null
      ? `${project.project}: not measured`
      : `${project.project}: ${project.frameTiming.frames} frames, 95th percentile ${project.frameTiming.p95Ms} ms, ${project.frameTiming.over16_7} over 16.7 ms (CPU slowed 4×)`,
  );
  return [
    `# Design check: ${report.app} ${report.path} — ${report.passed ? 'PASSED' : 'FAILED'}`,
    '',
    `Roles: ${roles} · account: ${account} · steps: ${steps}`,
    '',
    '## Failures',
    '',
    ...listOr(report.failures.map(findingLine), 'None.'),
    '',
    '## Warnings',
    '',
    ...listOr(report.warnings.map(findingLine), 'None.'),
    '',
    '## Decided waivers applied',
    '',
    ...listOr(
      report.waivers.map(
        (waiver) => `${waiver.pattern} · ${waiver.rule}: ${waiver.reason}`,
      ),
      'None.',
    ),
    '',
    '## Files',
    '',
    ...listOr(files, 'None.'),
    '',
    '## Frame timing',
    '',
    ...listOr(timing, 'None.'),
    '',
  ].join('\n');
}
