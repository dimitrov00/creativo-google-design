import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  computed,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { elementWidth } from '@creativo/ui/layout';
import { UiVisuallyHiddenDirective } from '@creativo/ui/modifiers';
import { UiChartPart } from '../chart-part';
import type { ChartPoint } from '../geometry/line-path';
import { px } from '../geometry/linear-scale';
import {
  axisAnchor,
  polygonPoints,
  radarValuePoint,
  radarVertex,
  ringPoints,
  type RadarAnchor,
} from '../geometry/polygon-points';

/**
 * One axis: its word, this period's value (0 … 100, `null` when there is
 * not enough data for one) and the comparison period's, if any.
 */
export type UiChartRadarAxis = {
  readonly label: string;
  readonly value: number | null;
  readonly comparison: number | null;
};

/**
 * The hidden table's head, in the presenter's words: what a row is
 * («Показател»), what this period's column holds («Този месец») and what
 * the comparison's does («Предишният месец»). Two columns of figures with
 * no head are two figures nobody can tell apart.
 */
export type UiRadarColumnLabels = {
  readonly axis: string;
  readonly value: string;
  readonly comparison: string;
};

/** Where the radar draws before its width is known (jsdom, the first frame). */
const FALLBACK_WIDTH = 320;
/** The least band around the rings the words take, on every side. */
const LABEL_ROOM = 60;
/**
 * A caption glyph's width, near enough: the band grows with the longest
 * word (or figure) so a long axis word never runs under the rings — an
 * estimate, as the bar chart's; the kit measures nothing.
 */
const CHAR_WIDTH = 7;
/** The rings never shrink below a quarter of the box, whatever the words want. */
const MIN_RADIUS_SHARE = 0.25;
/** The guide rings: half way and the outer edge. */
const RING_SHARES = [0.5, 1] as const;
/** From an axis's outer end to its words. */
const LABEL_GAP = 8;
/** A caption line, near enough, and its ascent over the baseline. */
const LINE = 14;
const ASCENT = 8;
/** How far an 11 px caption's ink reaches above and below its baseline, near enough. */
const GLYPH_ASCENT = 9;
const GLYPH_DESCENT = 3;
/** Air between the highest and lowest ink and the drawing's top and bottom. */
const EDGE = 2;
/** The identity tones the stylesheet maps (`--sys-identity-0..4`). */
const IDENTITY_TONES = 5;

/** Where an axis's two lines of words go: their anchor point and baselines. */
type RadarWords = {
  readonly at: ChartPoint;
  readonly anchor: RadarAnchor;
  readonly labelY: number;
  readonly valueY: number;
};

/**
 * Axis `index`'s words just outside its outer end: above the centre they
 * stack upwards from the anchor, below it they hang from it, level with it
 * they sit around it — the one placement both the drawing's height and the
 * words themselves are read from.
 */
function wordsOf(
  index: number,
  count: number,
  radius: number,
  centre: ChartPoint,
): RadarWords {
  const at = radarVertex(index, count, radius + LABEL_GAP, centre);
  const anchor = axisAnchor(index, count);
  if (anchor.vertical === 'above') {
    return { at, anchor, labelY: at.y - LINE, valueY: at.y };
  }
  if (anchor.vertical === 'below') {
    return { at, anchor, labelY: at.y + ASCENT, valueY: at.y + ASCENT + LINE };
  }
  return { at, anchor, labelY: at.y - 2, valueY: at.y + LINE - 2 };
}

type RadarAxisMark = {
  readonly label: string;
  /** The figure as worded, or `uiMissingText` for a `null` axis. */
  readonly valueText: string;
  readonly missing: boolean;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly textX: number;
  readonly labelY: number;
  readonly valueY: number;
  readonly textAnchor: RadarAnchor['textAnchor'];
};

type RadarPolygonNode = {
  readonly key: string;
  readonly points: string;
  readonly leaving: boolean;
};

type RadarRow = {
  readonly label: string;
  readonly value: string;
  /** The comparison as worded, else its bare figure, else nothing. */
  readonly comparison: string;
};

/**
 * THE RADAR — one polygon over `n` axes (five in the design, any count
 * drawn), the first axis straight up and the rest clockwise; each vertex
 * at its value's share of the radius, a `null` axis collapsed to the
 * centre and its value slot printing `uiMissingText` instead of a figure.
 * The polygon is its paint at 18 % with a solid stroke — the accent, or
 * one of the five identity tones when `uiTone` names a person (`data-tone`
 * on the host, mapped by charts.css). The comparison period is a dashed
 * grey outline on the same base (`data-part="comparison"`); the guide
 * rings at 50 % and 100 % and the axes are hairlines in the separator.
 * Each axis's word (ink) and its value text (`uiValueText`, the kit formats
 * no number) sit outside the axis's outer end, anchored away from the
 * centre.
 *
 * The box is as wide as its host and only as tall as its rings and words
 * reach (the viewBox over the measured width, its height from the words'
 * placement, the host's `aspect-ratio` set to match): a five-axis radar's
 * lowest words sit well above where a square would end. The words' band
 * is taken off the radius. Each axis with a value carries a dot at it in
 * the paint, ringed in the surface (the line chart's marker), so a radar
 * with one or two values still reads as figures, not as a stray line. A
 * changed polygon cross-fades after the first frame, its dots with it;
 * nothing moves under reduced motion.
 *
 * Accessibility: the `svg` is `role="img"` named by `uiLabel`; a visually
 * hidden table lists every axis's word and value text, and — when any axis
 * has a comparison — the comparison in the presenter's words
 * (`uiComparisonText`; the bare figure only where none are given), under a
 * head that says which column is which (`uiColumnLabels`).
 *
 * @uiPurpose A radar chart: one polygon over several axes, with an optional
 *   comparison outline.
 * @uiSwiftUI none
 * @uiAliases radar, spider chart, web chart, polygon chart, star chart
 */
@Component({
  selector: 'ui-radar',
  imports: [UiVisuallyHiddenDirective],
  templateUrl: './radar.html',
  styleUrl: './radar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-radar',
    '[attr.data-tone]': 'tone()',
    '[attr.data-settled]': "settled() ? '' : null",
    '[style.--ui-radar-aspect]': 'aspect()',
  },
})
export class UiRadar {
  readonly uiAxes = input.required<readonly UiChartRadarAxis[]>();
  /** The drawing's accessible name — one sentence the presenter writes. */
  readonly uiLabel = input.required<string>();
  /** One pre-formatted figure per axis, printed outside its vertex. */
  readonly uiValueText = input<readonly string[]>([]);
  /** The word printed in place of a `null` axis's figure («малко данни»). */
  readonly uiMissingText = input<string>('');
  /** `0 … 4` → the polygon in `--sys-identity-N`; `null` → the accent. */
  readonly uiTone = input<number | null>(null);
  /**
   * One pre-formatted comparison figure per axis («34 €»), for the hidden
   * table. The outline is drawn from a 0 … 100 score, which means nothing
   * read aloud: without these words the table prints that bare number.
   */
  readonly uiComparisonText = input<readonly string[]>([]);
  /** The hidden table's head (`UiRadarColumnLabels`); none is drawn without it. */
  readonly uiColumnLabels = input<UiRadarColumnLabels | null>(null);

  protected readonly comparisonPart = UiChartPart.Comparison;

  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('drawing');
  private readonly measured = elementWidth(this.svg);

  /** Set once the first frame is on screen: nothing fades before it. */
  protected readonly settled = signal(false);

  /** The host's `data-tone`: an identity slot the stylesheet knows, or none. */
  protected readonly tone = computed(() => {
    const tone = this.uiTone();
    return tone !== null &&
      Number.isInteger(tone) &&
      tone >= 0 &&
      tone < IDENTITY_TONES
      ? tone
      : null;
  });

  protected readonly width = computed(() => this.measured() || FALLBACK_WIDTH);

  /**
   * The drawing's height and where its centre sits in it: the highest and
   * lowest reach of the outer ring and of every axis's words, laid out
   * around a centre at y 0, then shifted so the highest ink sits `EDGE`
   * below the top.
   */
  private readonly frame = computed(() => {
    const count = this.uiAxes().length;
    const radius = this.radius();
    const origin: ChartPoint = { x: this.width() / 2, y: 0 };
    let top = 0;
    let bottom = 0;
    for (let index = 0; index < count; index++) {
      const end = radarVertex(index, count, radius, origin);
      const words = wordsOf(index, count, radius, origin);
      top = Math.min(top, end.y, words.labelY - GLYPH_ASCENT);
      bottom = Math.max(bottom, end.y, words.valueY + GLYPH_DESCENT);
    }
    return { centreY: EDGE - top, height: bottom - top + 2 * EDGE };
  });

  protected readonly viewBox = computed(
    () => `0 0 ${px(this.width())} ${px(this.frame().height)}`,
  );
  /** The host's box at the drawing's own ratio, so no band is left empty under it. */
  protected readonly aspect = computed(
    () => `${px(this.width())} / ${px(this.frame().height)}`,
  );

  private readonly centre = computed<ChartPoint>(() => ({
    x: this.width() / 2,
    y: this.frame().centreY,
  }));

  /** The band the longest word or figure needs, never under {@link LABEL_ROOM}. */
  private readonly labelRoom = computed(() => {
    const words = [
      ...this.uiAxes().map((axis) => axis.label),
      ...this.uiValueText(),
      this.uiMissingText(),
    ];
    const longest = words.reduce((max, word) => Math.max(max, word.length), 0);
    return Math.max(LABEL_ROOM, longest * CHAR_WIDTH + LABEL_GAP);
  });

  private readonly radius = computed(() => {
    const width = this.width();
    return Math.max(width / 2 - this.labelRoom(), width * MIN_RADIUS_SHARE);
  });

  protected readonly rings = computed(() => {
    const count = this.uiAxes().length;
    if (count === 0) return [];
    return RING_SHARES.map((share) =>
      ringPoints(count, this.radius() * share, this.centre()),
    );
  });

  /** Each axis: its hairline, and where its two lines of words go. */
  protected readonly axes = computed<readonly RadarAxisMark[]>(() => {
    const axes = this.uiAxes();
    const count = axes.length;
    const centre = this.centre();
    const radius = this.radius();
    const texts = this.uiValueText();
    const missingText = this.uiMissingText();
    return axes.map((axis, index) => {
      const end = radarVertex(index, count, radius, centre);
      const { at, anchor, labelY, valueY } = wordsOf(
        index,
        count,
        radius,
        centre,
      );
      const missing = axis.value === null;
      return {
        label: axis.label,
        valueText: missing ? missingText : (texts.at(index) ?? ''),
        missing,
        x1: px(centre.x),
        y1: px(centre.y),
        x2: px(end.x),
        y2: px(end.y),
        textX: px(at.x),
        labelY: px(labelY),
        valueY: px(valueY),
        textAnchor: anchor.textAnchor,
      };
    });
  });

  private readonly polygon = computed(() =>
    polygonPoints(
      this.uiAxes().map((axis) => axis.value),
      this.radius(),
      this.centre(),
    ),
  );

  /** The comparison outline, or none when no axis has a comparison. */
  protected readonly comparisonPoints = computed(() => {
    const axes = this.uiAxes();
    if (axes.every((axis) => axis.comparison === null)) return null;
    return polygonPoints(
      axes.map((axis) => axis.comparison),
      this.radius(),
      this.centre(),
    );
  });

  /** A dot at each axis that has a value, at that value — none for a `null`. */
  protected readonly dots = computed<readonly ChartPoint[]>(() => {
    const axes = this.uiAxes();
    const count = axes.length;
    const radius = this.radius();
    const centre = this.centre();
    const out: ChartPoint[] = [];
    for (let index = 0; index < count; index++) {
      const value = axes[index]?.value ?? null;
      if (value === null) continue;
      const point = radarValuePoint(index, count, value, radius, centre);
      out.push({ x: px(point.x), y: px(point.y) });
    }
    return out;
  });

  /**
   * The polygon, keyed on its points: a change after the first frame keeps
   * the old shape a moment, leaving, under the new one, entering. The old
   * one is dropped when its fade ends.
   */
  protected readonly polygons = linkedSignal<
    string,
    readonly RadarPolygonNode[]
  >({
    source: this.polygon,
    computation: (points, previous) => {
      const fresh = { key: points, points, leaving: false };
      if (
        !this.settled() ||
        previous === undefined ||
        previous.source === points
      ) {
        return [fresh];
      }
      return [
        { key: previous.source, points: previous.source, leaving: true },
        fresh,
      ];
    },
  });

  /**
   * Whether the table carries a comparison column: only when an axis has a
   * comparison or the presenter worded one — a column of empty cells is
   * read out as a column all the same.
   */
  protected readonly compared = computed(
    () =>
      this.uiAxes().some((axis) => axis.comparison !== null) ||
      this.uiComparisonText().some((text) => text !== ''),
  );

  protected readonly rows = computed<readonly RadarRow[]>(() => {
    const texts = this.uiComparisonText();
    const axes = this.uiAxes();
    return this.axes().map((axis, index) => ({
      label: axis.label,
      value: axis.valueText,
      comparison: texts.at(index) ?? `${axes.at(index)?.comparison ?? ''}`,
    }));
  });

  constructor() {
    afterNextRender(() => this.settled.set(true));
  }

  protected dropLeaving(): void {
    if (this.polygons().some((node) => node.leaving)) {
      this.polygons.update((nodes) => nodes.filter((node) => !node.leaving));
    }
  }
}
