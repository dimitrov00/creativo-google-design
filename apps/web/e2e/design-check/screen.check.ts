import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { designCheckRunOf, type ScreenInputs } from './support/inputs';
import { headerOf, partFileName, projectReport } from './support/report';
import {
  newProjectRun,
  projectNameOf,
  projectResultOf,
  runDesignCheck,
  scaleOf,
  targetFor,
} from './support/sequence';

/**
 * THE DESIGN CHECK OF ONE SCREEN, run by `pnpm design:check` (the web app)
 * and `pnpm design:check:showcase`: one test, once in each project (the
 * phone and the desktop). The sequence (`support/sequence.ts`) records what
 * it finds and never throws; this test writes its project's part of the
 * report, `report-<project>.json`, and then makes its one assertion. The
 * global teardown merges the parts into `report.md`.
 */

/** The screen the inputs name; the self-test has its own test file. */
function screenOf(
  inputs: ReturnType<typeof designCheckRunOf>['inputs'],
): ScreenInputs {
  if (inputs.checkMode !== 'screen') {
    throw new Error(
      'design check: screen.check.ts checks a screen, not the self-test',
    );
  }
  return inputs;
}

test('the screen passes the design check', async ({
  browser,
  deviceScaleFactor,
}, testInfo) => {
  const designCheck = designCheckRunOf(testInfo.config.metadata);
  const project = projectNameOf(testInfo.project.name);
  const run = newProjectRun(project, designCheck.steps);
  try {
    await runDesignCheck(
      {
        browser,
        project,
        deviceScaleFactor: scaleOf(deviceScaleFactor),
        target: targetFor(screenOf(designCheck.inputs)),
        steps: designCheck.steps,
        folder: designCheck.runFolder,
      },
      run,
    );
  } finally {
    const part = projectReport(
      headerOf(designCheck),
      projectResultOf(run),
      run,
    );
    await mkdir(designCheck.runFolder, { recursive: true });
    await writeFile(
      join(designCheck.runFolder, partFileName(project)),
      `${JSON.stringify(part, null, 2)}\n`,
    );
  }
  expect(
    run.failures,
    `the design check failed: read ${join(designCheck.runFolder, 'report.md')}`,
  ).toHaveLength(0);
});
