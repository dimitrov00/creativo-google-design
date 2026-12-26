import {
  DestroyRef,
  afterNextRender,
  inject,
  signal,
  type Signal,
} from '@angular/core';

/** Mount the first rows with the step and append the rest on later frames.
 * Keep earlier DOM nodes (including any focused day) and cancel on Back. */
export function bookingVisibleCount(
  total: Signal<number>,
  batch: number,
): Signal<number> {
  const destroy = inject(DestroyRef);
  const limit = signal(batch);
  afterNextRender(() => {
    if (typeof requestAnimationFrame === 'undefined' || total() <= batch) {
      limit.set(Infinity);
      return;
    }
    const showMore = () => {
      const next = limit() + batch;
      if (next >= total()) {
        limit.set(Infinity);
        return;
      }
      limit.set(next);
      frame = requestAnimationFrame(showMore);
    };
    let frame = requestAnimationFrame(showMore);
    destroy.onDestroy(() => cancelAnimationFrame(frame));
  });
  return limit.asReadonly();
}
