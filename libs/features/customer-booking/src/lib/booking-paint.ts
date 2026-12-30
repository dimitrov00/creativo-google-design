import {
  PendingTasks,
  afterRenderEffect,
  effect,
  inject,
  signal,
  type Signal,
} from '@angular/core';

/** Give the title and navigation the first paint. A step owns its controls
 * until destroyed. A dialog can close or reopen within the same step. */
export function bookingControlsReady(open?: Signal<boolean>): Signal<boolean> {
  const pending = inject(PendingTasks);
  const ready = signal(false);
  effect((cleanup) => {
    const active = open?.() ?? true;
    if (!active || typeof requestAnimationFrame === 'undefined') {
      ready.set(active);
      return;
    }
    const done = pending.add();
    let frame: number | null = requestAnimationFrame(() => {
      frame = null;
      ready.set(true);
      done();
    });
    cleanup(() => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        done();
      }
    });
  });
  return ready.asReadonly();
}

/** Append one row per paint, including when a catalogue arrives after the
 * first render. A covering dialog owns its frames. Keep the mounted prefix
 * (including its focus target), then resume when the list is visible. */
export function bookingVisibleCount(
  total: Signal<number>,
  batch: number,
  deferFirst = false,
  covered?: Signal<boolean>,
): Signal<number> {
  const pending = inject(PendingTasks);
  const limit = signal(deferFirst ? 0 : batch);
  afterRenderEffect((cleanup) => {
    if (covered?.()) return;
    const count = limit();
    if (total() <= count) return;
    if (typeof requestAnimationFrame === 'undefined') {
      limit.set(Infinity);
      return;
    }
    const done = count === 0 ? pending.add() : undefined;
    let frame: number | null = requestAnimationFrame(() => {
      frame = null;
      if (!covered?.()) limit.set(count + batch);
      done?.();
    });
    cleanup(() => {
      if (frame !== null) {
        cancelAnimationFrame(frame);
        done?.();
      }
    });
  });
  return limit.asReadonly();
}
