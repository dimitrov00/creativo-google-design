import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  type TemplateRef,
  ViewEncapsulation,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { UiAvatar } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import {
  type UiForegroundStyle,
  UiTextDirective,
  UiVisuallyHiddenDirective,
  UiWeightDirective,
} from '@creativo/ui/modifiers';
import { ClockClosing, formatClock } from '@creativo/ui/wall-clock';
import {
  hollowStatus,
  StaffEventHead,
  type StaffEventLine,
} from '@creativo/features/shared/visits';
import {
  DRAG_THRESHOLD_PX,
  HOLD_MS,
  HOLD_SLOP_PX,
  OffscreenEdge,
  PlacementVerdict,
  type PlacementVerdictSlice,
  buzz,
  capturePointer,
  fill,
  placementSliceOf,
  releasePointer,
} from './grid-gesture';
import {
  AXIS_ORIGIN,
  type AllDayEntry,
  DAY_MINUTES,
  type GridColumn,
  type GridCommit,
  type GridDraft,
  type GridDragCopy,
  type GridEvent,
  type GridExtent,
  type GridPendingSlot,
  type GridSlotPick,
  GridViewport,
  type GridWindow,
  MINUTES_PER_SLOT,
  NO_DRAG_COPY,
  NOW_LABEL_CLEARANCE,
  Placement,
  type PlacedEvent,
  SHORT_BLOCK_MINUTES,
  closedRows,
  eventById,
  fraction,
  ghostBlocks,
  gridMaskWords,
  gridStatusWord,
  maskEvent,
  place,
  swallowNextClick,
  toRunEvent,
} from './grid-layout';
import { createGridDrag } from './grid-drag';
import { createGridViewport } from './grid-viewport';
import { toMinuteRun, trackStart } from './minute-run';
import { gridEventWords } from '../tag-words';
import { EditCommand, ResizeEdge } from '@creativo/domains/booking/components';
import { GridEvent as GridEventTag } from '@creativo/domains/scheduling/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  LocalDate,
  MinuteCount,
  type MinuteOfDay,
  TrackMinute,
} from '@creativo/domains/foundation/primitives';
import {
  type EventRuns,
  GridLayoutSystem,
  type MinuteRun,
} from '@creativo/domains/scheduling/systems';

export {
  gridStatusWord,
  type AllDayEntry,
  type GridColumn,
  type GridCommit,
  type GridDraft,
  type GridDragCopy,
  type GridEvent,
  type GridPendingSlot,
  type GridSlotPick,
  type GridWindow,
  type OpenWindow,
} from './grid-layout';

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
 * absent.
 */
@Component({
  selector: 'lib-staff-time-grid',
  imports: [
    NgTemplateOutlet,
    UiAvatar,
    UiIcon,
    UiTextDirective,
    UiVisuallyHiddenDirective,
    UiWeightDirective,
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
  host: {
    class: 'staff-grid',
    '[attr.data-spotlight]': 'uiSpotlit() === null ? null : ""',
  },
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
  /** The first rostered minute across the visible columns — where the axis is SCROLLED TO. */
  readonly rosterStartMinute = input<TrackMinute | null>(null);
  /** Are the blocks TARGETS, or just drawn? */
  readonly uiPickable = input(true);

  /** A block nobody can act on — inert, so it leaves the tab order and accessibility tree. */
  protected inertBlock(event: PlacedEvent): boolean {
    return !this.uiPickable() && event.id !== this.editableId();
  }

  /** Now on the shop's wall clock (`ShopNow.currentMinute`); draws the now-line when in extent. */
  readonly nowMinute = input<MinuteOfDay | null>(null);
  protected readonly nowLabel = computed(() => {
    const minute = this.nowMinute();
    return minute === null ? '' : formatClock(minute, ClockClosing.Wrap);
  });

  readonly zoneLabel = input<string>('');
  readonly allDay = input<Readonly<Record<string, readonly AllDayEntry[]>>>({});
  readonly allDayLabel = input<string>('');
  readonly allDayAlways = input(false);
  readonly uiColumnKind = input<'chairs' | 'dates'>('chairs');
  readonly uiRevealKey = input(0);
  /**
   * The blocks a notice's spotlight lights, by event id (notifications §6):
   * they wear the ring and land a third down the frame; every other block
   * recedes. `null` is no spotlight; empty, one whose blocks are not drawn
   * yet — the working day's reveal waits for it either way.
   */
  readonly uiSpotlit = input<readonly string[] | null>(null);
  readonly uiRegionLabel = input<string | null>(null);
  readonly uiPlacement = input<Placement>(Placement.Slots);
  readonly uiViewport = input<GridViewport>(GridViewport.Page);
  readonly uiWindow = input<GridWindow | null>(null);
  readonly uiSnapMinutes = input(15);
  readonly uiEditableEventId = input<string | null>(null);
  readonly uiEditable = input(false);
  readonly uiMinMinutes = input(10);
  readonly uiDragCopy = input<GridDragCopy>(NO_DRAG_COPY);
  readonly uiSlotPickable = input(false);
  readonly uiScaleMinutes = input(15);

  /** The page's zoom on the slot height — 1 at the default scale. */
  protected readonly zoom = computed(() =>
    this.framed() ? 1 : MINUTES_PER_SLOT / this.uiScaleMinutes(),
  );

  readonly uiSlotMinutes = input(30);
  readonly uiSlotSnapMinutes = input(15);
  readonly uiPendingSlot = input<GridPendingSlot | null>(null);
  readonly uiPendingTemplate = input<TemplateRef<unknown> | null>(null);
  readonly slotPicked = output<GridSlotPick>();
  readonly uiMovable = input<ReadonlySet<string> | null>(null);
  readonly uiReadOnly = input<ReadonlySet<string> | null>(null);
  readonly uiAllDayShut = input<ReadonlySet<string> | null>(null);

  readonly zonePicked = output<void>();
  readonly eventPicked = output<string>();
  readonly gapPicked = output<string>();
  readonly blockPicked = output<string>();
  readonly dayPicked = output<LocalDate>();
  readonly allDayPicked = output<string>();
  readonly allDayEntryPicked = output<{
    readonly columnId: string;
    readonly key: string;
  }>();
  readonly uiAllDayAction = input<string>('');
  readonly nowInView = output<boolean>();
  readonly draftChanged = output<GridDraft>();
  readonly draftCommitted = output<GridCommit>();

  /**
   * The visible span: midnight to midnight, snapped out to whole hours.
   */
  protected readonly extent = computed<GridExtent>(() => {
    const columns = this.columns();
    if (columns.length === 0) {
      return { start: AXIS_ORIGIN, end: AXIS_ORIGIN, minutes: 0, empty: true };
    }
    const ends = columns
      .flatMap((column) => column.events)
      .map((event) => event.endMinute);
    const window = this.uiWindow();
    if (window !== null) {
      const start = Math.max(0, Math.floor(window.startMinute / 60) * 60);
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
    const last = end - 60;
    const now = this.showsNow() ? this.nowMinute() : null;
    const out: {
      readonly key: number;
      readonly label: string;
      readonly nearNow: boolean;
    }[] = [];
    for (let at: number = start; at <= last; at += 60) {
      out.push({
        key: at,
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
      const shortMinutes = SHORT_BLOCK_MINUTES / this.zoom();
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
        ghosts: empty ? [] : ghostBlocks(ghosted, start, minutes),
        editable:
          editableId === null
            ? null
            : (placed.find((event) => event.id === editableId) ?? null),
      };
    });
  });

  protected readonly columnCap = computed(() =>
    this.framed() ? (this.wideFrame() ? 4 : 2) : Number.POSITIVE_INFINITY,
  );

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

  private readonly wideFrame = signal(false);

  /** The frame is a control inside a sheet rather than the page itself. */
  protected readonly framed = computed(
    () => this.uiViewport() === GridViewport.Framed,
  );

  protected readonly showsHead = computed(() => !this.framed());
  protected readonly showsChrome = computed(
    () => this.showsHead() || this.hasAllDay(),
  );

  /** A whole positive number of minutes — the pitch CSS is handed. */
  protected readonly snapMinutes = computed(() =>
    Math.max(1, Math.round(this.uiSnapMinutes())),
  );

  protected readonly showsNow = computed(
    () => this.nowOffset() !== null && this.columns().some((c) => c.isToday),
  );

  protected readonly nowFraction = computed(() => {
    const offset = this.nowOffset();
    return offset === null ? 0 : offset / 100;
  });

  protected readonly nowOffset = computed(() => {
    const now = this.nowMinute();
    const { start, end, empty } = this.extent();
    if (now === null || empty || now < start || now > end) return null;
    return ((now - start) / (end - start)) * 100;
  });

  protected readonly hasAllDay = computed(() => {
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

  protected readonly allDayPickable = computed(
    () => !this.framed() && this.uiPickable(),
  );

  protected allDayCellLabel(column: GridColumn): string {
    return [column.fullTitle ?? column.title, this.uiAllDayAction()]
      .filter((part) => part.length > 0)
      .join(', ');
  }

  protected pickDay(column: GridColumn): void {
    const day = LocalDate.parse(column.id);
    if (day.ok) this.dayPicked.emit(day.value);
  }

  /* ── Drawing a new event on blank time ─────────────────────────────── */

  private creating: {
    readonly columnId: string;
    readonly column: HTMLElement;
    readonly pointerId: number;
    readonly x0: number;
    readonly y0: number;
    readonly press: MinuteOfDay;
    readonly occupied: readonly MinuteRun[];
    readonly touch: boolean;
    hold: ReturnType<typeof setTimeout> | null;
    armed: boolean;
    detach: () => void;
  } | null = null;

  protected readonly drawnSlot = signal<GridPendingSlot | null>(null);

  protected onColumnDown(event: PointerEvent, column: GridColumn): void {
    if (!this.slotsPickable() || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('button, [data-pending]')) return;
    const element = event.currentTarget as HTMLElement;
    const press = this.minuteAt(element, event.clientY);
    if (press === null) return;
    const occupied = column.events
      .filter(
        (e) =>
          e.gridEvent !== GridEventTag.Gap &&
          e.bookingStatus !== BookingStatus.Cancelled,
      )
      .map(toMinuteRun);
    const move = (e: PointerEvent) => this.onCreateMove(e);
    const up = (e: PointerEvent) => this.onCreateUp(e);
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

  private drawTo(clientY: number): void {
    const draw = this.creating;
    if (draw === null) return;
    const nextRange = this.rangeOf(draw, this.minuteAt(draw.column, clientY));
    if (nextRange !== null) this.drawnSlot.set(nextRange);
  }

  private rangeOf(
    draw: NonNullable<StaffTimeGrid['creating']>,
    finger: MinuteOfDay | null,
  ): GridPendingSlot | null {
    const grain = MinuteCount.of(this.slotSnap());
    const span = MinuteCount.of(this.uiSlotMinutes());
    if (!grain.ok || !span.ok) return null;
    const { start, end } = this.extent();
    const matched = GridLayoutSystem.drawnRange(
      draw.press,
      finger,
      draw.occupied,
      toMinuteRun({ startMinute: start, endMinute: end }),
      grain.value,
      span.value,
    );
    return matched === null
      ? null
      : {
          columnId: draw.columnId,
          startMinute: TrackMinute.ofProven(matched.startMinutes),
          endMinute: TrackMinute.ofProven(matched.endMinutes),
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
    swallowNextClick(this.document);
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

  private slotSnap(): number {
    return Math.max(5, this.uiSlotSnapMinutes());
  }

  private minuteAt(column: HTMLElement, clientY: number): MinuteOfDay | null {
    const box = column.getBoundingClientRect();
    const { start, minutes } = this.extent();
    if (box.height <= 0 || minutes <= 0) return null;
    const at = start + ((clientY - box.top) / box.height) * minutes;
    return trackStart(TrackMinute.ofProven(Math.max(0, Math.floor(at))));
  }

  protected readonly slotsPickable = computed(
    () => this.uiSlotPickable() && !this.framed() && this.uiPickable(),
  );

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

  protected allDayOpens(key: string): boolean {
    return this.allDayPickable() && this.uiAllDayShut()?.has(key) !== true;
  }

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

  private readonly draftState = signal<{
    readonly draft: GridDraft;
    readonly basis: GridDraft;
  } | null>(null);

  protected readonly draft = computed<GridDraft | null>(() => {
    const held = this.draftState();
    if (held === null) return null;
    const live = eventById(this.columns(), held.draft.id);
    if (live === null) return null;
    const answered =
      live.startMinute !== held.basis.startMinute ||
      live.endMinute !== held.basis.endMinute;
    return answered ? null : held.draft;
  });

  protected readonly dropSpentDraft = effect(() => {
    const held = this.draftState();
    if (held === null || this.dragCtrl.gesture() !== null) return;
    const live = eventById(this.columns(), held.draft.id);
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

  /** Set a dropped block down WHERE IT WAS DROPPED while its save is on the way. */
  setDown(): void {
    this.liftedId.set(null);
  }

  protected readonly minMinutes = computed(() =>
    Math.max(1, Math.round(this.uiMinMinutes())),
  );

  /** The two handles' edges, for the template's calls. */
  protected readonly ResizeEdge = ResizeEdge;

  /** The editable block AS PLACED — draft applied, laned, boxed. */
  protected readonly editableBlock = computed(() => {
    for (const column of this.placedColumns()) {
      if (column.editable !== null) return column.editable;
    }
    return null;
  });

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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');
  private readonly body = viewChild<ElementRef<HTMLElement>>('body');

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

  private readonly dragCtrl = createGridDrag({
    host: this.host,
    document: this.document,
    frame: () => this.frame()?.nativeElement,
    columns: this.columns,
    framed: this.framed,
    uiMovable: this.uiMovable,
    editableKey: this.editableId,
    editableBlock: this.editableBlock,
    extent: this.extent,
    snapStep: this.snapMinutes,
    minSpan: this.minMinutes,
    handleBounds: this.handleBounds,
    draft: this.draft,
    draftState: this.draftState,
    lifted: this.liftedId,
    emitDraftChanged: (next) => this.draftChanged.emit(next),
    emitDraftCommitted: (commit) => this.draftCommitted.emit(commit),
  });

  private readonly viewportCtrl = createGridViewport({
    host: this.host,
    destroyRef: this.destroyRef,
    frame: () => this.frame()?.nativeElement,
    body: () => this.body()?.nativeElement,
    framed: this.framed,
    showsNow: this.showsNow,
    nowMinute: this.nowMinute,
    editableEventKey: this.uiEditableEventId,
    revealCounter: this.uiRevealKey,
    spotlit: this.uiSpotlit,
    extent: this.extent,
    revealMinute: this.revealMinute,
    gesture: this.dragCtrl.gesture,
    wideFrame: this.wideFrame,
    emitNowInView: (visible) => this.nowInView.emit(visible),
  });

  protected readonly dragging = this.dragCtrl.dragging;
  protected readonly moving = this.dragCtrl.moving;
  protected readonly draggingEdge = this.dragCtrl.draggingEdge;
  protected readonly offscreen = this.viewportCtrl.offscreen;
  /** The edges, for the template's arrow. */
  protected readonly OffscreenEdge = OffscreenEdge;

  protected onFrameScroll(): void {
    this.viewportCtrl.onFrameScroll();
  }

  protected readonly revealKeyboardEvent =
    this.viewportCtrl.revealKeyboardEvent;

  /** Back to the present — «Към сега» on a day already today. */
  scrollToNow(behavior: ScrollBehavior = 'smooth'): void {
    this.viewportCtrl.scrollToNow(behavior);
  }

  /** Focus the region without scrolling it. */
  focusFrame(): void {
    this.viewportCtrl.focusFrame();
  }

  /** Lands the spotlit block once it is drawn (`grid-viewport.ts`). */
  protected readonly spotlitWatch = afterRenderEffect(() => {
    this.placedColumns();
    const ids = this.uiSpotlit();
    untracked(() => this.viewportCtrl.revealSpotlit(ids));
  });

  /** Re-measured after every render that could have moved the block. */
  protected readonly offscreenWatch = afterRenderEffect(() => {
    this.placedColumns();
    this.uiEditableEventId();
    untracked(() => this.viewportCtrl.refreshOffscreen());
  });

  private readonly subjectBlock = computed(() => {
    const id = this.uiEditableEventId();
    if (id === null) return null;
    for (const column of this.placedColumns()) {
      const hit = column.placed.find((event) => event.id === id);
      if (hit) return hit;
    }
    return null;
  });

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

  /** The edited block back to the middle of the picture. */
  recenter(behavior?: ScrollBehavior): void {
    this.viewportCtrl.recenter(behavior);
  }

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
      const column = this.placedColumns().find((c) => c.editable !== null);
      return placementSliceOf(
        block,
        column === undefined ? [] : [column],
        this.minMinutes(),
      );
    },
  );

  protected readonly readoutTone = computed<UiForegroundStyle | null>(() => {
    const verdict = this.draftVerdict();
    if (verdict === null) return null;
    return verdict.placementVerdict === PlacementVerdict.Outside
      ? 'warning'
      : 'destructive';
  });

  protected readonly readoutAnchor = computed(() => {
    const gesture = this.dragCtrl.gesture();
    const block = this.editableBlock();
    if (gesture === null || block === null) return null;
    if (block.top === null || block.height === null) return null;
    return gesture === ResizeEdge.Start
      ? { fraction: block.top + block.height, side: 'below' as const }
      : { fraction: block.top, side: 'above' as const };
  });

  protected readonly readoutText = computed(() => {
    const gesture = this.dragCtrl.gesture();
    const block = this.editableBlock();
    if (gesture === null || block === null) return '';
    const length = this.lengthText(block.endMinute - block.startMinute);
    if (gesture === EditCommand.Move) {
      return `${formatClock(block.startMinute, ClockClosing.Wrap)} – ${formatClock(block.endMinute, ClockClosing.Wrap)} · ${length}`;
    }
    const edge =
      gesture === ResizeEdge.Start ? block.startMinute : block.endMinute;
    return `${formatClock(edge, ClockClosing.Wrap)} · ${length}`;
  });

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

  protected onHandleDown(
    event: PointerEvent,
    edge: ResizeEdge,
    block: GridDraft,
  ): void {
    this.dragCtrl.onHandleDown(event, edge, block);
  }

  protected onBlockDown(event: PointerEvent, block: GridDraft): void {
    this.dragCtrl.onBlockDown(event, block);
  }

  protected onContextMenu(event: Event): void {
    this.dragCtrl.onContextMenu(event);
  }

  protected onHandleKey(
    event: KeyboardEvent,
    edge: ResizeEdge,
    block: GridDraft,
  ): void {
    this.dragCtrl.onHandleKey(event, edge, block);
  }

  protected onBlockKey(event: KeyboardEvent, block: GridDraft): void {
    this.dragCtrl.onBlockKey(event, block);
  }

  /** A new time scale keeps the reader's HOUR. */
  protected readonly keepHourOnZoom = effect(() => {
    this.viewportCtrl.syncZoom(this.zoom());
  });

  constructor() {
    effect(() => this.viewportCtrl.revealWorkingDay());
    effect(() => this.viewportCtrl.centreOnEditable());
    this.viewportCtrl.watchFrameWidth();
    this.destroyRef.onDestroy(() => {
      this.dragCtrl.destroy();
      this.endCreate();
    });
  }
}
