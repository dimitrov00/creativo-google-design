import { Location } from '@angular/common';
import { Component, type Type, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  BaseRouteReuseStrategy,
  type DetachedRouteHandle,
  RouteReuseStrategy,
  Router,
  RouterOutlet,
  provideRouter,
} from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { injectPageQueryWrite } from './page-query-write';

/** What the page stands on, and what a write waits for — the spec's to set. */
const reading = signal('');
let ready: Promise<void> | undefined;
/** Holds a write under way, as the app's view transition does for a frame or two. */
let underWay: Promise<void> | undefined;

@Component({ template: '' })
class PageStub {
  readonly write = injectPageQueryWrite({
    query: () => ({ reading: reading() }),
    ready: () => ready ?? Promise.resolve(),
  });
  /** A pick: the record moves and is written. */
  pick(next: string): void {
    reading.set(next);
    this.write.ask();
  }
}

@Component({ template: '' })
class OtherStub {}

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class AppStub {}

/** Parks `/page` on leaving it, as the app parks the schedule. */
class ParkingStub extends BaseRouteReuseStrategy {
  private handle: DetachedRouteHandle | null = null;
  override shouldDetach(route: ActivatedRouteSnapshot): boolean {
    return route.routeConfig?.path === 'page';
  }
  override store(
    route: ActivatedRouteSnapshot,
    handle: DetachedRouteHandle | null,
  ): void {
    if (this.shouldDetach(route)) this.handle = handle;
  }
  override shouldAttach(route: ActivatedRouteSnapshot): boolean {
    return this.shouldDetach(route) && this.handle !== null;
  }
  override retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    return this.shouldDetach(route) ? this.handle : null;
  }
}

/** A promise the spec settles by hand. */
function held<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** Lets a queued write (`setTimeout(0)`) and the router run to rest. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

/** The app: `/home` behind `/page?keep=1`, and `/slow`, whose chunk the spec holds. */
async function open(options: { readonly parks?: boolean } = {}) {
  const chunk = held<Type<unknown>>();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'home', loadComponent: async () => OtherStub },
        {
          path: 'page',
          component: PageStub,
          runGuardsAndResolvers: 'paramsOrQueryParamsChange',
          resolve: { underWay: async () => (await underWay) ?? null },
        },
        { path: 'slow', loadComponent: () => chunk.promise },
        {
          path: 'refused',
          component: OtherStub,
          canActivate: [
            async () => {
              await settle();
              return TestBed.inject(Router).parseUrl('/page?keep=1');
            },
          ],
        },
      ]),
      ...(options.parks
        ? [{ provide: RouteReuseStrategy, useClass: ParkingStub }]
        : []),
    ],
  });
  const router = TestBed.inject(Router);
  // The router listens for Back from its first navigation on, as in the app.
  router.initialNavigation();
  const app = TestBed.createComponent(AppStub);
  await router.navigateByUrl('/home');
  await router.navigateByUrl('/page?keep=1');
  await settle();
  const page = app.debugElement.query(
    (node) => node.componentInstance instanceof PageStub,
  ).componentInstance as PageStub;
  const tap = (url: string) => router.navigateByUrl(url).catch(() => false);
  return { router, chunk, tap, page };
}

afterEach(() => {
  TestBed.resetTestingModule();
  ready = undefined;
  underWay = undefined;
});

describe('injectPageQueryWrite', () => {
  it('states the last record of a tick in one navigation, on the next task, keeping the query it does not own', async () => {
    const { router, page } = await open();
    const navigate = vi.spyOn(router, 'navigate');
    page.pick('a');
    page.pick('b');
    expect(navigate).not.toHaveBeenCalled();
    expect(page.write.isOwed()).toBe(true);
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(router.url).toBe('/page?keep=1&reading=b');
    expect(page.write.isOwed()).toBe(false);
  });

  it('replaces the entry: Back leaves the page, not the last pick', async () => {
    const { router, page } = await open();
    page.pick('a');
    await settle();
    page.pick('b');
    await settle();
    TestBed.inject(Location).back();
    await settle();
    expect(router.url).toBe('/home');
  });

  it('waits for `ready`, and states the record as it is by then', async () => {
    const { router, page } = await open();
    const waiting = held<void>();
    ready = waiting.promise;
    page.pick('a');
    await settle();
    expect(router.url).toBe('/page?keep=1');
    reading.set('b');
    waiting.resolve();
    await settle();
    expect(router.url).toBe('/page?keep=1&reading=b');
  });

  it('a tap that comes while `ready` is waited for is reached', async () => {
    const { router, chunk, tap, page } = await open();
    const waiting = held<void>();
    ready = waiting.promise;
    page.pick('a');
    await settle();
    const tapped = tap('/slow');
    waiting.resolve();
    await settle();
    chunk.resolve(OtherStub);
    expect(await tapped).toBe(true);
    await settle();
    expect(router.url).toBe('/slow');
  });

  it('a write cancelled by a tap that came just after it is made again when the tap fails', async () => {
    const { router, chunk, tap, page } = await open();
    const navigate = vi.spyOn(router, 'navigate');
    underWay = new Promise(() => undefined);
    page.pick('a');
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    underWay = undefined;
    const tapped = tap('/slow');
    await settle();
    expect(router.url).toBe('/page?keep=1');
    chunk.reject(new Error('offline'));
    expect(await tapped).toBe(false);
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(router.url).toBe('/page?keep=1&reading=a');
  });

  it('a newer write takes an older one’s place and owes nothing for it', async () => {
    const { router, page } = await open();
    const navigate = vi.spyOn(router, 'navigate');
    underWay = new Promise(() => undefined);
    page.pick('a');
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    underWay = undefined;
    page.pick('b');
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(router.url).toBe('/page?keep=1&reading=b');
  });

  it('a held write is made when a guard sends the tap back to the page', async () => {
    const { router, tap, page } = await open();
    const tapped = tap('/refused');
    page.pick('a');
    await tapped;
    await settle();
    expect(router.url).toBe('/page?keep=1&reading=a');
  });

  it('a destroyed page writes nothing', async () => {
    const { router, tap, page } = await open();
    await tap('/home');
    page.pick('a');
    await settle();
    expect(router.url).toBe('/home');
  });

  it('a parked page writes nothing until it is back on screen', async () => {
    const { router, tap, page } = await open({ parks: true });
    await tap('/home');
    page.pick('a');
    await settle();
    expect(router.url).toBe('/home');
    await tap('/page');
    await settle();
    expect(router.url).toBe('/page?reading=a');
  });
});
