/*
 * THE TOP BAR'S SIZE CLASS — how wide the day's toolbar is, read the way its
 * container query reads it (moved out of staff-dashboard.ts, 2026-12-16, to
 * keep the component under its line budget). From 37.5rem the bar is
 * regular: the chart button shows its title beside its glyph
 * (≙ `.labelStyle(.titleAndIcon)` under `horizontalSizeClass == .regular`).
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
