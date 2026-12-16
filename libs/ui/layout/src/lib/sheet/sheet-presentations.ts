import { Injectable, computed, signal } from '@angular/core';

/**
 * The sheets up now at the bottom placement (the card a phone shows rising
 * from its bottom edge), for what floats over every presentation and must
 * know whether it stands over the page or over a sheet: the toast keeps
 * clear of the sheet's docked bar there instead of the page's (≙ an overlay
 * inside a sheet standing on the safe area the sheet's own
 * `.safeAreaInset(edge: .bottom)` bar adds, not on the presenting view's).
 * Each sheet says so for itself while it is presented, so nothing reads a
 * sheet's stamps from outside; the app holds one.
 */
@Injectable({ providedIn: 'root' })
export class UiSheetPresentations {
  private readonly up = signal<ReadonlySet<object>>(new Set());

  /** A sheet is up at the bottom placement. */
  readonly bottomSheetUp = computed(() => this.up().size > 0);

  /**
   * A sheet is up at the bottom placement (`true`) or no longer (`false`).
   * Each says so for itself, so one that says it twice still counts once,
   * and one that never rose takes nothing away.
   */
  mark(sheet: object, up: boolean): void {
    const now = this.up();
    if (now.has(sheet) === up) return;
    const next = new Set(now);
    if (up) next.add(sheet);
    else next.delete(sheet);
    this.up.set(next);
  }
}
