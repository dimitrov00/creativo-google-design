/*
 * THE CHROME PINNED OVER THE AGENDA'S RUN — what the now-anchor parks under
 * (moved out of staff-dashboard.ts, 2026-12-16, to keep the component under
 * its line budget). The run scrolls beneath the top bar AND, on a day
 * someone is off, beneath the all-day band, which sticks straight under the
 * bar (`.staff-allday` at `--staff-toolbar-real`). Parked under the bar
 * alone, the next visit's name and phone sat behind the band.
 */

/**
 * The bar, then the agenda's sticky band (the grid's band is a static line
 * of the column, and the grid has no now-anchor). The band's own box is the
 * extra clearance: its negative bottom margin does not change it.
 */
const PINNED = ['.staff-toolbar', '.staff-lanes > .staff-allday'] as const;

/** How far down the viewport the pinned chrome reaches, in px: the sum of its boxes. */
export function pinnedChromeHeight(host: HTMLElement): number {
  let height = 0;
  for (const selector of PINNED) {
    height +=
      host.querySelector<HTMLElement>(selector)?.getBoundingClientRect()
        .height ?? 0;
  }
  return height;
}
