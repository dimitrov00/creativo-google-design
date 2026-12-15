import { Location, ViewportScroller } from '@angular/common';
import { provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { landingScroll, providePageScroll } from './page-scroll';

// `test` rather than `it`: apps/web lints with eslint-plugin-playwright (see
// view-transition-skip.spec.ts).
describe('landingScroll — where a page opens (2026-12-15)', () => {
  const move = (fromUrl: string, toUrl: string) => ({
    fromUrl,
    toUrl,
    back: false,
    saved: undefined,
  });

  test('opens a new page at its top', () => {
    expect(landingScroll(move('/account/profile', '/account'))).toEqual([0, 0]);
    expect(landingScroll(move('/visit/1', '/visit/2'))).toEqual([0, 0]);
  });

  test('leaves a change that keeps the path to the page', () => {
    expect(
      landingScroll(move('/staff/schedule?day=2026-12-14', '/staff/schedule')),
    ).toBeNull();
    expect(landingScroll(move('/book?step=services', '/book?step=time'))).toBe(
      null,
    );
  });

  test('leaves an anchor to the browser', () => {
    expect(landingScroll(move('/account/profile', '/#team'))).toBeNull();
  });

  test('returns to where the person was on back, or the top if unknown', () => {
    expect(
      landingScroll({
        fromUrl: '/account',
        toUrl: '/account/profile',
        back: true,
        saved: [0, 640],
      }),
    ).toEqual([0, 640]);
    expect(
      landingScroll({
        fromUrl: '/account',
        toUrl: '/account/profile',
        back: true,
        saved: undefined,
      }),
    ).toEqual([0, 0]);
  });
});

@Component({ template: '' })
class Blank {}

describe('providePageScroll', () => {
  let position: [number, number];
  let scrolls: [number, number][];

  function boot(): { router: Router; location: Location } {
    position = [0, 0];
    scrolls = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'a', component: Blank },
          { path: 'b', component: Blank },
        ]),
        provideLocationMocks(),
        providePageScroll(),
        {
          provide: ViewportScroller,
          useValue: {
            setHistoryScrollRestoration: () => undefined,
            getScrollPosition: () => position,
            scrollToPosition: (to: [number, number]) => {
              scrolls.push(to);
              position = to;
            },
          },
        },
      ],
    });
    const router = TestBed.inject(Router);
    // As the app's bootstrap does: back and forward reach the router.
    router.setUpLocationChangeListener();
    return { router, location: TestBed.inject(Location) };
  }

  /** After the page renders: the rule scrolls on the next task. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  test('leaves the first page to the browser, lifts the next, and keeps the page on its own change', async () => {
    const { router } = boot();

    await router.navigateByUrl('/a');
    await settle();
    expect(scrolls).toEqual([]);

    position = [0, 900];
    await router.navigateByUrl('/b');
    await settle();
    expect(scrolls).toEqual([[0, 0]]);

    position = [0, 300];
    await router.navigateByUrl('/b?day=2026-12-15');
    await settle();
    expect(scrolls).toEqual([[0, 0]]);
  });

  test('back returns to where the page was left', async () => {
    const { router, location } = boot();
    await router.navigateByUrl('/a');
    await settle();

    position = [0, 640];
    await router.navigateByUrl('/b');
    await settle();
    expect(position).toEqual([0, 0]);

    location.back();
    await settle();
    expect(location.path()).toBe('/a');
    expect(position).toEqual([0, 640]);
  });
});
