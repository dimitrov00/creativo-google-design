import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

// For CI, you may want to set BASE_URL to the deployed application.
const baseURL = process.env['BASE_URL'] || 'http://localhost:4200';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import 'dotenv/config';

/**
 * Who starts the dev server. Unset, Playwright does, and stops it when the
 * run ends: every local run, so a baseline never reflects a stale server
 * left running from an earlier session. CI's `e2e-showcase` job starts it
 * itself, first thing after the install (`serve-early.mjs start`), so that
 * its first build runs while the browser is installed instead of after it.
 * It then sets the switch to `started`, and Playwright waits for that
 * server: it prints its log and fails at once if it has stopped
 * (`serve-early.mjs follow`), and starts none of its own on the same port.
 *
 * The switch is closed: any other value stops the run.
 */
function webServerFromEnv() {
  const value = process.env['CREATIVO_E2E_SERVER'];
  const server = { url: 'http://localhost:4200', cwd: workspaceRoot };
  if (value === undefined) {
    return {
      ...server,
      command: 'pnpm nx run showcase:serve',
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
    command: 'node tools/verify/ci/serve-early.mjs follow showcase',
    reuseExistingServer: true,
    stdout: 'pipe' as const,
    // The build had a head start; this is for the machine that had none.
    timeout: 120_000,
  };
}

/**
 * See https://playwright.dev/docs/test-configuration.
 *
 * Generated as a .mts file so Node forces ESM regardless of workspace
 * `type`. Playwright routes `.mts` through its ESM loader (dynamic import,
 * bypassing the pirates CJS-compile path), and Nx's native TS strip loads
 * `.mts` directly. Playwright's configLoader auto-discovers
 * `playwright.config.mts` via its extension list
 * (.ts/.js/.mts/.mjs/.cts/.cjs).
 */
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './e2e' }),
  // The preset holds a CI machine to one test at a time. These tests share
  // nothing but the dev server — no emulator, no account, no data — and every
  // local run already takes them side by side, so CI does too: on three of a
  // machine's four cores, the fourth left to the dev server and the runner
  // (a two-core machine still takes one at a time).
  workers: process.env['CI'] ? '75%' : undefined,
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    baseURL,
    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },
  /*
   * Uses the plain dev server, not `serve-static` on a production build:
   * the production build auto-prerenders routes (baking each route's
   * initial `data-theme` into static HTML before any real `localStorage`
   * exists) and ships a service worker that then caches those stale
   * snapshots — both fight the live theme signal these screenshot tests
   * need to control deterministically. Who starts it, `webServerFromEnv`
   * says.
   */
  webServer: webServerFromEnv(),
  // Screenshot baselines are chromium-only for now — deterministic single-
  // engine renders are what Phase 1's exit gate needs; add firefox/webkit
  // back here if cross-engine visual parity becomes a requirement later.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    // Uncomment for mobile browsers support
    /* {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
    }, */

    // Uncomment for branded browsers
    /* {
      name: 'Microsoft Edge',
      use: { ...devices['Desktop Edge'], channel: 'msedge' },
    },
    {
      name: 'Google Chrome',
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    } */
  ],
});
