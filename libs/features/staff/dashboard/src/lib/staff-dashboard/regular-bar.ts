import type { DestroyRef } from '@angular/core';

/*
 * THE TOP BAR'S SIZE CLASS — how wide the day's toolbar is, read the way its
 * container query reads it, and the watch that keeps reading it (moved out
 * of staff-dashboard.ts, 2026-12-16 and 2026-12-17, to keep the component
 * under its line budget). From 37.5rem the bar is regular: the view
 * segments carry the view, so the view menu leaves the toolbar's item group
 * (an `@if`, not a hidden item: the group rounds the ends it finds) and the
 * view-options button takes its place; the chart button shows its title
 * beside its glyph (≙ `.labelStyle(.titleAndIcon)` under
 * `horizontalSizeClass == .regular`); and the search joins the bar (that
 * one by the container query alone).
 */

/**
 * A regular-width top bar, in rem: the `staff-toolbar` container queries'
 * 37.5rem in `staff-dashboard.chrome.css` (the view segments, the search).
 * Change them together.
 */
const REGULAR_BAR_REM = 37.5;
/** The root font size when the document reports none (jsdom): the UA's 16px. */
const FALLBACK_REM_PX = 16;

/** Is a bar whose content box is `contentWidth` px wide a regular one? */
export function isRegularBar(bar: HTMLElement, contentWidth: number): boolean {
  const rem =
    parseFloat(getComputedStyle(bar.ownerDocument.documentElement).fontSize) ||
    FALLBACK_REM_PX;
  return contentWidth >= REGULAR_BAR_REM * rem;
}

/** The bar's content box width now — its client width less its padding. */
export function contentWidthOf(bar: HTMLElement): number {
  const box = getComputedStyle(bar);
  return (
    bar.clientWidth -
    (parseFloat(box.paddingInlineStart) || 0) -
    (parseFloat(box.paddingInlineEnd) || 0)
  );
}

/**
 * Reads the day's top bar under `host` and watches it from then on: its
 * height into the page's `--staff-toolbar-real`, its size class into
 * `regular`. `false` while the bar is not drawn yet. The first answer is
 * given NOW, in the caller's render hook, so a regular bar's first paint
 * already has its own items; the observer answers every resize after it.
 */
export function watchTopBar(
  host: HTMLElement,
  destroyRef: DestroyRef,
  regular: (isRegular: boolean) => void,
): boolean {
  if (destroyRef.destroyed) return true;
  const bar = host.querySelector<HTMLElement>('.staff-toolbar');
  const page = host.querySelector<HTMLElement>('.staff-day');
  if (bar === null || page === null) return false;
  const publish = () =>
    page.style.setProperty(
      '--staff-toolbar-real',
      `${Math.round(bar.getBoundingClientRect().height)}px`,
    );
  publish();
  regular(isRegularBar(bar, contentWidthOf(bar)));
  if (typeof ResizeObserver !== 'function') return true;
  const observer = new ResizeObserver((entries) => {
    publish();
    regular(isRegularBar(bar, entries.at(-1)?.contentRect.width ?? 0));
  });
  observer.observe(bar);
  destroyRef.onDestroy(() => observer.disconnect());
  return true;
}
