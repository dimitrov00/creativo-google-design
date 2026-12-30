import type { UiIconName } from '@creativo/ui/foundations';
import { ClockClosing, formatClock } from '@creativo/ui/foundations/formatting';
import { type DragGesture } from './grid-gesture';
import {
  toMinuteRun,
  trackEnd,
  trackStart,
  closedMinuteRuns,
} from './minute-run';
import { EditCommand } from '@creativo/domains/booking/components';
import { GridEvent as GridEventTag } from '@creativo/domains/scheduling/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  MinuteCount,
  type Tag,
  TrackMinute,
} from '@creativo/domains/foundation/primitives';
import { bookingStatusWords } from '@creativo/features/wording';
import {
  type EventRuns,
  GridLayoutSystem,
  type LaneSlot,
  type MinuteRun,
  type RunEvent,
} from '@creativo/domains/scheduling/systems';

/** One block drawn in a column — a visit, an absence, or a sellable hole. */
export interface GridEvent {
  readonly id: string;
  /**
   * `VISIT` — a booking. `GAP` — a sellable hole. `BLOCK` — time carved OUT
   * of the worked day (a break, an admin hour). Printed as `data-kind`
   * through `gridEventWords` (`visit`/`gap`/`block`, what the CSS selects).
   */
  readonly gridEvent: GridEventTag;
  /**
   * WHOSE CHAIR, as one of the five identity tones.
   */
  readonly barberTone: number | null;
  /**
   * MINUTES FROM MIDNIGHT of the day this block belongs to — not an epoch.
   */
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
  /** The line the eye lands on — a client's name, or "40 min free". */
  readonly title: string;
  /** Secondary line, dropped as the block shrinks. */
  readonly detail: string | null;
  /**
   * A short note pinned to the block's corner — «−10 мин» when the drafted
   * length departs from the catalogue's (owner, 2026-09-09). Optional; the
   * page's own blocks carry none.
   */
  readonly tag?: string | null;
  /**
   * The minutes at the END of the block beyond what its services need —
   * drawn as a stretch of their own, under a dashed seam (owner, 2026-09-09:
   * "when the event has surplus time, some indication"). Optional; the
   * page's own blocks carry none.
   */
  readonly surplusMinutes?: MinuteCount | null;
  /**
   * Whose chair, when the column is a DAY rather than a chair. Absent in the
   * day view, where the column header already says it.
   */
  readonly attribution: string | null;
  readonly attributionSrc?: string | null;
  readonly clientSrc?: string | null;
  /**
   * The booking's stored tag — `null` on a gap, a carve-out, and a visit not
   * booked yet. Printed as `data-status` through `gridStatusWord`.
   */
  readonly bookingStatus: BookingStatus | null;
  /**
   * A visit the editor is drafting that is NOT BOOKED YET — set only by the
   * visit editor's frame event, where `bookingStatus` is `null`.
   */
  readonly draftNew?: true;
  readonly terminal: boolean;
  /**
   * This block's hour has already gone.
   */
  readonly past: boolean;
  /**
   * The block's whole story in words — "Георги Петров, Фейд, 10:00–10:45,
   * приключен".
   */
  readonly accessibleName: string;
  /** Glyph doubling the terminal state, or `null` while it is still live. */
  readonly statusIcon: UiIconName | null;
  /** Membership stays in the accessible name even when the marks are hidden. */
  readonly repeatMember?: boolean;
  /**
   * THIS CHAIR'S SHARE of a party — "1 / 2" — or `null` when the booking is
   * one person's.
   */
  readonly partyLabel: string | null;
}

/**
 * A whole-day fact about one column — a chair off, a closure — drawn as a
 * chip in the all-day band (2026-09-23, the grid views' design record §8).
 */
export interface AllDayEntry {
  readonly key: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly initial: string;
  readonly avatarName?: string;
  readonly avatarSrc?: string | null;
  /** The chair's identity tone, or `null` for a fact about no one («+2»). */
  readonly tone: number | null;
  readonly accessibleName: string;
}

/** One column: a chair (day view) or a date (3-day / week). */
export interface GridColumn {
  readonly id: string;
  readonly title: string;
  readonly shortTitle?: string;
  readonly initial?: string | null;
  readonly fullTitle?: string;
  readonly detail: string | null;
  /**
   * The day number, when a column IS a date — rendered as a capsule beside
   * the weekday, filled on today. `null` in the barber-columned day view,
   * where the header is a person and a number would mean nothing.
   */
  readonly dayNumber: number | null;
  /** Marks today's column in the multi-day views. */
  readonly isToday: boolean;
  /** The barber's portrait, when a column IS a barber. `null` for a date. */
  readonly avatarSrc: string | null;
  readonly events: readonly GridEvent[];
  /**
   * When this column is OPEN — minutes from midnight, one entry per working
   * window (a split shift has two).
   */
  readonly open: readonly OpenWindow[];
}

/** A stretch of a column's working day, on the track axis. */
export interface OpenWindow {
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
}

/**
 * The stretch of the day the grid is asked to DRAW — the axis, clamped.
 */
export interface GridWindow {
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
}

/** Derived extent of the time axis for the grid's current columns/window. */
export interface GridExtent {
  readonly start: TrackMinute;
  readonly end: TrackMinute;
  readonly minutes: number;
  readonly empty: boolean;
}

/**
 * An interval a gesture is PROPOSING for one block.
 */
export interface GridDraft {
  readonly id: string;
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
}

/**
 * A tap on a column's EMPTY time (owner, 2026-11-06).
 */
export interface GridSlotPick {
  readonly columnId: string;
  readonly startMinute: TrackMinute;
  /** Where a DRAG on blank time ended — absent for a plain tap. */
  readonly endMinute?: TrackMinute;
}

/** The slot a tap proposed, drawn as a draft block until the caller acts. */
export interface GridPendingSlot {
  readonly columnId: string;
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
}

export interface GridCommit extends GridDraft {
  readonly editCommand: typeof EditCommand.Move | typeof EditCommand.Resize;
}

/**
 * The words the drag surfaces need, from the surface that owns the
 * translations.
 */
export interface GridDragCopy {
  /** Accessible name of the top handle. */
  readonly handleStart: string;
  /** Accessible name of the bottom handle. */
  readonly handleEnd: string;
  /** `aria-roledescription` on the block — "movable block". */
  readonly blockRole: string;
  /** `{{minutes}} мин`. */
  readonly minutes: string;
  /** `Застъпва {{name}} {{time}}`. */
  readonly overlap: string;
  /** `Извън смяната`. */
  readonly outside: string;
  /** `Най-малко {{minutes}} мин`. */
  readonly tooShort: string;
  /** `Обратно към {{time}}` — the chip that points back to the edited block. */
  readonly backTo: string;
}

export const NO_DRAG_COPY: GridDragCopy = {
  handleStart: '',
  handleEnd: '',
  blockRole: '',
  minutes: '',
  overlap: '',
  outside: '',
  tooShort: '',
  backTo: '',
};

/** A muted stretch — the hours this column is shut, on the grid's own track. */
export interface ClosedRun {
  readonly key: string;
  readonly row: string;
}

/**
 * What a stretch of a block is — the field `gridMask`.
 */
export const GridMask = {
  Elapsed: 'ELAPSED',
  Surplus: 'SURPLUS',
  Closed: 'CLOSED',
  Overlap: 'OVERLAP',
} as const;
export type GridMask = (typeof GridMask)[keyof typeof GridMask];

/** Each stretch as its `data-kind` — the words the hatches' CSS selects on. */
export const gridMaskWords = {
  [GridMask.Elapsed]: 'elapsed',
  [GridMask.Surplus]: 'surplus',
  [GridMask.Closed]: 'closed',
  [GridMask.Overlap]: 'overlap',
} as const satisfies Record<GridMask, string>;

export interface EventMask {
  readonly gridMask: GridMask;
  readonly from: number;
  readonly to: number;
}

/** A block laid out against the grid's own minute track. */
export interface PlacedEvent extends GridEvent {
  /** The qualified stretches of this block, painted over its own fill. */
  readonly masks: readonly EventMask[];
  /** Any of it falls outside the shift — what the warning glyph answers to. */
  readonly outside: boolean;
  /** Slot placement: a `grid-row` span. `null` under `proportional`. */
  readonly row: string | null;
  /** Proportional placement: top edge as a unitless fraction (0–1). `null` under `slots`. */
  readonly top: number | null;
  /** Proportional placement: height as a unitless fraction (0–1). `null` under `slots`. */
  readonly height: number | null;
  /** Side-by-side placement for blocks that genuinely overlap. */
  readonly lane: number;
  readonly lanes: number;
  readonly short: boolean;
}

/**
 * A block that has been LAID OUT but not yet qualified.
 */
export type LaidEvent = Omit<PlacedEvent, 'masks' | 'outside'>;

/**
 * A SIBLING CHAIR's block, drawn inside the opened chair's column.
 */
export interface GhostBlock {
  readonly key: string;
  readonly top: number;
  readonly height: number;
  readonly tone: number | null;
  readonly label: string;
}

/**
 * Which arithmetic places a block — the field `uiPlacement`.
 */
export const Placement = {
  Slots: 'slots',
  Proportional: 'proportional',
} as const;
export type Placement = Tag<typeof Placement>;

/**
 * What the grid is — the field `uiViewport`.
 */
export const GridViewport = { Page: 'page', Framed: 'framed' } as const;
export type GridViewport = Tag<typeof GridViewport>;

/** One live pointer gesture. Plain mutable state: nothing here is drawn. */
export interface DragState {
  readonly id: string;
  /** Which edge — or the whole block — the gesture is holding. */
  readonly dragGesture: DragGesture;
  readonly pointerId: number;
  readonly y0: number;
  readonly scrollTop0: number;
  /** Where the pointer last was — what the edge loop measures against. */
  y: number;
  /** The interval the gesture STARTED from — what a revert goes back to. */
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
  readonly pxPerMinute: number;
  readonly target: HTMLElement;
  /** Where the finger landed across the axis nothing is dragged along. */
  readonly x0: number;
  readonly touch: boolean;
  /** The hold that lifts a touch gesture, until it fires or is abandoned. */
  hold: ReturnType<typeof setTimeout> | null;
  /** Past the threshold. A handle is armed on `pointerdown`; a body is not. */
  armed: boolean;
  /** A page block LIFTED by this gesture — it becomes the editable one as it arms. */
  readonly lift: boolean;
}

export const MINUTES_PER_SLOT = 15;
/** A civil day. The axis is this long unless something runs past midnight. */
export const DAY_MINUTES = 1440;
/** The opening midnight — where the derived axis starts. */
export const AXIS_ORIGIN = TrackMinute.ofProven(0);

/** Minutes either side of "now" within which an hour label is withheld. */
export const NOW_LABEL_CLEARANCE = 10;
/** Under this many minutes a block cannot hold two lines legibly. */
export const SHORT_BLOCK_MINUTES = 30;

export const NARROW_COLUMN_CAP = 2;
export const WIDE_COLUMN_CAP = 4;
export const WIDE_FRAME_PX = 600;
/**
 * The scale a gesture falls back to when the layout cannot be measured.
 */
export const FALLBACK_PX_PER_MINUTE = 2.4;

/** Look up an event across all columns by id. */
export function eventById(
  columns: readonly GridColumn[],
  id: string,
): GridEvent | null {
  for (const column of columns) {
    for (const event of column.events) {
      if (event.id === id) return event;
    }
  }
  return null;
}

/** Find a block element inside the grid host by its `data-event-id`. */
export function blockElement(
  host: HTMLElement,
  id: string,
): HTMLElement | null {
  const nodes = host.querySelectorAll<HTMLElement>('.staff-grid__event');
  for (const node of nodes) {
    if (node.dataset['eventId'] === id) return node;
  }
  return null;
}

/** Eat the one `click` a finished drag or blank-slot draw leaves behind. */
export function swallowNextClick(doc: Document): void {
  const swallow = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
    done();
  };
  const done = () => {
    doc.removeEventListener('click', swallow, true);
    clearTimeout(timer);
  };
  doc.addEventListener('click', swallow, true);
  const timer = setTimeout(done, 0);
}

/**
 * The stretches of `[start, end)` that fall OUTSIDE this column's working
 * windows, as grid rows.
 */
export function closedRows(
  open: readonly MinuteRun[],
  start: TrackMinute,
  end: TrackMinute,
): readonly ClosedRun[] {
  return closedMinuteRuns(open, start, end).map((closed) =>
    run(closed.startMinutes, closed.endMinutes, start),
  );
}

function run(from: number, to: number, origin: number): ClosedRun {
  const startSlot = Math.floor((from - origin) / MINUTES_PER_SLOT);
  const endSlot = Math.ceil((to - origin) / MINUTES_PER_SLOT);
  return {
    key: `${from}-${to}`,
    // +1: CSS grid lines are 1-based.
    row: `${startSlot + 1} / ${Math.max(startSlot + 2, endSlot + 1)}`,
  };
}

/**
 * The chairs the cap could not draw, as outlined blocks inside the one it
 * did.
 */
export function ghostBlocks(
  columns: readonly GridColumn[],
  originMinute: number,
  extentMinutes: number,
): readonly GhostBlock[] {
  if (columns.length === 0 || extentMinutes <= 0) return [];
  const out: GhostBlock[] = [];
  for (const column of columns) {
    for (const event of column.events) {
      if (
        event.endMinute <= originMinute ||
        event.startMinute >= originMinute + extentMinutes
      ) {
        continue;
      }
      const box = proportionalBox(event, originMinute, extentMinutes);
      out.push({
        key: `${column.id}:${event.id}`,
        top: box.top ?? 0,
        height: box.height ?? 0,
        tone: event.barberTone ?? null,
        label: `${column.title} · ${formatClock(event.startMinute, ClockClosing.Wrap)}`,
      });
    }
  }
  return out;
}

/**
 * Qualify one block: what has gone, what is outside the shift, what collides.
 */
export function maskEvent(
  event: LaidEvent,
  runs: EventRuns,
  now: number | null,
): PlacedEvent {
  const span = event.endMinute - event.startMinute;
  if (span <= 0) return { ...event, masks: [], outside: false };
  /** A minute of the day → where it falls down this block, as 0–1. */
  const at = (minute: number): number => (minute - event.startMinute) / span;
  const makeRun = (gridMask: GridMask, [from, to]: readonly [number, number]) =>
    ({ gridMask, from: at(from), to: at(to) }) satisfies EventMask;

  const masks: EventMask[] = [];
  if (now !== null && now > event.startMinute) {
    masks.push({
      gridMask: GridMask.Elapsed,
      from: 0,
      to: Math.min(1, (now - event.startMinute) / span),
    });
  }

  const surplus = event.surplusMinutes ?? 0;
  if (surplus > 0 && surplus < span) {
    masks.push(
      makeRun(GridMask.Surplus, [event.endMinute - surplus, event.endMinute]),
    );
  }

  const closed = runs.outside;
  for (const shut of closed) {
    masks.push(makeRun(GridMask.Closed, [shut.startMinutes, shut.endMinutes]));
  }
  for (const hit of runs.overlap) {
    masks.push(makeRun(GridMask.Overlap, [hit.startMinutes, hit.endMinutes]));
  }
  return { ...event, masks, outside: closed.length > 0 };
}

export function place(
  events: readonly GridEvent[],
  originMinute: number,
  endMinute: number,
  extentMinutes: number,
  placement: Placement,
  shortMinutes: number = SHORT_BLOCK_MINUTES,
  minuteDrawnId: string | null = null,
): readonly LaidEvent[] {
  const proportional = placement === Placement.Proportional;
  const visible = proportional
    ? events.filter(
        (event) =>
          event.endMinute > originMinute && event.startMinute < endMinute,
      )
    : events;
  const sorted = [...visible].sort((a, b) => a.startMinute - b.startMinute);
  const slots = GridLayoutSystem.lanes(sorted.map(toMinuteRun));
  const placed: LaidEvent[] = sorted.map((event, index) => {
    const slot = slots.at(index) as LaneSlot;
    return {
      ...event,
      ...(proportional || event.id === minuteDrawnId
        ? proportionalBox(event, originMinute, extentMinutes)
        : slotBox(event, originMinute)),
      lane: slot.lane,
      lanes: slot.lanes,
      short: event.endMinute - event.startMinute < shortMinutes,
    };
  });
  const byId = new Map(placed.map((event) => [event.id, event] as const));
  return visible.flatMap((event) => {
    const laid = byId.get(event.id);
    return laid === undefined ? [] : [laid];
  });
}

function slotBox(
  event: GridEvent,
  originMinute: number,
): Pick<PlacedEvent, 'row' | 'top' | 'height'> {
  const startSlot = Math.floor(
    (event.startMinute - originMinute) / MINUTES_PER_SLOT,
  );
  const endSlot = Math.ceil(
    (event.endMinute - originMinute) / MINUTES_PER_SLOT,
  );
  return {
    row: `${startSlot + 1} / ${Math.max(startSlot + 2, endSlot + 1)}`,
    top: null,
    height: null,
  };
}

function proportionalBox(
  event: GridEvent,
  originMinute: number,
  extentMinutes: number,
): Pick<PlacedEvent, 'row' | 'top' | 'height'> {
  const from = Math.max(event.startMinute, originMinute);
  const to = Math.min(event.endMinute, originMinute + extentMinutes);
  return {
    row: null,
    top: fraction((from - originMinute) / extentMinutes),
    height: fraction(Math.max(0, to - from) / extentMinutes),
  };
}

/**
 * Six places is a hundredth of a pixel on any frame anyone will draw, and it
 * keeps a full-precision float out of the style attribute.
 */
export function fraction(value: number): number {
  return Number(value.toFixed(6));
}

/**
 * A block's `data-status` — the booking's lower-case word (the ONE shared
 * table), `new` for a visit the editor is drafting that is not booked yet,
 * and nothing on a gap or a carve-out.
 */
export function gridStatusWord(event: GridEvent): string | null {
  if (event.bookingStatus !== null) {
    return bookingStatusWords[event.bookingStatus];
  }
  return event.draftNew === true ? 'new' : null;
}

/** A laid block as the sweep reads it: its id, its tag and its stretch — one literal, one allocation. */
export function toRunEvent(event: LaidEvent): RunEvent {
  return {
    id: event.id,
    gridEvent: event.gridEvent,
    startMinutes: trackStart(event.startMinute),
    endMinutes: trackEnd(event.endMinute),
  };
}
