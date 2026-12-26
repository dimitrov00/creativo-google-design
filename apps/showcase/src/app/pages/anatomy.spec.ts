import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ScAnatomy } from '@creativo/showcase/shared/anatomy';
import { appRoutes } from '../app.routes';

/**
 * An anatomy diagram finds its pieces on the live element by CSS selector,
 * so a class renamed inside `libs/ui` would quietly drop a number from a
 * page. Every hand-written page that draws one is rendered here, and each
 * diagram must place every piece it names. A page written from a docs file
 * is held to the same in `examples/examples.spec.ts`.
 */
const PAGES = [
  'ambient-video',
  'amount-field',
  'avatar',
  'badge',
  'calendar-scroller',
  'camera-capture',
  'check-list',
  'chip',
  'choice-tiles',
  'code-field',
  'code-scanner',
  'count-stepper',
  'coupon-card',
  'date-field',
  'date-tile',
  'detent-sheet',
  'empty-state',
  'gauge',
  'list-row',
  'mark-scale',
  'medal',
  'media-card',
  'metric',
  'month-picker',
  'notice',
  'otp-field',
  'page-control',
  'pass-card',
  'person-tile',
  'phone-field',
  'progress-disc',
  'progress-ring',
  'progress-view',
  'quick-actions',
  'rating',
  'reward-moment',
  'search-field',
  'section-header',
  'segmented-control',
  'slider',
  'status-indicator',
  'stepper',
  'streak-track',
  'switch',
  'text-field',
  'time-field',
  'toolbar',
  'unit-field',
  'weekday-picker',
] as const;

async function pageOf(slug: string): Promise<Type<unknown>> {
  const route = appRoutes.find(
    (candidate) => candidate.path === `controls/${slug}`,
  );
  if (route?.loadComponent === undefined) {
    throw new Error(`no page at controls/${slug}`);
  }
  return (await route.loadComponent()) as Type<unknown>;
}

describe('anatomy diagrams', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    // A diagram's pins are what is checked here, never motion. With motion
    // on, `ui-confetti` fetches gsap and the test waits for it to settle
    // (PendingTasks), then runs 90 particles on jsdom's timers: on a busy
    // CI runner the reward-moment page held the event loop for ~10 s
    // against the 5 s limit (2026-12-02). Reduced motion spawns none.
    const matchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
      query.includes('prefers-reduced-motion')
        ? ({ ...matchMedia(query), matches: true } as MediaQueryList)
        : matchMedia(query),
    );
  });

  afterEach(() => vi.restoreAllMocks());

  it.each(PAGES)('places every piece it names on %s', async (slug) => {
    const fixture = TestBed.createComponent(await pageOf(slug));
    fixture.detectChanges();
    await fixture.whenStable();

    const diagrams = fixture.debugElement.queryAll(By.directive(ScAnatomy));
    expect(diagrams.length).toBeGreaterThan(0);
    for (const diagram of diagrams) {
      const anatomy = diagram.componentInstance as ScAnatomy;
      const host = diagram.nativeElement as HTMLElement;
      expect(anatomy.missing()).toEqual([]);
      expect(host.querySelectorAll('.sc-anatomy__pin').length).toBe(
        anatomy.scParts().length,
      );
    }
  });
});
