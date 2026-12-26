import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { SwUpdate, type VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import type { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { CLOCK_PORTS } from '@creativo/infrastructure/port-tokens';
import { AppUpdateService, isQuietMoment } from './app-update.service';

@Component({ template: '' })
class Blank {}

const MINUTE = 60_000;
const START = 1_800_000_000_000;

/** The app with a service worker that answers as the spec scripts it. */
function boot(options: { readonly enabled?: boolean } = {}) {
  vi.useFakeTimers({ now: START });
  const versionUpdates = new Subject<VersionEvent>();
  const unrecoverable = new Subject<{ type: 'UNRECOVERABLE_STATE' }>();
  const checkForUpdate = vi.fn(async () => false);
  const reload = vi.fn();
  const assign = vi.fn();
  // The real document, with a location the spec can watch (jsdom's own
  // cannot be spied on) — every other member is the document's.
  const page = new Proxy(document, {
    get(target, key) {
      if (key === 'location') return { reload, assign };
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'a', component: Blank },
        { path: 'b', component: Blank },
      ]),
      { provide: DOCUMENT, useValue: page },
      {
        provide: CLOCK_PORTS,
        useValue: { nowUtcMs: () => Date.now() as UtcEpochMs },
      },
      {
        provide: SwUpdate,
        useValue: {
          isEnabled: options.enabled ?? true,
          versionUpdates,
          unrecoverable,
          checkForUpdate,
        },
      },
    ],
  });
  TestBed.inject(AppUpdateService);
  const ready = () =>
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
  /** The tab is looked at again, or put away. */
  const show = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => state,
    });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  return {
    router: TestBed.inject(Router),
    versionUpdates,
    unrecoverable,
    checkForUpdate,
    reload,
    assign,
    ready,
    show,
  };
}

describe('AppUpdateService', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
  });

  it('asks every half hour while the app stays open', () => {
    const { checkForUpdate } = boot();
    expect(checkForUpdate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30 * MINUTE);
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60 * MINUTE);
    expect(checkForUpdate).toHaveBeenCalledTimes(3);
  });

  it('asks when the tab is looked at again — but not twice within five minutes', () => {
    const { checkForUpdate, show } = boot();
    vi.advanceTimersByTime(2 * MINUTE);
    show('visible');
    expect(checkForUpdate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(4 * MINUTE);
    show('hidden');
    expect(checkForUpdate).not.toHaveBeenCalled();
    show('visible');
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    show('visible');
    expect(checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it('swallows an ask that failed: the next one repeats it', async () => {
    const { checkForUpdate } = boot();
    checkForUpdate.mockRejectedValueOnce(new Error('offline'));
    vi.advanceTimersByTime(30 * MINUTE);
    await Promise.resolve();
    vi.advanceTimersByTime(30 * MINUTE);
    expect(checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it('loads the next page whole when the person moves to another page', async () => {
    const { router, ready, assign, reload } = boot();
    await router.navigateByUrl('/a');
    expect(assign).not.toHaveBeenCalled();

    ready();
    void router.navigateByUrl('/b?x=1');
    expect(assign).toHaveBeenCalledExactlyOnceWith('/b?x=1');
    expect(reload).not.toHaveBeenCalled();
  });

  it('leaves a change of the query alone — the same page, a different day', async () => {
    const { router, ready, assign, reload } = boot();
    await router.navigateByUrl('/a?day=1');
    ready();
    await router.navigateByUrl('/a?day=2');
    expect(assign).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('does nothing on a move while no release is ready, or after one failed to download', async () => {
    const { router, versionUpdates, assign } = boot();
    versionUpdates.next({
      type: 'VERSION_INSTALLATION_FAILED',
      version: { hash: 'new' },
      error: 'network',
    });
    await router.navigateByUrl('/a');
    await router.navigateByUrl('/b');
    expect(assign).not.toHaveBeenCalled();
  });

  it('reloads a page nobody has touched for half an hour, at the next minute', () => {
    const { ready, reload } = boot();
    ready();
    vi.advanceTimersByTime(29 * MINUTE);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(MINUTE);
    expect(reload).toHaveBeenCalledTimes(1);
    // Once: a load is on its way.
    vi.advanceTimersByTime(90 * MINUTE);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits while the person is pressing and typing', () => {
    const { ready, reload } = boot();
    ready();
    for (let step = 0; step < 12; step++) {
      vi.advanceTimersByTime(10 * MINUTE);
      document.dispatchEvent(
        new Event(step % 2 === 0 ? 'pointerdown' : 'keydown'),
      );
    }
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30 * MINUTE);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('leaves alone a person who went to their mail for a sign-in code and came back', () => {
    const { ready, reload, show } = boot();
    ready();
    show('hidden');
    vi.advanceTimersByTime(8 * MINUTE);
    show('visible');
    vi.advanceTimersByTime(MINUTE);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never reloads under an open sheet or alert, nor under a field that holds the caret', () => {
    const { ready, reload } = boot();
    const sheet = document.createElement('ui-modal-sheet');
    sheet.setAttribute('data-open', '');
    document.body.append(sheet);
    ready();
    vi.advanceTimersByTime(60 * MINUTE);
    expect(reload).not.toHaveBeenCalled();

    sheet.remove();
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    vi.advanceTimersByTime(60 * MINUTE);
    expect(reload).not.toHaveBeenCalled();

    field.blur();
    vi.advanceTimersByTime(MINUTE);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads a tab left alone for half an hour the moment it is looked at again, should its timers have slept', () => {
    const { ready, reload, show } = boot();
    show('hidden');
    ready();
    // A frozen tab: the clock moves, its timers do not.
    vi.setSystemTime(START + 45 * MINUTE);
    expect(reload).not.toHaveBeenCalled();
    show('visible');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads at once when the worker cannot serve the build it promised', () => {
    const { unrecoverable, reload } = boot();
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('does nothing at all where there is no service worker', async () => {
    const { router, ready, checkForUpdate, reload, assign, show } = boot({
      enabled: false,
    });
    ready();
    show('visible');
    vi.advanceTimersByTime(120 * MINUTE);
    await router.navigateByUrl('/a');
    expect(checkForUpdate).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  const quiet = { idleMs: 30 * MINUTE, surfaceOpen: false, editing: false };

  it('isQuietMoment: is quiet after half an hour untouched, with nothing open and no caret', () => {
    expect(isQuietMoment(quiet)).toBe(true);
    expect(isQuietMoment({ ...quiet, idleMs: 30 * MINUTE - 1 })).toBe(false);
    expect(isQuietMoment({ ...quiet, surfaceOpen: true })).toBe(false);
    expect(isQuietMoment({ ...quiet, editing: true })).toBe(false);
  });
});
