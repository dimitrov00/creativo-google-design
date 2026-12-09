import { test, expect, type Page, type Request } from '@playwright/test';

/**
 * Phase 1 exit gate (docs/migration-blueprint.md §8): screenshot-diff
 * baselines for every showcase control, light + dark, via `data-theme`.
 * `DesignSystemPreferences` (apps/showcase/src/app/design-system-preferences.service.ts)
 * reads `localStorage['showcase-theme']` once at bootstrap, so the theme is
 * fixed with an init script BEFORE navigation rather than toggled after —
 * that's the only way to get a deterministic first paint per theme.
 */
const CONTROL_ROUTES = [
  'controls/button',
  'controls/text-field',
  'controls/otp-field',
  'controls/chip',
  'controls/badge',
  'controls/avatar',
  'controls/progress-view',
  'controls/skeleton',
  'controls/stack',
  'controls/toolbar',
  'controls/sheet',
  'controls/card',
  'controls/charts',
  'controls/segmented-control',
  'controls/divider-and-spacer',
  'controls/list-row',
  'controls/menu',
  'controls/modal-sheet',
  'foundations/modifiers',
] as const;

const THEMES = ['light', 'dark'] as const;

/** Frames in a row with nothing changed before the page counts as still. */
const STILL_FRAMES = 5;

/**
 * How long no request may have started or ended: a chunk that has just
 * arrived still has to run before the page shows what it brought.
 */
const QUIET_MS = 250;

/** The requests a page has open, and how long since one started or ended. */
type Traffic = () => { readonly open: number; readonly quietMs: number };

/** Counts the page's requests from its first one. */
function watchRequests(page: Page): Traffic {
  const open = new Set<Request>();
  let lastAt = Date.now();
  const start = (request: Request): void => {
    open.add(request);
    lastAt = Date.now();
  };
  const end = (request: Request): void => {
    open.delete(request);
    lastAt = Date.now();
  };
  page.on('request', start);
  page.on('requestfinished', end);
  page.on('requestfailed', end);
  return () => ({ open: open.size, quietMs: Date.now() - lastAt });
}

/** What `watchStill` leaves on the page's window. */
interface StillWatch {
  scStillFrames: number;
  scStopWatching: () => void;
}

/**
 * Runs IN the page: counts the frames in a row in which nothing changed —
 * no node, attribute or text, not the page's height — and every image had
 * loaded or failed. A lazy image is asked for at once, a late one too: a
 * full-page capture shows photos a 720 px window never reaches.
 */
function watchStill(): void {
  const watch = window as unknown as StillWatch;
  let changed = true;
  let height = -1;
  let watching = true;
  const observer = new MutationObserver(() => {
    changed = true;
  });
  observer.observe(document, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  });
  watch.scStillFrames = 0;
  watch.scStopWatching = () => {
    watching = false;
    observer.disconnect();
  };
  const frame = (): void => {
    if (!watching) return;
    const images = Array.from(document.images);
    for (const image of images) {
      if (image.loading === 'lazy') image.loading = 'eager';
    }
    const now = document.documentElement.scrollHeight;
    const loaded = images.every((image) => image.complete);
    watch.scStillFrames =
      changed || now !== height || !loaded ? 0 : watch.scStillFrames + 1;
    changed = false;
    height = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/**
 * Waits for the page a reader ends up with, so that the first two captures
 * already agree. `toHaveScreenshot` retries until two captures in a row
 * match, but a full-page capture of a tall page takes about a second, and
 * on 2026-12-06 its 5 s ran out while pages were still being put together:
 * the button, avatar and charts pages changed height between captures
 * (7398 ↔ 7618, 7960 ↔ 8268, 16617 ↔ 16760 px). What was still arriving:
 *
 * - chunks fetched after the page paints. The demo sources bring every
 *   demo's «Preview | Code» switch (44 px a demo: the button page's five
 *   make 220 px, the avatar page's seven 308 px); the element records bring
 *   the abstract, the API and the change log; the phone field brings its
 *   countries, and with them its flag;
 * - images. `ui-async-image` loads lazily, so the capture itself, showing
 *   the whole page, fetched the photos below the fold, and they landed in
 *   one capture and not the next;
 * - a redraw: a chart measures its width once it is on the page and draws
 *   again a frame later (the charts page's last 143 px).
 *
 * So the page counts as still when no request is open or has ended for
 * `QUIET_MS`, every image has loaded or failed, and nothing has changed for
 * `STILL_FRAMES` frames.
 */
async function settle(page: Page, traffic: Traffic): Promise<void> {
  await page.evaluate(watchStill);
  await expect
    .poll(
      async () => {
        const frames = await page.evaluate(
          () => (window as unknown as StillWatch).scStillFrames,
        );
        const { open, quietMs } = traffic();
        return frames >= STILL_FRAMES && open === 0 && quietMs >= QUIET_MS;
      },
      {
        message: 'the page never held still',
        intervals: [50],
        timeout: 20_000,
      },
    )
    .toBe(true);
  await page.evaluate(() => {
    (window as unknown as StillWatch).scStopWatching();
    // Every image is in; have each decoded before the capture paints it.
    return Promise.all(
      Array.from(document.images, (image) =>
        image.decode().catch(() => undefined),
      ),
    );
  });
}

async function gotoWithTheme(
  page: Page,
  route: string,
  theme: (typeof THEMES)[number],
): Promise<void> {
  await page.addInitScript((t) => {
    window.localStorage.setItem('showcase-theme', t);
  }, theme);
  const traffic = watchRequests(page);
  await page.goto(`/${route}`);
  // Every showcase page renders its title as the one <h1> (`sc-page`). A
  // route the app no longer has renders only the shell, and that empty
  // shell would otherwise be recorded as a "passing" baseline — exactly how
  // `controls/input` and `controls/spinner` went stale after their pages
  // were renamed (8ae51c9f, 2026-07-23).
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await settle(page, traffic);
}

test.describe('design system — token catalog', () => {
  for (const theme of THEMES) {
    test(`tokens page — ${theme}`, async ({ page }) => {
      await gotoWithTheme(page, 'tokens', theme);
      await expect(page).toHaveScreenshot(`tokens-${theme}.png`, {
        fullPage: true,
      });
    });
  }
});

test.describe('design system — controls index', () => {
  for (const theme of THEMES) {
    test(`controls index — ${theme}`, async ({ page }) => {
      await gotoWithTheme(page, 'controls', theme);
      await expect(page).toHaveScreenshot(`controls-index-${theme}.png`, {
        fullPage: true,
      });
    });
  }
});

for (const route of CONTROL_ROUTES) {
  const slug = route.split('/')[1];

  test.describe(`design system — ${slug}`, () => {
    for (const theme of THEMES) {
      test(`${slug} — ${theme}`, async ({ page }) => {
        await gotoWithTheme(page, route, theme);
        await expect(page).toHaveScreenshot(`${slug}-${theme}.png`, {
          fullPage: true,
        });
      });
    }
  });
}
