import {
  type DestroyRef,
  type ElementRef,
  type Injector,
  type Signal,
  afterNextRender,
  effect,
  signal,
  untracked,
} from '@angular/core';
import type { LocalDate } from '@creativo/domains/foundation/primitives';
import { pinnedChromeHeight } from './pinned-chrome';

/** A beat of air between the pinned chrome (bar, band) and the marker. */
const CLEARANCE = 12;
/** How many frames the anchor may spend chasing a still-settling layout. */
const ANCHOR_FRAMES = 24;
/** Close enough, in px — sub-pixel layout must not keep the loop alive. */
const ANCHOR_TOLERANCE = 2;

export interface AgendaAnchorDeps {
  readonly host: ElementRef<HTMLElement>;
  readonly injector: Injector;
  readonly destroyRef: DestroyRef;
  readonly day: Signal<LocalDate | null>;
  /** Where the present falls among the agenda's groups; `null` off today. */
  readonly nowIndex: Signal<number | null>;
  /** A spotlight stands: the run waits on its visit, not on now. */
  readonly standsDown: Signal<boolean>;
}

export interface AgendaAnchor {
  /** Parks the run on now again after the next render — a pick of today. */
  readonly again: () => void;
  /** Something else parked the run on this day (the spotlight): now leaves it be. */
  readonly hold: (day: LocalDate | null) => void;
  /**
   * Parks what `find` answers `fraction` of the way down the room under the
   * pinned chrome, chasing a settling layout over frames; `done` hears the
   * element once it rests, or once the frames run out.
   */
  readonly park: (
    find: () => HTMLElement | null,
    fraction: number,
    done?: (element: HTMLElement) => void,
  ) => void;
}

/**
 * THE AGENDA'S ANCHOR (moved out of `staff-dashboard.ts`, 2026-12-17, with
 * the spotlight that shares it). Each day the run opens on, it parks the
 * now-marker under the bar and the all-day band (`pinned-chrome.ts`); a
 * standing spotlight parks its own visit instead. The window is the
 * scroller: the agenda is the page. Called from the page's field
 * initialisers (an injection context).
 */
export function bindAgendaAnchor(deps: AgendaAnchorDeps): AgendaAnchor {
  const anchoredDay = signal<LocalDate | null>(null);

  const settle = (
    find: () => HTMLElement | null,
    offsetOf: (chrome: number) => number,
    framesLeft: number,
    done?: (element: HTMLElement) => void,
  ): void => {
    if (framesLeft <= 0 || deps.destroyRef.destroyed) return;
    const element = find();
    if (!element) {
      requestAnimationFrame(() => settle(find, offsetOf, framesLeft - 1, done));
      return;
    }
    const offset = offsetOf(pinnedChromeHeight(deps.host.nativeElement));
    const current = element.getBoundingClientRect().top;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const settled =
      Math.abs(current - offset) < ANCHOR_TOLERANCE ||
      (current < offset && window.scrollY <= 0) ||
      (max > 0 && window.scrollY >= max - 1 && current < window.innerHeight);
    if (settled || framesLeft === 1) {
      done?.(element);
      if (settled) return;
    }
    window.scrollTo({
      top: Math.max(0, current + window.scrollY - offset),
      behavior: 'instant',
    });
    requestAnimationFrame(() => settle(find, offsetOf, framesLeft - 1, done));
  };

  const settleOnNow = (): void =>
    settle(
      () =>
        deps.host.nativeElement.querySelector<HTMLElement>('[data-now-anchor]'),
      (chrome) => chrome + CLEARANCE,
      ANCHOR_FRAMES,
    );

  effect(() => {
    const day = deps.day();
    if (deps.nowIndex() === null || deps.standsDown()) return;
    if (untracked(anchoredDay) === day) return;
    anchoredDay.set(day);
    afterNextRender(settleOnNow, { injector: deps.injector });
  });

  return {
    again: () => {
      anchoredDay.set(null);
      afterNextRender(settleOnNow, { injector: deps.injector });
    },
    hold: (day) => anchoredDay.set(day),
    park: (find, fraction, done) =>
      settle(
        find,
        (chrome) => chrome + (window.innerHeight - chrome) * fraction,
        ANCHOR_FRAMES,
        done,
      ),
  };
}
