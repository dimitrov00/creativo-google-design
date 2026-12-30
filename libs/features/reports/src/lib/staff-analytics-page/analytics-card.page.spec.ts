import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { LocationId } from '@creativo/domains/foundation/primitives';
import { locationFixture } from '@creativo/domains/booking/testing';
import { UiBarChart, UiLineChart, UiRingChart } from '@creativo/ui/content';
import { UiSheetHeader } from '@creativo/ui/presentation';
import { afterEach, describe, expect, it } from 'vitest';
import {
  byTestId,
  renderAnalyticsScreen,
  settle,
} from '../../testing/analytics-screen.spec-support';
import { heldLine } from '../../testing/analytics.fixtures';
import { AnalyticsCardPage } from './analytics-card.page';

const render = (
  card: string,
  options: Omit<Parameters<typeof renderAnalyticsScreen>[1], 'card'> = {},
) =>
  renderAnalyticsScreen(AnalyticsCardPage, {
    card,
    query: { span: 'MONTH', from: '2026-09-01' },
    ...options,
  });

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('AnalyticsCardPage — the shop’s clock did not load', () => {
  it('says so in place of the card, and its retry reads the clock again', async () => {
    const { host, fixture, sent, zoneRetries } = await render('takings', {
      zoneFailed: true,
    });
    expect(byTestId(host, 'analytics-zone-failed')?.textContent).toContain(
      'Анализите не се заредиха.',
    );
    expect(sent).toEqual([]);

    byTestId(host, 'analytics-zone-retry')?.click();
    await settle(fixture);
    expect(zoneRetries()).toBe(1);
  });
});

describe('AnalyticsCardPage — a card’s own screen (staff-analytics-v3)', () => {
  it('«Оборот»: the figure, the line by default, and the switch to bars and the ring with the figure in its centre', async () => {
    const { fixture, host } = await render('takings');
    expect(byTestId(host, 'analytics-card-title')?.textContent?.trim()).toBe(
      'Оборот',
    );
    expect(byTestId(host, 'analytics-card-value')?.textContent).toContain(
      '45,50',
    );
    expect(byTestId(host, 'analytics-card-subline')?.textContent).toContain(
      'Този месец',
    );
    const chart = () =>
      byTestId(host, 'analytics-card-chart')?.querySelector('[data-view]');
    expect(chart()?.tagName.toLowerCase()).toBe('ui-line-chart');
    expect(chart()?.getAttribute('data-view')).toBe('LINE');

    byTestId(host, 'analytics-view-BARS')?.click();
    await settle(fixture);
    expect(chart()?.tagName.toLowerCase()).toBe('ui-bar-chart');

    byTestId(host, 'analytics-view-RING')?.click();
    await settle(fixture);
    expect(chart()?.tagName.toLowerCase()).toBe('ui-ring-chart');
    expect(chart()?.querySelector('[uiRingCenter]')?.textContent).toContain(
      '45,50',
    );
    // The figure broken down: the services, ranked.
    expect(byTestId(host, 'analytics-services-bars')).not.toBeNull();
  });

  it('the change is `trend.up` in the success paint beside the figure in ink (R19)', async () => {
    const { host } = await render('takings');
    const delta = host.querySelector('.analytics-card__delta');
    expect(delta?.textContent).toContain('+30%');
    const glyph = delta?.querySelector('ui-icon');
    expect(glyph?.getAttribute('data-name')).toBe('trend.up');
    expect(glyph?.getAttribute('data-foreground-style')).toBe('success');
    expect(delta?.hasAttribute('data-foreground-style')).toBe(false);
  });

  it('once the bar lands the chart switch fades out on the page’s own class, and comes back at rest (A.15)', async () => {
    const { fixture, host } = await render('takings');
    const bar = fixture.debugElement.query(By.directive(UiSheetHeader))
      .componentInstance as UiSheetHeader;
    const views = () => byTestId(host, 'analytics-views');
    expect(views()?.classList.contains('analytics-card__views--gone')).toBe(
      false,
    );

    bar.uiLandedChange.emit(true);
    await settle(fixture);
    // Faded, not removed: the switch keeps its fade (its transition is the
    // class's), and nothing keys on the bar's own stamps.
    expect(views()?.classList.contains('analytics-card__views--gone')).toBe(
      true,
    );

    bar.uiLandedChange.emit(false);
    await settle(fixture);
    expect(views()?.classList.contains('analytics-card__views--gone')).toBe(
      false,
    );
  });

  it('heads every module with an increased section header (≙ `.headerProminence(.increased)`)', async () => {
    const { host } = await render('takings');
    // Said once, on the modules' stack: the heads ask the environment.
    expect(
      host
        .querySelector('.analytics-card__modules')
        ?.getAttribute('uiheaderprominence'),
    ).toBe('increased');
    const modules = Array.from(
      host.querySelectorAll<HTMLElement>('section.analytics-card__module'),
    );
    expect(modules.length).toBeGreaterThan(0);
    for (const module of modules) {
      const head = module.querySelector(':scope > ui-section-header');
      expect(head?.getAttribute('data-header-prominence')).toBe('increased');
      expect(head?.hasAttribute('uiheaderprominence')).toBe(false);
      expect(head?.querySelector(':scope > h2[uititle]')?.id).toBe(
        module.getAttribute('aria-labelledby'),
      );
    }
  });

  it('a finger on the line reads that day in the header, the change hidden, and lets go back to the period', async () => {
    const { fixture, host } = await render('takings');
    const line = fixture.debugElement.query(By.directive(UiLineChart))
      .componentInstance as UiLineChart;
    const value = () =>
      byTestId(host, 'analytics-card-value')?.textContent?.trim();
    const subline = () => byTestId(host, 'analytics-card-subline');

    line.uiScrubbed.emit(0);
    await settle(fixture);
    expect(subline()?.textContent).toContain('1 септември · предходен');
    expect(subline()?.hasAttribute('data-scrubbing')).toBe(true);
    expect(subline()?.getAttribute('aria-live')).toBe('off');
    expect(host.querySelector('.analytics-card__delta')).toBeNull();

    line.uiScrubbed.emit(null);
    await settle(fixture);
    expect(value()).toContain('45,50');
    expect(subline()?.textContent).toContain('Този месец');
    expect(subline()?.getAttribute('aria-live')).toBe('polite');
    expect(host.querySelector('.analytics-card__delta')).not.toBeNull();
  });

  it('«Салони»: a line per salon, its toggle hides it — never the last — and a row per salon opening its figures', async () => {
    const { fixture, host } = await render('locations', {
      admin: true,
      shop: true,
      compareLocations: true,
      locations: [
        locationFixture({ id: LocationId.of('loc-centre') }),
        locationFixture({ id: LocationId.of('loc-mladost') }),
      ],
    });
    const lines = () => host.querySelectorAll('.ui-line-chart__series');
    const pick = (id: string) =>
      byTestId(host, `analytics-location-pick-${id}`) as HTMLButtonElement;
    // A hidden salon's dot fades on the feature's own `data-off`.
    const dotOff = (id: string) =>
      pick(id)
        .querySelector('.analytics-card__pick-dot')
        ?.hasAttribute('data-off');
    expect(lines()).toHaveLength(2);
    expect(dotOff('loc-centre')).toBe(false);
    pick('loc-centre').click();
    await settle(fixture);
    expect(lines()).toHaveLength(1);
    expect(pick('loc-centre').getAttribute('aria-pressed')).toBe('false');
    expect(dotOff('loc-centre')).toBe(true);
    // The last line stays.
    pick('loc-mladost').click();
    await settle(fixture);
    expect(lines()).toHaveLength(1);
    expect(pick('loc-mladost').getAttribute('aria-pressed')).toBe('true');
    pick('loc-centre').click();
    await settle(fixture);
    expect(lines()).toHaveLength(2);
    expect(dotOff('loc-centre')).toBe(false);

    const rows = byTestId(host, 'analytics-locations');
    expect(rows?.querySelectorAll('a[uiListRow]')).toHaveLength(2);
    // The salon's line wraps under its name, never cut; its figures keep
    // their nouns (R22).
    for (const row of rows?.querySelectorAll('a[uiListRow]') ?? []) {
      expect(row.hasAttribute('data-label-wraps')).toBe(true);
    }
    expect(rows?.textContent).toContain(
      heldLine('72% заетост · 14 клиента · 3 нови'),
    );
    expect(rows?.textContent).toContain(
      heldLine('40% заетост · 1 клиент · 1 нов'),
    );
    expect(
      byTestId(host, 'analytics-location-loc-mladost')?.getAttribute('href'),
    ).toContain('location=loc-mladost');
  });

  it('the range row: 1М on the month, and 6М asks for six calendar months up to today', async () => {
    const { fixture, host, sent } = await render('takings');
    const on = byTestId(host, 'analytics-ranges')?.querySelector(
      '[aria-checked="true"]',
    );
    expect(on?.textContent?.trim()).toBe('1М');
    byTestId(host, 'analytics-range-SIX_MONTHS')?.click();
    await settle(fixture);
    await settle(fixture);
    expect(sent.at(-1)).toMatchObject({
      analyticsSpan: 'CUSTOM',
      fromLocalDate: '2026-04-01',
      toLocalDate: '2026-09-28',
    });
  });

  it('«…» opens the custom period sheet with both months closed; a capsule pops its own', async () => {
    const { fixture, host } = await render('takings', { playDeferred: true });
    expect(byTestId(host, 'analytics-range-to')).toBeNull();
    byTestId(host, 'analytics-custom-range')?.click();
    await settle(fixture);
    expect(byTestId(host, 'analytics-range-to')).not.toBeNull();
    expect(byTestId(host, 'analytics-range-from-calendar')).toBeNull();
    expect(byTestId(host, 'analytics-range-to-calendar')).toBeNull();
    // The month is a popover: drawn on the press, before anything else
    // runs (a test page has no layout to keep it anchored to).
    byTestId(host, 'analytics-range-to')?.click();
    fixture.detectChanges();
    expect(byTestId(host, 'analytics-range-from-calendar')).toBeNull();
    expect(byTestId(host, 'analytics-range-to-calendar')).not.toBeNull();
  });

  it('«Работно време»: the stacked bars by default, the parts with their minutes, the days, when the chair is busy', async () => {
    const { host } = await render('time');
    expect(
      byTestId(host, 'analytics-card-chart')
        ?.querySelector('[data-view]')
        ?.getAttribute('data-view'),
    ).toBe('BARS');
    expect(
      byTestId(host, 'analytics-time-bar')?.querySelectorAll('li'),
    ).toHaveLength(6);
    expect(byTestId(host, 'analytics-time-days')).not.toBeNull();
    expect(byTestId(host, 'analytics-heatmap')).not.toBeNull();
  });

  it('«Презаписали» has the ring alone for a barber — no switch — and the clients’ tiles', async () => {
    const { host } = await render('rebooked');
    expect(byTestId(host, 'analytics-views')).toBeNull();
    expect(
      byTestId(host, 'analytics-card-chart')
        ?.querySelector('[data-view]')
        ?.getAttribute('data-view'),
    ).toBe('RING');
    expect(byTestId(host, 'analytics-clients')).not.toBeNull();
  });

  it('«Екипът» on the shop: bars by barber, a row per barber opening their figures, and the radars', async () => {
    const { fixture, host } = await render('team', { admin: true, shop: true });
    expect(
      byTestId(host, 'analytics-card-chart')
        ?.querySelector('[data-view]')
        ?.getAttribute('data-view'),
    ).toBe('BARS');
    expect(
      byTestId(host, 'analytics-team-ivan')?.querySelector(
        'ui-avatar[aria-hidden="true"]',
      ),
    ).not.toBeNull();
    expect(
      byTestId(host, 'analytics-radars')?.querySelectorAll(
        'ui-avatar[aria-hidden="true"]',
      ),
    ).toHaveLength(2);
    expect(byTestId(host, 'analytics-team')).toBeNull();
    expect(
      byTestId(host, 'analytics-radar-ivan')?.querySelectorAll('ui-avatar'),
    ).toHaveLength(1);
    expect(
      byTestId(host, 'analytics-radar-ivan')?.contains(
        byTestId(host, 'analytics-team-ivan'),
      ),
    ).toBe(true);
    const bars = fixture.debugElement
      .query(By.directive(UiBarChart))
      .injector.get(UiBarChart);
    const subline = () => byTestId(host, 'analytics-card-subline');
    bars.uiScrubbed.emit(0);
    await settle(fixture);
    expect(
      subline()?.querySelector('ui-avatar[aria-hidden="true"]'),
    ).toBeTruthy();
    bars.uiScrubbed.emit(null);
    await settle(fixture);
    expect(subline()?.querySelector('ui-avatar')).toBeNull();
    byTestId(host, 'analytics-view-RING')?.click();
    await settle(fixture);
    const ring = fixture.debugElement
      .query(By.directive(UiRingChart))
      .injector.get(UiRingChart);
    ring.uiScrubbed.emit(1);
    await settle(fixture);
    expect(
      subline()?.querySelector('ui-avatar[aria-hidden="true"]'),
    ).toBeTruthy();
    expect(byTestId(host, 'analytics-team-ivan')?.getAttribute('href')).toBe(
      '/staff/analytics?barber=ivan',
    );
    expect(
      byTestId(host, 'analytics-radars')?.querySelectorAll('ui-radar'),
    ).toHaveLength(2);
  });

  it('its ⓘ says what the figure counts', async () => {
    const { fixture, host } = await render('takings');
    byTestId(host, 'analytics-card-info')?.click();
    await settle(fixture);
    expect(document.body.textContent).toContain('отработените услуги');
  });

  it('the back is a link to the home on the query the card opened with, and a pick does not move it', async () => {
    const home = '/staff/analytics?span=YEAR&from=2026-01-01';
    const { fixture, host, router } = await render('takings', {
      query: { span: 'YEAR', from: '2026-01-01' },
      url: '/?span=YEAR&from=2026-01-01',
    });
    const back = byTestId(host, 'analytics-card-back');
    expect(back?.tagName).toBe('A');
    expect(back?.getAttribute('href')).toBe(home);

    byTestId(host, 'analytics-range-MONTH')?.click();
    await settle(fixture);
    await settle(fixture);
    // As the router's input binding does in the app: the card's inputs
    // follow the query the store wrote into the card's URL.
    const written = router.parseUrl(router.url).queryParamMap;
    expect(written.get('span')).toBe('MONTH');
    for (const name of ['span', 'from', 'to', 'barber', 'location']) {
      fixture.componentRef.setInput(name, written.get(name) ?? undefined);
    }
    await settle(fixture);
    expect(byTestId(host, 'analytics-card-back')?.getAttribute('href')).toBe(
      home,
    );
  });

  it('an unknown card reads as «Оборот»', async () => {
    const { host } = await render('nonsense');
    expect(byTestId(host, 'analytics-card-title')?.textContent?.trim()).toBe(
      'Оборот',
    );
  });
});

describe('AnalyticsCardPage — its sheet keys on its own classes (A.15)', () => {
  const sheet = readFileSync(
    resolve(__dirname, 'analytics-card.page.css'),
    'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '');

  it('names no stamp of the bar’s — the landing is the page’s own class', () => {
    // The bar centres its landed title itself; the switch fades on the
    // page's class, set from `uiLandedChange`.
    expect(sheet).not.toMatch(/\[data-(collapsed|page)\b/);
    const gone = /\.analytics-card__views--gone\s*\{([^}]*)\}/.exec(sheet)?.[1];
    expect(gone?.replace(/\s+/g, ' ')).toContain('opacity: 0;');
    expect(gone?.replace(/\s+/g, ' ')).toContain('visibility: hidden;');
  });
});
