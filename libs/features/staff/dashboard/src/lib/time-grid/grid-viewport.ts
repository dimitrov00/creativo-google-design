import {
  type DestroyRef,
  type ElementRef,
  type Signal,
  type WritableSignal,
  signal,
  untracked,
} from '@angular/core';
import type { MinuteOfDay } from '@creativo/domains/foundation/primitives';
import { type DragGesture, OffscreenEdge, clamp } from './grid-gesture';
import { type GridExtent, WIDE_FRAME_PX, blockElement } from './grid-layout';

export interface GridViewportDeps {
  readonly host: ElementRef<HTMLElement>;
  readonly destroyRef: DestroyRef;
  readonly frame: () => HTMLElement | undefined;
  readonly body: () => HTMLElement | undefined;
  readonly framed: Signal<boolean>;
  readonly showsNow: Signal<boolean>;
  readonly nowMinute: Signal<MinuteOfDay | null>;
  readonly editableEventKey: Signal<string | null>;
  readonly revealCounter: Signal<number>;
  /** The spotlight's block ids — `null` when none stands (`uiSpotlit`). */
  readonly spotlit: Signal<readonly string[] | null>;
  readonly extent: Signal<GridExtent>;
  readonly revealMinute: Signal<number>;
  readonly gesture: Signal<DragGesture | null>;
  readonly wideFrame: WritableSignal<boolean>;
  readonly emitNowInView: (visible: boolean) => void;
}

export interface GridViewportController {
  readonly offscreen: Signal<OffscreenEdge | null>;
  readonly onFrameScroll: () => void;
  readonly refreshOffscreen: () => void;
  readonly scrollToNow: (behavior?: ScrollBehavior) => void;
  readonly focusFrame: () => void;
  readonly revealKeyboardEvent: (target: EventTarget | null) => void;
  readonly recenter: (behavior?: ScrollBehavior) => void;
  readonly watchFrameWidth: () => void;
  readonly revealWorkingDay: () => void;
  readonly revealSpotlit: (ids: readonly string[] | null) => void;
  readonly centreOnEditable: () => void;
  readonly syncZoom: (zoom: number) => void;
}

/**
 * Scroll positioning, reveal/centre latching, offscreen indicator, now-in-view
 * emission, zoom scroll preservation, and frame-width observation for
 * `StaffTimeGrid`.
 */
export function createGridViewport(
  deps: GridViewportDeps,
): GridViewportController {
  /**
   * Which edge the edited block has gone past, if any — `before` above the
   * picture, `after` below.
   */
  const offscreen = signal<OffscreenEdge | null>(null);
  /** The last answer given to `nowInView`, so the page hears changes only. */
  let nowSeen: boolean | null = null;
  let lastZoom: number | null = null;
  /** The reveal key this grid has already answered — `null` until the first landing. */
  let revealed: number | null = null;
  /** The edited block this frame has already centred on. Latched by id. */
  let centred: string | null = null;
  let centring = false;
  /** The spotlit blocks this frame has landed on, latched by their ids. */
  let lit: string | null = null;
  let lighting = false;

  const stillMotion = (): boolean =>
    deps.host.nativeElement.ownerDocument?.defaultView?.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches ?? false;

  /**
   * The page's own question, asked in the frame's existing scroll path
   * rather than by a second observer: is the present inside the box?
   */
  const refreshNowInView = (frame: HTMLElement | undefined): void => {
    let next = true;
    if (frame && deps.showsNow()) {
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
    if (nowSeen === next) return;
    nowSeen = next;
    deps.emitNowInView(next);
  };

  const refreshOffscreen = (): void => {
    const id = deps.editableEventKey();
    const frame = deps.frame();
    const block =
      id === null ? null : blockElement(deps.host.nativeElement, id);
    let next: OffscreenEdge | null = null;
    if (deps.framed() && frame && block) {
      const box = frame.getBoundingClientRect();
      const rect = block.getBoundingClientRect();
      if (box.height > 0) {
        if (rect.bottom <= box.top) next = OffscreenEdge.Before;
        else if (rect.top >= box.bottom) next = OffscreenEdge.After;
      }
    }
    if (offscreen() !== next) offscreen.set(next);
    if (!deps.framed()) refreshNowInView(frame);
  };

  /**
   * Scroll the frame so a minute lands a QUARTER down the box, not at its
   * top edge. `false` when the box cannot be measured yet.
   */
  const landOn = (
    minute: number,
    behavior: ScrollBehavior = 'auto',
  ): boolean => {
    const frame = deps.frame();
    const body = deps.body();
    const { start, minutes, empty } = deps.extent();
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
  };

  /** `true` once the scroll actually happened; `false` asks for another frame. */
  const applyCentre = (
    id: string,
    behavior: ScrollBehavior = 'auto',
  ): boolean => {
    if (deps.gesture() !== null) return false;
    const frame = deps.frame();
    const block = blockElement(deps.host.nativeElement, id);
    if (!frame || !block || frame.clientHeight === 0) return false;

    const box = frame.getBoundingClientRect();
    const rect = block.getBoundingClientRect();
    const middle = rect.top - box.top + rect.height / 2;
    const top = clamp(
      frame.scrollTop + middle - frame.clientHeight / 2,
      0,
      frame.scrollHeight - frame.clientHeight,
    );
    if (behavior === 'smooth' && typeof frame.scrollTo === 'function') {
      frame.scrollTo({ top, behavior });
    } else {
      frame.scrollTop = top;
    }
    return true;
  };

  const scheduleCentre = (id: string): void => {
    if (centred === id || centring) return;
    centring = true;
    const view = deps.host.nativeElement.ownerDocument?.defaultView;
    if (!view) {
      centring = false;
      return;
    }
    let attempts = 0;
    const tick = (): void => {
      attempts += 1;
      if (applyCentre(id)) {
        centred = id;
        centring = false;
        return;
      }
      if (attempts >= 10) {
        centring = false;
        return;
      }
      view.requestAnimationFrame(tick);
    };
    view.requestAnimationFrame(tick);
  };

  /**
   * Scroll the frame so the spotlit block's top sits a THIRD down the box
   * and — where chairs page sideways — its column is in view past the
   * pinned rail; then hand it focus. `false` asks for another frame.
   */
  const landOnBlock = (ids: readonly string[]): boolean => {
    const frame = deps.frame();
    if (!frame || frame.clientHeight === 0 || deps.gesture() !== null) {
      return false;
    }
    let block: HTMLElement | null = null;
    for (const id of ids) {
      block ??= blockElement(deps.host.nativeElement, id);
    }
    if (!block) return false;
    const box = frame.getBoundingClientRect();
    const rect = block.getBoundingClientRect();
    frame.scrollTop = clamp(
      frame.scrollTop + rect.top - box.top - frame.clientHeight / 3,
      0,
      frame.scrollHeight - frame.clientHeight,
    );
    const rail = parseFloat(getComputedStyle(frame).scrollPaddingInlineStart);
    const start = box.left + (Number.isFinite(rail) ? rail : 0);
    if (rect.left < start || rect.right > box.right) {
      frame.scrollLeft = clamp(
        frame.scrollLeft + rect.left - start,
        0,
        frame.scrollWidth - frame.clientWidth,
      );
    }
    block.focus({ preventScroll: true });
    return true;
  };

  const scheduleLight = (ids: readonly string[], key: string): void => {
    const view = deps.host.nativeElement.ownerDocument?.defaultView;
    if (lighting || !view) return;
    lighting = true;
    let attempts = 0;
    const tick = (): void => {
      attempts += 1;
      if (landOnBlock(ids)) {
        lit = key;
        // The working day's reveal is answered: the spotlight's landing
        // stands for it, so ending the spotlight moves nothing.
        revealed = untracked(deps.revealCounter);
      } else if (attempts < 10) {
        view.requestAnimationFrame(tick);
        return;
      }
      lighting = false;
    };
    view.requestAnimationFrame(tick);
  };

  return {
    offscreen: offscreen.asReadonly(),
    onFrameScroll: () => {
      refreshOffscreen();
    },
    refreshOffscreen,
    scrollToNow: (behavior: ScrollBehavior = 'smooth') => {
      const now = deps.nowMinute();
      if (now === null || !deps.showsNow()) return;
      landOn(now, stillMotion() ? 'auto' : behavior);
    },
    // Apply the frame's scroll padding for Tab stops under the sticky
    // dates or toolbar. A pointer press must leave the drag origin still.
    revealKeyboardEvent: (target) => {
      if (
        deps.framed() ||
        !(target instanceof HTMLElement) ||
        !target.matches(':focus-visible')
      )
        return;
      target.scrollIntoView?.({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant',
      });
    },
    focusFrame: () => {
      deps.frame()?.focus({ preventScroll: true });
    },
    recenter: (behavior?: ScrollBehavior) => {
      const id = deps.editableEventKey();
      if (id === null) return;
      applyCentre(id, behavior ?? (stillMotion() ? 'auto' : 'smooth'));
    },
    watchFrameWidth: () => {
      const view = deps.host.nativeElement.ownerDocument?.defaultView;
      if (!view) return;
      if (typeof view.ResizeObserver === 'function') {
        const observer = new view.ResizeObserver((entries) => {
          const width = entries[0]?.contentRect.width ?? 0;
          if (width > 0) deps.wideFrame.set(width >= WIDE_FRAME_PX);
          refreshOffscreen();
        });
        observer.observe(deps.host.nativeElement);
        deps.destroyRef.onDestroy(() => observer.disconnect());
        return;
      }
      const query = view.matchMedia?.(`(min-width: ${WIDE_FRAME_PX}px)`);
      if (!query) return;
      deps.wideFrame.set(query.matches);
      const listener = (event: MediaQueryListEvent) =>
        deps.wideFrame.set(event.matches);
      query.addEventListener?.('change', listener);
      deps.destroyRef.onDestroy(() =>
        query.removeEventListener?.('change', listener),
      );
    },
    revealWorkingDay: () => {
      // A spotlight lands the frame on its own block (notifications §6).
      if (deps.framed() || deps.spotlit() !== null) return;
      const key = deps.revealCounter();
      const { empty } = deps.extent();
      if (empty || key === revealed) return;
      if (landOn(deps.revealMinute())) revealed = key;
    },
    revealSpotlit: (ids) => {
      if (ids === null) {
        lit = null;
        return;
      }
      const key = ids.join(' ');
      if (ids.length === 0 || key === lit) return;
      scheduleLight(ids, key);
    },
    centreOnEditable: () => {
      const id = deps.editableEventKey();
      const framed = deps.framed();
      if (!framed || id === null) return;
      untracked(() => scheduleCentre(id));
    },
    syncZoom: (zoom: number) => {
      const previous = lastZoom;
      lastZoom = zoom;
      if (previous === null || previous === zoom) return;
      const frame = untracked(() => deps.frame());
      if (frame === undefined) return;
      const top = frame.scrollTop;
      requestAnimationFrame(() => {
        frame.scrollTop = top * (zoom / previous);
      });
    },
  };
}
