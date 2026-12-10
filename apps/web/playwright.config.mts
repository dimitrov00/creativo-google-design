import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

const baseURL = process.env['BASE_URL'] || 'http://localhost:4200';

/**
 * The client-details specs (design §12.4 P0, §12.6.8-10). They run once per
 * viewport project below and never under `chromium`, so every screenshot they
 * take is named `{surface}-{state}-{theme}` plus the project suffix
 * (`-phone-darwin`, …) while today's `-chromium-darwin` baselines keep theirs.
 * `client-page*` covers the P1 inventory's `client-page.spec.ts` and
 * `client-page-screenshots.spec.ts` (§12.6.14).
 */
const CLIENT_DETAILS_SPECS = [
  '**/client-card-*.spec.ts',
  '**/client-route-*.spec.ts',
  '**/client-page*.spec.ts',
];

/** The 390 × 844 phone the client page is designed above the fold for (§4.5). */
const PHONE = { width: 390, height: 844 };
const TABLET = { width: 768, height: 1024 };

/**
 * One machine's share of the suite. CI's `e2e-web` job deals the suite
 * across machines (`CREATIVO_E2E_SHARD=2/6`), each with its own emulators,
 * the one worker and the retries below: the policy is the same, only the
 * queue is shorter. Unset, the whole suite runs — every local run. How
 * large each machine's share is, the job says beside this switch
 * (`PWTEST_SHARD_WEIGHTS`, which Playwright reads itself).
 *
 * The switch is closed: anything but `<n>/<total>` with 1 ≤ n ≤ total stops
 * the run. A typo must never read as "the whole suite" on every machine, nor
 * as a share that holds no test.
 */
function shardFromEnv(): { current: number; total: number } | null {
  const value = process.env['CREATIVO_E2E_SHARD'];
  if (value === undefined) return null;
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (match === null || current > total) {
    throw new Error(
      `CREATIVO_E2E_SHARD is "<n>/<total>" with 1 ≤ n ≤ total; got "${value}"`,
    );
  }
  return { current, total };
}

/**
 * Who starts the dev server. Unset, Playwright does, and stops it when the
 * run ends: every local run. CI's `e2e-web` job starts it itself, first
 * thing after the install (`serve-early.mjs start`), so that its first build
 * runs while the browser, the functions and the emulators are made ready
 * instead of after them. It then sets the switch to `started`, and
 * Playwright waits for that server: it prints its log and fails at once if
 * it has stopped (`serve-early.mjs follow`), and starts none of its own on
 * the same port.
 *
 * The switch is closed: any other value stops the run.
 */
function webServerFromEnv() {
  const value = process.env['CREATIVO_E2E_SERVER'];
  const server = { url: 'http://localhost:4200', cwd: workspaceRoot };
  if (value === undefined) {
    return {
      ...server,
      command: 'pnpm nx run web:serve',
      reuseExistingServer: false,
    };
  }
  if (value !== 'started') {
    throw new Error(
      `CREATIVO_E2E_SERVER is "started" or unset; got "${value}"`,
    );
  }
  return {
    ...server,
    command: 'node tools/verify/ci/serve-early.mjs follow web',
    reuseExistingServer: true,
    stdout: 'pipe' as const,
    // The build had a head start; this is for the machine that had none.
    timeout: 120_000,
  };
}

/**
 * App-shell smoke suite (blueprint §8 Phase 5 exit gate) — run against
 * Firebase emulators via `pnpm run e2e:web` (wraps `firebase
 * emulators:exec`, mirroring the root `test:emulator` script). Uses the
 * plain dev server (not a production build) so `environment.ts`'s
 * `emulators.enabled: true` default applies and `E2eTestHooksService`'s
 * `window.__e2eSignIn` hook is present (a no-op once `environment.production`
 * is true).
 */
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './e2e' }),
  // The dev catalogue, once per run (not once per worker) — see the file.
  globalSetup: './e2e/support/global-setup.ts',
  // NO retries locally (CI keeps the preset's two): a flake is a bug to
  // find, not a pass to retry. The emulators are the workspace's pinned
  // firebase-tools (root devDependency, started through the package
  // scripts; the global setup refuses a hub that is not), so a failure here
  // is ours to read, not the CLI's.
  retries: process.env['CI'] ? 2 : 0,
  // The screenshot baselines are macOS renders (`*-chromium-darwin.png`),
  // so the owner's macOS full gate is the screenshot gate. CI's e2e-web job
  // alone sets the switch below to `skip` and runs everything else; the
  // switch is closed — any other value, or none, runs every test, the
  // `@screenshot`-tagged describes included (P3-RU-30).
  grepInvert:
    process.env['CREATIVO_E2E_SCREENSHOTS'] === 'skip'
      ? /@screenshot/
      : undefined,
  shard: shardFromEnv(),
  use: {
    baseURL,
    // Every attempt records; a FAILED attempt keeps its trace, and so does
    // every retry (on CI). `on-first-retry` traced only the retry, which
    // passes on a flake: round 4's one-in-144 `/account` stall left no trace
    // of the attempt that stalled, so it could never be read (2026-09-26).
    trace: 'retain-on-failure-and-retries',
    // The device's zone is the shop's, whatever the host's: a client's
    // phone in Sofia is the common case, and a baseline must not depend on
    // where the suite runs. Specs that prove shop-time formatting move the
    // device far away instead (`test.use({ timezoneId })`).
    timezoneId: 'Europe/Sofia',
  },
  webServer: webServerFromEnv(),
  // Every project renders with Chromium: single-engine baselines, as the
  // showcase suite keeps them. The touch projects still emulate a touch
  // device (`isMobile` + `hasTouch`), so `(hover: none)` and the ungated
  // `:active` press paths are what a phone or tablet run exercises.
  projects: [
    {
      name: 'chromium',
      // The CSP smoke runs on its own config against the Hosting emulator
      // (`playwright.csp.config.mts`, `pnpm run verify:csp` — OR-31), and
      // the design check on its own (`playwright.design-check.config.ts`,
      // `pnpm design:check`).
      testIgnore: [...CLIENT_DETAILS_SPECS, '**/csp/**', '**/design-check/**'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'phone',
      testMatch: CLIENT_DETAILS_SPECS,
      use: {
        ...devices['Pixel 7'],
        viewport: PHONE,
        deviceScaleFactor: 3,
      },
    },
    {
      name: 'tablet',
      testMatch: CLIENT_DETAILS_SPECS,
      use: {
        ...devices['Galaxy Tab S4'],
        viewport: TABLET,
        deviceScaleFactor: 2,
      },
    },
    {
      name: 'desktop',
      testMatch: CLIENT_DETAILS_SPECS,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
    },
  ],
});
