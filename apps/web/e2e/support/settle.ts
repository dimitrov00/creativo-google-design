import { expect, type Page } from '@playwright/test';

/**
 * WHEN A PAGE READS AS A PERSON READS IT. The readiness routine of the page
 * scans (`../accessibility.spec.ts`), shared with the design check
 * (`../design-check/support/sequence.ts`). The theme, the motion setting,
 * the sign-in and the address check stay with the caller.
 */

/**
 * Scrolls to the end of the page a screen at a time, then back to the top —
 * again and again until a pass no longer makes the page taller, because a
 * section drawn by one pass pushes the next one further down.
 */
export async function walkThePage(page: Page): Promise<void> {
  let height = 0;
  for (let pass = 0; pass < 8; pass += 1) {
    const walked = await page.evaluate(async () => {
      const step = window.innerHeight;
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      window.scrollTo(0, 0);
      return document.documentElement.scrollHeight;
    });
    if (walked === height) return;
    height = walked;
  }
}

/** What a page opened by the web app's e2e files waits for. */
export interface Settle {
  /** What shows the page has drawn; a visible heading otherwise. */
  readonly ready?: string;
  /**
   * What the walk must have brought on screen: the parts drawn late (a
   * deferred section, a map's pins), named so a run that never drew them
   * fails instead of passing unread.
   */
  readonly drawn?: readonly string[];
}

/** Waits, on a page already at its address, until it reads as a person reads it. */
export async function settlePage(
  page: Page,
  { ready, drawn }: Settle = {},
): Promise<void> {
  // The page has drawn (a scan of the empty shell passes anything),
  // and reads as a person reads it: its placeholders gone.
  await expect(
    page.locator(ready ?? 'h1:visible, h2:visible').first(),
  ).toBeVisible({ timeout: 15_000 });
  // A section below the fold is drawn only once it nears the viewport
  // (`@defer (on viewport)`): walk the page to its end and back, so
  // the scan reads all of it on every run, not what a fast or a slow
  // machine happened to have drawn (the landing's shops were scanned
  // on CI and not locally, 2026-11-26).
  await walkThePage(page);
  for (const part of drawn ?? []) {
    await expect(page.locator(part).first(), part).toBeAttached({
      timeout: 15_000,
    });
  }
  // A placeholder inside a part hidden from readers is not one the
  // page is waiting on: the analytics carousel keeps its neighbouring
  // periods as hidden placeholder pages for as long as it is open.
  await expect(
    page.locator(
      'ui-skeleton:not([aria-hidden="true"] ui-skeleton, [inert] ui-skeleton)',
    ),
  ).toHaveCount(0, { timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/**
 * The showcase's own waits (a copy of `apps/showcase/e2e/accessibility.spec.ts`:
 * the web app's e2e files may not import the showcase's). Every showcase page
 * renders its title as the one `<h1>`; the theme is on the page; and its
 * inks have arrived — a scan taken while the title is still crossing from
 * the other theme's ink read #121212 on #000000 and failed four pages at
 * random (2026-11-26).
 */
export async function settleShowcasePage(
  page: Page,
  theme: 'light' | 'dark',
): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  await expect
    .poll(async () => {
      const ink = () =>
        page.evaluate(() => {
          const title = document.querySelector('h1');
          return title === null ? '' : getComputedStyle(title).color;
        });
      const before = await ink();
      // Two reads apart in time are the measure itself, not a wait for a state.
      // eslint-disable-next-line playwright/no-wait-for-timeout
      await page.waitForTimeout(120);
      return before !== '' && before === (await ink());
    })
    .toBe(true);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
