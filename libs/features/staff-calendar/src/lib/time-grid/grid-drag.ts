import {
  type ElementRef,
  type Signal,
  type WritableSignal,
  computed,
  signal,
} from '@angular/core';
import { EditCommand, ResizeEdge } from '@creativo/domains/booking/components';
import { TrackMinute } from '@creativo/domains/foundation/primitives';
import {
  DRAG_THRESHOLD_PX,
  type DragGesture,
  HOLD_MS,
  HOLD_SLOP_PX,
  ScrollAxis,
  buzz,
  capturePointer,
  clamp,
  edgeScrollerOf,
  releasePointer,
  snapTo,
} from './grid-gesture';
import {
  type DragState,
  FALLBACK_PX_PER_MINUTE,
  type GridColumn,
  type GridCommit,
  type GridDraft,
  type GridExtent,
  type PlacedEvent,
  blockElement,
  eventById,
  swallowNextClick,
} from './grid-layout';

export interface GridDragDeps {
  readonly host: ElementRef<HTMLElement>;
  readonly document: Document;
  readonly frame: () => HTMLElement | undefined;
  readonly columns: Signal<readonly GridColumn[]>;
  readonly framed: Signal<boolean>;
  readonly uiMovable: Signal<ReadonlySet<string> | null>;
  readonly editableKey: Signal<string | null>;
  readonly editableBlock: Signal<PlacedEvent | null>;
  readonly extent: Signal<GridExtent>;
  readonly snapStep: Signal<number>;
  readonly minSpan: Signal<number>;
  readonly handleBounds: Signal<{
    readonly startMin: number;
    readonly startMax: number;
    readonly endMin: number;
    readonly endMax: number;
  } | null>;
  readonly draft: Signal<GridDraft | null>;
  readonly draftState: WritableSignal<{
    readonly draft: GridDraft;
    readonly basis: GridDraft;
  } | null>;
  readonly lifted: WritableSignal<string | null>;
  readonly emitDraftChanged: (next: GridDraft) => void;
  readonly emitDraftCommitted: (commit: GridCommit) => void;
}

export interface GridDragController {
  readonly gesture: Signal<DragGesture | null>;
  readonly dragging: Signal<boolean>;
  readonly moving: Signal<boolean>;
  readonly draggingEdge: Signal<ResizeEdge | null>;
  readonly onHandleDown: (
    event: PointerEvent,
    edge: ResizeEdge,
    block: GridDraft,
  ) => void;
  readonly onBlockDown: (event: PointerEvent, block: GridDraft) => void;
  readonly onContextMenu: (event: Event) => void;
  readonly onHandleKey: (
    event: KeyboardEvent,
    edge: ResizeEdge,
    block: GridDraft,
  ) => void;
  readonly onBlockKey: (event: KeyboardEvent, block: GridDraft) => void;
  readonly destroy: () => void;
}

/**
 * Pointer drag/resize/touch-lift and keyboard nudge controller for
 * `StaffTimeGrid`.
 */
export function createGridDrag(deps: GridDragDeps): GridDragController {
  /** Which gesture is live, if any. Drives `[data-dragging]`/`[data-moving]`. */
  const gesture = signal<DragGesture | null>(null);
  const dragging = computed(() => gesture() !== null);
  const moving = computed(() => gesture() === EditCommand.Move);
  /** Which handle is under the finger — so only that one lights up. */
  const draggingEdge = computed<ResizeEdge | null>(() => {
    const active = gesture();
    return active === ResizeEdge.Start || active === ResizeEdge.End
      ? active
      : null;
  });

  let drag: DragState | null = null;
  let detachPointer: (() => void) | null = null;

  /** A pending hold, dropped — on release, on cancel, and on travel. */
  const clearHold = (state: DragState): void => {
    if (state.hold !== null) {
      clearTimeout(state.hold);
      state.hold = null;
    }
  };

  /** Measure vertical pixels per minute for pointer delta conversion. */
  const measurePxPerMinute = (): number => {
    const { minutes } = deps.extent();
    const block = deps.editableBlock();
    const height = block?.height ?? null;
    const element =
      block === null ? null : blockElement(deps.host.nativeElement, block.id);
    if (element !== null && height !== null && height > 0) {
      const extentPx = element.getBoundingClientRect().height / height;
      if (extentPx > 0 && minutes > 0) return extentPx / minutes;
    }
    const column = deps.host.nativeElement.querySelector<HTMLElement>(
      '.staff-grid__column',
    );
    const columnPx = column?.getBoundingClientRect().height ?? 0;
    if (columnPx > 0 && minutes > 0) return columnPx / minutes;
    return FALLBACK_PX_PER_MINUTE;
  };

  /**
   * What the CALLER is currently saying about this block.
   */
  const basisFor = (fallback: GridDraft): GridDraft => {
    const held = deps.draftState();
    if (held !== null && deps.draft() !== null) return held.basis;
    const live = eventById(deps.columns(), fallback.id);
    return live === null
      ? fallback
      : {
          id: fallback.id,
          startMinute: live.startMinute,
          endMinute: live.endMinute,
        };
  };

  const publish = (next: GridDraft): void => {
    deps.draftState.set({ draft: next, basis: basisFor(next) });
    deps.emitDraftChanged(next);
  };

  const moveTo = (origin: GridDraft, startMinute: number): GridDraft => {
    const { start, end } = deps.extent();
    const duration = origin.endMinute - origin.startMinute;
    const at = TrackMinute.ofProven(clamp(startMinute, start, end - duration));
    return {
      id: origin.id,
      startMinute: at,
      endMinute: TrackMinute.ofProven(at + duration),
    };
  };

  const resizeStartTo = (origin: GridDraft, startMinute: number): GridDraft => {
    const { start } = deps.extent();
    const floor = deps.minSpan();
    return {
      id: origin.id,
      startMinute: TrackMinute.ofProven(
        clamp(startMinute, start, origin.endMinute - floor),
      ),
      endMinute: origin.endMinute,
    };
  };

  const resizeEndTo = (origin: GridDraft, endMinute: number): GridDraft => {
    const { end } = deps.extent();
    const floor = deps.minSpan();
    return {
      id: origin.id,
      startMinute: origin.startMinute,
      endMinute: TrackMinute.ofProven(
        clamp(endMinute, origin.startMinute + floor, end),
      ),
    };
  };

  /**
   * The finger, CLAMPED to the frame's box.
   */
  const fingerY = (clientY: number): number => {
    const box = deps.frame()?.getBoundingClientRect();
    return box && box.height > 0
      ? clamp(clientY, box.top, box.bottom)
      : clientY;
  };

  const applyDelta = (state: DragState, dy: number): void => {
    const moved = dy / state.pxPerMinute;
    const snap = deps.snapStep();
    const next =
      state.dragGesture === EditCommand.Move
        ? moveTo(state, snapTo(state.startMinute + moved, snap))
        : state.dragGesture === ResizeEdge.Start
          ? resizeStartTo(state, snapTo(state.startMinute + moved, snap))
          : resizeEndTo(state, snapTo(state.endMinute + moved, snap));
    const current = deps.draft() ?? eventById(deps.columns(), state.id);
    if (
      current !== null &&
      current.startMinute === next.startMinute &&
      current.endMinute === next.endMinute
    ) {
      return;
    }
    publish(next);
    buzz(4);
  };

  /**
   * The frame scrolled itself under a resting finger: the block follows the
   * finger's CONTENT position.
   */
  const followFinger = (): void => {
    const state = drag;
    const frame = deps.frame();
    if (state === null || !state.armed || !frame) return;
    const scrolled = frame.scrollTop - state.scrollTop0;
    applyDelta(state, fingerY(state.y) - state.y0 + scrolled);
  };

  const edge = edgeScrollerOf(ScrollAxis.Y, deps.frame, followFinger);

  const endDrag = (state: DragState): void => {
    clearHold(state);
    edge.stop();
    drag = null;
    gesture.set(null);
    detachPointer?.();
    releasePointer(state.target, state.pointerId);
  };

  /**
   * Lift the block: from here the gesture is an edit and the browser gets
   * none of it.
   */
  const arm = (event?: PointerEvent): void => {
    const state = drag;
    if (state === null || state.armed) return;
    state.armed = true;
    clearHold(state);
    if (state.lift) deps.lifted.set(state.id);
    event?.preventDefault();
    event?.stopPropagation();
    capturePointer(state.target, state.pointerId);
    gesture.set(state.dragGesture);
    buzz(10);
  };

  const onPointerMove = (event: PointerEvent): void => {
    const state = drag;
    if (state === null || event.pointerId !== state.pointerId) return;
    const scrolled =
      (deps.frame()?.scrollTop ?? state.scrollTop0) - state.scrollTop0;
    const dy = fingerY(event.clientY) - state.y0 + scrolled;
    if (!state.armed) {
      if (state.touch) {
        const travelled =
          Math.abs(event.clientY - state.y0) >= HOLD_SLOP_PX ||
          Math.abs(event.clientX - state.x0) >= HOLD_SLOP_PX;
        if (travelled) endDrag(state);
        return;
      }
      if (Math.abs(dy) < DRAG_THRESHOLD_PX) return;
      arm(event);
    }
    if (event.cancelable) event.preventDefault();
    state.y = event.clientY;
    applyDelta(state, dy);
    edge.update(event.clientY);
  };

  const onPointerUp = (event: PointerEvent): void => {
    const state = drag;
    if (state === null || event.pointerId !== state.pointerId) return;
    endDrag(state);
    if (!state.armed) return;
    swallowNextClick(deps.document);
    const final = deps.draftState()?.draft ?? null;
    if (final === null) return;
    if (
      final.startMinute === state.startMinute &&
      final.endMinute === state.endMinute
    ) {
      return;
    }
    buzz(12);
    deps.emitDraftCommitted({
      ...final,
      editCommand:
        state.dragGesture === EditCommand.Move
          ? EditCommand.Move
          : EditCommand.Resize,
    });
  };

  const onPointerCancel = (event: PointerEvent): void => {
    const state = drag;
    if (state === null || event.pointerId !== state.pointerId) return;
    endDrag(state);
    if (!state.armed) return;
    swallowNextClick(deps.document);
    deps.draftState.set(null);
    deps.emitDraftChanged({
      id: state.id,
      startMinute: state.startMinute,
      endMinute: state.endMinute,
    });
  };

  const onLostCapture = (event: PointerEvent): void => {
    const state = drag;
    if (state === null || event.pointerId !== state.pointerId) return;
    if (state.armed && state.target.isConnected) {
      capturePointer(state.target, state.pointerId);
      return;
    }
    onPointerCancel(event);
  };

  /**
   * The move and end listeners live on the DOCUMENT, for the life of one
   * gesture and no longer.
   */
  const listenForPointer = (): void => {
    if (detachPointer !== null) return;
    const doc = deps.document;
    const move = (event: Event) => onPointerMove(event as PointerEvent);
    const up = (event: Event) => onPointerUp(event as PointerEvent);
    const cancel = (event: Event) => onPointerCancel(event as PointerEvent);
    const lost = (event: Event) => onLostCapture(event as PointerEvent);
    const touch = (event: Event) => {
      if (drag?.armed && event.cancelable) event.preventDefault();
    };
    doc.addEventListener('pointermove', move, { passive: false });
    doc.addEventListener('touchmove', touch, { passive: false });
    doc.addEventListener('pointerup', up);
    doc.addEventListener('pointercancel', cancel);
    doc.addEventListener('lostpointercapture', lost);
    detachPointer = () => {
      doc.removeEventListener('pointermove', move);
      doc.removeEventListener('pointerup', up);
      doc.removeEventListener('pointercancel', cancel);
      doc.removeEventListener('lostpointercapture', lost);
      doc.removeEventListener('touchmove', touch);
      detachPointer = null;
    };
  };

  const beginDrag = (
    event: PointerEvent,
    dragGesture: DragGesture,
    block: GridDraft,
    armed: boolean,
    lift = false,
  ): void => {
    if (event.button !== 0) return;
    const target = event.currentTarget as HTMLElement | null;
    if (target === null) return;
    const touch = event.pointerType === 'touch';
    drag = {
      id: block.id,
      dragGesture,
      pointerId: event.pointerId,
      y0: event.clientY,
      x0: event.clientX,
      y: event.clientY,
      touch,
      hold: null,
      scrollTop0: deps.frame()?.scrollTop ?? 0,
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      pxPerMinute: measurePxPerMinute(),
      target,
      armed: false,
      lift,
    };
    listenForPointer();

    if (touch) {
      drag.hold = setTimeout(() => arm(), HOLD_MS);
      return;
    }
    if (lift) drag.hold = setTimeout(() => arm(), HOLD_MS);
    if (armed) arm(event);
  };

  /** Where a key press wants to land, or `null` if the key means nothing. */
  const keyTarget = (
    event: KeyboardEvent,
    at: number,
    min: number,
    max: number,
  ): number | null => {
    const snap = deps.snapStep();
    const delta = event.shiftKey ? 1 : snap;
    switch (event.key) {
      case 'ArrowUp':
        return at - delta;
      case 'ArrowDown':
        return at + delta;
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
  };

  /** One keyboard step: a whole gesture, so it publishes AND commits. */
  const step = (
    next: GridDraft,
    editCommand: GridCommit['editCommand'],
  ): void => {
    const current = deps.draft() ?? eventById(deps.columns(), next.id);
    if (
      current !== null &&
      current.startMinute === next.startMinute &&
      current.endMinute === next.endMinute
    ) {
      return;
    }
    publish(next);
    deps.emitDraftCommitted({ ...next, editCommand });
    buzz(4);
  };

  return {
    gesture: gesture.asReadonly(),
    dragging,
    moving,
    draggingEdge,
    onHandleDown: (event, resizeEdge, block) => {
      beginDrag(event, resizeEdge, block, true);
    },
    onBlockDown: (event, block) => {
      if (block.id !== deps.editableKey()) {
        if (deps.framed() || !deps.uiMovable()?.has(block.id)) return;
        beginDrag(event, EditCommand.Move, block, false, true);
        return;
      }
      if (deps.editableBlock()?.top === null) return;
      beginDrag(event, EditCommand.Move, block, false);
    },
    onContextMenu: (event) => {
      if (drag !== null) event.preventDefault();
    },
    onHandleKey: (event, resizeEdge, block) => {
      const bounds = deps.handleBounds();
      if (bounds === null) return;
      const start = resizeEdge === ResizeEdge.Start;
      const at = start ? block.startMinute : block.endMinute;
      const to = keyTarget(
        event,
        at,
        start ? bounds.startMin : bounds.endMin,
        start ? bounds.startMax : bounds.endMax,
      );
      if (to === null) return;
      event.preventDefault();
      step(
        start ? resizeStartTo(block, to) : resizeEndTo(block, to),
        EditCommand.Resize,
      );
    },
    onBlockKey: (event, block) => {
      if (block.id !== deps.editableKey()) return;
      const { start, end } = deps.extent();
      const duration = block.endMinute - block.startMinute;
      const to = keyTarget(event, block.startMinute, start, end - duration);
      if (to === null) return;
      event.preventDefault();
      step(moveTo(block, to), EditCommand.Move);
    },
    destroy: () => {
      if (drag !== null) clearHold(drag);
      edge.stop();
      detachPointer?.();
    },
  };
}
