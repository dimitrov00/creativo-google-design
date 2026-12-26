import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  defineConfig,
  devices,
  type PlaywrightTestConfig,
} from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';
import {
  METADATA_KEY,
  parseDesignCheckInputs,
  runFolderName,
  utcStamp,
  type DesignCheckInputs,
  type DesignCheckRun,
} from './e2e/design-check/support/inputs';
import { parseSteps, type Step } from './e2e/design-check/support/steps';

/**
 * THE DESIGN CHECK (`docs/accessibility-conventions.md`, «Checking a
 * screen»): one screen of the web app (`pnpm design:check`), one page of the
 * showcase (`pnpm design:check:showcase`), or the design check's own
 * fixture pages (`pnpm design:check:self-test`), measured on a phone and a
 * desktop, light and dark, with the evidence in one folder under
 * `dist/design-check/`.
 *
 * The inputs are environment variables, read and checked here, before the
 * global setup seeds anything: a bad one stops the run with a message that
 * names it, and so does a bad step in the steps file.
 *
 * CommonJS (`.ts`, not `.mts` like the other web configs): from an ESM
 * config, Node 22 loads `inputs.ts` through a `require` that Playwright's
 * loader does not patch, and its `@creativo/domains/<owner>/components` import fails with
 * «Cannot find module».
 */
const inputs = parseDesignCheckInputs(process.env);

/** The steps file's steps, `none`, or `missing` when the variable is unset. */
function stepsOf(given: DesignCheckInputs): DesignCheckRun['steps'] {
  if (given.checkMode === 'self-test') return 'none';
  if (given.steps === 'missing' || given.steps === 'none') return given.steps;
  // `resolve` keeps an absolute path as it is.
  const file = resolve(workspaceRoot, given.steps.file);
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    throw new Error(
      `DESIGN_CHECK_STEPS: cannot read ${file}: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  try {
    return parseSteps(text);
  } catch (error) {
    throw new Error(
      `DESIGN_CHECK_STEPS (${given.steps.file}): ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

const steps: readonly Step[] | 'none' | 'missing' = stepsOf(inputs);

// One run folder for every process: Playwright loads this file again in
// each worker, and the workers inherit the runner's environment.
process.env['DESIGN_CHECK_RUN_DIR'] ??= join(
  workspaceRoot,
  'dist',
  'design-check',
  runFolderName(
    inputs.checkMode === 'self-test' ? 'self-test' : inputs.app,
    inputs.checkMode === 'self-test' ? '' : inputs.path,
    utcStamp(Date.now()),
  ),
);
const runFolder = process.env['DESIGN_CHECK_RUN_DIR'];

const designCheck: DesignCheckRun = { inputs, steps, runFolder };

/**
 * Where each mode's pages are served, pinned to 127.0.0.1 on both sides:
 * `localhost` resolves to `::1` first on this machine, and a server bound
 * there refuses 127.0.0.1.
 */
function modeSettings(): PlaywrightTestConfig {
  if (inputs.checkMode === 'self-test') return {};
  if (inputs.app === 'web') {
    // The Hosting emulator serving the `csp-smoke` build.
    return {
      globalSetup: './e2e/design-check/support/global-setup.ts',
      globalTeardown: './e2e/design-check/support/global-teardown.ts',
      use: { baseURL: 'http://127.0.0.1:5050' },
    };
  }
  return {
    globalTeardown: './e2e/design-check/support/global-teardown.ts',
    use: { baseURL: 'http://127.0.0.1:4411' },
    // `--watch=false`: the file server never rebuilds while a run measures.
    // A taken 4411 stops the run with Playwright's own «is already used»
    // before the server starts, so the server never moves to another port.
    webServer: {
      command:
        'pnpm nx run showcase:serve-static --port=4411 --host=127.0.0.1 --watch=false',
      url: 'http://127.0.0.1:4411',
      reuseExistingServer: false,
      timeout: 180_000,
      cwd: workspaceRoot,
    },
  };
}

const mode = modeSettings();

export default defineConfig({
  ...nxE2EPreset(__dirname, { testDir: './e2e/design-check' }),
  ...mode,
  testMatch:
    inputs.checkMode === 'self-test' ? 'self-test.check.ts' : 'screen.check.ts',
  // Playwright empties `outputDir` when a run starts: inside the run's own
  // folder it never deletes an earlier report.
  outputDir: join(runFolder, 'playwright'),
  // No HTML report: a failed run never waits on a report server while it
  // holds the lock, and the report folder the other web configs share is
  // left alone.
  reporter: [['list']],
  workers: 1,
  retries: 0,
  // Twice the slowest project test of PR 3's eval round (1.9 min, /admin/team
  // on the phone), rounded up to the minute.
  timeout: 240_000,
  // Twice `timeout` plus ten minutes. Covers the global setup too.
  globalTimeout: 1_080_000,
  expect: { timeout: 15_000 },
  metadata: { [METADATA_KEY]: designCheck },
  use: {
    ...mode.use,
    timezoneId: 'Europe/Sofia',
    // The showcase's production build registers the Angular service worker.
    serviceWorkers: 'block',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    // The sequence takes its own screenshots and video, and a trace loads
    // the CPU that the frames measure times.
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  projects: [
    {
      // The main config's phone: touch and `(hover: none)` are what it measures.
      name: 'phone',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
      },
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
});
