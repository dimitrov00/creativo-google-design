import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { UiTextDirective } from '@creativo/ui/foundations';

/** One named piece of the element on the stage. */
export interface ScAnatomyPart {
  /** A CSS selector for the piece, inside the projected content. */
  readonly target: string;
  readonly label: string;
  readonly note?: string;
  /** Which side of the element its number stands on. Above by default. */
  readonly side?: 'top' | 'bottom';
  /** Where along the piece the leader lands, 0 (start) to 1 (end). */
  readonly at?: number;
}

/** One dimension drawn beside a piece, with its live pixel figure. */
export interface ScAnatomyMeasure {
  readonly target: string;
  /** `block` measures the height, `inline` the width. */
  readonly axis: 'inline' | 'block';
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface Pin {
  readonly n: number;
  /** Where the number stands. */
  readonly x: number;
  readonly y: number;
  /** Where its leader lands on the piece. */
  readonly tx: number;
  readonly ty: number;
  /** The leader as a hairline: its length and its turn about (x, y). */
  readonly reach: number;
  readonly angle: number;
  readonly box: Box;
}

interface Rule {
  /** The dimension line and its two end caps. */
  readonly bars: readonly Box[];
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly axis: 'inline' | 'block';
}

const PIN_REACH = 34;
const PIN_GAP = 30;
const RULE_OFFSET = 14;
const RULE_CAP = 5;
const HAIRLINE = 1.25;

/**
 * An anatomy diagram of a LIVE element: the real thing is projected onto a
 * stage at a magnification, and its named pieces are found in the DOM and
 * numbered, with a leader to each and a legend under the stage. Dimensions
 * are measured off the rendered boxes, so the figures are what the element
 * really is, and they follow the theme and density toggles.
 *
 * ```html
 * <sc-anatomy [scParts]="parts" [scMeasures]="measures">
 *   <button uiButton>…</button>
 * </sc-anatomy>
 * ```
 */
@Component({
  selector: 'sc-anatomy',
  imports: [UiTextDirective],
  template: `
    <figure class="sc-anatomy">
      <div
        #stage
        class="sc-anatomy__stage sc-plate"
        [attr.data-tone]="scTone()"
        [attr.data-missing]="missing().join(' | ') || null"
      >
        <div #paper class="sc-anatomy__paper">
          <div
            #subject
            class="sc-anatomy__subject"
            data-sc-sample
            inert
            [style.zoom]="scale()"
            [style.inline-size]="scWidth()"
          >
            <ng-content />
          </div>
        </div>
        <span class="sc-anatomy__caption" aria-hidden="true"
          >Live{{ scale() === 1 ? '' : ' · ' + magnification() + '×' }}</span
        >
        @for (rule of rules(); track $index) {
          @for (bar of rule.bars; track $index) {
            <span
              class="sc-anatomy__bar"
              aria-hidden="true"
              [style.left.px]="bar.left"
              [style.top.px]="bar.top"
              [style.width.px]="bar.width"
              [style.height.px]="bar.height"
            ></span>
          }
        }
        @for (pin of pins(); track pin.n) {
          <span
            class="sc-anatomy__leader"
            aria-hidden="true"
            [style.left.px]="pin.x"
            [style.top.px]="pin.y"
            [style.width.px]="pin.reach"
            [style.rotate.rad]="pin.angle"
          ></span>
          <span
            class="sc-anatomy__dot"
            aria-hidden="true"
            [style.left.px]="pin.tx"
            [style.top.px]="pin.ty"
          ></span>
        }
        @for (pin of pins(); track pin.n) {
          @if (active() === pin.n) {
            <span
              class="sc-anatomy__highlight"
              aria-hidden="true"
              [style.left.px]="pin.box.left"
              [style.top.px]="pin.box.top"
              [style.width.px]="pin.box.width"
              [style.height.px]="pin.box.height"
            ></span>
          }
        }
        @for (rule of rules(); track $index) {
          <span
            class="sc-anatomy__figure"
            aria-hidden="true"
            [attr.data-axis]="rule.axis"
            [style.left.px]="rule.x"
            [style.top.px]="rule.y"
            >{{ rule.label }}</span
          >
        }
        @for (pin of pins(); track pin.n) {
          <span
            class="sc-anatomy__pin"
            aria-hidden="true"
            [attr.data-active]="active() === pin.n ? '' : null"
            [style.left.px]="pin.x"
            [style.top.px]="pin.y"
            (mouseenter)="active.set(pin.n)"
            (mouseleave)="active.set(null)"
            >{{ pin.n }}</span
          >
        }
      </div>
      <figcaption>
        <ol class="sc-anatomy__legend">
          @for (part of scParts(); track part.target; let index = $index) {
            <li
              class="sc-anatomy__entry"
              [attr.data-active]="active() === index + 1 ? '' : null"
              (mouseenter)="active.set(index + 1)"
              (mouseleave)="active.set(null)"
            >
              <span class="sc-anatomy__number" aria-hidden="true">{{
                index + 1
              }}</span>
              <span class="sc-anatomy__words">
                <span uiText uiFont="callout" uiWeight="semibold">{{
                  part.label
                }}</span>
                @if (part.note) {
                  <span
                    uiText
                    uiFont="footnote"
                    uiForegroundStyle="secondary"
                    >{{ part.note }}</span
                  >
                }
              </span>
            </li>
          }
        </ol>
      </figcaption>
    </figure>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-anatomy {
      margin: 0;
    }
    /* The stage stands on the plate (the sc-plate class of styles.css).
       Everything drawn on it is ink. */
    .sc-anatomy__stage {
      position: relative;
      display: grid;
      place-items: center;
      min-block-size: 24rem;
      padding: 4.75rem var(--sys-space-loose);
      border-radius: 1.5rem;
      overflow: hidden;
    }
    /* The element stands on a sheet of the page it is made for, so it is
       seen in its own colours and not tinted by the plate. */
    .sc-anatomy__paper {
      display: grid;
      place-items: center;
      /* Never squeezed: a sheet too wide for the plate is scaled to fit
         (see refit), so its element keeps its own line breaks. */
      inline-size: max-content;
      padding: 1.75rem 2.25rem;
      border-radius: 1.25rem;
      background: var(--sys-color-background);
      box-shadow: 0 1.25rem 3rem rgb(0 0 0 / 0.2);
    }
    @media (max-width: 40rem) {
      .sc-anatomy__stage {
        padding-inline: var(--sys-space-compact);
      }
      .sc-anatomy__paper {
        padding: 1.25rem 1.5rem;
      }
    }
    .sc-anatomy__stage[data-tone='media'] .sc-anatomy__paper {
      background: var(--sys-color-media-canvas);
    }
    .sc-anatomy__subject {
      /* One track: an element that fills its row takes scWidth, one that
         hugs its content keeps its own size. */
      display: inline-grid;
      /* The element is looked at, not used: a press must not act. */
      pointer-events: none;
    }
    /* The plate's one line of words is ink on an ink capsule, as the
       numbers and the figures are: no word is ever white on the accent. */
    .sc-anatomy__caption {
      position: absolute;
      inset-block-end: 0.75rem;
      inset-inline-start: 0.75rem;
      padding: 0.0625rem 0.4375rem;
      border-radius: var(--control-radius-capsule);
      corner-shape: round;
      background: var(--sys-color-foreground);
      color: var(--sys-color-background);
      font: var(--sys-font-caption);
      font-family: var(--sys-font-family-mono);
      font-variant-numeric: tabular-nums;
    }
    /* The drawing is boxes, not a vector: a leader is a hairline turned
       about its start, a dimension three hairlines. In the ink, so it reads
       on the plate and on the sheet alike. */
    .sc-anatomy__leader,
    .sc-anatomy__bar,
    .sc-anatomy__dot {
      position: absolute;
      background: var(--sys-color-foreground);
      pointer-events: none;
    }
    .sc-anatomy__leader {
      block-size: 1.25px;
      transform-origin: 0 50%;
    }
    .sc-anatomy__dot {
      inline-size: 0.4375rem;
      block-size: 0.4375rem;
      border-radius: 50%;
      corner-shape: round;
      box-shadow: 0 0 0 1.5px var(--sys-color-background);
      translate: -50% -50%;
    }
    .sc-anatomy__highlight {
      position: absolute;
      border: 1.5px dashed var(--sys-color-accent);
      border-radius: 0.375rem;
      background: color-mix(in srgb, var(--sys-color-accent) 16%, transparent);
      pointer-events: none;
    }
    .sc-anatomy__pin,
    .sc-anatomy__number {
      display: grid;
      place-items: center;
      inline-size: 1.5rem;
      block-size: 1.5rem;
      border-radius: 50%;
      corner-shape: round;
      background: var(--sys-color-foreground);
      color: var(--sys-color-background);
      font: var(--sys-font-footnote);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      flex: none;
    }
    .sc-anatomy__pin {
      position: absolute;
      translate: -50% -50%;
      cursor: default;
      transition: scale var(--sys-motion-duration-instant)
        var(--sys-motion-ease-standard);
    }
    .sc-anatomy__pin[data-active] {
      scale: 1.15;
    }
    .sc-anatomy__figure {
      position: absolute;
      padding: 0.0625rem 0.375rem;
      border-radius: var(--control-radius-capsule);
      corner-shape: round;
      background: var(--sys-color-foreground);
      color: var(--sys-color-background);
      font: var(--sys-font-caption);
      font-family: var(--sys-font-family-mono);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .sc-anatomy__figure[data-axis='block'] {
      translate: -100% -50%;
    }
    .sc-anatomy__figure[data-axis='inline'] {
      translate: -50% 0;
    }
    .sc-anatomy__legend {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
      gap: var(--sys-space-compact) var(--sys-space-comfortable);
      margin: var(--sys-space-regular) 0 0;
      padding: 0;
      list-style: none;
    }
    .sc-anatomy__entry {
      display: flex;
      align-items: flex-start;
      gap: var(--sys-space-compact);
      padding: var(--sys-space-compact);
      border-radius: var(--control-radius-regular);
      corner-shape: var(--sys-corner-shape);
      transition: background-color var(--sys-motion-duration-instant)
        var(--sys-motion-ease-standard);
    }
    .sc-anatomy__entry[data-active] {
      background: var(--sys-color-fill);
    }
    .sc-anatomy__words {
      display: grid;
      gap: 0.125rem;
      padding-block-start: 0.125rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScAnatomy {
  readonly scParts = input<readonly ScAnatomyPart[]>([]);
  readonly scMeasures = input<readonly ScAnatomyMeasure[]>([]);
  /** How much larger than life the element is drawn. */
  readonly scZoom = input(2);
  readonly scTone = input<'default' | 'media'>('default');
  /**
   * The width the element is given, as a CSS length before magnification:
   * for one that fills its row (a list row, a notice). Unset, it hugs.
   */
  readonly scWidth = input<string | null>(null);

  /**
   * How much of the asked magnification the plate has room for: 1 on a wide
   * page, less on a phone, where a wide element is drawn smaller rather
   * than cut off.
   */
  private readonly fit = signal(1);
  /** The magnification the element is really drawn at. */
  protected readonly scale = computed(() => this.scZoom() * this.fit());
  /** That figure as a reader sees it: «2», «1.25», «0.8». */
  protected readonly magnification = computed(() =>
    String(Math.round(this.scale() * 100) / 100),
  );

  /** The selectors that found nothing: a page's spec fails on any. */
  readonly missing = signal<readonly string[]>([]);

  protected readonly pins = signal<readonly Pin[]>([]);
  protected readonly rules = signal<readonly Rule[]>([]);
  /** The number under the pointer, in the stage or the legend. */
  protected readonly active = signal<number | null>(null);

  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly subject =
    viewChild.required<ElementRef<HTMLElement>>('subject');
  private readonly paper = viewChild.required<ElementRef<HTMLElement>>('paper');
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private rendered = false;

  constructor() {
    afterNextRender(() => {
      this.rendered = true;
      this.measure();
      // A late font swaps the label's width under the leaders.
      void this.document.fonts?.ready.then(() => this.measure());
      if (typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(this.stage().nativeElement);
      observer.observe(this.subject().nativeElement);
      // An element that arrives with a motion of its own (a capsule that
      // unfolds, a pill that glides) is measured mid-flight at first, and
      // nothing resizes when it lands: the end of any transition or
      // animation inside the subject places the pins again.
      const subject = this.subject().nativeElement;
      const settle = (): void => this.measure();
      subject.addEventListener('transitionend', settle);
      subject.addEventListener('animationend', settle);
      this.destroyRef.onDestroy(() => {
        observer.disconnect();
        subject.removeEventListener('transitionend', settle);
        subject.removeEventListener('animationend', settle);
      });
    });
    effect(() => {
      this.scParts();
      this.scMeasures();
      this.scZoom();
      this.scWidth();
      untracked(() => {
        if (this.rendered) queueMicrotask(() => this.measure());
      });
    });
  }

  /**
   * Scales the element down when its sheet is wider than the plate. Returns
   * true when the scale changed: the boxes move, and the observer on the
   * subject measures again once they have.
   */
  private refit(): boolean {
    const paper = this.paper().nativeElement;
    const style = getComputedStyle(paper);
    const padding =
      Number.parseFloat(style.paddingLeft) +
      Number.parseFloat(style.paddingRight);
    const plate = this.stage().nativeElement.clientWidth;
    const sheet = paper.getBoundingClientRect().width;
    const natural = (sheet - padding) / this.fit();
    if (!(plate > 0) || !(natural > 0)) return false;
    const room = plate - PLATE_MARGIN - padding;
    const next = Math.min(1, Math.max(SMALLEST_FIT, room / natural));
    if (Math.abs(next - this.fit()) < 0.01) return false;
    this.fit.set(next);
    return true;
  }

  private measure(): void {
    if (this.refit()) return;
    const stage = this.stage().nativeElement;
    const subject = this.subject().nativeElement;
    const origin = stage.getBoundingClientRect();
    const boxOf = (element: Element): Box => {
      const rect = element.getBoundingClientRect();
      return {
        left: rect.left - origin.left,
        top: rect.top - origin.top,
        width: rect.width,
        height: rect.height,
      };
    };
    // The numbers stand off the sheet, on the plate.
    const frame = boxOf(this.paper().nativeElement);
    const zoom = this.scale();

    const missing: string[] = [];
    const pins: Pin[] = [];
    this.scParts().forEach((part, index) => {
      const element = subject.querySelector(part.target);
      if (element === null) {
        missing.push(part.target);
        return;
      }
      const box = boxOf(element);
      const above = (part.side ?? 'top') === 'top';
      const x = box.left + box.width * (part.at ?? 0.5);
      pins.push({
        n: index + 1,
        x,
        y: above ? frame.top - PIN_REACH : frame.top + frame.height + PIN_REACH,
        tx: x,
        ty: above ? box.top : box.top + box.height,
        reach: 0,
        angle: 0,
        box,
      });
    });
    this.pins.set(spread(pins).map(aimed));

    const rules: Rule[] = [];
    for (const measure of this.scMeasures()) {
      const element = subject.querySelector(measure.target);
      if (element === null) {
        missing.push(measure.target);
        continue;
      }
      const box = boxOf(element);
      const cap = RULE_CAP * 2;
      if (measure.axis === 'block') {
        const x = box.left - RULE_OFFSET;
        const bottom = box.top + box.height;
        rules.push({
          axis: 'block',
          bars: [
            { left: x, top: box.top, width: HAIRLINE, height: box.height },
            { left: x - RULE_CAP, top: box.top, width: cap, height: HAIRLINE },
            { left: x - RULE_CAP, top: bottom, width: cap, height: HAIRLINE },
          ],
          label: figure(box.height / zoom),
          x: x - RULE_CAP - 4,
          y: box.top + box.height / 2,
        });
      } else {
        const y = box.top + box.height + RULE_OFFSET;
        const right = box.left + box.width;
        rules.push({
          axis: 'inline',
          bars: [
            { left: box.left, top: y, width: box.width, height: HAIRLINE },
            { left: box.left, top: y - RULE_CAP, width: HAIRLINE, height: cap },
            { left: right, top: y - RULE_CAP, width: HAIRLINE, height: cap },
          ],
          label: figure(box.width / zoom),
          x: box.left + box.width / 2,
          y: y + RULE_CAP + 2,
        });
      }
    }
    this.rules.set(rules);
    this.missing.set(missing);
  }
}

/** The room kept between the sheet and the plate's edge, both sides. */
const PLATE_MARGIN = 32;
const SMALLEST_FIT = 0.3;

/** A measured length as the figure a spec states: whole pixels. */
function figure(pixels: number): string {
  return String(Math.round(pixels));
}

/** Gives a pin its leader: the length and turn from the number to the piece. */
function aimed(pin: Pin): Pin {
  const dx = pin.tx - pin.x;
  const dy = pin.ty - pin.y;
  return { ...pin, reach: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) };
}

/** Pushes the numbers on one side apart so no two overlap. */
function spread(pins: readonly Pin[]): readonly Pin[] {
  const placed = new Map<number, Pin>();
  const sides = [
    pins.filter((pin) => pin.y < pin.ty),
    pins.filter((pin) => pin.y >= pin.ty),
  ];
  for (const side of sides) {
    const ordered = [...side].sort((a, b) => a.x - b.x);
    let previous = Number.NEGATIVE_INFINITY;
    for (const pin of ordered) {
      const x = Math.max(pin.x, previous + PIN_GAP);
      placed.set(pin.n, { ...pin, x });
      previous = x;
    }
  }
  return pins.map((pin) => placed.get(pin.n) ?? pin);
}
