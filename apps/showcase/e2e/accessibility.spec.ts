import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspaceRoot } from '@nx/devkit';
import { expect, test } from '@playwright/test';
import {
  expectNoAxeViolations,
  SHOWCASE_PAGE_WAIVERS,
} from '@creativo/shared/axe-scan';
import { ELEMENT_PAGE_INDEX } from '../src/app/catalog/element-pages.index.generated';
import { JOURNEYS } from '../src/app/screens/journeys';
import { SCREENS } from '../src/app/screens/screens';

/**
 * EVERY SHOWCASE PAGE IS SCANNED (2026-11-26). The showcase is the one
 * place each design-system element is drawn on its own, so one axe scan per
 * page, per theme, checks every element at the source: names, roles, valid
 * ARIA and contrast (WCAG 2.2 A and AA).
 *
 * The pages are read off `app.routes.ts` and the index of the pages written
 * from docs files (those have no route of their own to read), so a page
 * added to the showcase is scanned without a line here. axe sees what is on screen: a closed menu
 * or sheet is not scanned, and keyboard behaviour is not judged at all —
 * those stay with the elements' own specs.
 */
const THEMES = ['light', 'dark'] as const;

/*
 * What is forgiven, by page: ONE rule on the named elements of ONE page,
 * with its reason — `SHOWCASE_PAGE_WAIVERS` in
 * `libs/shared/axe-scan/src/decided-waivers.ts`, which the design check
 * reads too. Every row is a decision, never a debt: the faults the first
 * full scan found were all fixed by 2026-11-26, and a new one is fixed, not
 * listed there. A row naming a page the showcase no longer has fails the
 * first test, and a row naming elements its page does not have fails the
 * last.
 */

/**
 * A phone on the Screens pages holds the app itself, page by page: that is
 * `apps/web/e2e/accessibility.spec.ts`'s to scan, against the web's own
 * waivers. The showcase scans what it draws around it.
 */
const THE_APP_INSIDE = {
  selector: 'sc-phone-frame',
  reason:
    'the app in the phone is scanned by apps/web/e2e/accessibility.spec.ts',
};

/**
 * The pages `app.routes.ts` declares (the redirect at `''` is not one), the
 * pages generated from a docs file, whose routes it spreads in, and one of
 * the app's screens and of its journeys: each is one page drawn with each
 * row's words.
 */
function declaredPages(): readonly string[] {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed path to the showcase's own route table.
  const source = readFileSync(
    join(workspaceRoot, 'apps/showcase/src/app/app.routes.ts'),
    'utf8',
  );
  return [
    ...[...source.matchAll(/^\s*path: '([^']+)',/gm)].map(
      (match) => match[1] ?? '',
    ),
    ...Object.values(ELEMENT_PAGE_INDEX).map((page) => page.path.slice(1)),
    ...SCREENS.slice(0, 1).map((screen) => `screens/${screen.slug}`),
    ...JOURNEYS.slice(0, 1).map((journey) => `journeys/${journey.slug}`),
  ];
}

const PAGES = declaredPages();

test.describe('showcase accessibility', () => {
  test('every waiver names a page the showcase has', () => {
    expect(PAGES.length).toBeGreaterThan(40);
    expect(
      Object.keys(SHOWCASE_PAGE_WAIVERS).filter(
        (page) => !PAGES.includes(page),
      ),
    ).toEqual([]);
  });

  for (const route of PAGES) {
    for (const theme of THEMES) {
      test(`${route} has no axe violations — ${theme}`, async ({ page }) => {
        await page.addInitScript((value) => {
          window.localStorage.setItem('showcase-theme', value);
        }, theme);
        // A scan mid-fade reads a blended colour as a contrast failure.
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(`/${route}`);
        // Every showcase page renders its title as the one <h1>; a route
        // that draws only the shell must not pass as a clean scan.
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        // The theme is on the page, and its inks have arrived: a scan taken
        // while the title is still crossing from the other theme's ink read
        // #121212 on #000000 and failed four pages at random (2026-11-26).
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect
          .poll(async () => {
            const ink = () =>
              page.evaluate(() => {
                const title = document.querySelector('h1');
                return title === null ? '' : getComputedStyle(title).color;
              });
            const before = await ink();
            await page.waitForTimeout(120);
            return before !== '' && before === (await ink());
          })
          .toBe(true);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await expectNoAxeViolations(page, {
          waivers: SHOWCASE_PAGE_WAIVERS[route] ?? [],
          exclude:
            route.startsWith('screens') || route.startsWith('journeys')
              ? [THE_APP_INSIDE]
              : [],
        });
      });
    }
  }

  // A class renamed under a row would leave it forgiving nothing while its
  // reason still reads as a decision.
  test('every waiver names elements the page has', async ({ page }) => {
    for (const [route, waivers] of Object.entries(SHOWCASE_PAGE_WAIVERS)) {
      await test.step(route, async () => {
        await page.goto(`/${route}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        for (const waiver of waivers) {
          await expect(
            page.locator(waiver.nodes).first(),
            `${waiver.rule} on ${waiver.nodes}`,
          ).toBeAttached();
        }
      });
    }
  });
});
