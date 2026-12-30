import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { WaitlistFigures } from '@creativo/domains/analytics/components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BarberId,
  LocalDate,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import { FIXTURE_TODAY, localDate } from '@creativo/domains/contracts/testing';
import {
  barberFixture,
  locationFixture,
} from '@creativo/domains/booking/testing';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import {
  byTestId,
  renderAnalyticsScreen,
  settle,
} from '../../testing/analytics-screen.spec-support';
import { AnalyticsCarousel } from './analytics-carousel';
import { StaffAnalyticsPage } from './staff-analytics.page';

// The app's file hand-off is a browser act: the spec records what the page
// hands it instead of opening a share sheet or clicking a link.
vi.mock('@creativo/infrastructure/browser', async (original) => ({
  ...(await original<typeof import('@creativo/infrastructure/browser')>()),
  shareOrDownloadFile: vi.fn(async () => 'DOWNLOADED'),
}));

/** A blob's text — jsdom's `Blob` has no `text()`; `FileReader` it has. */
function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

const render = (options: Parameters<typeof renderAnalyticsScreen>[1] = {}) =>
  renderAnalyticsScreen(StaffAnalyticsPage, options);

afterEach(() => {
  TestBed.resetTestingModule();
});

describe('StaffAnalyticsPage — the shop’s clock did not load', () => {
  it('says the analytics did not load, asks nothing, and its retry reads the clock again', async () => {
    const { host, fixture, sent, zoneRetries } = await render({
      zoneFailed: true,
    });
    // The page keeps its name, and the tab bar is its way out: «Анализи»
    // is this person's tab, so it draws no back of its own.
    expect(byTestId(host, 'analytics-title')?.textContent?.trim()).toBe(
      'Анализи',
    );
    expect(byTestId(host, 'analytics-back')).toBeNull();
    const notice = byTestId(host, 'analytics-zone-failed');
    expect(notice?.textContent).toContain('Анализите не се заредиха.');
    // No "today", so no period, no figures asked for and no skeleton held.
    expect(sent).toEqual([]);
    expect(host.querySelector('[aria-busy="true"]')).toBeNull();

    byTestId(host, 'analytics-zone-retry')?.click();
    await settle(fixture);
    expect(zoneRetries()).toBe(1);
  });
});

describe('StaffAnalyticsPage — the Revolut home (staff-analytics-v3)', () => {
  it('draws the title, the period menu on this month, and the current page’s bento of five cards', async () => {
    const { host } = await render();
    expect(byTestId(host, 'analytics-title')?.textContent?.trim()).toBe(
      'Анализи',
    );
    expect(byTestId(host, 'analytics-period')?.textContent?.trim()).toBe(
      'Този месец',
    );
    // A barber has nothing to choose: no scope menu.
    expect(byTestId(host, 'analytics-scope-menu')).toBeNull();
    expect(byTestId(host, 'analytics-booking-links')).toBeNull();
    const current = host.querySelector(
      '.analytics-carousel__page[data-current]',
    );
    expect(current?.getAttribute('data-testid')).toBe(
      'analytics-page-MONTH-2026-09-01',
    );
    const cards = Array.from(
      current?.querySelectorAll<HTMLElement>(
        '[data-testid^="analytics-card-"]',
      ) ?? [],
    ).map((card) => card.getAttribute('data-testid'));
    expect(cards).toEqual([
      'analytics-card-takings',
      'analytics-card-time',
      'analytics-card-free',
      'analytics-card-tips',
      'analytics-card-clients',
    ]);
    const takings = byTestId(host, 'analytics-card-takings');
    expect(takings?.textContent).toContain('45,50');
    // The pace line and its legend: this month against last by the same day.
    expect(takings?.querySelector('ui-spark-line')).not.toBeNull();
    expect(takings?.textContent).toContain('Миналия месец');
    // Each card opens its own screen on this page's period.
    expect(takings?.getAttribute('href')).toBe(
      '/staff/analytics/takings?span=MONTH&from=2026-09-01',
    );
  });

  it('marks the takings’ change with `trend.up` in the success paint, the figure beside it in ink (R19)', async () => {
    const { host } = await render();
    const delta = byTestId(host, 'analytics-card-takings')?.querySelector(
      '.analytics-bento__delta',
    );
    expect(delta?.textContent).toContain('+30%');
    const glyph = delta?.querySelector('ui-icon');
    expect(glyph?.getAttribute('data-name')).toBe('trend.up');
    expect(glyph?.getAttribute('data-foreground-style')).toBe('success');
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');
    // The paint is the glyph's alone: the change's words keep the ink.
    expect(delta?.hasAttribute('data-foreground-style')).toBe(false);
  });

  it('the neighbour’s bones are its tiles’ frames with their graphs and no words, so a bone is its tile’s height (R22)', async () => {
    const { host } = await render();
    const neighbour = host.querySelectorAll('.analytics-carousel__page')[11];
    const bones = Array.from(
      neighbour?.querySelectorAll<HTMLElement>(
        '.analytics-bento__bone.analytics-bento__card',
      ) ?? [],
    );
    // The four tiles: the same frame, lines and graphs as the loaded
    // tiles, no words and never a test id.
    expect(bones.map((bone) => bone.tagName.toLowerCase())).toEqual([
      'ui-card',
      'ui-card',
      'ui-card',
      'ui-card',
    ]);
    for (const bone of bones) {
      expect(bone.getAttribute('aria-hidden')).toBe('true');
      expect(bone.hasAttribute('data-testid')).toBe(false);
      expect(bone.querySelector('ui-skeleton')).not.toBeNull();
      expect(bone.textContent?.trim()).toBe('');
      expect(bone.querySelector('.analytics-bento__value')).not.toBeNull();
    }
    expect(
      bones.map((bone) => [
        bone.querySelector('ui-gauge.analytics-bento__ring') !== null,
        bone.querySelector('ui-spark-bars.analytics-bento__spark') !== null,
        bone.querySelector('ui-gauge.analytics-bento__bar') !== null,
      ]),
    ).toEqual([
      [true, false, false],
      [false, true, false],
      [false, false, false],
      [false, false, true],
    ]);
  });

  it('holds a page per month of the reach, the current one last, and only its neighbours draw', async () => {
    const { host } = await render();
    const pages = host.querySelectorAll('.analytics-carousel__page');
    expect(pages).toHaveLength(13);
    expect(pages[12]?.hasAttribute('data-current')).toBe(true);
    expect(pages[12]?.hasAttribute('inert')).toBe(false);
    expect(pages[11]?.hasAttribute('inert')).toBe(true);
    // The neighbour has no cached report: its bones; a far page nothing.
    expect(pages[11]?.querySelector('lib-analytics-bento')).not.toBeNull();
    expect(pages[0]?.querySelector('lib-analytics-bento')).toBeNull();
  });

  it('a swipe that settles on the page before asks for that period, relabels the button and replaces the URL', async () => {
    const { fixture, host, sent, router } = await render();
    const carousel = fixture.debugElement.query(By.directive(AnalyticsCarousel))
      .componentInstance as AnalyticsCarousel;
    carousel.settled.emit(11);
    await settle(fixture);
    await settle(fixture);
    expect(sent.at(-1)?.fromLocalDate).toBe('2026-08-01');
    expect(byTestId(host, 'analytics-period')?.textContent?.trim()).toBe(
      'Миналия месец',
    );
    expect(router.url).toBe('/?span=MONTH&from=2026-08-01');
  });

  it('the period menu offers the grain and opens it on the current period', async () => {
    const { fixture, host, sent } = await render({
      query: { span: 'MONTH', from: '2026-08-01' },
    });
    byTestId(host, 'analytics-period-menu')?.click();
    await settle(fixture);
    const grains = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-testid^="analytics-grain-"]',
      ),
    );
    expect(grains.map((g) => g.textContent?.trim())).toEqual([
      'Дневно',
      'Седмично',
      'Месечно',
      'Годишно',
    ]);
    grains[1]?.click();
    await settle(fixture);
    await settle(fixture);
    expect(sent.at(-1)).toMatchObject({
      analyticsSpan: 'WEEK',
      fromLocalDate: '2026-09-28',
    });
    expect(byTestId(host, 'analytics-period')?.textContent?.trim()).toBe(
      'Тази седмица',
    );
  });

  it('the admin chooses whose figures in the scope menu, and the shop’s page carries the team', async () => {
    const { fixture, host, sent } = await render({
      admin: true,
      shop: true,
      barbers: [
        barberFixture({ id: BarberId.of('ivan') }),
        barberFixture({ id: BarberId.of('niko') }),
      ],
    });
    const trigger = byTestId(host, 'analytics-scope-menu');
    expect(trigger?.textContent).toContain('Салон');
    expect(
      byTestId(host, 'analytics-card-team')?.querySelectorAll(
        'ui-avatar[aria-hidden="true"]',
      ),
    ).toHaveLength(2);
    expect(byTestId(host, 'analytics-card-team')?.textContent).toContain(
      '28,00',
    );
    trigger?.click();
    await settle(fixture);
    // The team's row is a filter: it opens a box per barber under
    // «Целият екип», which alone is ticked while nobody is named.
    document
      .querySelector<HTMLElement>('[data-testid="analytics-scope-team"]')
      ?.click();
    await settle(fixture);
    const checked = () =>
      Array.from(
        document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]'),
      ).map((box) => [box.dataset['testid'], box.getAttribute('aria-checked')]);
    expect(checked()).toEqual([
      ['analytics-scope-team-all', 'true'],
      ['analytics-scope-ivan', 'false'],
      ['analytics-scope-niko', 'false'],
    ]);
    // Ticking Ivan names him alone — his own report; the menu stays up.
    document
      .querySelector<HTMLElement>('[data-testid="analytics-scope-ivan"]')
      ?.click();
    await settle(fixture);
    await settle(fixture);
    expect(checked()).toEqual([
      ['analytics-scope-team-all', 'false'],
      ['analytics-scope-ivan', 'true'],
      ['analytics-scope-niko', 'false'],
    ]);
    expect(sent.at(-1)?.scopeBarberIds).toEqual(['ivan']);
    expect(byTestId(host, 'analytics-card-team')).toBeNull();
    // «Целият екип» takes the whole team back.
    document
      .querySelector<HTMLElement>('[data-testid="analytics-scope-team-all"]')
      ?.click();
    await settle(fixture);
    await settle(fixture);
    expect(sent.at(-1)?.scopeBarberIds).toEqual([]);
  });

  it('with two locations the admin ticks shops in the submenu: the call, the URL and the pill follow (ADR 2026-11-09)', async () => {
    const { fixture, host, sent, router } = await render({
      admin: true,
      shop: true,
      locations: [
        locationFixture(),
        locationFixture({ id: LocationId.of('loc-mladost') }),
      ],
    });
    const trigger = byTestId(host, 'analytics-scope-menu');
    expect(trigger?.textContent).toContain('Всички салони');
    trigger?.click();
    await settle(fixture);
    document
      .querySelector<HTMLElement>('[data-testid="analytics-scope-shop"]')
      ?.click();
    await settle(fixture);
    // From «Всички салони», ticking Mladost names it alone.
    document
      .querySelector<HTMLElement>(
        '[data-testid="analytics-scope-location-loc-mladost"]',
      )
      ?.click();
    await settle(fixture);
    await settle(fixture);
    expect(sent.at(-1)?.scopeLocationIds).toEqual(['loc-mladost']);
    expect(byTestId(host, 'analytics-booking-links')).toBeNull();
    expect(sent.at(-1)?.scopeBarberIds).toEqual([]);
    expect(router.url).toContain('location=loc-mladost');
    // The menu stays up on the shops' boxes: the centre's off, Mladost's on.
    expect(
      document
        .querySelector(
          `[data-testid="analytics-scope-location-${locationFixture().id}"]`,
        )
        ?.getAttribute('aria-checked'),
    ).toBe('false');
    expect(
      document
        .querySelector('[data-testid="analytics-scope-location-loc-mladost"]')
        ?.getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('shows the scoped offer summary and exposes the outcome details on demand', async () => {
    const { host, fixture } = await render({
      timedOffers: true,
      admin: true,
      shop: true,
      waitlist: {
        ...WaitlistFigures.EMPTY,
        reportWaitlistFromLocalDate: FIXTURE_TODAY,
        reportWaitlistToLocalDate: FIXTURE_TODAY,
        reportWaitlistOffers: 5,
        reportWaitlistClaims: 2,
        reportWaitlistClaimSeconds: 35,
        reportWaitlistExpired: 3,
      },
    });
    expect(byTestId(host, 'analytics-booking-links')?.textContent).toContain(
      'Връзки за записване',
    );
    expect(byTestId(host, 'analytics-waitlist-summary')?.textContent).toContain(
      'Приети 2 от 5',
    );
    const details = byTestId(host, 'analytics-waitlist-details');
    expect(details?.getAttribute('aria-expanded')).toBe('false');
    details?.click();
    await settle(fixture);
    expect(details?.getAttribute('aria-expanded')).toBe('true');
    const panel = byTestId(host, 'analytics-waitlist-details-content');
    expect(panel?.textContent).toContain('Средно време до приемане');
    expect(panel?.textContent).toContain('35');
    expect(panel?.textContent).toContain('Неуспешни известия');
  });

  it('under the carousel: the days ahead open the schedule on the emptiest day, the tools set a goal and export', async () => {
    const { host } = await render();
    const ahead = byTestId(host, 'analytics-ahead');
    expect(ahead?.getAttribute('href')).toContain('/staff/schedule?');
    expect(ahead?.getAttribute('href')).toContain('free=1');
    expect(byTestId(host, 'analytics-tool-goal')?.textContent).toContain(
      'Задай цел',
    );
    expect(byTestId(host, 'analytics-tool-export')?.textContent).toContain(
      'Експорт',
    );
  });

  it('«Експорт» hands the figures on screen to the file hand-off as the CSV, from the tap', async () => {
    vi.mocked(shareOrDownloadFile).mockClear();
    const { fixture, host } = await render();
    byTestId(host, 'analytics-tool-export')?.click();
    await settle(fixture);
    const handed = vi.mocked(shareOrDownloadFile).mock.calls;
    expect(handed).toHaveLength(1);
    const [name, blob] = handed[0] as [string, Blob];
    expect(name).toBe('creativo-analytics-2026-09-01-2026-09-30.csv');
    const text = await blobText(blob);
    expect(text.split('\r\n')[0]).toBe(
      'вид;бръснар;дата;работено мин;неявяване мин;немаркирано мин;блокирано мин;почивка мин;непродадено мин;друго мин;оборот;бакшиш',
    );
  });

  it('«Задай цел» saves the sheet’s range, and the goal card draws its ring from the next report', async () => {
    const { fixture, host, goals } = await render({ playDeferred: true });
    byTestId(host, 'analytics-tool-goal')?.click();
    await settle(fixture);
    const type = (id: string, raw: string) => {
      const input = byTestId(host, id) as HTMLInputElement;
      input.value = raw;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('change'));
    };
    type('analytics-goal-low', '1800');
    type('analytics-goal-high', '2200');
    await settle(fixture);
    byTestId(host, 'analytics-goal-save')?.click();
    await settle(fixture);
    await settle(fixture);
    expect(goals).toEqual([
      {
        scopeBarberId: null,
        goalMonth: '2026-09',
        goalLowCents: 180_000,
        goalHighCents: 220_000,
      },
    ]);
    expect(byTestId(host, 'analytics-goal-pace')?.textContent?.trim()).toBe(
      '12 от 22 работни дни · на път',
    );
    expect(byTestId(host, 'analytics-tool-goal')?.textContent).toContain(
      'Промени целта',
    );
    // «Премахни целта» — offered once a goal is set — sends no range, and
    // the card goes back to offering one.
    byTestId(host, 'analytics-tool-goal')?.click();
    await settle(fixture);
    byTestId(host, 'analytics-goal-remove')?.click();
    await settle(fixture);
    await settle(fixture);
    expect(goals.at(-1)).toEqual({
      scopeBarberId: null,
      goalMonth: '2026-09',
      goalLowCents: null,
      goalHighCents: null,
    });
    expect(byTestId(host, 'analytics-goal-pace')).toBeNull();
    expect(byTestId(host, 'analytics-tool-goal')?.textContent).toContain(
      'Задай цел',
    );
  });

  it('opens with the decisions on top for whoever manages the team — a last day within the week, «Удължи» on it, above the menus (owner ruling 2026-11-25)', async () => {
    const leaving = barberFixture({
      id: BarberId.of('ivan'),
      barberStartsLocalDate: localDate('2026-01-01'),
      barberLastWorkingLocalDate: LocalDate.addDays(FIXTURE_TODAY, 3),
    });
    const admin = await render({
      admin: true,
      barbers: [leaving, barberFixture({ id: BarberId.of('niko') })],
    });
    const reminders = byTestId(admin.host, 'analytics-reminders');
    const notices = reminders?.querySelectorAll('ui-notice') ?? [];
    expect(notices).toHaveLength(1);
    expect(notices[0]?.getAttribute('data-testid')).toBe(
      'analytics-reminder-ivan',
    );
    expect(notices[0]?.textContent).toContain('Удължи');
    const menus = admin.host.querySelector('.staff-analytics__menus');
    expect(
      menus !== null &&
        reminders !== null &&
        (reminders.compareDocumentPosition(menus) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
          0,
    ).toBe(true);
    TestBed.resetTestingModule();

    // A barber reading their own figures decides nothing of the team's.
    const barber = await render({ barbers: [leaving] });
    expect(
      barber.host.querySelector('[data-testid^="analytics-reminder-"]'),
    ).toBeNull();
  });

  it('heads each module under the carousel with an increased section header (≙ `.headerProminence(.increased)`)', async () => {
    const { host } = await render();
    // Said once, on the modules' stack: the heads ask the environment.
    expect(
      host
        .querySelector('.staff-analytics__modules')
        ?.getAttribute('uiheaderprominence'),
    ).toBe('increased');
    const heads = Array.from(
      host.querySelectorAll<HTMLElement>(
        '.staff-analytics__module > ui-section-header',
      ),
    );
    expect(heads.length).toBeGreaterThan(0);
    for (const head of heads) {
      expect(head.getAttribute('data-header-prominence')).toBe('increased');
      expect(head.hasAttribute('uiheaderprominence')).toBe(false);
      const title = head.querySelector(':scope > h2[uititle]');
      expect(title?.id).toBe(
        head.closest('section')?.getAttribute('aria-labelledby'),
      );
    }
    expect(host.querySelector('.staff-analytics__module > h2')).toBeNull();
  });

  it('a refused account sees the refusal, no carousel and no tools', async () => {
    const { host } = await render({ refuse: true });
    expect(byTestId(host, 'analytics-refused')).not.toBeNull();
    expect(byTestId(host, 'analytics-carousel')).toBeNull();
    expect(byTestId(host, 'analytics-tools')).toBeNull();
  });
});

describe('StaffAnalyticsPage — the URL as inputs (route-inputs.ts)', () => {
  it('?span=WEEK&from=<day> binds: the week that holds the day, asked for once, written back as its first day', async () => {
    const { host, sent, router } = await render({
      query: { span: 'WEEK', from: '2026-09-30' },
    });
    expect(byTestId(host, 'analytics-period')?.textContent?.trim()).toBe(
      'Тази седмица',
    );
    expect(sent).toEqual([
      {
        scopeBarberIds: [],
        scopeLocationIds: [],
        fromLocalDate: '2026-09-28',
        analyticsSpan: 'WEEK',
        toLocalDate: null,
        analyticsComparison: 'PREVIOUS',
      },
    ]);
    expect(router.url).toBe('/?span=WEEK&from=2026-09-28');
  });

  it('a silent URL is this month, written back once the request stands', async () => {
    const { sent, router } = await render();
    expect(sent).toHaveLength(1);
    expect(router.url).toBe('/?span=MONTH&from=2026-09-01');
  });

  it('a barber’s ?barber= is ignored; an unknown span is a month', async () => {
    const { sent, router } = await render({
      query: { span: 'QUARTER', barber: 'niko', to: '2026-09-30' },
    });
    expect(sent).toEqual([
      {
        scopeBarberIds: [],
        scopeLocationIds: [],
        fromLocalDate: '2026-09-01',
        analyticsSpan: 'MONTH',
        toLocalDate: null,
        analyticsComparison: 'PREVIOUS',
      },
    ]);
    expect(router.url).toBe('/?span=MONTH&from=2026-09-01');
  });

  it('an admin’s ?barber= is the scope, and a swipe replaces the URL without a second request for the echo', async () => {
    const { fixture, sent, router } = await render({
      query: { span: 'WEEK', from: '2026-09-30', barber: 'ivan' },
      admin: true,
    });
    expect(sent).toEqual([
      {
        scopeBarberIds: ['ivan'],
        scopeLocationIds: [],
        fromLocalDate: '2026-09-28',
        analyticsSpan: 'WEEK',
        toLocalDate: null,
        analyticsComparison: 'PREVIOUS',
      },
    ]);
    expect(router.url).toBe('/?span=WEEK&from=2026-09-28&barber=ivan');
    const carousel = fixture.debugElement.query(By.directive(AnalyticsCarousel))
      .componentInstance as AnalyticsCarousel;
    const pages = fixture.nativeElement.querySelectorAll(
      '.analytics-carousel__page',
    ).length;
    carousel.settled.emit(pages - 2);
    await settle(fixture);
    await settle(fixture);
    expect(router.url).toBe('/?span=WEEK&from=2026-09-21&barber=ivan');
    expect(sent).toHaveLength(2);
    expect(sent[1]?.fromLocalDate).toBe('2026-09-21');
  });
});
