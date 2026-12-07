import type { BrowserContext, CDPSession, Page } from '@playwright/test';
import type {
  Box,
  Finding,
  FindingPlace,
  FrameTiming,
  ProjectName,
} from './report';
import {
  describeStep,
  runSteps,
  type Step,
  type StepStart,
  type StepsRun,
} from './steps';

/**
 * THE DESIGN CHECK'S MEASURES, one function per measure. Each answers what
 * it found and never asserts; the sequence (`sequence.ts`) decides when each
 * runs. The page half of every measure is one library the measures install
 * on the page (`installLibrary`), so the keyboard walk keeps the elements it
 * met between Tab presses.
 *
 * Playwright is imported for its types only, and no Node global is named
 * (a picture is a PNG in base64, not a `Buffer`), so the unit spec
 * (`apps/web/src/testing/design-check-support.spec.ts`) loads this file as
 * it is and holds its pure arithmetic, `frameTimingOf` and `stepOf`.
 */

/** What a measure found. */
export interface Measured {
  readonly failures: readonly Finding[];
  readonly warnings: readonly Finding[];
}

/**
 * A fixed wait the measure itself asks for: the interval between two
 * samples, the settle after a scroll. Never a wait for a state.
 */
export async function waitMs(page: Page, ms: number): Promise<void> {
  // eslint-disable-next-line playwright/no-wait-for-timeout
  await page.waitForTimeout(ms);
}

// ── The page library ─────────────────────────────────────────────────────

/** A scroll container an element sat in, and its offsets then. */
interface ScrollOffsets {
  readonly element: Element;
  readonly left: number;
  readonly top: number;
}

/** One stop of the walk, kept on the page until the walk is judged. */
interface StopState {
  readonly element: Element;
  readonly scrollX: number;
  readonly scrollY: number;
  readonly scrollers: readonly ScrollOffsets[];
}

/** What the walk saw after one Tab press. */
type FocusRead =
  | { readonly focusRead: 'body' }
  /** Focus stayed on the date or time field the last press left it on: Tab moved to its next part. */
  | { readonly focusRead: 'same' }
  /** Focus came back to an earlier stop. */
  | { readonly focusRead: 'repeat' }
  | {
      readonly focusRead: 'stop';
      readonly index: number;
      readonly selector: string;
      /** The base's box when it took focus, in the viewport. */
      readonly box: Box;
      /** That box plus the window's and every scroll container's offsets. */
      readonly position: Box;
      /** False when no sampled point shows the stop. */
      readonly shown: boolean;
      /** The area the focus pictures compare, or `null` when none is in view. */
      readonly clip: Box | null;
    };

interface MeasuredRead {
  readonly selector: string;
  readonly box: Box;
  /** A stop, a reached member of a roving set, or what a stop points into. */
  readonly reached: boolean;
  /** Not in the page when the walk began: the walk may have passed its place before it came. */
  readonly late: boolean;
  /** Hidden when the walk ended (a touch bar's tool, once focus has left its field). */
  readonly hidden: boolean;
}

interface TargetRead {
  readonly missed: number;
  readonly box: Box | null;
}

interface ClipRead {
  readonly selector: string;
  readonly clipper: string;
  readonly deliberate: boolean;
  readonly box: Box;
}

interface TextRead {
  readonly sideways: {
    readonly scrollWidth: number;
    readonly clientWidth: number;
  } | null;
  readonly clipped: readonly ClipRead[];
}

interface MotionRead {
  readonly selector: string;
  readonly pseudoElement: string | null;
  readonly animation: string;
  readonly properties: readonly string[];
}

/** A long animation frame, as the page reports it (`long-animation-frame`). */
interface LoafEntry {
  readonly startTime: number;
  readonly duration: number;
  readonly blockingDuration: number;
  readonly renderStart: number;
  readonly scripts: readonly {
    readonly invoker: string;
    readonly invokerType: string;
    readonly duration: number;
    readonly forcedStyleAndLayoutDuration: number;
    readonly sourceURL: string;
  }[];
}

/** The fields of a `PerformanceLongAnimationFrameTiming` the frames measure reads. */
interface LoafTiming {
  readonly startTime: number;
  readonly duration: number;
  readonly blockingDuration?: number;
  readonly renderStart?: number;
  readonly scripts?: ArrayLike<{
    readonly invoker?: string;
    readonly invokerType?: string;
    readonly duration?: number;
    readonly forcedStyleAndLayoutDuration?: number;
    readonly sourceURL?: string;
  }>;
}

interface PageLibrary {
  /** Fixes the walk's scope and answers the walk's cap of Tab presses. */
  readonly begin: () => { readonly cap: number; readonly scope: string };
  readonly read: () => FocusRead;
  /** The measured elements, judged against the stops. */
  readonly endWalk: () => readonly MeasuredRead[];
  readonly blur: () => void;
  readonly restore: (index: number) => void;
  /** Scrolls a measured element's base to the centre; false for a link in running text, an element hidden now, or one the scroll leaves out of view. */
  readonly aimTarget: (index: number) => boolean;
  readonly readTarget: (index: number) => TargetRead;
  readonly growText: () => void;
  readonly readText: () => TextRead;
  readonly sampleMotion: () => void;
  readonly resampleMotion: (
    exact: readonly string[],
    prefixes: readonly string[],
  ) => readonly MotionRead[];
  readonly startFrames: () => void;
  readonly stopFrames: () => readonly LoafEntry[];
  readonly startTiming: () => void;
  readonly stopTiming: () => readonly number[];
  readonly finiteRunning: () => boolean;
}

interface LibraryHost {
  __designCheck?: PageLibrary;
  /** The measured elements, read over the DevTools protocol for their names. */
  __designCheckMeasured?: Element[];
}

/**
 * Installs the page library once per document. It runs in the page, so it
 * names nothing outside its own body.
 */
function installLibrary(): void {
  const host = window as unknown as LibraryHost;
  if (host.__designCheck !== undefined) return;

  const NATIVE =
    'a[href], button, input:not([type="hidden"]), select, textarea, summary, [contenteditable]:not([contenteditable="false"])';
  const WIDGET_ROLES = [
    'button',
    'link',
    'checkbox',
    'radio',
    'switch',
    'tab',
    'menuitem',
    'menuitemcheckbox',
    'menuitemradio',
    'option',
    'slider',
    'spinbutton',
    'textbox',
    'combobox',
    'searchbox',
    'treeitem',
    'gridcell',
  ];
  const POPUPS =
    '[role~="listbox"], [role~="grid"], [role~="tree"], [role~="menu"]';
  const POINTERS = ['aria-activedescendant', 'aria-controls', 'aria-owns'];
  /** Input types Chromium draws in parts, each part a Tab press while focus stays on the input. */
  const PARTED = ['date', 'datetime-local', 'month', 'time', 'week'];
  const UNREAD =
    '[data-visually-hidden], [inert], [aria-hidden="true"], textarea, select, option, script, style, noscript, template';

  const boxOf = (element: Element): Box => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  };

  const ownSelector = (element: Element): string | null => {
    const testId = element.getAttribute('data-testid');
    if (testId !== null && testId !== '') return `[data-testid="${testId}"]`;
    if (element.id !== '') return `#${CSS.escape(element.id)}`;
    return null;
  };

  /** Its test id, else its id, else a path of tag names from the nearest ancestor that has one. */
  const selectorOf = (element: Element): string => {
    const parts: string[] = [];
    for (
      let node: Element | null = element;
      node !== null;
      node = node.parentElement
    ) {
      const own = ownSelector(node);
      if (own !== null) {
        parts.unshift(own);
        break;
      }
      if (node === document.body || node === document.documentElement) {
        parts.unshift(node.localName);
        break;
      }
      let nth = 1;
      for (
        let sibling = node.previousElementSibling;
        sibling !== null;
        sibling = sibling.previousElementSibling
      ) {
        if (sibling.localName === node.localName) nth += 1;
      }
      parts.unshift(`${node.localName}:nth-of-type(${nth})`);
    }
    return parts.join(' > ');
  };

  /** The element, or its parent when its own box is under 4 × 4 px. */
  const baseOf = (element: Element): Element => {
    const rect = element.getBoundingClientRect();
    return rect.width < 4 && rect.height < 4 && element.parentElement !== null
      ? element.parentElement
      : element;
  };

  /**
   * The element's host: the nearest ancestor-or-self with a `ui-` class
   * that has no `__`, where an ancestor counts only when its box lies
   * within 24 px of the base's on every side. A sheet or a list around a
   * plain button is its container, not its host, so a bar inside the
   * sheet that covers the button never shows it; a box-less wrapper
   * (`display: contents`) has no box to compare and never counts.
   */
  const hostOf = (element: Element): Element | null => {
    const base = baseOf(element).getBoundingClientRect();
    for (
      let node: Element | null = element;
      node !== null;
      node = node.parentElement
    ) {
      const classes = Array.from(node.classList);
      if (
        !classes.some((name) => name.startsWith('ui-') && !name.includes('__'))
      )
        continue;
      if (node === element) return node;
      const rect = node.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (
        rect.left >= base.left - 24 &&
        rect.top >= base.top - 24 &&
        rect.right <= base.right + 24 &&
        rect.bottom <= base.bottom + 24
      )
        return node;
    }
    return null;
  };

  const isHidden = (element: Element): boolean => {
    if (
      !element.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      })
    ) {
      return true;
    }
    const rect = element.getBoundingClientRect();
    return rect.width === 0 || rect.height === 0;
  };

  const isInteractive = (element: Element): boolean => {
    if (element.matches(NATIVE)) return true;
    const role =
      (element.getAttribute('role') ?? '').trim().split(/\s+/)[0] ?? '';
    if (WIDGET_ROLES.includes(role)) return true;
    const tabindex = element.getAttribute('tabindex');
    return tabindex !== null && /^\s*\+?\d+\s*$/.test(tabindex);
  };

  let scope: Element = document.documentElement;
  const isSkipped = (element: Element): boolean =>
    element.matches(':disabled') ||
    element.getAttribute('aria-disabled') === 'true' ||
    isHidden(element) ||
    element.closest('[inert]') !== null ||
    element.closest('[aria-hidden="true"]') !== null ||
    !scope.contains(element);

  /** Five points along a side, inset by 2 px; the middle one on a side under 5 px. */
  const along = (start: number, size: number): number[] =>
    size < 5
      ? [start + size / 2]
      : [0, 1, 2, 3, 4].map((step) => start + 2 + (step * (size - 4)) / 4);

  /** Whether any point of a 5 × 5 grid over the base, inside the viewport, shows the stop. */
  const isShown = (stop: Element): boolean => {
    const base = baseOf(stop);
    const ui = hostOf(stop);
    const rect = base.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    for (const x of along(rect.left, rect.width)) {
      for (const y of along(rect.top, rect.height)) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit === null) continue;
        if (
          base.contains(hit) ||
          hit.contains(base) ||
          (ui !== null && ui.contains(hit))
        ) {
          return true;
        }
      }
    }
    return false;
  };

  /**
   * The area the focus pictures compare: the base, the host, up to two
   * ancestors above the outer of those two, each no more than 24 px larger
   * on any side than the box below it, and the nearest ancestor that draws
   * an outline now, with the outline's reach past its box (a row that rings
   * itself through `:has()` when the button in it takes focus); grown by
   * 8 px, clipped to the viewport, in whole pixels.
   */
  const focusArea = (stop: Element): Box | null => {
    const base = baseOf(stop);
    const ui = hostOf(stop);
    const rects: DOMRect[] = [base.getBoundingClientRect()];
    let outer: Element = base;
    if (ui !== null) {
      rects.push(ui.getBoundingClientRect());
      if (ui.contains(base)) outer = ui;
    }
    let below = outer.getBoundingClientRect();
    let taken = 0;
    for (
      let node = outer.parentElement;
      node !== null && taken < 2;
      node = node.parentElement
    ) {
      if (node === document.body || node === document.documentElement) break;
      const rect = node.getBoundingClientRect();
      // A box-less wrapper (`display: contents`) is passed through.
      if (rect.width === 0 || rect.height === 0) continue;
      const fits =
        rect.left >= below.left - 24 &&
        rect.top >= below.top - 24 &&
        rect.right <= below.right + 24 &&
        rect.bottom <= below.bottom + 24;
      if (!fits) break;
      rects.push(rect);
      below = rect;
      taken += 1;
    }
    for (
      let node = base.parentElement;
      node !== null &&
      node !== document.body &&
      node !== document.documentElement;
      node = node.parentElement
    ) {
      const style = getComputedStyle(node);
      const outline = parseFloat(style.outlineWidth) || 0;
      if (style.outlineStyle === 'none' || outline <= 0) continue;
      const rect = node.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const reach = Math.max(
        0,
        (parseFloat(style.outlineOffset) || 0) + outline,
      );
      rects.push(
        new DOMRect(
          rect.x - reach,
          rect.y - reach,
          rect.width + 2 * reach,
          rect.height + 2 * reach,
        ),
      );
      break;
    }
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    const left = Math.max(
      0,
      Math.floor(Math.min(...rects.map((r) => r.left)) - 8),
    );
    const top = Math.max(
      0,
      Math.floor(Math.min(...rects.map((r) => r.top)) - 8),
    );
    const right = Math.min(
      width,
      Math.ceil(Math.max(...rects.map((r) => r.right)) + 8),
    );
    const bottom = Math.min(
      height,
      Math.ceil(Math.max(...rects.map((r) => r.bottom)) + 8),
    );
    return right - left >= 1 && bottom - top >= 1
      ? { x: left, y: top, width: right - left, height: bottom - top }
      : null;
  };

  /** Every scroll container around an element, with its offsets now. */
  const scrollersOf = (element: Element): ScrollOffsets[] => {
    const scrolls = (value: string): boolean =>
      value === 'auto' || value === 'scroll' || value === 'hidden';
    const found: ScrollOffsets[] = [];
    for (
      let node = element.parentElement;
      node !== null && node !== document.documentElement;
      node = node.parentElement
    ) {
      const style = getComputedStyle(node);
      if (scrolls(style.overflowX) || scrolls(style.overflowY)) {
        found.push({
          element: node,
          left: node.scrollLeft,
          top: node.scrollTop,
        });
      }
    }
    return found;
  };

  /** The one element of a roving set that holds `tabindex="0"`, or `null` when the element is in none. */
  const rovingLeader = (element: Element): Element | null => {
    if (element.getAttribute('tabindex') !== '-1') return null;
    const role = element.getAttribute('role');
    for (
      let ancestor = element.parentElement;
      ancestor !== null;
      ancestor = ancestor.parentElement
    ) {
      const likes = Array.from(
        ancestor.getElementsByTagName(element.localName),
      ).filter((other) => other.getAttribute('role') === role);
      const leaders = likes.filter(
        (other) => other.getAttribute('tabindex') === '0',
      );
      if (leaders.length === 0) continue;
      const roving = likes.every((other) => {
        const value = other.getAttribute('tabindex');
        return value === '0' || value === '-1';
      });
      return roving && leaders.length === 1 ? (leaders[0] ?? null) : null;
    }
    return null;
  };

  let stops: StopState[] = [];
  /** Where the last press left focus, or `null` when it left it on the body. */
  let previous: Element | null = null;
  /** The elements in the page when the walk began. */
  let present = new WeakSet<Element>();
  let motion: Animation[] = [];
  let frames: LoafEntry[] = [];
  let observer: PerformanceObserver | null = null;
  let stamps: number[] = [];
  let ticking = false;

  const plainFrame = (entry: PerformanceEntry): LoafEntry => {
    const frame = entry as unknown as LoafTiming;
    return {
      startTime: frame.startTime,
      duration: frame.duration,
      blockingDuration: frame.blockingDuration ?? 0,
      renderStart: frame.renderStart ?? 0,
      scripts: Array.from(frame.scripts ?? []).map((script) => ({
        invoker: script.invoker ?? '',
        invokerType: script.invokerType ?? '',
        duration: script.duration ?? 0,
        forcedStyleAndLayoutDuration: script.forcedStyleAndLayoutDuration ?? 0,
        sourceURL: script.sourceURL ?? '',
      })),
    };
  };

  const measuredAt = (index: number): Element | undefined =>
    host.__designCheckMeasured?.[index];

  const library: PageLibrary = {
    begin: () => {
      scope = document.documentElement;
      for (
        let node = document.activeElement;
        node !== null;
        node = node.parentElement
      ) {
        if (node.matches('dialog:modal, [aria-modal="true"]')) {
          scope = node;
          break;
        }
      }
      stops = [];
      previous = null;
      present = new WeakSet();
      let focusable = 0;
      for (const element of Array.from(document.querySelectorAll('*'))) {
        present.add(element);
        if (!(element instanceof HTMLElement || element instanceof SVGElement))
          continue;
        if (element.tabIndex < 0) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) focusable += 1;
      }
      return {
        cap: 2 * focusable + 10,
        scope:
          scope === document.documentElement
            ? 'the document'
            : selectorOf(scope),
      };
    },

    read: () => {
      const active = document.activeElement;
      if (
        active === null ||
        active === document.body ||
        active === document.documentElement
      ) {
        previous = null;
        return { focusRead: 'body' };
      }
      // A date or time field takes one press per part while focus stays on
      // it. On anything else, a press that leaves focus where it was is a
      // repeat: a sheet's trap round one control holds focus there.
      if (
        active === previous &&
        active instanceof HTMLInputElement &&
        PARTED.includes(active.type)
      ) {
        return { focusRead: 'same' };
      }
      previous = active;
      if (stops.some((stop) => stop.element === active)) {
        return { focusRead: 'repeat' };
      }
      const scrollers = scrollersOf(active);
      stops.push({
        element: active,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        scrollers,
      });
      const box = boxOf(baseOf(active));
      const innerX = scrollers.reduce((sum, offsets) => sum + offsets.left, 0);
      const innerY = scrollers.reduce((sum, offsets) => sum + offsets.top, 0);
      return {
        focusRead: 'stop',
        index: stops.length - 1,
        selector: selectorOf(active),
        box,
        position: {
          x: box.x + window.scrollX + innerX,
          y: box.y + window.scrollY + innerY,
          width: box.width,
          height: box.height,
        },
        shown: isShown(active),
        clip: focusArea(active),
      };
    },

    endWalk: () => {
      const stopped = new Set(stops.map((stop) => stop.element));
      const measured: Element[] = stops.map((stop) => stop.element);
      for (const element of Array.from(scope.querySelectorAll('*'))) {
        if (stopped.has(element)) continue;
        if (!isInteractive(element) || isSkipped(element)) continue;
        measured.push(element);
      }
      host.__designCheckMeasured = measured;
      const named = new Set<string>();
      for (const stop of stopped) {
        for (const attribute of POINTERS) {
          for (const id of (stop.getAttribute(attribute) ?? '').split(/\s+/)) {
            if (id !== '') named.add(id);
          }
        }
      }
      const reached = (element: Element): boolean => {
        if (stopped.has(element)) return true;
        const leader = rovingLeader(element);
        if (leader !== null && stopped.has(leader)) return true;
        if (element.id !== '' && named.has(element.id)) return true;
        const popup = element.closest(POPUPS);
        return popup !== null && popup.id !== '' && named.has(popup.id);
      };
      return measured.map((element) => ({
        selector: selectorOf(element),
        box: boxOf(baseOf(element)),
        reached: reached(element),
        late: !present.has(element),
        hidden: isHidden(element),
      }));
    },

    blur: () => {
      const active = document.activeElement;
      if (active instanceof HTMLElement || active instanceof SVGElement) {
        active.blur();
      }
    },

    restore: (index) => {
      const stop = stops[index];
      if (stop === undefined) return;
      for (const offsets of stop.scrollers) {
        offsets.element.scrollTo({
          left: offsets.left,
          top: offsets.top,
          behavior: 'instant',
        });
      }
      window.scrollTo({
        left: stop.scrollX,
        top: stop.scrollY,
        behavior: 'instant',
      });
    },

    aimTarget: (index) => {
      const element = measuredAt(index);
      // Hidden now (a touch bar's tool once focus has left its field, a
      // list row's swipe action once the row has closed), it has no target
      // to point at.
      if (element === undefined || isHidden(element)) return false;
      if (
        element.localName === 'a' &&
        getComputedStyle(element).display === 'inline'
      ) {
        return false;
      }
      const base = baseOf(element);
      base.scrollIntoView({
        block: 'center',
        inline: 'center',
        behavior: 'instant',
      });
      // Out of view still (a skip link parked above the page until it
      // takes focus), it is no target for a pointer either.
      const rect = base.getBoundingClientRect();
      return (
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < document.documentElement.clientHeight &&
        rect.left < document.documentElement.clientWidth
      );
    },

    readTarget: (index) => {
      const element = measuredAt(index);
      if (element === undefined) return { missed: 8, box: null };
      const base = baseOf(element);
      const rect = base.getBoundingClientRect();
      const centreX = rect.left + rect.width / 2;
      const centreY = rect.top + rect.height / 2;
      let missed = 0;
      for (let step = 0; step < 8; step += 1) {
        const angle = (step * Math.PI) / 4;
        const hit = document.elementFromPoint(
          centreX + 21 * Math.cos(angle),
          centreY + 21 * Math.sin(angle),
        );
        if (hit === null || !base.contains(hit)) missed += 1;
      }
      return { missed, box: boxOf(base) };
    },

    growText: () => {
      document.documentElement.style.fontSize = '200%';
    },

    readText: () => {
      const page = document.scrollingElement ?? document.documentElement;
      const sideways =
        page.scrollWidth - page.clientWidth > 1
          ? { scrollWidth: page.scrollWidth, clientWidth: page.clientWidth }
          : null;
      const clipped: ClipRead[] = [];
      const listed = new Set<Element>();
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT,
      );
      for (
        let node = walker.nextNode();
        node !== null;
        node = walker.nextNode()
      ) {
        if (!/\S/.test(node.nodeValue ?? '')) continue;
        const parent = node.parentElement;
        if (parent === null || listed.has(parent)) continue;
        if (parent.closest(UNREAD) !== null || isHidden(parent)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = Array.from(range.getClientRects()).filter(
          (line) => line.width > 0 && line.height > 0,
        );
        if (lines.length === 0) continue;
        // Set from the text's element up to the ancestor that clips it.
        let ellipsis = false;
        let clamp = false;
        // Each axis is compared up to the first ancestor that scrolls on
        // it: a line past the edge of a box above that one is scrolled to,
        // not cut (a rounded card that hides its overflow around a list
        // that scrolls).
        let comparesX = true;
        let comparesY = true;
        for (
          let ancestor: Element | null = parent;
          ancestor !== null &&
          ancestor !== document.documentElement &&
          (comparesX || comparesY);
          ancestor = ancestor.parentElement
        ) {
          const style = getComputedStyle(ancestor);
          const declaresEllipsis = style.textOverflow === 'ellipsis';
          const declaresClamp = [
            style.getPropertyValue('-webkit-line-clamp'),
            style.getPropertyValue('line-clamp'),
          ].some((value) => value !== '' && value !== 'none');
          ellipsis ||= declaresEllipsis;
          clamp ||= declaresClamp;
          if (style.display === 'inline' || style.display === 'contents')
            continue;
          const clipX =
            comparesX &&
            (style.overflowX === 'hidden' || style.overflowX === 'clip');
          const clipY =
            comparesY &&
            (style.overflowY === 'hidden' || style.overflowY === 'clip');
          if (style.overflowX === 'auto' || style.overflowX === 'scroll')
            comparesX = false;
          if (style.overflowY === 'auto' || style.overflowY === 'scroll')
            comparesY = false;
          if (!clipX && !clipY) continue;
          const rect = ancestor.getBoundingClientRect();
          const left = rect.left + ancestor.clientLeft;
          const top = rect.top + ancestor.clientTop;
          const right = left + ancestor.clientWidth;
          const bottom = top + ancestor.clientHeight;
          // A closed fold, under 2 px on an axis, hides by design.
          const openX = clipX && right - left >= 2;
          const openY = clipY && bottom - top >= 2;
          // A line wholly outside is another page of a carousel; one that
          // crosses the edge by more than 1 px is cut.
          const crossesX =
            openX &&
            lines.some(
              (line) =>
                line.right > left &&
                line.left < right &&
                (line.left < left - 1 || line.right > right + 1),
            );
          const crossesY =
            openY &&
            lines.some(
              (line) =>
                line.bottom > top &&
                line.top < bottom &&
                (line.top < top - 1 || line.bottom > bottom + 1),
            );
          // A line clamp lays the lines it hides out below the box, wholly
          // outside it, and an ellipsis may draw nothing past the edge: under
          // either, the overflow the box that declares it holds says that it
          // cut, across for an ellipsis and down for a clamp. Only that box:
          // a carousel's track overflows by its other pages, whose titles
          // may each carry an ellipsis and fit.
          const clampedAway =
            openY && declaresClamp && lines.some((line) => line.top >= bottom);
          const cutX =
            openX &&
            declaresEllipsis &&
            ancestor.scrollWidth - ancestor.clientWidth > 1;
          const cutY =
            openY &&
            declaresClamp &&
            ancestor.scrollHeight - ancestor.clientHeight > 1;
          if (!(crossesX || crossesY || clampedAway || cutX || cutY)) continue;
          listed.add(parent);
          clipped.push({
            selector: selectorOf(parent),
            clipper: selectorOf(ancestor),
            deliberate: ellipsis || clamp,
            box: boxOf(parent),
          });
          break;
        }
      }
      return { sideways, clipped };
    },

    sampleMotion: () => {
      motion = document
        .getAnimations()
        .filter((animation) => animation.playState === 'running');
    },

    resampleMotion: (exact, prefixes) => {
      const running = new Set(
        document
          .getAnimations()
          .filter((animation) => animation.playState === 'running'),
      );
      const found: MotionRead[] = [];
      for (const animation of motion) {
        if (!running.has(animation)) continue;
        const effect = animation.effect;
        if (!(effect instanceof KeyframeEffect) || effect.target === null)
          continue;
        if (effect.target.hasAttribute('data-motion-essential')) continue;
        const moving = new Set<string>();
        for (const keyframe of effect.getKeyframes()) {
          for (const key of Object.keys(keyframe)) {
            if (
              exact.includes(key) ||
              prefixes.some((prefix) => key.startsWith(prefix))
            ) {
              moving.add(key);
            }
          }
        }
        if (moving.size === 0) continue;
        found.push({
          selector: selectorOf(effect.target),
          pseudoElement: effect.pseudoElement,
          animation:
            animation instanceof CSSAnimation
              ? animation.animationName
              : animation instanceof CSSTransition
                ? `transition of ${animation.transitionProperty}`
                : animation.id,
          properties: Array.from(moving),
        });
      }
      motion = [];
      return found;
    },

    startFrames: () => {
      frames = [];
      observer?.disconnect();
      observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) frames.push(plainFrame(entry));
      });
      observer.observe({ type: 'long-animation-frame', buffered: false });
    },

    stopFrames: () => {
      if (observer !== null) {
        for (const entry of observer.takeRecords())
          frames.push(plainFrame(entry));
        observer.disconnect();
        observer = null;
      }
      return frames;
    },

    startTiming: () => {
      stamps = [];
      ticking = true;
      const tick = (stamp: number): void => {
        if (!ticking) return;
        stamps.push(stamp);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },

    stopTiming: () => {
      ticking = false;
      return stamps;
    },

    finiteRunning: () =>
      document.getAnimations().some((animation) => {
        if (animation.playState !== 'running' || animation.effect === null)
          return false;
        return Number.isFinite(
          Number(animation.effect.getComputedTiming().endTime ?? Infinity),
        );
      }),
  };

  host.__designCheck = library;
}

/** Calls the page library, installing it first when the document is new. */
async function call<K extends keyof PageLibrary>(
  page: Page,
  method: K,
  ...args: Parameters<PageLibrary[K]>
): Promise<ReturnType<PageLibrary[K]>> {
  await page.evaluate(installLibrary);
  const answer: unknown = await page.evaluate(
    ({ name, values }) => {
      const library = (window as unknown as LibraryHost).__designCheck;
      if (library === undefined) {
        throw new Error('the design check library is not on this page');
      }
      const run = library[name] as (...parameters: unknown[]) => unknown;
      return run(...values);
    },
    { name: method, values: args as unknown[] },
  );
  return answer as ReturnType<PageLibrary[K]>;
}

/** The first line of an error, for a finding's message. */
export function firstLine(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return (text.split('\n').find((line) => line.trim() !== '') ?? text).trim();
}

// ── Reduced motion ───────────────────────────────────────────────────────

/** Keyframe keys that move or resize, as `getKeyframes()` spells them. */
const MOVING = [
  'transform',
  'translate',
  'rotate',
  'scale',
  'top',
  'right',
  'bottom',
  'left',
  'width',
  'height',
  'inlineSize',
  'blockSize',
  'minWidth',
  'maxWidth',
  'minHeight',
  'maxHeight',
  'minInlineSize',
  'maxInlineSize',
  'minBlockSize',
  'maxBlockSize',
  'gridTemplateRows',
  'gridTemplateColumns',
  'flexGrow',
  'flexBasis',
  'clipPath',
  'offsetDistance',
];

/** Families matched by their start: every `inset`, `margin`, `padding` and `background-position` key. */
const MOVING_FAMILIES = ['inset', 'margin', 'padding', 'backgroundPosition'];

/**
 * Two reads of `document.getAnimations()` 200 ms apart, under reduced
 * motion: an animation running in both that moves or resizes, on an
 * element not marked `data-motion-essential`, is a failure.
 */
export async function reducedMotionSample(
  page: Page,
  place: FindingPlace,
): Promise<Measured> {
  await call(page, 'sampleMotion');
  await waitMs(page, 200);
  const moving = await call(page, 'resampleMotion', MOVING, MOVING_FAMILIES);
  return {
    failures: moving.map((read) => ({
      ...place,
      check: 'reduced-motion',
      message: `${read.animation || 'an animation'} still moves under reduced motion (${read.properties.join(', ')})`,
      selector:
        read.pseudoElement === null
          ? read.selector
          : `${read.selector}${read.pseudoElement}`,
      detail: read,
    })),
    warnings: [],
  };
}

// ── The keyboard set ─────────────────────────────────────────────────────

/** Waits until the focused element and the window stop moving: focus scrolls it into view. */
async function settleFocus(page: Page): Promise<void> {
  let last = '';
  for (let poll = 0; poll < 25; poll += 1) {
    const now = await page.evaluate(() => {
      const rect = document.activeElement?.getBoundingClientRect();
      return rect === undefined
        ? `${window.scrollX},${window.scrollY}`
        : `${rect.x},${rect.y},${window.scrollX},${window.scrollY}`;
    });
    if (now === last) return;
    last = now;
    await waitMs(page, 40);
  }
}

/** How many device pixels differ by more than 16 in a channel, for each pair of pictures (PNG, in base64). */
async function changedPixels(
  context: BrowserContext,
  pairs: readonly { readonly focused: string; readonly rest: string }[],
): Promise<number[]> {
  if (pairs.length === 0) return [];
  const blank = await context.newPage();
  try {
    const counts: number[] = [];
    for (const { focused, rest } of pairs) {
      counts.push(
        await blank.evaluate(
          async ([first, second]) => {
            const decode = async (base64: string): Promise<ImageData> => {
              const bytes = Uint8Array.from(atob(base64), (char) =>
                char.charCodeAt(0),
              );
              const bitmap = await createImageBitmap(
                new Blob([bytes], { type: 'image/png' }),
                { colorSpaceConversion: 'none', premultiplyAlpha: 'none' },
              );
              const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
              const context2d = canvas.getContext('2d');
              if (context2d === null) throw new Error('no 2d canvas');
              context2d.drawImage(bitmap, 0, 0);
              return context2d.getImageData(0, 0, bitmap.width, bitmap.height);
            };
            const a = await decode(first);
            const b = await decode(second);
            if (a.width !== b.width || a.height !== b.height) {
              return Number.MAX_SAFE_INTEGER;
            }
            let changed = 0;
            for (let at = 0; at < a.data.length; at += 4) {
              for (let channel = 0; channel < 4; channel += 1) {
                const delta = Math.abs(
                  (a.data[at + channel] ?? 0) - (b.data[at + channel] ?? 0),
                );
                if (delta > 16) {
                  changed += 1;
                  break;
                }
              }
            }
            return changed;
          },
          [focused, rest] as const,
        ),
      );
    }
    return counts;
  } finally {
    await blank.close();
  }
}

/** The objects the names are read through, released once read. */
const NAMES_GROUP = 'design-check-names';

/** A DevTools session on the page that reads accessible names. */
async function namesSession(page: Page): Promise<CDPSession> {
  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('Accessibility.enable');
  return session;
}

/** One element's accessible name, from Chromium's accessibility tree. */
async function nameOf(session: CDPSession, objectId: string): Promise<string> {
  const { node } = await session.send('DOM.describeNode', { objectId });
  const { nodes } = await session.send('Accessibility.getPartialAXTree', {
    backendNodeId: node.backendNodeId,
    fetchRelatives: false,
  });
  const own =
    nodes.find((axNode) => axNode.backendDOMNodeId === node.backendNodeId) ??
    nodes[0];
  const value: unknown = own?.name?.value;
  return typeof value === 'string' ? value : '';
}

/** The accessible name of the element that holds focus. */
async function focusedName(session: CDPSession): Promise<string> {
  const { result } = await session.send('Runtime.evaluate', {
    expression: 'document.activeElement',
    returnByValue: false,
    objectGroup: NAMES_GROUP,
  });
  if (result.objectId === undefined) return '';
  const name = await nameOf(session, result.objectId);
  await session.send('Runtime.releaseObjectGroup', {
    objectGroup: NAMES_GROUP,
  });
  return name;
}

/** The accessible name of each measured element, from Chromium's accessibility tree. */
async function accessibleNames(page: Page): Promise<string[]> {
  const session = await namesSession(page);
  try {
    const { result } = await session.send('Runtime.evaluate', {
      expression: 'window.__designCheckMeasured',
      returnByValue: false,
      objectGroup: NAMES_GROUP,
    });
    if (result.objectId === undefined) return [];
    const { result: properties } = await session.send('Runtime.getProperties', {
      objectId: result.objectId,
      ownProperties: true,
    });
    const names: string[] = [];
    for (const property of properties) {
      if (!/^\d+$/.test(property.name)) continue;
      const objectId = property.value?.objectId;
      if (objectId === undefined) continue;
      names[Number(property.name)] = await nameOf(session, objectId);
    }
    await session.send('Runtime.releaseObjectGroup', {
      objectGroup: NAMES_GROUP,
    });
    return names;
  } finally {
    await session.detach();
  }
}

type WalkStop = Extract<FocusRead, { readonly focusRead: 'stop' }> & {
  /** The walk passed through the body just before this stop: it wrapped. */
  readonly afterBody: boolean;
  /** Its area, focused: a PNG in base64, or `null` when the area is out of view. */
  readonly picture: string | null;
};

/** The later stop lies out of reading order after the earlier one. */
function outOfOrder(before: Box, after: Box): boolean {
  const whollyAbove = after.y + after.height <= before.y;
  const startsRight = after.x >= before.x + before.width;
  const overlap =
    Math.min(before.y + before.height, after.y + after.height) -
    Math.max(before.y, after.y);
  const sameRow = overlap >= Math.min(before.height, after.height) / 2;
  return (whollyAbove && !startsRight) || (sameRow && after.x < before.x - 8);
}

/**
 * The keyboard set on the page as it stands: the walk (with the covered
 * check at each stop and its focused picture), focus visible, missed
 * controls, names, reading order and targets.
 */
export async function keyboardSet(
  page: Page,
  place: FindingPlace,
  deviceScaleFactor: number,
): Promise<Measured> {
  const failures: Finding[] = [];
  const warnings: Finding[] = [];

  // 1. The walk, and 2. covered, at each stop as it takes focus. A stop's
  // name (5.) is read there too, for a stop hidden by the end of the walk:
  // a touch bar's tools are hidden once focus has left their field, and a
  // hidden element has no name.
  const { cap } = await call(page, 'begin');
  const stops: WalkStop[] = [];
  const stopNames: string[] = [];
  let presses = 0;
  let bodies = 0;
  let afterBody = false;
  /** The last press that left focus on another control came back to an earlier stop. */
  let repeated = false;
  let wrapped = false;
  const session = await namesSession(page);
  try {
    while (presses < cap) {
      await page.keyboard.press('Tab');
      presses += 1;
      await settleFocus(page);
      const read = await call(page, 'read');
      if (read.focusRead === 'body') {
        bodies += 1;
        afterBody = true;
        if (bodies >= 2) {
          wrapped = true;
          break;
        }
        continue;
      }
      bodies = 0;
      // The next part of the date or time field focus was on.
      if (read.focusRead === 'same') continue;
      // Two in a row, the walk has come round. One alone is focus given back
      // to a stop it passed (the rich text editor's touch bar gives it back to
      // its text), and the next press moves on.
      if (read.focusRead === 'repeat') {
        if (repeated) {
          wrapped = true;
          break;
        }
        repeated = true;
        continue;
      }
      repeated = false;
      const picture =
        read.clip === null
          ? null
          : (
              await page.screenshot({
                clip: read.clip,
                animations: 'disabled',
                caret: 'hide',
              })
            ).toString('base64');
      stops.push({ ...read, afterBody, picture });
      stopNames.push(await focusedName(session));
      afterBody = false;
      if (!read.shown) {
        failures.push({
          ...place,
          check: 'covered',
          message: 'covered when it takes focus: no point of it shows',
          selector: read.selector,
          box: read.box,
        });
      }
    }
  } finally {
    await session.detach();
  }
  if (!wrapped) {
    failures.push({
      ...place,
      check: 'keyboard',
      message: `the walk reached its cap of ${cap} Tab presses without coming round; the last ten stops: ${stops
        .slice(-10)
        .map((stop) => stop.selector)
        .join(', ')}`,
      measured: presses,
      limit: cap,
    });
  }

  // 3. Focus visible: the same area, focused and at rest, by pixels.
  await call(page, 'blur');
  const pairs: { stop: WalkStop; focused: string; rest: string }[] = [];
  for (const stop of stops) {
    if (stop.picture === null || stop.clip === null) {
      failures.push({
        ...place,
        check: 'focus-visible',
        message: 'focus lands outside the viewport',
        selector: stop.selector,
        box: stop.box,
      });
      continue;
    }
    await call(page, 'restore', stop.index);
    await waitMs(page, 50);
    const rest = (
      await page.screenshot({
        clip: stop.clip,
        animations: 'disabled',
        caret: 'hide',
      })
    ).toString('base64');
    pairs.push({ stop, focused: stop.picture, rest });
  }
  const changed = await changedPixels(page.context(), pairs);
  const threshold = 20 * deviceScaleFactor * deviceScaleFactor;
  pairs.forEach(({ stop }, at) => {
    const count = changed[at] ?? 0;
    if (count >= threshold) return;
    failures.push({
      ...place,
      check: 'focus-visible',
      message: `focus does not show: ${count} device pixels change when it lands, under ${threshold} (20 CSS pixels)`,
      selector: stop.selector,
      box: stop.box,
      measured: count,
      limit: threshold,
    });
  });

  // 4. Missed and 5. names, over every measured element, read with nothing
  // focused: Chromium names a focused element that has no role from its
  // words, so a code block with `tabindex="0"` and no name would pass at its
  // stop. A stop hidden by now keeps the name it had as it took focus.
  const measured = await call(page, 'endWalk');
  const afterWalk = await accessibleNames(page);
  const names = measured.map(
    (element, at) =>
      (element.hidden ? stopNames.at(at) : undefined) ?? afterWalk.at(at) ?? '',
  );
  measured.forEach((element, at) => {
    const name = names[at] ?? '';
    if (!element.reached && !element.late) {
      failures.push({
        ...place,
        check: 'keyboard',
        message: `Tab never reaches ${element.selector} «${name}»`,
        selector: element.selector,
        name,
        box: element.box,
      });
    }
    if (name.trim() === '') {
      failures.push({
        ...place,
        check: 'names',
        message: 'no accessible name',
        selector: element.selector,
        box: element.box,
      });
    }
  });

  // 6. Reading order, a warning.
  for (let at = 1; at < stops.length; at += 1) {
    const before = stops[at - 1];
    const after = stops[at];
    if (before === undefined || after === undefined || after.afterBody)
      continue;
    if (!outOfOrder(before.position, after.position)) continue;
    warnings.push({
      ...place,
      check: 'reading-order',
      message: `focus moves from ${before.selector} back to ${after.selector}`,
      selector: after.selector,
      box: after.box,
      detail: { previous: before.selector },
    });
  }

  // 7. Targets, a warning: eight points on a 44 px circle round the centre.
  for (const [at, element] of measured.entries()) {
    if (!(await call(page, 'aimTarget', at))) continue;
    await waitMs(page, 50);
    const target = await call(page, 'readTarget', at);
    if (target.missed === 0) continue;
    warnings.push({
      ...place,
      check: 'targets',
      message: `${target.missed} of 8 points on a 44 px circle round its centre miss it`,
      selector: element.selector,
      name: names[at] ?? '',
      box: target.box ?? element.box,
      measured: 8 - target.missed,
      limit: 8,
    });
  }

  return { failures, warnings };
}

// ── 200% text ────────────────────────────────────────────────────────────

/**
 * The root's font size at 200%, last on its page: a page that scrolls
 * sideways fails, and so does text cut by an ancestor that hides its
 * overflow, unless an ellipsis or a line clamp cuts it on purpose.
 */
export async function text200(
  page: Page,
  place: FindingPlace,
): Promise<Measured> {
  await call(page, 'growText');
  await waitMs(page, 300);
  const read = await call(page, 'readText');
  const failures: Finding[] = [];
  const warnings: Finding[] = [];
  if (read.sideways !== null) {
    failures.push({
      ...place,
      check: 'text-200',
      message: 'the page scrolls sideways at 200% text',
      measured: read.sideways.scrollWidth,
      limit: read.sideways.clientWidth,
    });
  }
  for (const clip of read.clipped) {
    (clip.deliberate ? warnings : failures).push({
      ...place,
      check: 'text-200',
      message: clip.deliberate
        ? `text cut by an ellipsis or a line clamp at 200% text, inside ${clip.clipper}`
        : `text cut off at 200% text by ${clip.clipper}`,
      selector: clip.selector,
      box: clip.box,
      detail: { clipper: clip.clipper },
    });
  }
  return { failures, warnings };
}

// ── Motion: the tail, idle, frames and frame timing ──────────────────────

/**
 * After the steps: until every running animation with a finite end has
 * ended, or 2.5 s, then 500 ms more; in all at least `atLeastMs`.
 */
export async function tail(page: Page, atLeastMs = 0): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 2_500 && (await call(page, 'finiteRunning'))) {
    await waitMs(page, 100);
  }
  await waitMs(page, Math.max(500, atLeastMs - (Date.now() - started)));
}

/** A live page's idle: 6 s for the route's prefetches, then one idle callback (at most 2 s). */
export async function waitForIdle(page: Page): Promise<void> {
  await waitMs(page, 6_000);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestIdleCallback(() => resolve(), { timeout: 2_000 });
      }),
  );
}

/** Runs `measure` with the CPU slowed 4×, and at its own speed again after. */
async function throttled<T>(page: Page, measure: () => Promise<T>): Promise<T> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    return await measure();
  } finally {
    await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await session.detach();
  }
}

/** When a frame began and how long it lasted, on the page's clock (`performance.now()`). */
export interface FrameSpan {
  readonly startTime: number;
  readonly duration: number;
}

/** The step a frame belongs to: the last that began by its start, else the first that began before it ended. */
export function stepOf(
  started: readonly StepStart[],
  frame: FrameSpan,
): StepStart | null {
  const byStart = started.filter((step) => step.startedAtMs <= frame.startTime);
  return (
    byStart.at(-1) ??
    started.find(
      (step) => step.startedAtMs <= frame.startTime + frame.duration,
    ) ??
    null
  );
}

/** The frames limit: a long animation frame over 50 ms fails (owner, 2026-11-07). */
const LONG_FRAME_MS = 50;

/**
 * The frames pass: with the CPU slowed 4×, every long animation frame over
 * 50 ms during the steps and their tail is a failure, named by its step.
 */
export async function measureFrames(
  page: Page,
  steps: readonly Step[],
  place: FindingPlace,
): Promise<{ readonly found: Measured; readonly stepsRun: StepsRun }> {
  const { entries, stepsRun } = await throttled(page, async () => {
    await call(page, 'startFrames');
    const run = await runSteps(page, steps, place.project);
    await tail(page);
    return { entries: await call(page, 'stopFrames'), stepsRun: run };
  });
  const failures: Finding[] = [];
  for (const frame of entries) {
    if (frame.duration <= LONG_FRAME_MS) continue;
    const step = stepOf(stepsRun.started, frame);
    const target =
      step !== null && 'target' in step.step ? step.step.target : undefined;
    failures.push({
      ...place,
      check: 'frames',
      message: `a ${Math.round(frame.duration)} ms animation frame ${step === null ? 'before the first step' : `during ${describeStep(step)}`}, the CPU slowed 4×; the csp-smoke build has hashed chunks and no source maps, so a CPU profile on a development build names the function`,
      selector: target,
      measured: Math.round(frame.duration),
      limit: LONG_FRAME_MS,
      detail: {
        step: step === null ? null : describeStep(step),
        startTime: frame.startTime,
        duration: frame.duration,
        blockingDuration: frame.blockingDuration,
        renderMs:
          frame.renderStart > 0
            ? frame.startTime + frame.duration - frame.renderStart
            : 0,
        scripts: frame.scripts,
      },
    });
  }
  return { found: { failures, warnings: [] }, stepsRun };
}

/** The frame-timing figures of a run of frame timestamps, or `null` with fewer than two frames. */
export function frameTimingOf(stamps: readonly number[]): FrameTiming | null {
  const times: number[] = [];
  for (let at = 1; at < stamps.length; at += 1) {
    times.push((stamps[at] ?? 0) - (stamps[at - 1] ?? 0));
  }
  if (times.length < 2) return null;
  const sorted = [...times].sort((a, b) => a - b);
  const p95 = sorted[Math.ceil(0.95 * sorted.length) - 1] ?? 0;
  return {
    frames: times.length,
    p95Ms: Math.round(p95 * 10) / 10,
    over16_7: times.filter((time) => time > 16.7).length,
  };
}

/**
 * The frame-timing pass: the same window as the frames pass, with a
 * `requestAnimationFrame` loop from just before the first step to the end
 * of the tail. Warnings only (owner, 2026-12-03).
 */
export async function measureFrameTiming(
  page: Page,
  steps: readonly Step[],
  project: ProjectName,
): Promise<{
  readonly timing: FrameTiming | null;
  readonly stepsRun: StepsRun;
}> {
  return throttled(page, async () => {
    await call(page, 'startTiming');
    const stepsRun = await runSteps(page, steps, project);
    await tail(page);
    const stamps = await call(page, 'stopTiming');
    return { timing: frameTimingOf(stamps), stepsRun };
  });
}

/** The one frame-timing warning of a project, whatever its figures. */
export function frameTimingFinding(
  place: FindingPlace,
  timing: FrameTiming | null,
): Finding {
  return timing === null
    ? {
        ...place,
        check: 'frame-timing',
        message: 'not measured: fewer than two frames',
      }
    : {
        ...place,
        check: 'frame-timing',
        message: `${timing.frames} frames, 95th percentile ${timing.p95Ms} ms, ${timing.over16_7} over 16.7 ms, the CPU slowed 4×`,
        measured: timing.p95Ms,
        limit: 16.7,
      };
}
