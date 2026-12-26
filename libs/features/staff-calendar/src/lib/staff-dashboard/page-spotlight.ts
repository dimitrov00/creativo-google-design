import {
  type ElementRef,
  type Injector,
  type Signal,
  afterNextRender,
  computed,
  effect,
  untracked,
} from '@angular/core';
import type { AppointmentId } from '@creativo/domains/foundation/primitives';
import type { StaffDayCell, StaffDayStore } from '../staff-day.store';
import type { AgendaAnchor } from './agenda-anchor';
import { rowKey } from './staff-day.presenter';

/** The spotlit card rests a third of the way down the room under the chrome (§6). */
const SPOTLIGHT_FRACTION = 1 / 3;

export interface PageSpotlightDeps {
  readonly host: ElementRef<HTMLElement>;
  readonly injector: Injector;
  readonly store: StaffDayStore;
  readonly isGrid: Signal<boolean>;
  readonly anchor: AgendaAnchor;
}

export interface PageSpotlight {
  /**
   * The rows the spotlight lights, by row key — one per chair the visit
   * sits in. `null` while nothing is spotlit; empty while its day has not
   * drawn it yet.
   */
  readonly rowKeys: Signal<readonly string[] | null>;
}

/** The rows of the day's cells that draw `visit`, in cell and lane order. */
export function litRowKeys(
  visit: AppointmentId,
  cells: readonly StaffDayCell[],
): readonly string[] {
  const keys: string[] = [];
  for (const cell of cells) {
    for (const lane of cell.lanes) {
      for (const appointment of lane.appointments) {
        if (appointment.id === visit) keys.push(rowKey(visit, lane.barberId));
      }
    }
  }
  return keys;
}

/**
 * THE SPOTLIGHT, DRAWN (`docs/designs/notifications.md` §6). The store holds
 * which visit (`store/schedule-spotlight.ts`); the page lights its rows —
 * the grid lands its own block (`uiSpotlit`), the agenda's card is parked
 * here — dims the rest from its host (`data-spotlight`), and dismisses on
 * the next tap anywhere or Escape. The tap is never swallowed: tapping
 * another visit ends the spotlight and opens that visit. A scroll is not a
 * tap. Called from the page's field initialisers (an injection context).
 */
export function bindPageSpotlight(deps: PageSpotlightDeps): PageSpotlight {
  const { store } = deps;
  const rowKeys = computed<readonly string[] | null>(() => {
    const visit = store.spotlight.visit();
    return visit === null ? null : litRowKeys(visit, store.dayCells());
  });

  // A visit the day does not hold — another day's, a hand-edited id: once
  // the day has answered there is nothing to light, and the page reads as
  // any other visit of the schedule.
  effect(() => {
    const ids = rowKeys();
    if (ids === null || ids.length > 0) return;
    if (store.settled() && store.shopNow() !== null) {
      untracked(() => store.spotlight.end());
    }
  });

  // The agenda parks the card itself (the window is its scroller) and
  // hands it keyboard focus, so Enter opens it and a screen reader reads
  // it; the now-anchor stands down for the day.
  let landed: string | null = null;
  effect(() => {
    const ids = rowKeys();
    if (ids === null) {
      landed = null;
      return;
    }
    if (deps.isGrid() || ids.length === 0) return;
    const key = ids.join(' ');
    if (landed === key) return;
    landed = key;
    const day = untracked(store.dayKey);
    const find = () => firstRow(deps.host.nativeElement, ids);
    afterNextRender(
      () =>
        deps.anchor.park(find, SPOTLIGHT_FRACTION, (row) => {
          deps.anchor.hold(day);
          row.focus({ preventScroll: true });
        }),
      { injector: deps.injector },
    );
  });

  effect((onCleanup) => {
    if (store.spotlight.visit() === null) return;
    const doc = deps.host.nativeElement.ownerDocument;
    const end = (): void => store.spotlight.end();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') end();
    };
    doc.addEventListener('click', end, true);
    doc.addEventListener('keydown', onKey, true);
    onCleanup(() => {
      doc.removeEventListener('click', end, true);
      doc.removeEventListener('keydown', onKey, true);
    });
  });

  return { rowKeys };
}

function firstRow(
  host: HTMLElement,
  ids: readonly string[],
): HTMLElement | null {
  for (const id of ids) {
    const row = host.querySelector<HTMLElement>(
      `.agenda-card[data-row-id="${CSS.escape(id)}"]`,
    );
    if (row) return row;
  }
  return null;
}
