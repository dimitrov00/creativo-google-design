import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  inject,
  input,
  output,
} from '@angular/core';

/**
 * How big the day cells are.
 *
 * `regular` is the standing control size — a calendar embedded in a card
 * alongside other content. `large` is the Calendar-app treatment: the grid IS
 * the screen, cells are generous tap targets and the numbers carry the page.
 * Choosing a size is choosing which of those two a screen is; there is no
 * in-between worth a third token.
 */
export type UiCalendarGridSize = 'regular' | 'large';

/**
 * What a day cell holds. `square` is the date alone, in a square cell.
 * `tall` is a month whose days carry a mark under the date (a face, a dot),
 * as in iOS Calendar's month view: every cell is the same tall box, the
 * date at its top and room beneath it whether or not the day has a mark,
 * so the rows keep one rhythm. The date draws at the regular control size
 * there, leaving the room to the mark.
 */
export type UiCalendarDayLayout = 'square' | 'tall';

/**
 * A step the keyboard asked for that the days on screen cannot answer: an
 * arrow past the first or the last of them, or a page key. The grid knows
 * cells, not dates, so it does not guess what lies beyond — it says what was
 * asked and from where, and the owner (who knows the calendar) pages and
 * then hands the keyboard back with {@link UiCalendarGrid.focusDay}.
 */
export interface UiCalendarGridEdge {
  /**
   * The step, in the calendar's own units: Left/Right ask for a `day`,
   * Up/Down for a `week`, PageUp/PageDown for a `month`, and with Shift for
   * a `year` (the ARIA date-grid keys).
   */
  readonly move: 'day' | 'week' | 'month' | 'year';
  /**
   * `-1` toward earlier days, `1` toward later ones — reading order, so
   * Left and Right are already mirrored under `dir="rtl"`.
   */
  readonly direction: -1 | 1;
  /**
   * The focused day's own key — its `data-day-key`, exactly as the owner
   * wrote it — or `null` when the cell carries none. Opaque here: the grid
   * has no dates, so it hands the text back and the owner, who built the
   * days, knows which one it names.
   */
  readonly key: string | null;
  /**
   * Where the focused cell stands among the grid's cells in reading order:
   * fillers counted, weekday heads not. For an owner that keys nothing.
   */
  readonly index: number;
}

/** A week: the grid's seven columns, and the stride of an Up or a Down. */
const COLUMNS = 7;

/**
 * Headless 7-column month-grid layout — lays out whatever content is
 * projected (weekday header cells, then day cells) in reading order via
 * CSS grid auto-flow. Carries no date logic of its own; a feature lib
 * supplies the cells (e.g. via `UiDateBadge`) and the grid.
 *
 * Cell contract (attribute-marked slots like ui-list-row; both optional):
 * - `[uiWeekday]` — a weekday header cell; centered caption alignment.
 * - `button[uiDay]` — a day tap cell; UA button chrome stripped, content
 *   centered. Interaction feedback comes from the shared `uiInteractive`
 *   grammar (add the directive; never a bespoke hover), e.g.
 *   `<button uiDay uiInteractive uiRadius="capsule">`.
 * - `span[uiDay]` — a cell nobody presses: an empty filler either side of
 *   the month, or a day stated as a fact in a read-only month.
 *
 * ### One tab stop, and the arrows
 * A month is ONE stop in the tab order, not thirty: the grid keeps exactly
 * one enabled `button[uiDay]` tabbable (a roving `tabindex`) and moves the
 * keyboard between days itself — the ARIA date-grid keys. Left/Right step
 * one cell (mirrored under `dir="rtl"`), Up/Down seven, Home/End go to the
 * ends of the week row; disabled days and the cells nobody presses are
 * stepped over. Return and Space stay the button's own.
 *
 * The stop is the day the keyboard is on; failing that the chosen day
 * (`aria-pressed="true"`), then today (`aria-current="date"`), then the
 * first enabled day. The owner says which day is which with those two
 * attributes — the grid reads them, it never decides them — and the grid
 * follows whenever the days change (a month paged, a choice made).
 *
 * A step that would leave the days on screen is not guessed at: the grid
 * has no dates, so it emits `uiEdge` and the owner pages, then calls
 * `focusDay(key)` with the `data-day-key` of the day the keyboard goes to.
 * An owner that does not listen keeps every key that stays on screen and
 * loses nothing else.
 *
 * ### Sizing is set here, not on every badge
 * `uiSize` publishes `--ui-date-badge-size` and its matching type scale to
 * every descendant, so a consumer sizes a month once instead of threading an
 * input through forty-two badges. A `ui-date-badge` used outside a grid keeps
 * its own standing size, so nothing depends on being inside one.
 *
 * `uiDayLayout="tall"` is a month whose days carry a mark under the date
 * (≙ iOS Calendar's month view): every cell the same tall box, the date
 * at its top, room beneath it.
 *
 * The weekday header row is projected rather than generated because the
 * labels are localized and Monday-first is a product decision, not a layout
 * one — generating them would mean taking a locale, which is exactly the date
 * logic this grid exists without. A scrolling run of months wants that row
 * pinned once above all of them rather than repeated: see
 * `ui-calendar-scroller`.
 *
 * @uiPurpose Lays out projected weekday and day cells as a seven-column month,
 *   with no date logic of its own.
 * @uiSwiftUI `LazyVGrid` with seven columns
 * @uiAliases calendar, month grid, month view, day grid, date grid
 * @uiNotThis A finished month that knows its dates and picks a day is
 *   `ui-month-picker`.
 */
@Component({
  selector: 'ui-calendar-grid',
  template: `<ng-content />`,
  styleUrl: './calendar-grid.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-calendar-grid',
    '[attr.data-size]': 'uiSize()',
    '[attr.data-day-layout]': "uiDayLayout() === 'tall' ? 'tall' : null",
    '(keydown)': 'onKeydown($event)',
    '(focusin)': 'onFocusIn($event)',
  },
})
export class UiCalendarGrid {
  readonly uiSize = input<UiCalendarGridSize>('regular');
  /** `tall`: the days carry a mark under the date (a face, a dot). */
  readonly uiDayLayout = input<UiCalendarDayLayout>('square');

  /**
   * A key asked for a day that is not on screen — past either end of the
   * rendered days, or a page away. Page the calendar, then call
   * {@link focusDay}; left unheard, the keyboard simply stays where it is.
   */
  readonly uiEdge = output<UiCalendarGridEdge>();

  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private observer: MutationObserver | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.observer?.disconnect());

    // Browser-only, after the first days are drawn. The days are PROJECTED:
    // the grid does not render them and is told nothing when the owner
    // pages the month, moves the choice or disables a day, so it watches
    // its own children instead — the cells themselves and the four
    // attributes the tab stop is read from. `tabindex` is not among them,
    // so the grid never hears its own writes.
    afterNextRender(() => {
      this.syncTabStop();
      this.observer = new MutationObserver(() => this.syncTabStop());
      this.observer.observe(this.host, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'aria-pressed',
          'aria-current',
          'disabled',
          'data-day-key',
        ],
      });
    });
  }

  /**
   * Puts the keyboard on the day whose `data-day-key` is `key`, once the
   * next render has drawn it — what an owner calls after paging on
   * {@link uiEdge}. A key no enabled day carries moves nothing.
   */
  focusDay(key: string): void {
    afterNextRender(
      () => {
        const day = this.days().find(
          (candidate) =>
            !candidate.disabled &&
            candidate.getAttribute('data-day-key') === key,
        );
        if (day === undefined) return;
        day.focus();
        this.syncTabStop();
      },
      { injector: this.injector },
    );
  }

  /** The day the keyboard lands on becomes the month's one tab stop. */
  protected onFocusIn(event: FocusEvent): void {
    if (this.dayOf(event.target) !== null) this.syncTabStop();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const origin = this.dayOf(event.target);
    if (origin === null) return;
    const paging = event.key === 'PageUp' || event.key === 'PageDown';
    // Shift means something on the page keys only (a year for a month).
    if (event.shiftKey && !paging) return;

    const cells = this.cells();
    const at = { cells, index: cells.indexOf(origin), origin };
    switch (event.key) {
      case 'ArrowLeft':
        this.step(at, this.isRtl() ? 1 : -1, 1);
        break;
      case 'ArrowRight':
        this.step(at, this.isRtl() ? -1 : 1, 1);
        break;
      case 'ArrowUp':
        this.step(at, -1, COLUMNS);
        break;
      case 'ArrowDown':
        this.step(at, 1, COLUMNS);
        break;
      case 'Home':
        this.toRowEnd(at, -1);
        break;
      case 'End':
        this.toRowEnd(at, 1);
        break;
      case 'PageUp':
        this.leave(at, event.shiftKey ? 'year' : 'month', -1);
        break;
      case 'PageDown':
        this.leave(at, event.shiftKey ? 'year' : 'month', 1);
        break;
      default:
        return;
    }
    // The key is the grid's now: an arrow must not also scroll the page.
    event.preventDefault();
  }

  /**
   * One step along the row (`stride` 1) or the column (`stride` 7): the
   * next cell that way which is an enabled day, stepping over the ones
   * that are not. Running off the rendered days is the owner's to answer.
   */
  private step(from: Place, direction: -1 | 1, stride: number): void {
    const pace = direction * stride;
    for (
      let index = from.index + pace;
      index >= 0 && index < from.cells.length;
      index += pace
    ) {
      const cell = from.cells.at(index);
      if (isEnabledDay(cell)) {
        this.moveTo(cell);
        return;
      }
    }
    this.leave(from, stride === 1 ? 'day' : 'week', direction);
  }

  /**
   * Home and End: the first or the last enabled day of the focused cell's
   * own week row. It never leaves the row, so there is nothing to ask the
   * owner; a row with no other enabled day keeps the keyboard where it is.
   */
  private toRowEnd(from: Place, direction: -1 | 1): void {
    const rowStart = from.index - (from.index % COLUMNS);
    const rowEnd = Math.min(rowStart + COLUMNS, from.cells.length) - 1;
    // From the far end of the row inward, toward the focused cell.
    for (
      let index = direction < 0 ? rowStart : rowEnd;
      index !== from.index;
      index -= direction
    ) {
      const cell = from.cells.at(index);
      if (isEnabledDay(cell)) {
        this.moveTo(cell);
        return;
      }
    }
  }

  private moveTo(day: HTMLButtonElement): void {
    day.focus();
    // `focusin` says the same; said here too, so the stop never waits on it.
    this.syncTabStop();
  }

  private leave(
    from: Place,
    move: UiCalendarGridEdge['move'],
    direction: -1 | 1,
  ): void {
    this.uiEdge.emit({
      move,
      direction,
      key: from.origin.getAttribute('data-day-key'),
      index: from.index,
    });
  }

  /**
   * Exactly one enabled day is in the tab order. The one the keyboard is
   * on keeps it; otherwise the chosen day, then today, then the first
   * enabled day — read from what the owner stamped, never decided here.
   */
  private syncTabStop(): void {
    const days = this.days();
    const live = days.filter((day) => !day.disabled);
    const focused = this.host.ownerDocument.activeElement;
    const stop =
      live.find((day) => day === focused) ??
      live.find((day) => day.getAttribute('aria-pressed') === 'true') ??
      live.find((day) => day.getAttribute('aria-current') === 'date') ??
      live.at(0);
    for (const day of days) {
      const tabindex = day === stop ? '0' : '-1';
      if (day.getAttribute('tabindex') !== tabindex) {
        day.setAttribute('tabindex', tabindex);
      }
    }
  }

  /**
   * The grid's cells in reading order: every child but the weekday heads —
   * day buttons, stated days and empty fillers alike — so a cell's place
   * in the list is its column and its row.
   */
  private cells(): HTMLElement[] {
    return Array.from(this.host.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && !child.hasAttribute('uiweekday'),
    );
  }

  /** Every day somebody may press, enabled or not. */
  private days(): HTMLButtonElement[] {
    return this.cells().filter(isDay);
  }

  /** The day button an event came from, when it is one of this grid's. */
  private dayOf(target: EventTarget | null): HTMLButtonElement | null {
    if (!(target instanceof Element)) return null;
    const cell = target.closest('button[uiday]');
    return cell !== null && cell.parentElement === this.host && isDay(cell)
      ? cell
      : null;
  }

  /** Read where it is needed: a `dir` may change with the page's language. */
  private isRtl(): boolean {
    return getComputedStyle(this.host).direction === 'rtl';
  }
}

/** Where a key was pressed: the focused day and its place among the cells. */
interface Place {
  readonly cells: readonly HTMLElement[];
  readonly index: number;
  readonly origin: HTMLButtonElement;
}

/** A day somebody may press: a `button[uiDay]` (the DOM lowercases the slot). */
function isDay(cell: Element | undefined): cell is HTMLButtonElement {
  return cell instanceof HTMLButtonElement && cell.hasAttribute('uiday');
}

function isEnabledDay(cell: Element | undefined): cell is HTMLButtonElement {
  return isDay(cell) && !cell.disabled;
}
