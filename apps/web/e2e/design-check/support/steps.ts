import type { Page } from '@playwright/test';

/**
 * THE STEPS GRAMMAR. A steps file is JSON: a non-empty array of steps. A step
 * has an `action`, the fields that action needs and, if wanted, `projects`;
 * no other key, and every value a JSON string.
 *
 * - `click`: `target`.
 * - `fill`: `target` and `value`, the text.
 * - `press`: `value`, a key name (`Escape`, `Enter`, `Tab`, `ArrowDown`), and
 *   an optional `target`; without one the key goes to the page.
 * - `wait`: exactly one of `value`, whole milliseconds from 0 to 10000, or
 *   `target`, which must become visible.
 *
 * A `target` is any selector `page.locator()` accepts. `projects`, a
 * non-empty array of `phone` and `desktop`, runs the step on those widths
 * only. `parseSteps` is pure, so the unit spec and the config load it;
 * `runSteps` is handed its page.
 */

export const STEP_PROJECTS = ['phone', 'desktop'] as const;
export type StepProject = (typeof STEP_PROJECTS)[number];

interface StepScope {
  readonly projects?: readonly StepProject[];
}

export type Step = StepScope &
  (
    | { readonly action: 'click'; readonly target: string }
    | {
        readonly action: 'fill';
        readonly target: string;
        readonly value: string;
      }
    | {
        readonly action: 'press';
        readonly value: string;
        readonly target?: string;
      }
    | { readonly action: 'wait'; readonly value: string }
    | { readonly action: 'wait'; readonly target: string }
  );

export type StepAction = Step['action'];

/** The longest `wait` a step may ask for. */
export const MAX_WAIT_MS = 10_000;

/** The fields each action takes, required first. */
const FIELDS: Readonly<
  Record<
    StepAction,
    {
      readonly required: readonly string[];
      readonly optional: readonly string[];
    }
  >
> = {
  click: { required: ['target'], optional: [] },
  fill: { required: ['target', 'value'], optional: [] },
  press: { required: ['value'], optional: ['target'] },
  wait: { required: [], optional: ['value', 'target'] },
};

const isAction = (value: unknown): value is StepAction =>
  value === 'click' ||
  value === 'fill' ||
  value === 'press' ||
  value === 'wait';

const isProject = (value: unknown): value is StepProject =>
  value === 'phone' || value === 'desktop';

/** One step, checked; throws its reason (the caller adds the index). */
function parseStep(raw: unknown): Step {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('a step is a JSON object');
  }
  const record = raw as Readonly<Record<string, unknown>>;
  const action = record['action'];
  if (action === undefined) throw new Error('missing field "action"');
  if (!isAction(action)) {
    throw new Error(
      `unknown action ${JSON.stringify(action)}; the actions are click, fill, press and wait`,
    );
  }
  const { required, optional } = FIELDS[action];
  for (const key of Object.keys(record)) {
    const known =
      key === 'action' ||
      key === 'projects' ||
      required.includes(key) ||
      optional.includes(key);
    if (!known) throw new Error(`extra key "${key}" on a ${action} step`);
  }
  /** A field's text, or `undefined` when it is absent. */
  const field = (key: string): string | undefined => {
    const value = record[key];
    if (value === undefined) return undefined;
    if (typeof value !== 'string') {
      throw new Error(`"${key}" must be a JSON string`);
    }
    return value;
  };
  /** A field the action needs. */
  const need = (key: string): string => {
    const value = field(key);
    if (value === undefined) {
      throw new Error(`missing field "${key}" on a ${action} step`);
    }
    return value;
  };
  const target = field('target');
  const value = field('value');
  if (target !== undefined && target.trim() === '') {
    throw new Error('"target" is empty');
  }
  const scope = parseProjects(record['projects']);

  switch (action) {
    case 'click':
      return { action, target: need('target'), ...scope };
    case 'fill':
      return { action, target: need('target'), value: need('value'), ...scope };
    case 'press': {
      const key = need('value');
      if (key.trim() === '') {
        throw new Error('"value" is empty: a press names its key');
      }
      return target === undefined
        ? { action, value: key, ...scope }
        : { action, value: key, target, ...scope };
    }
    case 'wait':
      if ((value === undefined) === (target === undefined)) {
        throw new Error('a wait takes exactly one of "value" and "target"');
      }
      if (value === undefined)
        return { action, target: need('target'), ...scope };
      if (!/^\d+$/.test(value)) {
        throw new Error(
          `a wait's "value" is whole milliseconds from 0 to ${MAX_WAIT_MS}, not "${value}"`,
        );
      }
      if (Number(value) > MAX_WAIT_MS) {
        throw new Error(`a wait of ${value} ms is over ${MAX_WAIT_MS} ms`);
      }
      return { action, value, ...scope };
  }
}

/** A step's `projects`, checked: the widths it runs on, or every width. */
function parseProjects(raw: unknown): StepScope {
  if (raw === undefined) return {};
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(
      '"projects" must be a non-empty array of phone and desktop',
    );
  }
  const projects: StepProject[] = [];
  for (const project of raw as readonly unknown[]) {
    if (!isProject(project)) {
      throw new Error(
        `unknown project ${JSON.stringify(project)}; the projects are phone and desktop`,
      );
    }
    projects.push(project);
  }
  return { projects };
}

/**
 * The steps of a file's text, or an `Error` naming the first bad step by its
 * 1-based index and the rule it broke. Checked before any page opens.
 */
export function parseSteps(text: string): Step[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(
      `not JSON: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  if (!Array.isArray(parsed)) {
    throw new Error('not an array: a steps file is a JSON array of steps');
  }
  if (parsed.length === 0) {
    throw new Error(
      'an empty array: a page with no interaction is DESIGN_CHECK_STEPS=none',
    );
  }
  return (parsed as readonly unknown[]).map((raw, index) => {
    try {
      return parseStep(raw);
    } catch (error) {
      throw new Error(
        `step ${index + 1}: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  });
}

/** A step with its 1-based place in the file. */
export interface NumberedStep {
  readonly index: number;
  readonly step: Step;
}

/** The steps that run in a project: those with no `projects`, or naming it. */
export function stepsFor(
  steps: readonly Step[],
  project: StepProject,
): NumberedStep[] {
  return steps.flatMap((step, offset) =>
    step.projects === undefined || step.projects.includes(project)
      ? [{ index: offset + 1, step }]
      : [],
  );
}

/** What a step acts on, for a message: its target, or the page. */
export const stepTarget = (step: Step): string =>
  'target' in step && step.target !== undefined ? step.target : 'the page';

/** One line naming a step: its index, its action and its target. */
export const describeStep = ({ index, step }: NumberedStep): string =>
  `step ${index} (${step.action} ${stepTarget(step)})`;

/** When a step began, on the page's clock (`performance.now()`). */
export interface StepStart extends NumberedStep {
  readonly startedAtMs: number;
}

export interface StepsRun {
  readonly started: readonly StepStart[];
  /** The step that threw, with Playwright's message; the steps after it did not run. */
  readonly failure: (NumberedStep & { readonly message: string }) | null;
}

/**
 * The page's clock, in milliseconds: `performance.now()`, the clock the
 * long-animation-frame entries keep. Never `document.timeline.currentTime`,
 * which between frames still holds the last frame's time: a step stamped
 * just after a click then seemed to begin before the frame the click's work
 * ran in (change detection waits for an animation frame), and that frame
 * was charged to the step after the click.
 */
const pageNow = (page: Page): Promise<number> =>
  page.evaluate(() => performance.now());

async function runStep(page: Page, step: Step): Promise<void> {
  switch (step.action) {
    case 'click':
      await page.locator(step.target).click();
      return;
    case 'fill':
      await page.locator(step.target).fill(step.value);
      return;
    case 'press':
      if (step.target === undefined) await page.keyboard.press(step.value);
      else await page.locator(step.target).press(step.value);
      return;
    case 'wait':
      if ('value' in step) {
        // A wait for time is what the step asks for.
        // eslint-disable-next-line playwright/no-wait-for-timeout
        await page.waitForTimeout(Number(step.value));
      } else {
        await page.locator(step.target).waitFor({ state: 'visible' });
      }
      return;
  }
}

/**
 * Runs this project's steps in order, each under the context's action
 * timeout, and answers when each began. A step that throws stops the steps;
 * the caller reports it and measures the page as it stands.
 */
export async function runSteps(
  page: Page,
  steps: readonly Step[],
  project: StepProject,
): Promise<StepsRun> {
  const started: StepStart[] = [];
  for (const numbered of stepsFor(steps, project)) {
    try {
      started.push({ ...numbered, startedAtMs: await pageNow(page) });
      await runStep(page, numbered.step);
    } catch (error) {
      return {
        started,
        failure: {
          ...numbered,
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }
  return { started, failure: null };
}
