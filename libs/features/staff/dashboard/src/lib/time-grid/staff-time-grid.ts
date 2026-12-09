import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  type TemplateRef,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  afterRenderEffect,
} from '@angular/core';
import { UiAvatar } from '@creativo/ui/controls';
import { UiIcon, type UiIconName } from '@creativo/ui/icons';
import {
  type UiForegroundStyle,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/modifiers';
import { ClockClosing, formatClock } from '@creativo/ui/wall-clock';
import {
  hollowStatus,
  StaffEventHead,
  type StaffEventLine,
} from '@creativo/features/shared/visits';
import {
  DRAG_THRESHOLD_PX,
  type DragGesture,
  HOLD_MS,
  HOLD_SLOP_PX,
  buzz,
  capturePointer,
  clamp,
  edgeScrollerOf,
  fill,
  OffscreenEdge,
  PlacementVerdict,
  type PlacementVerdictSlice,
  placementSliceOf,
  releasePointer,
  ScrollAxis,
  snapTo,
} from './grid-gesture';
import {
  closedMinuteRuns,
  toMinuteRun,
  trackEnd,
  trackStart,
} from './minute-run';
import { gridEventWords } from '../tag-words';
import {
  EditCommand,
  GridEvent as GridEventTag,
  ResizeEdge,
} from '@core/components';
import {
  BookingStatus,
  LocalDate,
  MinuteCount,
  type MinuteOfDay,
  type Tag,
  TrackMinute,
} from '@core/primitives';
import { bookingStatusWords } from '@creativo/infrastructure/i18n';
import {
  type EventRuns,
  GridLayoutSystem,
  type LaneSlot,
  type MinuteRun,
  type RunEvent,
} from '@core/systems';

/** One block drawn in a column — a visit, an absence, or a sellable hole. */
export interface GridEvent {
  readonly id: string;
  /**
   * `VISIT` — a booking. `GAP` — a sellable hole. `BLOCK` — time carved OUT
   * of the worked day (a break, an admin hour). Printed as `data-kind`
   * through `gridEventWords` (`visit`/`gap`/`block`, what the CSS selects).
   *
   * A block is a THING, not the absence of one. It used to reach this
   * component as the complement of a roster window and got painted as
   * `aria-hidden` closed shading, which made time a barber blocked for
   * themselves pixel-identical to 03:00 on a Sunday: no name, no hit target,
   * nothing to remove. HIG's direct-manipulation rule settles the rendering —
   * anything a person is meant to move has to be an object they can grab.
   */
  readonly gridEvent: GridEventTag;
  /**
   * WHOSE CHAIR, as one of the five identity tones.
   *
   * The chair-columned views already say it with position, which is why hue
   * was free here for so long. The DATE-columned ones (3-day, week) merge
   * every chair into one column and drop attribution text at narrow widths —
   * so the rail is the only thing left saying who, and it is exactly where
   * the agenda now says it too. `null` on a block or a shop-wide row.
   */
  readonly barberTone: number | null;
  /**
   * MINUTES FROM MIDNIGHT of the day this block belongs to — not an epoch.
   *
   * The grid's vertical axis is a time of day shared by every column, and in
   * the date-columned views Monday's 09:00 and Tuesday's 09:00 are 24 hours
   * apart in absolute time. Normalising at the boundary is what lets one
   * renderer serve a chair-columned day and a date-columned week; it also
   * takes the timezone out of the grid entirely, which is why a 23- or
   * 25-hour DST day needs no special case here. Minutes of the anchored
   * track axis (`TrackMinute`): a late cut that runs past midnight ends past
   * 1440 on the day it started.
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
  /**
   * The booking's stored tag — `null` on a gap, a carve-out, and a visit not
   * booked yet. Printed as `data-status` through `gridStatusWord`.
   */
  readonly bookingStatus: BookingStatus | null;
  /**
   * A visit the editor is drafting that is NOT BOOKED YET — set only by the
   * visit editor's frame event, where `bookingStatus` is `null`. The block
   * then prints `data-status="new"`, the hook the editable block's primary
   * ink keys on (`staff-time-grid.block.css`).
   */
  readonly draftNew?: true;
  readonly terminal: boolean;
  /**
   * This block's hour has already gone.
   *
   * TEMPORAL, not a status — the two are different axes and the hatch belongs
   * to this one. A completed cut, a no-show and a cancellation at 10:00 are
   * all equally in the past by noon; so is a booking still sitting
   * `confirmed`, which is exactly the row a shop most needs to notice,
   * because an unsettled past visit poisons every figure derived from it.
   */
  readonly past: boolean;
  /**
   * The block's whole story in words — "Георги Петров, Фейд, 10:00–10:45,
   * приключен".
   *
   * HIG *Color*: never rely on colour alone. Form and a glyph carry the
   * state visually; this is the third channel, and the only one a screen
   * reader has.
   */
  readonly accessibleName: string;
  /** Glyph doubling the terminal state, or `null` while it is still live. */
  readonly statusIcon: UiIconName | null;
  /**
   * THIS CHAIR'S SHARE of a party — "1 / 2" — or `null` when the booking is
   * one person's.
   *
   * A party is one appointment drawn as one block PER CHAIR, and until this
   * existed the two blocks were indistinguishable from two unrelated visits
   * that happened to start together. A barber about to drag one needs to know
   * somebody else is booked against it.
   */
  readonly partyLabel: string | null;
}

/**
 * A whole-day fact about one column — a chair off, a closure — drawn as a
 * chip in the all-day band (2026-09-23, the grid views' design record §8).
 *
 * Three lengths of one sentence, because the band's cells are the columns'
 * widths and a week column on a phone is 49px: the sentence («Нико почива»)
 * where the cell can carry it, the first name where it cannot, and below
 * that a disc in the chair's tone with the initial on it — the agenda's own
 * mark for a chair that is out. The accessible name is the full sentence
 * at every width; the eye gets less, the reader never does.
 */
export interface AllDayEntry {
  /** What the entry is ABOUT — the chair's id, or `more` for «+N» — so two
   *  chairs sharing a first name never share a key in one cell. */
  readonly key: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly initial: string;
  /** The chair's identity tone, or `null` for a fact about no one («+2»). */
  readonly tone: number | null;
  readonly accessibleName: string;
}

/** One column: a chair (day view) or a date (3-day / week). */
export interface GridColumn {
  readonly id: string;
  readonly title: string;
  /**
   * THE HEAD AT THREE WIDTHS (2026-09-23, §4). A column on a phone is
   * 104–114px in the day and 3-day views and 49px in the week; a head
   * that truncated every name («Иван Ко…») said less than a first name
   * would. `shortTitle` is the first name (a chair) or the short weekday
   * (a date); `initial` the weekday's narrow form, for a date column too
   * narrow for a word (a chair's initial is the portrait's own monogram);
   * `fullTitle` the whole name or the long date, for the accessible name
   * at every width. Optional, defaulting to `title`, so the sheets' frames
   * — which draw no head — need not say them.
   */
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
   *
   * Per column rather than per grid, because that is how the fact actually
   * varies: Ivan works 09:00–18:00 and Nikolay 12:00–20:00, and in the week
   * view a Sunday can be shut while the Monday beside it is not. An empty
   * list means CLOSED ALL DAY, which is a real answer and renders as a fully
   * muted column — the state that used to be indistinguishable from "free".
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
 *
 * Distinct from `OpenWindow`, which says when a column is staffed: this one
 * says how much of the clock exists at all. The page grid passes none and
 * gets the civil day; the visit frame passes an event's neighbourhood and
 * gets a ruler it can aim a five-minute drag on.
 */
export interface GridWindow {
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
}

/**
 * An interval a gesture is PROPOSING for one block.
 *
 * Nothing in this component writes a time. A drag emits this on every snap
 * and the surface that owns the appointment decides what to do with it —
 * which is what makes the frame safe to drag with a dirty draft on screen.
 */
export interface GridDraft {
  readonly id: string;
  readonly startMinute: TrackMinute;
  readonly endMinute: TrackMinute;
}

/**
 * A finished gesture, naming WHICH gesture it was.
 *
 * The caller cannot re-derive the command from the numbers: a move that happens
 * to land on a legal duration is arithmetically indistinguishable from two
 * resizes, and the toast, the announcement and the server command all differ
 * by which one the barber actually performed.
 */
/**
 * A tap on a column's EMPTY time (owner, 2026-11-06: "make the empty grid
 * clickable … like Apple Calendar, Fresha"): which column, and the minute it
 * landed on, floored to the grid's snap.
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
 *
 * The grid formats every NUMBER itself — a time is digits in any language —
 * and takes every WORD from here, so this library stays free of copy exactly
 * as `zoneLabel` and `allDayLabel` already keep it. Templates carry
 * `{{name}}`-shaped holes; an empty string means "say it with the numbers
 * alone", which is what an un-wired caller degrades to rather than English.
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

const NO_DRAG_COPY: GridDragCopy = {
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
interface ClosedRun {
  readonly key: string;
  readonly row: string;
}

/**
 * A STRETCH OF A BLOCK that is qualified rather than plain.
 *
 * ⚠ The unit of these states is the SPAN, not the block. (owner ruling
 * 2026-09-03)
 *
 * Everything here used to be all-or-nothing: a past block hatched entirely,
 * a block outside the shift sat on grey shading drawn behind it, and a
 * collision said so only in the drag readout. All three are facts about PART
 * of a booking — the eleven minutes of it that have gone, the quarter-hour
 * that runs past closing, the overlap with the cut before it — and rounding
 * them up to the whole block throws away the only number worth reading.
 *
 * `from`/`to` are fractions of the block's OWN height, so the mask needs no
 * knowledge of the extent, the density or the scale it is drawn at.
 */
/**
 * What a stretch of a block is — the field `gridMask`. `ELAPSED` — already
 * happened. `SURPLUS` — beyond what the services need. `CLOSED` — outside
 * the shift. `OVERLAP` — another booking is in this chair at the same time.
 */
const GridMask = {
  Elapsed: 'ELAPSED',
  Surplus: 'SURPLUS',
  Closed: 'CLOSED',
  Overlap: 'OVERLAP',
} as const;
type GridMask = (typeof GridMask)[keyof typeof GridMask];

/** Each stretch as its `data-kind` — the words the hatches' CSS selects on. */
const gridMaskWords = {
  [GridMask.Elapsed]: 'elapsed',
  [GridMask.Surplus]: 'surplus',
  [GridMask.Closed]: 'closed',
  [GridMask.Overlap]: 'overlap',
} as const satisfies Record<GridMask, string>;

interface EventMask {
  readonly gridMask: GridMask;
  readonly from: number;
  readonly to: number;
}

/** A block laid out against the grid's own minute track. */
interface PlacedEvent extends GridEvent {
  /** The qualified stretches of this block, painted over its own fill. */
  readonly masks: readonly EventMask[];
  /**
   * Any of it falls outside the shift — what the warning glyph answers to.
   *
   * A hatch alone cannot carry this: it is the same hatch an overlap draws,
   * and on a block too short to show one it is not drawn at all.
   */
  readonly outside: boolean;
  /** Slot placement: a `grid-row` span. `null` under `proportional`. */
  readonly row: string | null;
  /**
   * Proportional placement: the block's top edge and its height as UNITLESS
   * FRACTIONS of the extent (0–1), exactly the form the now-line already
   * takes. `null` under `slots`, so the binding drops off the element and
   * the page grid's markup is the markup it has always been.
   */
  readonly top: number | null;
  readonly height: number | null;
  /** Side-by-side placement for blocks that genuinely overlap. */
  readonly lane: number;
  readonly lanes: number;
  readonly short: boolean;
}

/**
 * A block that has been LAID OUT but not yet qualified.
 *
 * `place` answers where a block goes; `maskEvent` answers what is true of
 * parts of it, and it needs every sibling's final position to do so. Naming
 * the intermediate keeps that order honest — a `PlacedEvent` always carries
 * its masks, so nothing downstream has to wonder whether they were computed.
 */
type LaidEvent = Omit<PlacedEvent, 'masks' | 'outside'>;

/**
 * A SIBLING CHAIR's block, drawn inside the opened chair's column.
 *
 * What the column cap degrades to rather than a column too narrow to carry a
 * name: outlined, tinted at the other barber's tone, and labelled in words —
 * `Иван · 10:35`. Never draggable, and `aria-hidden`, because the frame's own
 * summary paragraph already names the sibling leg in a sentence.
 */
interface GhostBlock {
  readonly key: string;
  readonly top: number;
  readonly height: number;
  readonly tone: number | null;
  readonly label: string;
}

/**
 * Which arithmetic places a block — the field `uiPlacement`. Values:
 * external contract (the input's static template attribute,
 * `uiPlacement="proportional"`, and the block's `data-placement` hook).
 */
const Placement = { Slots: 'slots', Proportional: 'proportional' } as const;
type Placement = Tag<typeof Placement>;

/**
 * What the grid is — the field `uiViewport`. Values: external contract (the
 * input's static template attribute, `uiViewport="framed"`, and the host's
 * `data-viewport` hook).
 */
const GridViewport = { Page: 'page', Framed: 'framed' } as const;
type GridViewport = Tag<typeof GridViewport>;

/** One live pointer gesture. Plain mutable state: nothing here is drawn. */
interface DragState {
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
  /**
   * A FINGER, which cannot be told from a scroll until it commits.
   *
   * A mouse can: it has a scroll wheel of its own, so a press on a block is
   * unambiguously a press. Touch is the only pointer that has to be
   * arbitrated, and it is arbitrated by the hold below.
   */
  readonly touch: boolean;
  /** The hold that lifts a touch gesture, until it fires or is abandoned. */
  hold: ReturnType<typeof setTimeout> | null;
  /** Past the threshold. A handle is armed on `pointerdown`; a body is not. */
  armed: boolean;
  /** A page block LIFTED by this gesture — it becomes the editable one as it arms. */
  readonly lift: boolean;
}

const MINUTES_PER_SLOT = 15;
/** A civil day. The axis is this long unless something runs past midnight. */
const DAY_MINUTES = 1440;
/** The opening midnight — where the derived axis starts. */
const AXIS_ORIGIN = TrackMinute.ofProven(0);

/**
 * Minutes either side of "now" within which an hour label is withheld so the
 * now pill has the gutter to itself. The pill is a caption line tall; at the
 * page's 1.6px-per-minute scale (2026-09-23) that is ~9 minutes, and ten
 * still leaves air. The frame draws at 2.4px a minute and needs less.
 */
const NOW_LABEL_CLEARANCE = 10;
/**
 * Under this many minutes a block cannot hold two lines legibly.
 *
 * MEASURED, not guessed — and re-measured for the page's scale of 24px a
 * slot (2026-09-23, the grid views' design record §5). A half-hour block is
 * 48px tall; take off its 1px block margins and its 3px padding each way
 * and 40px of content box is left, against ~16px of footnote title and
 * ~14px of caption detail at the head's 1.3 leading. Two lines fit with 9px
 * spare. A quarter-hour block (24px) genuinely holds one line, and that is
 * the case this constant is for; those put the service beside the name
 * instead of losing it (see the template).
 *
 * The old value was 40, which made every 30-minute service — most of the
 * catalogue — drop the one line that says WHAT the appointment is. Raising
 * it to 45 so the slot could shrink further (the phone audit's suggestion)
 * was refused for the same reason.
 */
const SHORT_BLOCK_MINUTES = 30;

/**
 * How many chairs the frame will draw SIDE BY SIDE, and the width at which
 * the answer changes.
 *
 * §3.4.2 ruled "one column, always" and this reverses it (owner, 2026-08-26):
 * a party across two chairs has to be legible at a glance. The cap is the
 * load-bearing half of that reversal, and it is arithmetic, not taste. 375px
 * minus the frame's 44px gutter is 331px; TWO columns are 165px each, which
 * carries a name and a time. THREE are 110px, which carries neither — that is
 * a chart, and this surface is a control.
 *
 * Above the breakpoint the same reasoning permits four: 600px minus the
 * gutter is 556px, or 139px a column, and the frame is no longer competing
 * with a phone's whole screen.
 */
const NARROW_COLUMN_CAP = 2;
const WIDE_COLUMN_CAP = 4;
const WIDE_FRAME_PX = 600;
/**
 * The scale a gesture falls back to when the layout cannot be measured — a
 * hidden tab, a font still loading, a test harness with no layout engine.
 *
 * The frame's regular-density figure (`--sys-space-unit * 0.6` at 4px), so a
 * drag still moves in the right direction at roughly the right rate rather
 * than dividing by a zero-height box.
 */
const FALLBACK_PX_PER_MINUTE = 2.4;

/**
 * The proportional calendar canvas — a time gutter and N columns, with every
 * block placed by its true start and length.
 *
 * ### One renderer, three views
 * Day, 3-day and week differ ONLY in what a column is. Giving each its own
 * component would triple the overlap maths, the now-line, the DST-safe
 * minute track and the degradation rules, and they would drift on the first
 * edit. The caller decides what a column means; this decides where things go.
 *
 * ### The extent is the DAY; the roster is a shading
 * The axis runs 00:00–24:00, as every calendar people already know does, and
 * the hours outside a column's own working windows are MUTED rather than
 * absent. Clipping the grid to the roster was the earlier design and it was
 * wrong in a way that only shows up in use: a 07:30 walk-in, an overrun that
 * pushes a cut past closing, a barber whose Saturday starts at noon — the
 * axis silently redrew itself around whatever happened to exist, so the same
 * shop had a different-shaped day on different days and no stable place to
 * look for "the morning". A muted 03:00 costs a scroll; a missing 08:00 costs
 * a booking (owner ruling 2026-08-10).
 *
 * What that buys back is the closed hours as INFORMATION: a column shut all
 * day is a fully muted column, which is visibly different from an open one
 * with nothing in it — the distinction the surface has never been able to
 * draw.
 */
@Component({
  selector: 'lib-staff-time-grid',
  imports: [
    NgTemplateOutlet,
    UiAvatar,
    UiIcon,
    UiTextDirective,
    UiVisuallyHiddenDirective,
    StaffEventHead,
  ],
  templateUrl: './staff-time-grid.html',
  styleUrls: [
    './staff-time-grid.css',
    './staff-time-grid.block.css',
    './staff-time-grid.state.css',
    './staff-time-grid.page.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like the ui patterns: bare `.staff-grid-*` selectors are the
  // styling contract, and a host-level attribute cannot reach a child's
  // emulated-encapsulation shadow.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'staff-grid' },
})
export class StaffTimeGrid {
  /** An hour that did not happen — struck on the block's head (staff-event-head). */
  protected readonly hollowStatus = hollowStatus;
  /** The block kinds, for the template's comparisons. */
  protected readonly GridEventTag = GridEventTag;
  /** A block's `data-kind` — the lower-case words the CSS selects on. */
  protected readonly gridEventWords = gridEventWords;
  /** A stretch's `data-kind` — the hatches' words. */
  protected readonly gridMaskWords = gridMaskWords;
  /** A block's `data-status`. */
  protected readonly gridStatusWord = gridStatusWord;
  readonly columns = input.required<readonly GridColumn[]>();
  /**
   * The first rostered minute across the visible columns — no longer the
   * axis, but where the axis is SCROLLED TO.
   *
   * A full day is 96 slots tall, and landing a reader at 00:00 would make
   * them scroll past eight shut hours to reach the first booking. The grid
   * opens on the working day (or on now, when today is in view) exactly as
   * Apple Calendar does, and this is the hint that says where that is.
   *
   * There is deliberately no `rosterEndMinute` beside it. One existed, was
   * wired from the page, and was read by nothing once the extent stopped
   * being the roster — the component needs to know where the day starts so it
   * can scroll there, and has no use at all for where it ends.
   */
  readonly rosterStartMinute = input<TrackMinute | null>(null);

  /**
   * Are the blocks TARGETS, or just drawn?
   *
   * The page grid's blocks open the visit they stand for, so they are
   * buttons and `true` is right. The FRAME inside the visit sheet draws one
   * editable block plus its neighbours for context, and binds nothing to
   * `eventPicked` — so every neighbour was a `<button>` with a pointer
   * cursor and a place in the tab order that did NOTHING when pressed. A
   * control that promises a press and has none is worse than a picture.
   *
   * The editable block is exempt: it is dragged, resized and keyboard-moved,
   * and it stays a control wherever it is drawn.
   */
  readonly uiPickable = input(true);

  /**
   * A block nobody can act on — inert, so it leaves the tab order and the
   * accessibility tree together.
   *
   * `inert` rather than `disabled`: these are not disabled controls, they
   * are not controls. Nothing is lost to a reader either — the frame's own
   * summary sentence names every neighbour, and the editable block's label
   * lists them again, so announcing each one a third time as a dead button
   * was noise on top of a lie.
   */
  protected inertBlock(event: PlacedEvent): boolean {
    return !this.uiPickable() && event.id !== this.editableId();
  }

  /**
   * Now on the shop's wall clock (`ShopNow.currentMinute`); draws the
   * now-line when it lands in the extent.
   */
  readonly nowMinute = input<MinuteOfDay | null>(null);
  /**
   * The exact time the line marks, e.g. "15:48".
   *
   * A rule with no number says only THAT it is now; the reference puts the
   * time in the gutter beside it, and a schedule read at arm's length needs
   * the figure more than the rule.
   */
  protected readonly nowLabel = computed(() => {
    const minute = this.nowMinute();
    return minute === null ? '' : formatClock(minute, ClockClosing.Wrap);
  });

  /**
   * The zone every time on this grid is stated in — shown in the gutter head
   * so a reader never has to assume it. The reference puts `UTC` there for
   * the same reason: a schedule that does not name its zone is one wrong
   * assumption away from a missed appointment.
   */
  readonly zoneLabel = input<string>('');

  /** All-day entries per column id — closures, days off, whole-day blocks. */
  readonly allDay = input<Readonly<Record<string, readonly AllDayEntry[]>>>({});
  /** The row's own label — the caller owns the copy, this owns the layout. */
  readonly allDayLabel = input<string>('');
  /**
   * Keep the all-day row on screen even when nothing is in it.
   *
   * A row that appears and disappears moves every hour beneath it, so the
   * grid jumps as you page between days — and its absence is not information,
   * it is just an empty row that happened to be collapsed.
   */
  readonly allDayAlways = input(false);

  /**
   * WHAT A COLUMN IS — a chair or a date (2026-09-23, the grid views'
   * design record §4). The page's three calendar views share this one
   * renderer and differ only here, and the difference decides the width
   * strategy: chairs keep a legible floor and page sideways past it (a
   * fourth barber costs a swipe, not a name); dates are fluid and never
   * scroll sideways (the week is read for its SHAPE, and a column's words
   * give way by its own width). Published to CSS as `data-columns` on the
   * page frame; the sheets' frames draw one chair and ignore it.
   */
  readonly uiColumnKind = input<'chairs' | 'dates'>('chairs');

  /**
   * WHEN TO REVEAL THE WORKING DAY (2026-09-23, §6). The page grid used to
   * re-reveal on every change of columns, so turning a day from the week
   * strip yanked the reader back to the first rostered minute — the very
   * behaviour the data-update guard below was written to avoid. A reveal is
   * now a JUMP the reader asked for: this counter changes on «Към днес» and
   * on a month pick, and on nothing else. A turn of the day, a switch of
   * view or chair keeps the reader's hour, as Apple Calendar does.
   */
  readonly uiRevealKey = input(0);

  /**
   * The scroller's own accessible name, page mode only — 3000px of
   * two-axis scroll with no keyboard path was a hole the phone audit
   * named; a focusable region gives the arrows and a switch control the
   * frame, and the name says which period it holds.
   */
  readonly uiRegionLabel = input<string | null>(null);

  /* ── The second mode ───────────────────────────────────────────────────
   *
   * The visit editor draws a time frame, and a frame is this grid with three
   * facts changed: a clamped axis, a five-minute quantum, and no page chrome.
   * A second component would have meant a second overlap packer, a second
   * now-line and a second set of degradation rules, and they would have
   * drifted on the first edit — so the differences arrive as inputs and the
   * page grid keeps every default it has today.
   */

  /**
   * How a block meets the minute track.
   *
   * `slots` rounds a block OUTWARD to the 15-minute grid — a 10:05 start
   * draws at 10:00 — which is right for a page-sized day (the block lands on
   * the rules the eye is already following) and makes a five-minute quantum
   * unrepresentable without 288 tracks. `proportional` places by percentage
   * of the extent instead, the same mechanism the now-line uses, so 10:05 is
   * drawn at 10:05.
   *
   * The default stays `slots`, but the PAGE grid draws `proportional` too
   * since 2026-11-06 (owner: a party chair finishing at 11:35 drew to 11:45,
   * read as the party's end, and hid ten minutes a walk-in could take). A
   * schedule that rounds a booking outward misstates when a chair frees.
   */
  readonly uiPlacement = input<Placement>(Placement.Slots);

  /**
   * `page` — the calendar IS the screen: full viewport height, sticky column
   * heads, room under the last booking for the action bar.
   *
   * `framed` — the grid is a control inside a sheet. The column head, the
   * zone button and an empty all-day row are page furniture and a 240px
   * window cannot afford them; the height comes from the frame token rather
   * than the viewport, and the one-shot reveal scroll is skipped because it
   * keys on the column signature and would fight a window that moves under a
   * drag.
   */
  readonly uiViewport = input<GridViewport>(GridViewport.Page);

  /**
   * Draw only this stretch of the clock, instead of deriving the axis from
   * the day.
   *
   * Snapped OUTWARD to whole hours, never inward: the gutter lays its labels
   * out as hour-tall rows from the extent's first minute, so a window opening
   * at 09:05 would print "09:00" five minutes late and every label under it
   * would inherit the lie. The frame therefore always shows at least what it
   * was asked for.
   */
  readonly uiWindow = input<GridWindow | null>(null);

  /**
   * The quantum an edit moves in — the pitch of the drag hint and of any
   * ruling aligned to it, published to CSS as `--staff-grid-snap`.
   *
   * It does not move anything on its own: nothing in this component writes a
   * time. It is the frame's ruler, stated where the frame's geometry is.
   */
  readonly uiSnapMinutes = input(15);

  /**
   * The one block that is being EDITED, if any — marked `data-editable` so
   * the frame can hang its handles and its dirty tint off it.
   *
   * An id rather than a flag on `GridEvent`: the edited block is a property
   * of the surface, not of the booking, and the same event feeds a page grid
   * where nothing is editable.
   */
  readonly uiEditableEventId = input<string | null>(null);

  /**
   * Draw the HANDLES on `uiEditableEventId`'s block, and let it be dragged.
   *
   * Separate from `uiEditableEventId` because marking which block is under
   * edit and letting a finger move it are two different permissions: the
   * page grid tints the open appointment without ever offering the gesture,
   * and the frame turns the gesture on only once its draft can accept one.
   */
  readonly uiEditable = input(false);

  /**
   * The shortest interval a gesture may leave behind.
   *
   * The PLATFORM floor, not the sellable one: `SHORTEST_SELLABLE_MINUTES`
   * governs what the public may book, and a beard tidy-up is a real
   * ten-minute job a barber may place. A caller with a service floor of its
   * own (a two-service appointment that cannot shrink below its catalogue
   * span) raises this; the grid clamps at whatever it is handed.
   */
  readonly uiMinMinutes = input(10);

  /** The words the handles, the block and the readout say. See the type. */
  readonly uiDragCopy = input<GridDragCopy>(NO_DRAG_COPY);

  /**
   * EMPTY TIME IS A TARGET (owner, 2026-11-06) — page only, and only while
   * blocks are targets: a tap on a column's blank space emits
   * {@link slotPicked}. A sheet's frame keeps its blank space a picture.
   */
  readonly uiSlotPickable = input(false);
  /**
   * THE TIME SCALE (owner, 2026-11-06, Outlook's «Time scale»): how many
   * minutes one 15-minute row's height holds on the page — 15 draws today's
   * scale, 30 a day half as tall, 10 one half again as tall. The frame
   * keeps its own minute scale.
   */
  readonly uiScaleMinutes = input(15);
  /** The page's zoom on the slot height — 1 at the default scale. */
  protected readonly zoom = computed(() =>
    this.framed() ? 1 : MINUTES_PER_SLOT / this.uiScaleMinutes(),
  );
  /** How long a TAP's slot runs — the default visit (`VisitDraftSystem.DEFAULT_SPAN_MINUTES`). */
  readonly uiSlotMinutes = input(30);
  /** The minutes a picked slot snaps to — the time scale's row, at most 30. */
  readonly uiSlotSnapMinutes = input(15);
  /**
   * The slot the caller is offering to fill — a dashed draft block, the
   * Google Calendar / monday.com placeholder, with `uiPendingTemplate`
   * drawn inside it (the caller's «Нов час · Блокирай време» menu).
   */
  readonly uiPendingSlot = input<GridPendingSlot | null>(null);
  readonly uiPendingTemplate = input<TemplateRef<unknown> | null>(null);
  readonly slotPicked = output<GridSlotPick>();
  /**
   * THE BLOCKS A PAGE GESTURE MAY LIFT (owner, 2026-11-06: "on tap and hold
   * on an event, move it and/or expand it — what the sheet already does"):
   * a held finger, or a mouse past the threshold, lifts one of these, and
   * from then it is the editable block — drawn by minute, with the sheet
   * frame's handles. Its release emits {@link draftCommitted}; the lift
   * holds until {@link releaseLift} or a tap on blank time.
   */
  readonly uiMovable = input<ReadonlySet<string> | null>(null);

  /**
   * Blocks that are DRAWN and that the person here may not change — a
   * colleague's blocked time or break (staff permissions P8). They keep
   * their place and their words for every reader, said as unavailable; a
   * tap opens nothing. (A hold lifts nothing either: the parent leaves
   * them out of {@link uiMovable}.)
   */
  readonly uiReadOnly = input<ReadonlySet<string> | null>(null);

  /**
   * All-day doors that are SHUT (staff permissions P8), by key: a column
   * whose blank band opens nothing, a chip whose day off is a colleague's.
   * A shut door is drawn as a picture, as every door is in a sheet's frame.
   */
  readonly uiAllDayShut = input<ReadonlySet<string> | null>(null);

  readonly zonePicked = output<void>();
  readonly eventPicked = output<string>();
  readonly gapPicked = output<string>();
  /** A break or admin block was tapped — the parent owns what that opens. */
  readonly blockPicked = output<string>();
  /**
   * A DATE column's head was tapped — Apple's own week-head gesture: the
   * week is read for its shape and a day is opened for its words. The day
   * is the column's own (a date column's id is its day key, read once in
   * {@link pickDay}); the page opens that day in the day view.
   */
  readonly dayPicked = output<LocalDate>();
  /**
   * An all-day CELL was tapped — the empty band above a column (owner,
   * 2026-09-23): the page opens the block sheet for that column's chair or
   * date with «цял ден» already on. The id is the column's. Page only, and
   * only while the blocks are targets; in a sheet's frame the band is a
   * picture.
   */
  readonly allDayPicked = output<string>();
  /**
   * A CHIP in the band was tapped — a chair's day off, or «+N» (owner,
   * 2026-09-23: "if someone has an event it should be possible to open it,
   * edit it, remove it"). The column's id and the entry's key; the page
   * opens that chair's rest day on that date, or the date itself for «+N».
   */
  readonly allDayEntryPicked = output<{
    readonly columnId: string;
    readonly key: string;
  }>();
  /** What a tap on an all-day cell's blank space does, for its accessible name. */
  readonly uiAllDayAction = input<string>('');
  /**
   * Whether the now-line is inside the frame's box, page mode only — what
   * lets the page offer «Към сега» once the reader has scrolled away from
   * the present, the way Google's today control appears. Emitted on change
   * only; a box with no height (a hidden tab, a test) reports `true`.
   */
  readonly nowInView = output<boolean>();

  /**
   * The interval a live gesture is PROPOSING — fired on every snap, and once
   * more with the original interval when a gesture is cancelled.
   *
   * A draft, never a write. The caller that answers it by feeding the new
   * interval back through `columns` takes ownership of the picture; a caller
   * that ignores it still sees the block track the finger, because the grid
   * holds its own draft until the incoming event disagrees with it.
   */
  readonly draftChanged = output<GridDraft>();

  /**
   * A gesture ENDED on a value different from the one it started at.
   *
   * A keyboard step fires this too: a key press is a whole gesture,
   * press and release, and there is nothing left to wait for.
   */
  readonly draftCommitted = output<GridCommit>();

  /**
   * The visible span: midnight to midnight, snapped out to whole hours.
   *
   * It only ever GROWS — a 23:30 cut that ends at 00:15 belongs to the day it
   * started on (the seat's own start day owns the row), so the axis stretches
   * to hold it rather than wrapping it round to the top.
   *
   * `empty` now means "there are no columns", not "there is nothing booked".
   * A day with columns always has an axis; whether anything is on it is a
   * different question, and the muted shading answers it.
   */
  protected readonly extent = computed<{
    readonly start: TrackMinute;
    readonly end: TrackMinute;
    readonly minutes: number;
    readonly empty: boolean;
  }>(() => {
    const columns = this.columns();
    if (columns.length === 0) {
      return { start: AXIS_ORIGIN, end: AXIS_ORIGIN, minutes: 0, empty: true };
    }
    // An asked-for window replaces the derived axis outright — the frame is
    // showing a neighbourhood, and the hours either side of it are not
    // "closed", they are not being drawn.
    const ends = columns
      .flatMap((column) => column.events)
      .map((event) => event.endMinute);
    const window = this.uiWindow();
    if (window !== null) {
      const start = Math.max(0, Math.floor(window.startMinute / 60) * 60);
      // The window GROWS to hold what STARTS inside it and runs past its
      // end, exactly as the derived axis does below: a 23:25 visit that
      // ends at 00:15 is framed to the hour after its end, not cut at
      // midnight (owner, 2026-09-09). An event entirely outside stays
      // dropped — the window is a neighbourhood, and a far block must not
      // stretch it.
      const overflow = columns
        .flatMap((column) => column.events)
        .filter(
          (event) =>
            event.startMinute < window.endMinute &&
            event.endMinute > window.startMinute,
        )
        .map((event) => event.endMinute);
      const tail = Math.max(window.endMinute, ...overflow);
      const end = Math.max(start + 60, Math.ceil(tail / 60) * 60);
      // Whole hours of the track, the first one ≥ 0: track minutes.
      return {
        start: TrackMinute.ofProven(start),
        end: TrackMinute.ofProven(end),
        minutes: end - start,
        empty: false,
      };
    }
    const end = Math.ceil(Math.max(DAY_MINUTES, ...ends) / 60) * 60;
    return {
      start: AXIS_ORIGIN,
      end: TrackMinute.ofProven(end),
      minutes: end,
      empty: false,
    };
  });

  /** The hour labels down the leading edge. */
  protected readonly hours = computed(() => {
    const { start, end, empty } = this.extent();
    if (empty) return [];
    /*
     * The CLOSING boundary gets no label, on the page as in a frame
     * (2026-09-23, the grid views' design record §3).
     *
     * The gutter lays its labels out as hour-tall rows, so a label on the last
     * line is a whole extra hour of box — and the body's row sizes to the
     * tallest of its cells, which dragged the columns to a 25th hour under
     * the action bar and put the now-line's arithmetic on a different basis
     * from the blocks'. Apple's day ends at 11 PM; the footer padding does
     * the clearing. An extent stretched past midnight by a late cut still
     * prints its «00:00» — as the 25th hour's OPENING label.
     */
    const last = end - 60;
    // The hour the now pill would sit on gives way to it (owner, 2026-09-09;
    // the reference does the same): two figures two pixels apart in one
    // gutter read as a smudge, and the pill is the one that is news.
    const now = this.showsNow() ? this.nowMinute() : null;
    const out: {
      readonly key: number;
      readonly label: string;
      readonly nearNow: boolean;
    }[] = [];
    for (let at: number = start; at <= last; at += 60) {
      out.push({
        key: at,
        // A whole hour of the axis, from its first (≥ 0): a track minute.
        label: formatClock(TrackMinute.ofProven(at), ClockClosing.Wrap),
        nearNow: now !== null && Math.abs(at - now) < NOW_LABEL_CLEARANCE,
      });
    }
    return out;
  });

  /** Total 15-minute rows — the CSS grid's track count. */
  protected readonly slotCount = computed(() =>
    Math.ceil(this.extent().minutes / MINUTES_PER_SLOT),
  );

  protected readonly placedColumns = computed(() => {
    const { start, end, minutes, empty } = this.extent();
    const placement = this.uiPlacement();
    const now = this.nowMinute();
    const draft = this.draft();
    const editableId = this.editableId();
    const { drawn, ghosted } = this.cappedColumns();
    return drawn.map((column) => {
      // The draft replaces the caller's interval BY ID, with absolute values,
      // so re-applying one the caller has already accepted is a no-op rather
      // than a second displacement.
      const events =
        draft === null
          ? column.events
          : column.events.map((event) =>
              event.id === draft.id
                ? {
                    ...event,
                    startMinute: draft.startMinute,
                    endMinute: draft.endMinute,
                  }
                : event,
            );
      // A block is SHORT by its height, not its minutes: two lines need the
      // half-hour's height at the default scale, so a coarser scale needs
      // proportionally more minutes for the same box.
      const shortMinutes = SHORT_BLOCK_MINUTES / this.zoom();
      // The EDITABLE block is drawn by minute even on the slot-placed page:
      // its handles and a five-minute snap need it where its minutes are.
      const laid = empty
        ? []
        : place(
            events,
            start,
            end,
            minutes,
            placement,
            shortMinutes,
            editableId,
          );
      // The clock only qualifies a column that is actually TODAY — yesterday's
      // ten o'clock is wholly past and tomorrow's wholly ahead, and neither is
      // a booking half-run.
      // ONE sweep per column (`GridLayoutSystem.columnRuns`): the blocks
      // sorted once by start, the windows once, every block's outside and
      // overlap runs emitted together — never a block against every sibling.
      // The open windows are read as runs ONCE per column, for the sweep
      // and the closed bands alike.
      const open = column.open.map(toMinuteRun);
      const runs = GridLayoutSystem.columnRuns(laid.map(toRunEvent), open);
      const placed = laid.map((event, index) =>
        maskEvent(
          event,
          runs.at(index) as EventRuns,
          column.isToday ? now : null,
        ),
      );
      return {
        ...column,
        placed,
        closed: empty ? [] : closedRows(open, start, end),
        // Only ever non-empty on the opened chair, because the cap collapses
        // to a single drawn column the moment anything is ghosted.
        ghosts: empty ? [] : ghostBlocks(ghosted, start, minutes),
        editable:
          editableId === null
            ? null
            : (placed.find((event) => event.id === editableId) ?? null),
      };
    });
  });

  /* ── Chair columns, and the cap that keeps them legible ───────────── */

  /**
   * How many chairs may be drawn side by side before the frame stops
   * columning them.
   *
   * The page is uncapped: it is the screen, it scrolls sideways, and a week
   * of seven columns is the thing it exists to draw. Only the frame — a
   * control inside a sheet, with no sideways scroll to spend — has a ceiling.
   */
  protected readonly columnCap = computed(() =>
    this.framed()
      ? this.wideFrame()
        ? WIDE_COLUMN_CAP
        : NARROW_COLUMN_CAP
      : Number.POSITIVE_INFINITY,
  );

  /**
   * The columns that get drawn, and the ones that degrade to ghosts.
   *
   * Over the cap the frame does NOT pick two chairs out of four and hope it
   * chose the interesting ones: the chair the sheet was opened at keeps its
   * column and every other one is drawn inside it, named in words. Which
   * chair was opened is knowable — it is the one holding the editable block —
   * and the first column is the fallback when nothing is editable.
   */
  private readonly cappedColumns = computed(() => {
    const columns = this.columns();
    const cap = this.columnCap();
    if (columns.length <= cap) {
      return { drawn: columns, ghosted: [] as readonly GridColumn[] };
    }
    const id = this.uiEditableEventId();
    const opened = Math.max(
      0,
      columns.findIndex((column) =>
        column.events.some((event) => event.id === id),
      ),
    );
    return {
      drawn: columns.slice(opened, opened + 1),
      ghosted: columns.filter((_, index) => index !== opened),
    };
  });

  /**
   * Is the frame wide enough for four columns?
   *
   * Measured on the frame's OWN box, not the viewport: the same 900px screen
   * holds a full-bleed sheet on a tablet and a 480px dialog on a desktop, and
   * it is the box the columns divide that decides whether a name fits. The
   * viewport is the fallback for an engine with no `ResizeObserver`, which is
   * the same question asked one box out.
   */
  private readonly wideFrame = signal(false);

  /** The frame is a control inside a sheet rather than the page itself. */
  protected readonly framed = computed(
    () => this.uiViewport() === GridViewport.Framed,
  );

  /**
   * The column head band — names, dates, the zone.
   *
   * Page furniture: the frame draws one column, the sheet's own header
   * already names whose chair it is, and the zone is a shop-wide setting
   * nobody changes mid-edit.
   */
  protected readonly showsHead = computed(() => !this.framed());

  /** The sticky band exists only if something is in it. */
  protected readonly showsChrome = computed(
    () => this.showsHead() || this.hasAllDay(),
  );

  /** A whole positive number of minutes — the pitch CSS is handed. */
  protected readonly snapMinutes = computed(() =>
    Math.max(1, Math.round(this.uiSnapMinutes())),
  );

  /**
   * Draw the now-line at all?
   *
   * Only when TODAY is one of the columns. Browsing next week, a rule saying
   * "now" across Tuesday the 18th marks an hour that has not happened — the
   * indicator would be pointing at nothing.
   */
  protected readonly showsNow = computed(
    () => this.nowOffset() !== null && this.columns().some((c) => c.isToday),
  );

  /**
   * The line's position as a UNITLESS FRACTION of the extent (0–1).
   *
   * Not a percentage: the line and its label live in two different boxes, and
   * a fraction is the only form both can convert from without one of them
   * silently measuring against the wrong height.
   */
  protected readonly nowFraction = computed(() => {
    const offset = this.nowOffset();
    return offset === null ? 0 : offset / 100;
  });

  /** Where the now-line sits, as a fraction of the extent. `null` if outside. */
  protected readonly nowOffset = computed(() => {
    const now = this.nowMinute();
    const { start, end, empty } = this.extent();
    if (now === null || empty || now < start || now > end) return null;
    return ((now - start) / (end - start)) * 100;
  });

  /** Does any column carry an all-day entry? The row costs nothing if not. */
  protected readonly hasAllDay = computed(() => {
    // `allDayAlways` is a PAGE argument: an always-present empty row stops the
    // hours below it jumping as you page between days. In a 240px frame the
    // same empty row spends a tenth of the window saying nothing, so the
    // frame's row appears only when it has content — a closure, a day off.
    // The row itself is not dropped: a whole-day fact has no start and no end
    // and would be a 24-hour rectangle under two handles that refuse to move.
    const always = this.allDayAlways() && !this.framed();
    return (
      always ||
      this.columns().some(
        (column) => (this.allDay()[column.id] ?? []).length > 0,
      )
    );
  });

  protected allDayFor(columnId: string): readonly AllDayEntry[] {
    return this.allDay()[columnId] ?? [];
  }

  /** The band's cells are buttons on the page, a picture in a frame. */
  protected readonly allDayPickable = computed(
    () => !this.framed() && this.uiPickable(),
  );

  /** «Четвъртък, 24 септември, Блокирай целия ден» — the blank space's name. */
  protected allDayCellLabel(column: GridColumn): string {
    return [column.fullTitle ?? column.title, this.uiAllDayAction()]
      .filter((part) => part.length > 0)
      .join(', ');
  }

  /**
   * A date column's head — its id is the day it is (the page builds a date
   * column from a shown `LocalDate`), read once here; a column whose id
   * names no day emits nothing.
   */
  protected pickDay(column: GridColumn): void {
    const day = LocalDate.parse(column.id);
    if (day.ok) this.dayPicked.emit(day.value);
  }

  /* ── Drawing a new event on blank time ─────────────────────────────── */

  /**
   * PRESS AND DRAG ON BLANK TIME draws the new event's range (owner,
   * 2026-11-06: "tap and move in empty space should create an event with
   * that time — Apple, Google, Microsoft"). A mouse draws past 4px, as
   * Google and Outlook do; a finger holds first (250ms, Apple's), because
   * a travelling finger is the frame's scroll. The release proposes the
   * range through {@link slotPicked}.
   *
   * A press released WITHOUT travel is a tap on blank time: it puts a
   * lifted block down if one is up (Google's own: a tap away deselects
   * before it creates anything), and otherwise proposes the slot it landed
   * in. Pointer-only by design — the ＋ is the keyboard's way to the same
   * two sheets.
   */
  private creating: {
    readonly columnId: string;
    readonly column: HTMLElement;
    readonly pointerId: number;
    readonly x0: number;
    readonly y0: number;
    /** The minute pressed, and what the range must stay clear of (`drawnRange`). */
    readonly press: MinuteOfDay;
    readonly occupied: readonly MinuteRun[];
    readonly touch: boolean;
    hold: ReturnType<typeof setTimeout> | null;
    armed: boolean;
    detach: () => void;
  } | null = null;

  /** The range a live draw proposes — drawn in place of the caller's slot. */
  protected readonly drawnSlot = signal<GridPendingSlot | null>(null);

  protected onColumnDown(event: PointerEvent, column: GridColumn): void {
    if (!this.slotsPickable() || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, [data-pending]')) return;
    const element = event.currentTarget as HTMLElement;
    const press = this.minuteAt(element, event.clientY);
    if (press === null) return;
    // What a new range must not run into: the column's visits — a
    // cancelled one gave the chair back — and its blocked time.
    const occupied = column.events
      .filter(
        (e) =>
          e.gridEvent !== GridEventTag.Gap &&
          e.bookingStatus !== BookingStatus.Cancelled,
      )
      .map(toMinuteRun);
    const move = (e: PointerEvent) => this.onCreateMove(e);
    const up = (e: PointerEvent) => this.onCreateUp(e);
    // The browser took the touch for a scroll: no tap, no draw.
    const cancel = () => this.endCreate();
    const refuse = (e: TouchEvent) => {
      if (this.creating?.armed && e.cancelable) e.preventDefault();
    };
    const doc = this.document;
    doc.addEventListener('pointermove', move);
    doc.addEventListener('pointerup', up);
    doc.addEventListener('pointercancel', cancel);
    doc.addEventListener('touchmove', refuse, { passive: false });
    const touch = event.pointerType === 'touch';
    this.creating = {
      columnId: column.id,
      column: element,
      pointerId: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      press,
      occupied,
      touch,
      hold: touch ? setTimeout(() => this.armCreate(), HOLD_MS) : null,
      armed: false,
      detach: () => {
        doc.removeEventListener('pointermove', move);
        doc.removeEventListener('pointerup', up);
        doc.removeEventListener('pointercancel', cancel);
        doc.removeEventListener('touchmove', refuse);
      },
    };
  }

  private armCreate(): void {
    const draw = this.creating;
    if (draw === null || draw.armed) return;
    draw.armed = true;
    if (draw.hold !== null) clearTimeout(draw.hold);
    draw.hold = null;
    capturePointer(draw.column, draw.pointerId);
    buzz(10);
    this.drawTo(draw.y0);
  }

  private onCreateMove(event: PointerEvent): void {
    const draw = this.creating;
    if (draw === null || event.pointerId !== draw.pointerId) return;
    if (!draw.armed) {
      const dx = Math.abs(event.clientX - draw.x0);
      const dy = Math.abs(event.clientY - draw.y0);
      // A finger that travels before its hold is a scroll, for good.
      if (draw.touch) {
        if (dx >= HOLD_SLOP_PX || dy >= HOLD_SLOP_PX) this.endCreate();
        return;
      }
      if (dy < DRAG_THRESHOLD_PX) return;
      this.armCreate();
    }
    if (event.cancelable) event.preventDefault();
    this.drawTo(event.clientY);
  }

  /** The range from the press to the finger, inside its neighbours. */
  private drawTo(clientY: number): void {
    const draw = this.creating;
    if (draw === null) return;
    const range = this.rangeOf(draw, this.minuteAt(draw.column, clientY));
    if (range !== null) this.drawnSlot.set(range);
  }

  /**
   * A tap's slot (`finger` null) or a drag's range, kept inside the free
   * stretch the press began in — never across a neighbour (owner,
   * 2026-11-06: "it should know about its neighbours"). The rule is the
   * system's (`GridLayoutSystem.drawnRange`).
   */
  private rangeOf(
    draw: NonNullable<StaffTimeGrid['creating']>,
    finger: MinuteOfDay | null,
  ): GridPendingSlot | null {
    const grain = MinuteCount.of(this.slotSnap());
    const span = MinuteCount.of(this.uiSlotMinutes());
    if (!grain.ok || !span.ok) return null;
    const { start, end } = this.extent();
    const run = GridLayoutSystem.drawnRange(
      draw.press,
      finger,
      draw.occupied,
      toMinuteRun({ startMinute: start, endMinute: end }),
      grain.value,
      span.value,
    );
    return run === null
      ? null
      : {
          columnId: draw.columnId,
          startMinute: TrackMinute.ofProven(run.startMinutes),
          endMinute: TrackMinute.ofProven(run.endMinutes),
        };
  }

  private onCreateUp(event: PointerEvent): void {
    const draw = this.creating;
    if (draw === null || event.pointerId !== draw.pointerId) return;
    const drawn = draw.armed ? this.drawnSlot() : null;
    this.endCreate();
    if (!draw.armed) {
      if (this.liftedId() !== null) {
        this.releaseLift();
        return;
      }
      const slot = this.rangeOf(draw, null);
      if (slot !== null) this.slotPicked.emit(slot);
      return;
    }
    if (drawn === null) return;
    // A draw is never also a tap.
    this.swallowNextClick();
    buzz(12);
    this.slotPicked.emit({
      columnId: drawn.columnId,
      startMinute: drawn.startMinute,
      endMinute: drawn.endMinute,
    });
  }

  private endCreate(): void {
    const draw = this.creating;
    if (draw === null) return;
    if (draw.hold !== null) clearTimeout(draw.hold);
    draw.detach();
    releasePointer(draw.column, draw.pointerId);
    this.creating = null;
    this.drawnSlot.set(null);
  }

  /** The snap a picked or drawn slot keeps to. */
  private slotSnap(): number {
    return Math.max(5, this.uiSlotSnapMinutes());
  }

  /** The minute under `clientY` in a column, kept on the day — the system snaps it. */
  private minuteAt(column: HTMLElement, clientY: number): MinuteOfDay | null {
    const box = column.getBoundingClientRect();
    const { start, minutes } = this.extent();
    if (box.height <= 0 || minutes <= 0) return null;
    const at = start + ((clientY - box.top) / box.height) * minutes;
    return trackStart(TrackMinute.ofProven(Math.max(0, Math.floor(at))));
  }

  /** Blank space is a target on the page while its blocks are. */
  protected readonly slotsPickable = computed(
    () => this.uiSlotPickable() && !this.framed() && this.uiPickable(),
  );

  /** The pending slot's box in `column`, as fractions of the extent — or `null`. */
  protected pendingIn(column: GridColumn): {
    readonly top: number;
    readonly height: number;
  } | null {
    const slot = this.drawnSlot() ?? this.uiPendingSlot();
    if (slot === null || slot.columnId !== column.id) return null;
    const { start, minutes } = this.extent();
    if (minutes <= 0) return null;
    return {
      top: fraction((slot.startMinute - start) / minutes),
      height: fraction((slot.endMinute - slot.startMinute) / minutes),
    };
  }

  /** An all-day door — a column's band or a chip — that opens here. */
  protected allDayOpens(key: string): boolean {
    return this.allDayPickable() && this.uiAllDayShut()?.has(key) !== true;
  }

  /** Drawn, and not this person's to change ({@link uiReadOnly}). */
  protected readOnly(event: GridEvent): boolean {
    return this.uiReadOnly()?.has(event.id) === true;
  }

  protected pick(event: GridEvent): void {
    if (this.readOnly(event)) return;
    if (event.gridEvent === GridEventTag.Gap) {
      this.gapPicked.emit(event.id);
    } else if (event.gridEvent === GridEventTag.Block) {
      this.blockPicked.emit(event.id);
    } else {
      this.eventPicked.emit(event.id);
    }
  }

  /* ── The draft, and the gesture that writes it ─────────────────────── */

  /**
   * The proposed interval, and the interval the CALLER was stating when it
   * was proposed.
   *
   * The pair is what makes ownership unambiguous without a subscription: as
   * long as the caller's own event still reads `basis`, it has not answered
   * and the grid draws its own draft; the moment the caller's value moves —
   * because it accepted the draft, clamped it, or refused it outright — the
   * draft is spent and the caller's value is the picture. A held draft can
   * therefore never silently out-vote the truth.
   */
  private readonly draftState = signal<{
    readonly draft: GridDraft;
    readonly basis: GridDraft;
  } | null>(null);

  protected readonly draft = computed<GridDraft | null>(() => {
    const held = this.draftState();
    if (held === null) return null;
    const live = this.eventById(held.draft.id);
    if (live === null) return null;
    const answered =
      live.startMinute !== held.basis.startMinute ||
      live.endMinute !== held.basis.endMinute;
    return answered ? null : held.draft;
  });

  /**
   * A SPENT draft is dropped, not merely masked. `draft` masks a held draft
   * the moment the caller's value leaves the basis — but a value that later
   * RETURNS to the basis (an undone save, 2026-09-23) un-masked it, and a
   * block nobody was proposing rose again over the truth. Outside a gesture
   * there is nothing left to hold it for; inside one the mask suffices and
   * the release still reads the held draft.
   */
  protected readonly dropSpentDraft = effect(() => {
    const held = this.draftState();
    if (held === null || this.gesture() !== null) return;
    const live = this.eventById(held.draft.id);
    if (live === null) return;
    if (
      live.startMinute !== held.basis.startMinute ||
      live.endMinute !== held.basis.endMinute
    ) {
      untracked(() => this.draftState.set(null));
    }
  });

  /** The block that takes handles — `null` unless the caller opted in. */
  protected readonly editableId = computed(() =>
    this.uiEditable() ? this.uiEditableEventId() : this.liftedId(),
  );

  /** The page block a gesture lifted, if any (`uiMovable`). */
  protected readonly liftedId = signal<string | null>(null);

  /** Put a lifted block down: its handles go, and so does any draft it held. */
  releaseLift(): void {
    this.liftedId.set(null);
    this.draftState.set(null);
  }

  /**
   * Set a dropped block down WHERE IT WAS DROPPED while its save is on the
   * way (owner, 2026-11-06: a drop applies itself): the handles go, the
   * draft stays drawn until the caller's own time answers it — the save
   * lands and the row moves under it, or {@link releaseLift} takes it home.
   */
  setDown(): void {
    this.liftedId.set(null);
  }

  protected readonly minMinutes = computed(() =>
    Math.max(1, Math.round(this.uiMinMinutes())),
  );

  /** Which gesture is live, if any. Drives `[data-dragging]`/`[data-moving]`. */
  private readonly gesture = signal<DragGesture | null>(null);
  protected readonly dragging = computed(() => this.gesture() !== null);
  protected readonly moving = computed(
    () => this.gesture() === EditCommand.Move,
  );
  /** Which handle is under the finger — so only that one lights up. */
  protected readonly draggingEdge = computed<ResizeEdge | null>(() => {
    const gesture = this.gesture();
    return gesture === ResizeEdge.Start || gesture === ResizeEdge.End
      ? gesture
      : null;
  });
  /** The two handles' edges, for the template's calls. */
  protected readonly ResizeEdge = ResizeEdge;

  /** The editable block AS PLACED — draft applied, laned, boxed. */
  protected readonly editableBlock = computed(() => {
    for (const column of this.placedColumns()) {
      if (column.editable !== null) return column.editable;
    }
    return null;
  });

  /* ── The way back ─────────────────────────────────────────────────── */

  /**
   * THE SUBJECT — the block the sheet is about, editable or not. A
   * cancelled or no-show visit opens as a reading sheet with no editable
   * block, and the way back keyed on the editable one lost it the moment
   * the picture was scrolled (owner, 2026-09-10: "I don't see why on other
   * statuses the frame loses those anchors when the event moves out of
   * sight"). The chip follows the subject; only the handles need the edit.
   */
  private readonly subjectBlock = computed(() => {
    const id = this.uiEditableEventId();
    if (id === null) return null;
    for (const column of this.placedColumns()) {
      const hit = column.placed.find((event) => event.id === id);
      if (hit) return hit;
    }
    return null;
  });

  /**
   * Which edge the edited block has gone past, if any — `before` above the
   * picture, `after` below — so a chip can point the way back (owner,
   * 2026-09-10: "an arrow to appear showing where the event is, and on
   * click scroll to it", the way a map offers the way home). MEASURED, not
   * derived: the scroller and the block both have boxes, and the question
   * is whether one still holds the other. Only a block wholly outside
   * counts; one clipped at the edge is still in the picture.
   */
  protected readonly offscreen = signal<OffscreenEdge | null>(null);
  /** The edges, for the template's arrow. */
  protected readonly OffscreenEdge = OffscreenEdge;

  protected onFrameScroll(): void {
    this.refreshOffscreen();
  }

  private refreshOffscreen(): void {
    const id = this.uiEditableEventId();
    const frame = this.frame()?.nativeElement;
    const block = id === null ? null : this.blockElement(id);
    let next: OffscreenEdge | null = null;
    if (this.framed() && frame && block) {
      const box = frame.getBoundingClientRect();
      const rect = block.getBoundingClientRect();
      // A box with no height has no inside; nothing is out of it.
      if (box.height > 0) {
        if (rect.bottom <= box.top) next = OffscreenEdge.Before;
        else if (rect.top >= box.bottom) next = OffscreenEdge.After;
      }
    }
    if (this.offscreen() !== next) this.offscreen.set(next);
    if (!this.framed()) this.refreshNowInView(frame);
  }

  /** The last answer given to `nowInView`, so the page hears changes only. */
  private nowSeen: boolean | null = null;

  /**
   * The page's own question, asked in the frame's existing scroll path
   * rather than by a second observer: is the present inside the box? The
   * sticky chrome covers the top of the frame, so a line under it is out of
   * sight though inside the rect — its height is subtracted. Without a
   * now-line (another day) the answer is `true`: nothing to come back to.
   */
  private refreshNowInView(frame: HTMLElement | undefined): void {
    let next = true;
    if (frame && this.showsNow()) {
      const line = frame.querySelector<HTMLElement>('.staff-grid__now');
      const box = frame.getBoundingClientRect();
      if (line && box.height > 0) {
        const chrome =
          frame.querySelector<HTMLElement>('.staff-grid__chrome')
            ?.offsetHeight ?? 0;
        const y = line.getBoundingClientRect().top;
        next = y >= box.top + chrome && y <= box.bottom;
      }
    }
    if (this.nowSeen === next) return;
    this.nowSeen = next;
    this.nowInView.emit(next);
  }

  /**
   * Back to the present — «Към сега» on a day already today. The same
   * landing the reveal uses (a quarter down, the morning above the line),
   * glided unless motion is reduced.
   */
  scrollToNow(behavior: ScrollBehavior = 'smooth'): void {
    const now = this.nowMinute();
    if (now === null || !this.showsNow()) return;
    this.landOn(now, this.stillMotion() ? 'auto' : behavior);
  }

  /**
   * Focus the region without scrolling it — for a control that removes
   * itself once pressed («Към сега» is gone the moment the present is back
   * in view), so the keyboard does not fall to the document body.
   */
  focusFrame(): void {
    this.frame()?.nativeElement.focus({ preventScroll: true });
  }

  /** Re-measured after every render that could have moved the block. */
  // Kept as a member so the effect lives as long as the surface; nothing
  // reads it, and nothing needs to.
  protected readonly offscreenWatch = afterRenderEffect(() => {
    this.placedColumns();
    this.uiEditableEventId();
    untracked(() => this.refreshOffscreen());
  });

  /** The chip's words: the block's start, and the way back to it. */
  protected readonly editableTimeLabel = computed(() => {
    const block = this.subjectBlock();
    return block === null
      ? ''
      : formatClock(block.startMinute, ClockClosing.Wrap);
  });

  protected readonly backToLabel = computed(() => {
    const time = this.editableTimeLabel();
    return fill(this.uiDragCopy().backTo, { time }) || time;
  });

  /**
   * The edited block back to the middle of the picture — a tap on the
   * chip glides there; the frame changing height (full screen, in or out)
   * lands there at once, so the picture opens or closes around the block.
   */
  recenter(behavior?: ScrollBehavior): void {
    const id = this.uiEditableEventId();
    if (id === null) return;
    this.applyCentre(id, behavior ?? (this.stillMotion() ? 'auto' : 'smooth'));
  }

  private stillMotion(): boolean {
    return (
      this.host.nativeElement.ownerDocument?.defaultView?.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      ).matches ?? false
    );
  }

  /**
   * What each handle may be dragged to, as minutes.
   *
   * Published through `aria-valuemin`/`aria-valuemax`, which is the whole
   * keyboard story: `Home`/`End` land exactly on the bound without anyone
   * having to be told a bound is there.
   */
  protected readonly handleBounds = computed(() => {
    const block = this.editableBlock();
    if (block === null) return null;
    const { start, end } = this.extent();
    const floor = this.minMinutes();
    return {
      startMin: start,
      startMax: block.endMinute - floor,
      endMin: block.startMinute + floor,
      endMax: end,
    };
  });

  /**
   * What the draft breaks, if anything — DRAWN AND NAMED, never clamped
   * silently.
   *
   * A barber who parks two clients in one chair knows something the model
   * does not (one in the chair, one under the dryer), and a barber recording
   * a cut that ran past closing is recording what happened. Both are
   * permitted; both are said out loud. Only the duration floor and the drawn
   * extent actually stop a gesture, because outside them there is nothing to
   * draw.
   */
  /** A block's clock, from its minutes — the card's start and end. */
  /** The lines under a block's title, in the head's order: the service, then who booked it. */
  protected eventLines(event: GridEvent): readonly StaffEventLine[] {
    const lines: StaffEventLine[] = [];
    if (event.detail !== null) lines.push({ text: event.detail });
    if (event.attribution !== null) lines.push({ text: event.attribution });
    return lines;
  }

  protected timeOf(minute: TrackMinute): string {
    return formatClock(minute, ClockClosing.Wrap);
  }

  protected readonly draftVerdict = computed<PlacementVerdictSlice | null>(
    () => {
      const block = this.editableBlock();
      if (block === null) return null;
      // The one editable column — none drawn, the draft stands once it is
      // past the floor. A gap is the ABSENCE of a booking: landing on one is
      // the point of the gesture, never a collision (the system's rule).
      const column = this.placedColumns().find((c) => c.editable !== null);
      return placementSliceOf(
        block,
        column === undefined ? [] : [column],
        this.minMinutes(),
      );
    },
  );

  /** The readout's ink — the design system's foreground tone, printed as `data-tone`. */
  protected readonly readoutTone = computed<UiForegroundStyle | null>(() => {
    const verdict = this.draftVerdict();
    if (verdict === null) return null;
    return verdict.placementVerdict === PlacementVerdict.Outside
      ? 'warning'
      : 'destructive';
  });

  /**
   * Where the readout hangs, and on which side.
   *
   * Pinned to the block's edge OPPOSITE the handle under the finger, because
   * finger occlusion is physical. A body drag puts the finger in the middle
   * and has no far edge to hide behind, so it takes the start edge — the same
   * edge the pill's own first number names.
   */
  protected readonly readoutAnchor = computed(() => {
    const gesture = this.gesture();
    const block = this.editableBlock();
    if (gesture === null || block === null) return null;
    if (block.top === null || block.height === null) return null;
    return gesture === ResizeEdge.Start
      ? { fraction: block.top + block.height, side: 'below' as const }
      : { fraction: block.top, side: 'above' as const };
  });

  /** The numbers: the boundary the gesture moved, and the length it left. */
  protected readonly readoutText = computed(() => {
    const gesture = this.gesture();
    const block = this.editableBlock();
    if (gesture === null || block === null) return '';
    const length = this.lengthText(block.endMinute - block.startMinute);
    if (gesture === EditCommand.Move) {
      // BOTH boundaries, always: a move changed both and kept the duration,
      // so naming one edge would hide the other.
      return `${formatClock(block.startMinute, ClockClosing.Wrap)} – ${formatClock(block.endMinute, ClockClosing.Wrap)} · ${length}`;
    }
    const edge =
      gesture === ResizeEdge.Start ? block.startMinute : block.endMinute;
    return `${formatClock(edge, ClockClosing.Wrap)} · ${length}`;
  });

  /** The words: the neighbour, the shift, the floor. Silent when legal. */
  protected readonly readoutNote = computed(() => {
    const verdict = this.draftVerdict();
    const copy = this.uiDragCopy();
    if (verdict === null) return '';
    if (verdict.placementVerdict === PlacementVerdict.Short) {
      return fill(copy.tooShort, { minutes: verdict.minutes });
    }
    if (verdict.placementVerdict === PlacementVerdict.Outside) {
      return copy.outside;
    }
    return (
      fill(copy.overlap, { name: verdict.name, time: verdict.time }) ||
      `${verdict.name} ${verdict.time}`
    );
  });

  /** `aria-valuetext` — the same sentence the pill draws, for a reader. */
  protected handleText(edge: ResizeEdge): string {
    const block = this.editableBlock();
    if (block === null) return '';
    const at = edge === ResizeEdge.Start ? block.startMinute : block.endMinute;
    const length = this.lengthText(block.endMinute - block.startMinute);
    const note = this.readoutNote();
    const time = formatClock(at, ClockClosing.Wrap);
    return note === '' ? `${time} · ${length}` : `${time} · ${length}. ${note}`;
  }

  private lengthText(minutes: number): string {
    return fill(this.uiDragCopy().minutes, { minutes }) || String(minutes);
  }

  /* ── Pointer ───────────────────────────────────────────────────────── */

  private drag: DragState | null = null;
  private detachPointer: (() => void) | null = null;

  /**
   * A handle claims its pointer immediately — WITH A MOUSE.
   *
   * The threshold exists to protect a surface that must still accept taps. A
   * dedicated 44pt handle is unambiguous to a cursor, and one that needed 4px
   * of travel before it moved would feel broken on the first small nudge.
   *
   * ⚠ A THUMB IS NOT A CURSOR. These are 44px discs lying on top of the block
   * in a sheet that scrolls, so "immediately" meant a scroll that happened to
   * begin on one resized the booking before the finger had travelled a pixel.
   * `beginDrag` gives every touch the hold regardless of what is passed here.
   */
  protected onHandleDown(
    event: PointerEvent,
    edge: ResizeEdge,
    block: GridDraft,
  ): void {
    // A resize gesture IS its edge.
    this.beginDrag(event, edge, block, true);
  }

  /**
   * The block body moves. It is a `<button>`, which is what keeps the sheet's
   * own drag-to-dismiss out of contention for free — `UiSheetBehavior`
   * bails on `closest('button, a')` before it ever reads a coordinate.
   */
  protected onBlockDown(event: PointerEvent, block: GridDraft): void {
    // Only the block under edit drags, and only where it is drawn by minute:
    // a slot-placed block rounds to the quarter hour and could not honour a
    // five-minute snap if it wanted to.
    if (block.id !== this.editableId()) {
      // A page block that may move LIFTS: a held finger or a mouse past the
      // threshold makes it the editable one (owner, 2026-11-06).
      if (this.framed() || !this.uiMovable()?.has(block.id)) return;
      this.beginDrag(event, EditCommand.Move, block, false, true);
      return;
    }
    if (this.editableBlock()?.top === null) return;
    this.beginDrag(event, EditCommand.Move, block, false);
  }

  private beginDrag(
    event: PointerEvent,
    dragGesture: DragGesture,
    block: GridDraft,
    armed: boolean,
    lift = false,
  ): void {
    // Non-primary buttons open menus; they do not drag.
    if (event.button !== 0) return;
    const target = event.currentTarget as HTMLElement | null;
    if (target === null) return;
    const touch = event.pointerType === 'touch';
    this.drag = {
      id: block.id,
      dragGesture,
      pointerId: event.pointerId,
      y0: event.clientY,
      x0: event.clientX,
      y: event.clientY,
      touch,
      hold: null,
      scrollTop0: this.frame()?.nativeElement.scrollTop ?? 0,
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      pxPerMinute: this.measurePxPerMinute(),
      target,
      armed: false,
      lift,
    };
    this.listenForPointer();

    /*
     * A FINGER WAITS. Nothing is captured and nothing is prevented yet, so
     * the browser owns this touch and will scroll with it the instant it
     * moves — which is the whole point. Only a finger that stays put long
     * enough to mean it gets the block.
     *
     * The gesture the caller asked for is remembered, not started: `armed`
     * decides whether a MOUSE skips the 4px threshold, and a mouse is the
     * only pointer that may.
     */
    if (touch) {
      this.drag.hold = setTimeout(() => this.arm(), HOLD_MS);
      return;
    }
    // A mouse held STILL on a page block lifts it too — Outlook's select:
    // released unmoved, it stays up with its handles for a resize.
    if (lift) this.drag.hold = setTimeout(() => this.arm(), HOLD_MS);
    if (armed) this.arm(event);
  }

  /**
   * Lift the block: from here the gesture is an edit and the browser gets
   * none of it.
   *
   * The event is optional because a held finger arms from a TIMER, with no
   * event in hand — and needs none: no pan has begun (the finger has not
   * travelled). What keeps the frame still from here is the refused
   * `touchmove` in `listenForPointer`, not the capture.
   */
  private arm(event?: PointerEvent): void {
    const drag = this.drag;
    if (drag === null || drag.armed) return;
    drag.armed = true;
    this.clearHold(drag);
    if (drag.lift) this.liftedId.set(drag.id);
    event?.preventDefault();
    // Belt and braces. The sheet already bails on a button, and the frame
    // wants the scroll it is not getting from a captured pointer anyway.
    event?.stopPropagation();
    capturePointer(drag.target, drag.pointerId);
    this.gesture.set(drag.dragGesture);
    // Guarded and never load-bearing: `navigator.vibrate` is Android-only in
    // practice and is policy-blocked without a real gesture. The pill carries
    // the whole job on its own.
    buzz(10);
  }

  private onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (drag === null || event.pointerId !== drag.pointerId) return;
    // The frame can scroll under the finger (edge auto-scroll, a wheel), so
    // the delta is measured against the CONTENT, not against the viewport.
    const scrolled =
      (this.frame()?.nativeElement.scrollTop ?? drag.scrollTop0) -
      drag.scrollTop0;
    const dy = this.fingerY(event.clientY) - drag.y0 + scrolled;
    if (!drag.armed) {
      /*
       * A TRAVELLING FINGER IS A SCROLL, and it stays one.
       *
       * Distance must never arm a touch — that is precisely the rule that
       * turned a flick down the sheet into a move. The hold is the only way
       * in, and travelling past the wobble allowance closes it for good: the
       * gesture is handed back to the browser rather than left pending, so
       * resting the finger at the end of a scroll cannot lift the block.
       */
      if (drag.touch) {
        const travelled =
          Math.abs(event.clientY - drag.y0) >= HOLD_SLOP_PX ||
          Math.abs(event.clientX - drag.x0) >= HOLD_SLOP_PX;
        if (travelled) this.endDrag(drag);
        return;
      }
      if (Math.abs(dy) < DRAG_THRESHOLD_PX) return;
      this.arm(event);
    }
    if (event.cancelable) event.preventDefault();
    drag.y = event.clientY;
    this.applyDelta(drag, dy);
    // The edge loop reads the finger's position, never the block's, and
    // keeps the frame scrolling while the finger rests at an edge — see
    // `edgeScrollerOf`. Each scroll comes back through `followFinger`.
    this.edge.update(event.clientY);
  }

  /**
   * The frame scrolled itself under a resting finger: the block follows the
   * finger's CONTENT position, exactly as a move would have measured it.
   */
  private followFinger(): void {
    const drag = this.drag;
    const frame = this.frame()?.nativeElement;
    if (drag === null || !drag.armed || !frame) return;
    const scrolled = frame.scrollTop - drag.scrollTop0;
    this.applyDelta(drag, this.fingerY(drag.y) - drag.y0 + scrolled);
  }

  /**
   * The finger, CLAMPED to the frame's box. Past the top or the bottom the
   * block rides that edge while the frame scrolls under it (owner,
   * 2026-09-10), rather than following the finger off the screen and
   * leaving neither the block nor its time in view.
   */
  private fingerY(clientY: number): number {
    const box = this.frame()?.nativeElement.getBoundingClientRect();
    // A box with no height is no box — a frame not yet laid out clamps nothing.
    return box && box.height > 0
      ? clamp(clientY, box.top, box.bottom)
      : clientY;
  }

  private readonly edge = edgeScrollerOf(
    ScrollAxis.Y,
    () => this.frame()?.nativeElement,
    () => this.followFinger(),
  );

  /**
   * A long press on Android is also a context menu, and it arrives at about
   * the moment a held finger has just lifted the block; with a gesture
   * pending or armed the menu is refused. A right-click has no gesture —
   * `beginDrag` bails on a non-primary button — and keeps its menu.
   */
  protected onContextMenu(event: Event): void {
    if (this.drag !== null) event.preventDefault();
  }

  private applyDelta(drag: DragState, dy: number): void {
    const moved = dy / drag.pxPerMinute;
    const snap = this.snapMinutes();
    const next =
      drag.dragGesture === EditCommand.Move
        ? this.moveTo(drag, snapTo(drag.startMinute + moved, snap))
        : drag.dragGesture === ResizeEdge.Start
          ? this.resizeStartTo(drag, snapTo(drag.startMinute + moved, snap))
          : this.resizeEndTo(drag, snapTo(drag.endMinute + moved, snap));
    const current = this.draft() ?? this.eventById(drag.id);
    if (
      current !== null &&
      current.startMinute === next.startMinute &&
      current.endMinute === next.endMinute
    ) {
      return;
    }
    this.publish(next);
    buzz(4);
  }

  private onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (drag === null || event.pointerId !== drag.pointerId) return;
    this.endDrag(drag);
    if (!drag.armed) return;
    // A drag that armed is never also a tap. Swallowed in the CAPTURE phase
    // so the block's own `(click)` never sees it.
    this.swallowNextClick();
    const final = this.draftState()?.draft ?? null;
    if (final === null) return;
    if (
      final.startMinute === drag.startMinute &&
      final.endMinute === drag.endMinute
    ) {
      return;
    }
    buzz(12);
    this.draftCommitted.emit({
      ...final,
      editCommand:
        drag.dragGesture === EditCommand.Move
          ? EditCommand.Move
          : EditCommand.Resize,
    });
  }

  /**
   * `pointercancel` is the iOS case nobody plans for — momentum scroll in an
   * ancestor fires it mid-gesture — and `lostpointercapture` without a
   * preceding `pointerup` is the same outcome by a different route.
   *
   * Both REVERT. Neither is a drop, and there is no third ending: a
   * half-finished time the barber did not choose must never survive.
   */
  private onPointerCancel(event: PointerEvent): void {
    const drag = this.drag;
    if (drag === null || event.pointerId !== drag.pointerId) return;
    this.endDrag(drag);
    if (!drag.armed) return;
    this.swallowNextClick();
    this.draftState.set(null);
    // Said out loud, because a caller that tracked every snap has to be told
    // the interval went back rather than being left on the last one.
    this.draftChanged.emit({
      id: drag.id,
      startMinute: drag.startMinute,
      endMinute: drag.endMinute,
    });
  }

  /**
   * Capture goes when the captured node leaves the document — which Angular
   * does to move a node — as well as when a gesture really ends. A block
   * still in the document with its gesture alive is the former: take the
   * pointer back and carry on. Anything else is the cancel it always was;
   * a release that follows `pointerup` or `pointercancel` finds no gesture
   * left and does nothing.
   */
  private onLostCapture(event: PointerEvent): void {
    const drag = this.drag;
    if (drag === null || event.pointerId !== drag.pointerId) return;
    if (drag.armed && drag.target.isConnected) {
      capturePointer(drag.target, drag.pointerId);
      return;
    }
    this.onPointerCancel(event);
  }

  /** A pending hold, dropped — on release, on cancel, and on travel. */
  private clearHold(drag: DragState): void {
    if (drag.hold !== null) {
      clearTimeout(drag.hold);
      drag.hold = null;
    }
  }

  private endDrag(drag: DragState): void {
    this.clearHold(drag);
    this.edge.stop();
    this.drag = null;
    this.gesture.set(null);
    this.detachPointer?.();
    releasePointer(drag.target, drag.pointerId);
  }

  /* ── Keyboard ──────────────────────────────────────────────────────── */

  protected onHandleKey(
    event: KeyboardEvent,
    edge: ResizeEdge,
    block: GridDraft,
  ): void {
    const bounds = this.handleBounds();
    if (bounds === null) return;
    const start = edge === ResizeEdge.Start;
    const at = start ? block.startMinute : block.endMinute;
    const to = this.keyTarget(
      event,
      at,
      start ? bounds.startMin : bounds.endMin,
      start ? bounds.startMax : bounds.endMax,
    );
    if (to === null) return;
    event.preventDefault();
    this.step(
      start ? this.resizeStartTo(block, to) : this.resizeEndTo(block, to),
      EditCommand.Resize,
    );
  }

  /**
   * The block's own vocabulary: the arrows slide the WHOLE interval, and the
   * duration is invariant because the move writes one number.
   *
   * No grab step. A block that has to be grabbed before the arrows work is a
   * mode, and this surface has a typed start field one tab away for anyone
   * who wants an absolute value instead of a nudge.
   */
  protected onBlockKey(event: KeyboardEvent, block: GridDraft): void {
    if (block.id !== this.editableId()) return;
    const { start, end } = this.extent();
    const duration = block.endMinute - block.startMinute;
    const to = this.keyTarget(event, block.startMinute, start, end - duration);
    if (to === null) return;
    event.preventDefault();
    this.step(this.moveTo(block, to), EditCommand.Move);
  }

  /** Where a key press wants to land, or `null` if the key means nothing. */
  private keyTarget(
    event: KeyboardEvent,
    at: number,
    min: number,
    max: number,
  ): number | null {
    const snap = this.snapMinutes();
    // Shift is the PRECISION escape, not an accelerator: a barber nudging a
    // start by a single minute is the case the quantum cannot serve.
    const step = event.shiftKey ? 1 : snap;
    switch (event.key) {
      case 'ArrowUp':
        return at - step;
      case 'ArrowDown':
        return at + step;
      case 'PageUp':
        return at - 60;
      case 'PageDown':
        return at + 60;
      case 'Home':
        return min;
      case 'End':
        return max;
      default:
        return null;
    }
  }

  /**
   * One keyboard step: a whole gesture, so it publishes AND commits.
   *
   * There is no release to wait for and no revert to offer — `Escape` on a
   * surface with no grab has nothing to cancel, and the draft is still a
   * draft until the sheet's own save.
   */
  private step(next: GridDraft, editCommand: GridCommit['editCommand']): void {
    const current = this.draft() ?? this.eventById(next.id);
    if (
      current !== null &&
      current.startMinute === next.startMinute &&
      current.endMinute === next.endMinute
    ) {
      return;
    }
    this.publish(next);
    this.draftCommitted.emit({ ...next, editCommand });
    buzz(4);
  }

  /* ── The arithmetic every path shares ──────────────────────────────── */

  private moveTo(origin: GridDraft, startMinute: number): GridDraft {
    const { start, end } = this.extent();
    const duration = origin.endMinute - origin.startMinute;
    // Only the DRAWN extent clamps a move: a collision and a shift boundary
    // are both permitted, and both are named instead. The landing is whole
    // (a snapped or stepped minute, whole bounds) and never before the
    // axis's first minute (≥ 0); the end keeps the block's length.
    const at = TrackMinute.ofProven(clamp(startMinute, start, end - duration));
    return {
      id: origin.id,
      startMinute: at,
      endMinute: TrackMinute.ofProven(at + duration),
    };
  }

  private resizeStartTo(origin: GridDraft, startMinute: number): GridDraft {
    const { start } = this.extent();
    const floor = this.minMinutes();
    return {
      id: origin.id,
      // A start dragged past the end CLAMPS; it never inverts. Whole, and
      // never before the axis's first minute (≥ 0).
      startMinute: TrackMinute.ofProven(
        clamp(startMinute, start, origin.endMinute - floor),
      ),
      endMinute: origin.endMinute,
    };
  }

  private resizeEndTo(origin: GridDraft, endMinute: number): GridDraft {
    const { end } = this.extent();
    const floor = this.minMinutes();
    return {
      id: origin.id,
      startMinute: origin.startMinute,
      // Whole, and never before the start plus the floor (≥ 1).
      endMinute: TrackMinute.ofProven(
        clamp(endMinute, origin.startMinute + floor, end),
      ),
    };
  }

  private publish(next: GridDraft): void {
    this.draftState.set({ draft: next, basis: this.basisFor(next) });
    this.draftChanged.emit(next);
  }

  /**
   * What the CALLER is currently saying about this block.
   *
   * Re-read whenever the held draft is spent, so a second gesture after the
   * caller answered the first measures itself against the answer rather than
   * against a basis that is now history.
   */
  private basisFor(fallback: GridDraft): GridDraft {
    const held = this.draftState();
    if (held !== null && this.draft() !== null) return held.basis;
    const live = this.eventById(fallback.id);
    return live === null
      ? fallback
      : {
          id: fallback.id,
          startMinute: live.startMinute,
          endMinute: live.endMinute,
        };
  }

  private eventById(id: string): GridEvent | null {
    for (const column of this.columns()) {
      for (const event of column.events) {
        if (event.id === id) return event;
      }
    }
    return null;
  }

  /**
   * Pixels per minute, MEASURED.
   *
   * Taken from the block's own box divided by the fraction of the extent it
   * was drawn at, which recovers the extent's full pixel height even when the
   * block is clipped by the window — the fraction is computed from the same
   * clipped span, so the two cancel.
   */
  private measurePxPerMinute(): number {
    const { minutes } = this.extent();
    const block = this.editableBlock();
    const height = block?.height ?? null;
    const element = block === null ? null : this.blockElement(block.id);
    if (element !== null && height !== null && height > 0) {
      const extentPx = element.getBoundingClientRect().height / height;
      if (extentPx > 0 && minutes > 0) return extentPx / minutes;
    }
    // Nothing editable yet (a page block about to lift): the column IS the
    // extent, at whatever the time scale makes it.
    const column = this.host.nativeElement.querySelector<HTMLElement>(
      '.staff-grid__column',
    );
    const columnPx = column?.getBoundingClientRect().height ?? 0;
    if (columnPx > 0 && minutes > 0) return columnPx / minutes;
    return FALLBACK_PX_PER_MINUTE;
  }

  private blockElement(id: string): HTMLElement | null {
    const nodes =
      this.host.nativeElement.querySelectorAll<HTMLElement>(
        '.staff-grid__event',
      );
    for (const node of nodes) {
      if (node.dataset['eventId'] === id) return node;
    }
    return null;
  }

  /* ── Plumbing ──────────────────────────────────────────────────────── */

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * The move and end listeners live on the DOCUMENT, for the life of one
   * gesture and no longer.
   *
   * Bound in the template they would fire on every pointer that crosses any
   * block — a change-detection pass per mouse move over a week grid, paid for
   * by every reader who is not dragging anything.
   */
  private listenForPointer(): void {
    if (this.detachPointer !== null) return;
    const doc = this.document;
    const move = (event: Event) => this.onPointerMove(event as PointerEvent);
    const up = (event: Event) => this.onPointerUp(event as PointerEvent);
    const cancel = (event: Event) =>
      this.onPointerCancel(event as PointerEvent);
    const lost = (event: Event) => this.onLostCapture(event as PointerEvent);
    /*
     * THE ONE MOMENT A PAN CAN STILL BE REFUSED (2026-09-10, an iPhone).
     *
     * `touch-action: pan-y` lets the browser scroll on this touch, and
     * nothing about pointer capture stops it: a captured pointer still
     * pans, and `pointermove` cannot be prevented. The FIRST `touchmove`
     * can — refused from a non-passive listener, the browser abandons the
     * pan for the rest of the touch. So once the hold has lifted the block
     * every touchmove is refused, and before it none is: a travelling
     * finger scrolls as it should. Until today the TEXT under the finger
     * was doing this by accident — iOS's selection long-press claimed the
     * held touch and the page stopped panning. Made unselectable, the
     * accident went, and a held finger that moved scrolled the frame.
     */
    const touch = (event: Event) => {
      if (this.drag?.armed && event.cancelable) event.preventDefault();
    };
    doc.addEventListener('pointermove', move, { passive: false });
    doc.addEventListener('touchmove', touch, { passive: false });
    doc.addEventListener('pointerup', up);
    doc.addEventListener('pointercancel', cancel);
    doc.addEventListener('lostpointercapture', lost);
    this.detachPointer = () => {
      doc.removeEventListener('pointermove', move);
      doc.removeEventListener('pointerup', up);
      doc.removeEventListener('pointercancel', cancel);
      doc.removeEventListener('lostpointercapture', lost);
      doc.removeEventListener('touchmove', touch);
      this.detachPointer = null;
    };
  }

  /** Eat the one `click` a finished drag leaves behind. */
  private swallowNextClick(): void {
    const doc = this.document;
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
    // A drag that ended off the block leaves no click behind; the listener
    // must not survive to eat the next real one.
    const timer = setTimeout(done, 0);
  }

  private watchFrameWidth(): void {
    const view = this.host.nativeElement.ownerDocument?.defaultView;
    if (!view) return;
    if (typeof view.ResizeObserver === 'function') {
      const observer = new view.ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? 0;
        // A box with no layout yet is not an answer; leave the standing one.
        if (width > 0) this.wideFrame.set(width >= WIDE_FRAME_PX);
        this.refreshOffscreen();
      });
      observer.observe(this.host.nativeElement);
      this.destroyRef.onDestroy(() => observer.disconnect());
      return;
    }
    const query = view.matchMedia?.(`(min-width: ${WIDE_FRAME_PX}px)`);
    if (!query) return;
    this.wideFrame.set(query.matches);
    const listener = (event: MediaQueryListEvent) =>
      this.wideFrame.set(event.matches);
    query.addEventListener?.('change', listener);
    this.destroyRef.onDestroy(() =>
      query.removeEventListener?.('change', listener),
    );
  }

  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');

  /**
   * A new time scale keeps the reader's HOUR: the day grows or shrinks
   * under them, so the scroll scales with it — without this a coarser
   * scale left the frame at the same pixel, hours later in the day.
   */
  private lastZoom: number | null = null;
  protected readonly keepHourOnZoom = effect(() => {
    const zoom = this.zoom();
    const previous = this.lastZoom;
    this.lastZoom = zoom;
    if (previous === null || previous === zoom) return;
    const frame = untracked(() => this.frame()?.nativeElement);
    if (frame === undefined) return;
    const top = frame.scrollTop;
    requestAnimationFrame(() => {
      frame.scrollTop = top * (zoom / previous);
    });
  });
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

  /**
   * Where the day should OPEN — now if today is on screen, else the first
   * working minute, else a plain 08:00.
   *
   * Now wins because a schedule is read to answer "what is happening", and on
   * today that answer is at the line. On any other day there is no "now" to
   * anchor to and the first shift is the next best thing.
   */
  private readonly revealMinute = computed(() => {
    const now = this.nowMinute();
    if (now !== null && this.columns().some((column) => column.isToday)) {
      return now;
    }
    const opens = this.columns()
      .flatMap((column) => column.open)
      .map((window) => window.startMinute);
    const roster = this.rosterStartMinute();
    if (opens.length > 0) return Math.min(...opens);
    return roster ?? 8 * 60;
  });

  /**
   * The reveal key this grid has already answered — `null` until the first
   * successful landing. The reveal used to be keyed on the set of column
   * ids, so every turn of the day re-revealed; it keys on `uiRevealKey` now
   * (2026-09-23, §6) — the mount and the reader's own jumps, nothing else.
   */
  private revealed: number | null = null;
  /** The edited block this frame has already centred on. Latched by id. */
  private centred: string | null = null;
  private centring = false;

  constructor() {
    // Field-initialised effects read as unused to the compiler; the
    // constructor is where an effect kept only for its side effect belongs.
    effect(() => this.revealWorkingDay());
    effect(() => this.centreOnEditable());
    this.watchFrameWidth();
    // A sheet dismissed mid-drag does not end the gesture — it ends the
    // component. The document listeners have to go with it.
    this.destroyRef.onDestroy(() => this.detachPointer?.());
  }

  private revealWorkingDay(): void {
    // Never in a frame. A frame keeps one column while its WINDOW moves, and
    // every scroll the reader made would be yanked back the moment the
    // window shifted under a drag. A frame that opens on its own block
    // scrolls itself, from the surface that knows which block that is.
    if (this.framed()) return;
    const key = this.uiRevealKey();
    // The extent is READ here so the effect wakes when the columns arrive:
    // a grid mounted while the day is still loading has no axis to land on.
    const { empty } = this.extent();
    if (empty || key === this.revealed) return;
    // Laid out but not measured yet (a hidden tab, a font still loading)?
    // `revealed` stays unset so the next pass tries again rather than
    // recording a scroll that never happened.
    if (this.landOn(this.revealMinute())) this.revealed = key;
  }

  /**
   * Scroll the frame so a minute lands a QUARTER down the box, not at its
   * top edge. `false` when the box cannot be measured yet.
   *
   * Flush to the top, "now" arrived with the whole morning already scrolled
   * away and nothing but shut hours below it — technically the right minute
   * and the wrong view of the day. A quarter leaves roughly two hours of
   * what just happened above the line, which is the window a shop is
   * actually still acting on (a running late, an unsettled visit), and
   * still gives three-quarters of the box to what is coming.
   *
   * Measured against the FIRST COLUMN's box, not the body's: the body wears
   * a padding above the tracks (room for the first hour label), and a
   * fraction of the padded height landed every minute a few pixels late.
   * The column's tracks are exactly the extent.
   */
  private landOn(minute: number, behavior: ScrollBehavior = 'auto'): boolean {
    const frame = this.frame()?.nativeElement;
    const body = this.body()?.nativeElement;
    const { start, minutes, empty } = this.extent();
    if (!frame || !body || empty) return false;
    const track =
      body.querySelector<HTMLElement>('.staff-grid__column') ?? body;
    const height = track.offsetHeight;
    if (height === 0) return false;
    const trackOffset =
      track.getBoundingClientRect().top - frame.getBoundingClientRect().top;
    const targetPx = ((minute - start) / minutes) * height;
    const top = Math.max(
      0,
      frame.scrollTop + trackOffset + targetPx - frame.clientHeight * 0.25,
    );
    if (behavior === 'auto') frame.scrollTop = top;
    else frame.scrollTo({ top, behavior });
    return true;
  }

  /**
   * THE FRAME OPENS ON ITS OWN BLOCK, CENTRED — the other half of the promise
   * `revealWorkingDay` makes when it refuses to scroll a frame.
   *
   * The window is the whole working day now, so the block is one screen of
   * many and landing at the window's origin would open the sheet on an empty
   * morning. Centred rather than a quarter down, unlike the page: the page
   * reveals a MOMENT ("now") with the past above it, and a frame reveals a
   * SUBJECT — equal context on both sides is what lets a barber see who is
   * before and after in one look.
   *
   * ⚠ **Tracked reads are exactly `uiEditableEventId` and `uiViewport`, and
   * that is load-bearing.** Centring on anything the draft touches — the
   * columns, the extent, the block's own interval — re-centres on every snap
   * of a drag: the block moves in pixels under a finger that has not moved,
   * the pointer handler reads a different minute from the same position and
   * publishes again. That is the feedback loop `frameWindow` already carries
   * a warning about in the editor, and it pins a CPU. The latch makes this
   * once per appointment; a drag never changes the appointment's id.
   */
  private centreOnEditable(): void {
    const id = this.uiEditableEventId();
    const framed = this.framed();
    if (!framed || id === null) return;
    untracked(() => this.scheduleCentre(id));
  }

  private scheduleCentre(id: string): void {
    if (this.centred === id || this.centring) return;
    this.centring = true;
    const view = this.host.nativeElement.ownerDocument?.defaultView;
    if (!view) {
      this.centring = false;
      return;
    }
    // BOUNDED, and that is the whole point of counting frames: the sheet
    // animates open, so the first passes measure a box that has no height
    // and no block in it yet. Ten frames is about a sixth of a second and
    // cannot outlive the transition — an unbounded retry here would be an
    // infinite loop wearing a requestAnimationFrame costume.
    let attempts = 0;
    const tick = (): void => {
      attempts += 1;
      if (this.applyCentre(id)) {
        this.centred = id;
        this.centring = false;
        return;
      }
      if (attempts >= 10) {
        this.centring = false;
        return;
      }
      view.requestAnimationFrame(tick);
    };
    view.requestAnimationFrame(tick);
  }

  /** `true` once the scroll actually happened; `false` asks for another frame. */
  private applyCentre(id: string, behavior: ScrollBehavior = 'auto'): boolean {
    // A gesture owns the scroll while it runs. Yanking the box mid-drag is
    // the one thing this must never do.
    if (this.gesture() !== null) return false;
    const frame = this.frame()?.nativeElement;
    const block = this.blockElement(id);
    if (!frame || !block || frame.clientHeight === 0) return false;

    const box = frame.getBoundingClientRect();
    const rect = block.getBoundingClientRect();
    // Relative to where the box is scrolled RIGHT NOW, so the arithmetic is
    // correct whatever a previous pass left behind — and clamped, because a
    // window shorter than the viewport has nowhere to scroll and an
    // unclamped write would land short of centre without saying so.
    const middle = rect.top - box.top + rect.height / 2;
    const top = clamp(
      frame.scrollTop + middle - frame.clientHeight / 2,
      0,
      frame.scrollHeight - frame.clientHeight,
    );
    // Smooth only on request — the first centring, under the sheet's own
    // open animation, must land at once.
    if (behavior === 'smooth' && typeof frame.scrollTo === 'function') {
      frame.scrollTo({ top, behavior });
    } else {
      frame.scrollTop = top;
    }
    return true;
  }
}

/**
 * The stretches of `[start, end)` that fall OUTSIDE this column's working
 * windows, as grid rows.
 *
 * Runs rather than per-slot cells: one shut morning is one element, so a
 * 96-slot day costs two or three boxes per column instead of ninety-six.
 * Windows are sorted and merged first — a caller with a split shift may hand
 * them over in any order, and an unsorted pair would carve a "closed" band
 * through the middle of an open day.
 */
function closedRows(
  open: readonly MinuteRun[],
  start: TrackMinute,
  end: TrackMinute,
): readonly ClosedRun[] {
  // CLAMPED to the drawn hours, sorted and merged in
  // `GridLayoutSystem.closedRuns` (`closedMinuteRuns`): a run is emitted as a
  // `grid-row` against the extent's own track, so a shift reaching outside
  // it — a lunch break at 13:00 while the frame draws 09:00–12:00 — must not
  // ask for rows the column does not have.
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
 *
 * Named in WORDS — `Иван · 10:35` — because the tone alone is a 7% tint that
 * a barber in a bright shop may not see at all, and the whole point of the
 * degradation is that a party across two chairs stays legible.
 */
function ghostBlocks(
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
 * Place a column's events on the minute track, side-by-side where they
 * genuinely overlap.
 *
 * Overlap is real here rather than defensive: a party is one appointment with
 * several seats, and in the day view two of those seats can sit in the same
 * chair's column back-to-back — but in the WEEK view, where a column is a day
 * and every chair is merged, simultaneous blocks are the normal case.
 */
/**
 * Qualify one block: what has gone, what is outside the shift, what collides.
 *
 * ORDER IS PAINT ORDER. `elapsed` is a flat wash and goes down first so the
 * two hatches read on top of it; a stretch that is both past and outside the
 * shift says both, which is the honest answer and the reason these are a list
 * rather than one state.
 */
function maskEvent(
  event: LaidEvent,
  runs: EventRuns,
  now: number | null,
): PlacedEvent {
  const span = event.endMinute - event.startMinute;
  if (span <= 0) return { ...event, masks: [], outside: false };
  /** A minute of the day → where it falls down this block, as 0–1. */
  const at = (minute: number): number => (minute - event.startMinute) / span;
  const run = (gridMask: GridMask, [from, to]: readonly [number, number]) =>
    ({ gridMask, from: at(from), to: at(to) }) satisfies EventMask;

  const masks: EventMask[] = [];
  if (now !== null && now > event.startMinute) {
    masks.push({
      gridMask: GridMask.Elapsed,
      from: 0,
      // Clamped, so a block that finished hours ago is wholly washed rather
      // than asking the renderer for 400% of its own height.
      to: Math.min(1, (now - event.startMinute) / span),
    });
  }

  // The padding beyond the services, at the end — a stretch, not a state,
  // and only when there is a real remainder to draw.
  const surplus = event.surplusMinutes ?? 0;
  if (surplus > 0 && surplus < span) {
    masks.push(
      run(GridMask.Surplus, [event.endMinute - surplus, event.endMinute]),
    );
  }

  // A carve-out is time taken OUT of the day; it is not a booking that can
  // run past closing, so the sweep gives it no outside runs. A gap is the
  // ABSENCE of a booking — never the other side of a collision.
  const closed = runs.outside;
  for (const shut of closed) {
    masks.push(run(GridMask.Closed, [shut.startMinutes, shut.endMinutes]));
  }
  for (const hit of runs.overlap) {
    masks.push(run(GridMask.Overlap, [hit.startMinutes, hit.endMinutes]));
  }
  return { ...event, masks, outside: closed.length > 0 };
}

function place(
  events: readonly GridEvent[],
  originMinute: number,
  endMinute: number,
  extentMinutes: number,
  placement: Placement,
  shortMinutes: number = SHORT_BLOCK_MINUTES,
  minuteDrawnId: string | null = null,
): readonly LaidEvent[] {
  const proportional = placement === Placement.Proportional;
  // Under a clamped window a block can sit entirely outside the drawn hours.
  // Dropped rather than clamped to a sliver: a zero-height box still takes
  // the minimum height and would advertise a booking at the edge that is not
  // there. Dropped BEFORE the packer runs, so an off-screen block cannot
  // narrow a lane on screen either.
  const visible = proportional
    ? events.filter(
        (event) =>
          event.endMinute > originMinute && event.startMinute < endMinute,
      )
    : events;
  const sorted = [...visible].sort((a, b) => a.startMinute - b.startMinute);
  // A cluster is a run of events that transitively overlap; lanes are only
  // ever shared within one, so a busy morning cannot narrow a quiet afternoon
  // (`GridLayoutSystem.lanes`, parallel to `sorted`).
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
  /*
   * IN THE CALLER'S ORDER, never the packer's. The packer sorts by start to
   * find clusters and lanes, and a template tracking its output moved a
   * block's DOM node every time a drag carried it past a neighbour's start —
   * and a node that leaves the document, even for the tick Angular takes to
   * reinsert it, loses its pointer capture. That was the drag that reverted
   * under a thumb the moment it crossed the visit above (owner, 2026-09-10,
   * "dropping doesn't work all the time"). The editor already lists the
   * edited block last, so its node stays where it is for the whole gesture.
   */
  const byId = new Map(placed.map((event) => [event.id, event] as const));
  return visible.flatMap((event) => {
    const laid = byId.get(event.id);
    return laid === undefined ? [] : [laid];
  });
}

/**
 * A block ROUNDED OUTWARD to the 15-minute track — the page grid's placement
 * since it shipped, untouched.
 *
 * The rounding is a feature at page scale: a slot is 28px, so a block that
 * met the minute exactly would sit a few pixels off the rules the eye is
 * already following. It is a defect at frame scale, which is what the other
 * branch exists for.
 */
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
    // +1: CSS grid lines are 1-based.
    row: `${startSlot + 1} / ${Math.max(startSlot + 2, endSlot + 1)}`,
    top: null,
    height: null,
  };
}

/**
 * A block placed by PERCENTAGE of the extent, so 10:05 draws at 10:05.
 *
 * Clamped to the drawn hours at both ends: a neighbour that starts before the
 * window shows the part of itself that is inside it, which is the truth —
 * the block continues, the frame does not.
 */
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
function fraction(value: number): number {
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

/* ── The geometry system's boundary (flatten pass) ────────────────────── */

/*
 * The track conversions (`trackStart`, `trackEnd`, `toMinuteRun`) are shared
 * with the chair timeline in `./minute-run.ts` (pass C, Y-16), which says
 * why they clamp onto the day.
 */

/** A laid block as the sweep reads it: its id, its tag and its stretch — one literal, one allocation. */
function toRunEvent(event: LaidEvent): RunEvent {
  return {
    id: event.id,
    gridEvent: event.gridEvent,
    startMinutes: trackStart(event.startMinute),
    endMinutes: trackEnd(event.endMinute),
  };
}
