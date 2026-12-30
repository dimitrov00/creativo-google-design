import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { elementWidth } from '@creativo/ui/foundations';
import { UiAvatar } from '../../avatars/avatar/avatar';
import type { UiChartPart, UiChartTick } from '../chart-part';
import { linearScale, px, zeroExtent } from '../geometry/linear-scale';
import { stackOffsets, stackTotal } from '../geometry/stack-offsets';

/** One part of a bar: the hook that colours it and how much of the bar it is. */
export type UiChartBarPart = {
  readonly part: UiChartPart;
  readonly value: number;
  /**
   * The part's own identity tone (`0 … 4`) — a column stacked by service,
   * each in its colour; outranks the bar's `tone`. Absent or `null`, the
   * bar's tone, else the part's hook, paints it.
   */
  readonly tone?: number | null;
};

/**
 * One bar: its word along the baseline (or the row) and its parts, baseline
 * first. A bar that is a MEMBER of a set — a shop, a barber — carries its
 * identity `tone` (`0 … 4`, `--sys-identity-N`), the same colour its line,
 * swatch and row wear elsewhere: the tone then paints every part, because
 * the hook says WHOSE before a part says WHAT. Absent or `null`, the parts
 * paint.
 */
export type UiChartBar = {
  readonly label: string;
  /** A horizontal person row. Null draws initials, omitted reserves no space. */
  readonly avatarSrc?: string | null;
  /**
   * What the bar is called where it is read and not drawn — the start of
   * its accessible name, before its figure: the whole date («понеделник,
   * 3 ноември»), the service's full name. `label` is the word under the
   * column, blank for most columns of a long range. Absent, the bar is
   * called by `label`. Where the bars can be picked, keep the printed word
   * inside the name: a speech user says what they see (WCAG 2.5.3).
   */
  readonly name?: string;
  /**
   * A horizontal row's figure that belongs to its word (a rate, a share:
   * «42,67 € на час»), drawn after the word in the quiet ink and NEVER cut:
   * where the line is short, the word alone yields its end to an ellipsis
   * (≙ a Swift Charts annotation whose figure is its own `Text`, the name
   * truncating beside it). Read after the name in the bar's accessible
   * name. A vertical chart ignores it.
   */
  readonly detail?: string;
  readonly parts: readonly UiChartBarPart[];
  readonly tone?: number | null;
};

export type UiBarChartOrientation = 'vertical' | 'horizontal';
/** `stacked` draws every part; `single` draws the bar's total as one mark on its first part. */
export type UiBarChartStacking = 'stacked' | 'single';

/** Where the chart draws before its width is known (jsdom, the first frame). */
const FALLBACK_WIDTH = 320;
/** The surface showing between adjacent bars and between stacked parts. */
const GAP = 2;
/** A vertical chart: the plot's height and the label band under the baseline. */
const PLOT_HEIGHT = 120;
const LABEL_BAND = 20;
/**
 * A vertical bar's share of its column (Apple Health's, 2026-11-10): the
 * column's air is the gap between bars, never a hairline of surface, so a
 * week reads as seven columns rather than one slab cut in seven.
 */
const BAR_SHARE = 0.62;
/** The value grid's words column at the right: at least this, wider for a longer word. */
const LABEL_GUTTER = 36;
/** The words column never takes more than this share of the box. */
const MAX_GUTTER_SHARE = 0.3;
/** The air between the plot's end and a tick's word. */
const TICK_INSET = 6;
/** A tick's word sits under its rule, a caption's height down. */
const TICK_TEXT_DROP = 12;
/** A column's word starts this far in from its guide. */
const LABEL_INSET = 3;
/**
 * A horizontal chart: the words line over each bar, the bar, and the gap
 * to the next row. The bar is Screen Time's «Most used» capsule: thin,
 * round at both ends, the words above carrying the reading.
 */
const ROW_TEXT = 18;
const FACE_SIZE = 24;
const FACE_INSET = FACE_SIZE + 8;
const FACE_ROW_TEXT = FACE_SIZE + 4;
const ROW_BAR = 8;
const ROW_GAP = 12;
/**
 * The least pitch of a row that can be picked: the 44 pt tap target
 * (`--control-size-regular`). A row's own pitch is 38 with its words and 20
 * without, so a pickable chart opens the gap between its rows until each
 * row's whole pitch — which is its target — is 44. A chart nobody picks
 * from keeps its 38.
 */
const PICK_PITCH = 44;
/**
 * A caption glyph's width, near enough, for the one layout decision SVG
 * cannot make itself: on a horizontal row the word and the figure share one
 * line, so a word longer than the room the figure leaves is ellipsized
 * (the accessible name keeps it whole). Only the ESTIMATE, used until the
 * drawing is on screen and can measure its own words (`fitLabel`'s
 * `measure`), and where it never can (no layout: a server, a test). It
 * runs wide on purpose (the caption face draws about 5.8 a glyph), so an
 * estimate cuts too early and never runs a word into its figure.
 */
const CHAR_WIDTH = 7;
const TEXT_GAP = 12;
/** The identity tones the stylesheet maps (`--sys-identity-0..4`). */
const IDENTITY_TONES = 5;

/** A tone the stylesheet knows, or none. */
function toneOf(tone: number | null | undefined): number | null {
  return tone !== null &&
    tone !== undefined &&
    Number.isInteger(tone) &&
    tone >= 0 &&
    tone < IDENTITY_TONES
    ? tone
    : null;
}

/** How wide a line of a row's words is drawn, in px. */
export type UiTextMeasure = (text: string) => number;

/** The estimate: every glyph `CHAR_WIDTH` wide. */
const estimate: UiTextMeasure = (text) => text.length * CHAR_WIDTH;

/**
 * The word as it fits beside its figure on a row of `width`, and beside its
 * `detail` when it has one: the detail is drawn whole after the word (one
 * space between them), so only the word yields — the longest start of it
 * that fits with its ellipsis (≙ `Text(name).lineLimit(1)` beside a figure
 * that is `fixedSize()`). `measure` says how wide a line is drawn: the
 * drawing's own measurement once it is on screen, else the estimate.
 */
export function fitLabel(
  label: string,
  valueText: string,
  width: number,
  detail = '',
  measure: UiTextMeasure = estimate,
): string {
  const room = width - (valueText ? measure(valueText) + TEXT_GAP : 0);
  const line = (word: string): string => (detail ? `${word} ${detail}` : word);
  if (measure(line(label)) <= room) return label;
  const cut = (length: number): string =>
    `${label.slice(0, length).trimEnd()}…`;
  // The cut's width only grows with its length, so the longest that fits
  // is found by halving: one measurement per halving, never one per glyph.
  let fits = 0;
  let over = label.length;
  while (over - fits > 1) {
    const length = Math.floor((fits + over) / 2);
    if (measure(line(cut(length))) <= room) fits = length;
    else over = length;
  }
  return fits === 0 ? '…' : cut(fits);
}

/**
 * The fewest glyphs of a word a row will show BESIDE its detail: a word cut
 * shorter than this («Класичес…», a 320px card) names nothing a reader can
 * pick out, and the detail steps aside for it (`fitRow`). A shorter word
 * only needs to stay whole.
 */
const WORD_FLOOR = 12;

/**
 * A row's words as they fit (≙ `ViewThatFits { word + detail; word }`):
 * the word and its whole detail while the word keeps at least
 * `WORD_FLOOR` glyphs (or all of a shorter one); else the word alone,
 * given the room the detail took. The detail is never CUT either way —
 * on a row too short for both it is left out of the drawing, and the
 * row's accessible name still reads it.
 */
export function fitRow(
  label: string,
  valueText: string,
  width: number,
  detail = '',
  measure: UiTextMeasure = estimate,
): { readonly label: string; readonly detail: string } {
  const beside = fitLabel(label, valueText, width, detail, measure);
  if (detail === '' || beside === label) return { label: beside, detail };
  const kept = beside.length - 1;
  if (kept >= Math.min(WORD_FLOOR, label.length))
    return { label: beside, detail };
  return { label: fitLabel(label, valueText, width, '', measure), detail: '' };
}

type BarSegment = {
  readonly key: number;
  readonly part: UiChartPart;
  /** The part's own tone, or `null` for the bar's. */
  readonly tone: number | null;
  /** Along the axis from the baseline, in px. */
  readonly offset: number;
  readonly size: number;
};

type BarMark = {
  /** The bar's index in `uiBars` — what a pick reports and what the texts are read by. */
  readonly index: number;
  readonly label: string;
  /** A horizontal row's whole detail after its word, or ''. */
  readonly detail: string;
  readonly valueText: string;
  /**
   * The bar's own accessible name — its name (else its word) and its
   * figure — or `null` for a bar that has neither.
   */
  readonly name: string | null;
  readonly highlight: boolean;
  /** The member's identity tone — it paints every segment — or none. */
  readonly tone: number | null;
  /** The pointer target: the whole band (vertical) or the whole row (horizontal). */
  readonly hitX: number;
  readonly hitY: number;
  readonly hitWidth: number;
  readonly hitHeight: number;
  /** The segments' fixed cross-axis placement. */
  readonly across: number;
  readonly thickness: number;
  readonly person: {
    readonly src: string | null;
    readonly name: string;
    readonly top: number;
  } | null;
  readonly labelX: number;
  readonly labelY: number;
  readonly segments: readonly BarSegment[];
};

/**
 * THE BAR CHART — rectangles on a baseline, one bar per word (`uiBars`),
 * each bar's parts stacked from the baseline outwards and coloured by
 * their `data-part` hook (charts.css; the kit decides no colour and
 * formats no number). Vertical bars carry their words under the baseline;
 * horizontal bars carry the word, its whole `detail` and the value text
 * (`uiValueText`, one per bar, pre-formatted) on the line above each bar. `uiRanked` orders
 * the bars largest first; `uiHighlightIndex` sets one bar in the accent
 * and the rest in grey (the open-hours card). With `uiPickable`, a tap or
 * Enter/Space on a bar emits its index in `uiBars` (`uiBarPicked`); the
 * bars are then one tab stop and the arrows walk them. Without it a bar is
 * a drawing: no tab stop, no pointer, nothing to press.
 *
 * Marks (Apple Health's, 2026-11-10): a column 62 % of its band, round
 * 4 px at the data end and square on a hairline baseline, with dotted
 * guides at its named columns and, given `uiTicks`, a dotted value grid
 * whose amounts stand in a column at the right; a row a thin capsule
 * under its words (Screen Time's). 2 px of surface between stacked parts;
 * a bar's length and place in the
 * stack glide on registered custom properties after the first frame, and
 * not at all under reduced motion. `[uiChartLegend]` is the slot under the
 * drawing for the rows that explain the parts.
 *
 * Accessibility: the `svg` is named by `uiLabel` (required, one sentence)
 * and every figure is read exactly once. It is a `role="group"` — not an
 * image, which hides its children from a reader — whose bars each carry
 * their own name (`UiChartBar.name`, else the word, then the value text):
 * `role="button"` when `uiPickable`, `role="img"` otherwise, since a chart
 * nobody listens to must not announce one dead button per bar. The kit
 * draws no hidden table here: the bars' names are the table. A bar with
 * no word and no figure has nothing of its own to say: pickable, it takes
 * the chart's name (a button is never a command with nothing to say); a
 * drawing, it is hidden — and a chart of such bars alone (one stack whose
 * legend names its parts) is one `role="img"`, so its sentence is said
 * once and never as a group with nothing inside.
 *
 * @uiPurpose A full bar chart: labelled vertical or horizontal bars, stacked
 *   parts, an optional value grid, and bars that can be picked.
 * @uiSwiftUI Swift Charts `BarMark`
 * @uiAliases bar chart, column chart, histogram, stacked bars, graph
 * @uiNotThis A tiny axis-less graph inside a card is `ui-spark-bars`.
 */
@Component({
  selector: 'ui-bar-chart',
  imports: [UiAvatar],
  templateUrl: './bar-chart.html',
  styleUrl: './bar-chart.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like every pattern: `.ui-bar-chart__*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-bar-chart',
    '[attr.data-orientation]': 'uiOrientation()',
    '[attr.data-highlighting]': "uiHighlightIndex() === null ? null : ''",
    '[attr.data-settled]': "settled() ? '' : null",
    '[attr.data-scrubbing]': "scrubIndex() === null ? null : ''",
    '[style.--ui-bar-base]': 'baseline()',
  },
})
export class UiBarChart {
  readonly uiBars = input.required<readonly UiChartBar[]>();
  readonly uiOrientation = input<UiBarChartOrientation>('vertical');
  readonly uiStacking = input<UiBarChartStacking>('stacked');
  readonly uiRanked = input(false, { transform: booleanAttribute });
  readonly uiHighlightIndex = input<number | null>(null);
  /** One pre-formatted figure per bar («4 ч 30 мин», «120 €»). */
  readonly uiValueText = input<readonly string[]>([]);
  /** The drawing's accessible name — one sentence the presenter writes. */
  readonly uiLabel = input.required<string>();
  /**
   * THE VALUE GRID of a vertical chart (Apple Health's): a rule at each
   * round value the presenter names, its words in a column at the right,
   * and the scale reaching the highest tick so the top rule is the plot's
   * top — a bar's height reads as an amount without a tap. The baseline is
   * drawn with or without ticks, so an empty period is still a chart.
   * Horizontal charts ignore it.
   */
  readonly uiTicks = input<readonly UiChartTick[]>([]);
  /**
   * THE BARS CAN BE PICKED: each is a button — a tab stop the arrows walk,
   * the pointer's hand, the hover and press wash — and `uiBarPicked` says
   * which. Off by default: a bar that opens nothing is a drawing, and a
   * button that does nothing is a lie told once per bar. A horizontal
   * chart's rows then meet edge to edge at the 44 pt target.
   */
  readonly uiPickable = input(false, { transform: booleanAttribute });
  /** The index in `uiBars` of the bar tapped or chosen with Enter/Space — a pickable chart's only. */
  readonly uiBarPicked = output<number>();

  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('drawing');
  private readonly measured = elementWidth(this.svg);
  /** An unseen line in the words' own face, which a row's words are measured on. */
  private readonly probe = viewChild<ElementRef<SVGTextElement>>('probe');
  /** Bumped when the page's fonts finish loading: what was measured in a fallback face is measured again. */
  private readonly fontsLoaded = signal(0);

  /** Set once the first frame is on screen: nothing glides before it. */
  protected readonly settled = signal(false);
  /** The display position holding the tab stop. */
  private readonly focused = signal(0);

  protected readonly width = computed(() => this.measured() || FALLBACK_WIDTH);

  /**
   * HOW WIDE A ROW'S WORDS ARE DRAWN, measured where they are drawn: the
   * unseen probe line takes each candidate and the drawing says its length
   * (`getComputedTextLength`), in the face, size and figures the words
   * really have, so a word is cut exactly where its figure needs the room
   * and not some 70 px early. `null` before the drawing is on screen and
   * where nothing is laid out (a server, a test): the row then fits on the
   * estimate. One cache per face, as a load swaps the face under it. A
   * drawing on screen but not laid out (under a `display: none` ancestor)
   * draws every line 0 px long: that is "cannot measure", never "fits", so
   * the line takes the estimate and nothing is kept — the next fit (the
   * drawing shown, its width changed) measures it again.
   */
  private readonly measure = computed<UiTextMeasure | null>(() => {
    this.fontsLoaded();
    const probe = this.probe()?.nativeElement;
    if (
      !this.settled() ||
      probe === undefined ||
      typeof probe.getComputedTextLength !== 'function'
    ) {
      return null;
    }
    const widths = new Map<string, number>();
    return (text) => {
      let width = widths.get(text);
      if (width === undefined) {
        probe.textContent = text;
        width = probe.getComputedTextLength();
        if (width === 0 && text !== '') return estimate(text);
        widths.set(text, width);
      }
      return width;
    };
  });

  private readonly vertical = computed(
    () => this.uiOrientation() === 'vertical',
  );

  /** The ticks' words column at the right — a vertical chart's, with ticks only. */
  private readonly gutter = computed(() => {
    const ticks = this.uiTicks();
    if (!this.vertical() || ticks.length === 0) return 0;
    const longest = ticks.reduce(
      (max, tick) => Math.max(max, tick.text.length),
      0,
    );
    return Math.min(
      Math.max(LABEL_GUTTER, longest * CHAR_WIDTH + TICK_INSET),
      this.width() * MAX_GUTTER_SHARE,
    );
  });

  /** The bars' width: the box less the ticks' column. */
  protected readonly plotWidth = computed(() =>
    px(this.width() - this.gutter()),
  );

  /** Value → length along the axis: the tallest stack or the highest tick fills the plot. */
  private readonly valueLength = computed(() => {
    // A single mark draws its bar's total, so either stacking scales by it.
    const totals = this.uiBars().map((bar) =>
      stackTotal(bar.parts.map((p) => p.value)),
    );
    const ticks = this.vertical() ? this.uiTicks().map((t) => t.value) : [];
    return linearScale(zeroExtent([...totals, ...ticks]), [
      0,
      this.vertical() ? PLOT_HEIGHT : this.width(),
    ]);
  });

  /** The rules of the value grid and their words, top-down. */
  protected readonly grid = computed(() => {
    if (!this.vertical()) return [];
    const length = this.valueLength();
    const textX = px(this.plotWidth() + TICK_INSET);
    return this.uiTicks().map((tick) => {
      const y = px(PLOT_HEIGHT - length(tick.value));
      return { y, text: tick.text, textX, textY: px(y + TICK_TEXT_DROP) };
    });
  });

  /**
   * THE COLUMN GUIDES: a faint rule up from each named column's start
   * through the plot — a week's every day, a month's week starts — the
   * word beside it at the column's leading edge.
   */
  protected readonly guides = computed(() =>
    this.vertical()
      ? this.marks()
          .filter((mark) => mark.label !== '')
          .map((mark) => mark.hitX)
      : [],
  );

  protected readonly baselineY = PLOT_HEIGHT;

  /**
   * A horizontal row's words line: none when no bar carries a word or a
   * figure (a one-bar split whose legend names its parts) — the bar then
   * starts at the top instead of under an empty line (2026-11-10).
   */
  protected readonly faceSize = FACE_SIZE;
  private readonly rowText = computed(() => {
    if (
      !this.vertical() &&
      this.uiBars().some((bar) => bar.avatarSrc !== undefined)
    ) {
      return FACE_ROW_TEXT;
    }
    return this.hasLabels() || this.uiValueText().some((text) => text !== '')
      ? ROW_TEXT
      : 0;
  });
  /**
   * From one row's top to the next: the words, the bar and the gap — the
   * gap opened to the tap target where the rows can be picked.
   */
  private readonly rowPitch = computed(() => {
    const pitch = this.rowText() + ROW_BAR + ROW_GAP;
    return this.uiPickable() ? Math.max(pitch, PICK_PITCH) : pitch;
  });
  /** The air between two rows: what the pitch leaves after the words and the bar. */
  private readonly rowGap = computed(
    () => this.rowPitch() - this.rowText() - ROW_BAR,
  );

  protected readonly height = computed(() => {
    if (this.uiOrientation() === 'horizontal') {
      const rows = this.uiBars().length;
      return rows === 0 ? 0 : rows * this.rowPitch() - this.rowGap();
    }
    return PLOT_HEIGHT + LABEL_BAND;
  });

  /** The baseline's px, for the stylesheet's `y` of a vertical segment. */
  protected readonly baseline = computed(() => `${PLOT_HEIGHT}px`);

  protected readonly viewBox = computed(
    () => `0 0 ${px(this.width())} ${px(this.height())}`,
  );

  /** The bars in display order, each carrying its index in `uiBars`. */
  private readonly order = computed(() => {
    const bars = this.uiBars();
    const indices = bars.map((_, index) => index);
    if (!this.uiRanked()) return indices;
    const totals = bars.map((bar) => stackTotal(bar.parts.map((p) => p.value)));
    return indices.sort(
      (a, b) => (totals.at(b) ?? 0) - (totals.at(a) ?? 0) || a - b,
    );
  });

  protected readonly marks = computed<readonly BarMark[]>(() => {
    const bars = this.uiBars();
    const order = this.order();
    if (bars.length === 0) return [];
    const horizontal = this.uiOrientation() === 'horizontal';
    const width = this.width();
    const texts = this.uiValueText();
    const highlight = this.uiHighlightIndex();
    const single = this.uiStacking() === 'single';
    const length = this.valueLength();
    const band = (horizontal ? width : this.plotWidth()) / bars.length;
    const thickness = horizontal
      ? ROW_BAR
      : px(Math.max(1, Math.min(band - GAP, band * BAR_SHARE)));
    const rowText = this.rowText();
    const pitch = this.rowPitch();
    const gap = this.rowGap();
    const pickable = this.uiPickable();
    const measure = horizontal ? (this.measure() ?? undefined) : undefined;

    return order.flatMap((index, position) => {
      const bar = bars.at(index);
      if (bar === undefined) return [];
      const values = single
        ? [stackTotal(bar.parts.map((p) => p.value))]
        : bar.parts.map((p) => p.value);
      const parts = single ? bar.parts.slice(0, 1) : bar.parts;
      const offsets = stackOffsets(values);
      const last = offsets.length - 1;
      const segments: BarSegment[] = [];
      offsets.forEach((offset, i) => {
        const part = parts.at(i);
        if (part === undefined) return;
        const start = length(offset.start) + (i > 0 ? GAP / 2 : 0);
        const end = length(offset.end) - (i < last ? GAP / 2 : 0);
        segments.push({
          key: i,
          part: part.part,
          tone: toneOf(part.tone),
          offset: px(start),
          size: px(Math.max(0, end - start)),
        });
      });
      const valueText = texts.at(index) ?? '';
      const detail = horizontal ? (bar.detail ?? '') : '';
      const row = position * pitch;
      const person =
        horizontal && bar.avatarSrc !== undefined
          ? { src: bar.avatarSrc, name: bar.name ?? bar.label, top: row }
          : null;
      const inset = person ? FACE_INSET : 0;
      const words = horizontal
        ? fitRow(bar.label, valueText, width - inset, detail, measure)
        : { label: bar.label, detail };
      const mark: BarMark = {
        index,
        label: words.label,
        detail: words.detail,
        valueText,
        name:
          [bar.name ?? bar.label, detail, valueText]
            .filter((word) => word !== '')
            .join(', ') || null,
        highlight: highlight === index,
        tone: toneOf(bar.tone),
        hitX: horizontal ? 0 : px(position * band),
        // A row that can be picked is its whole pitch, half the gap above
        // and half below, so two targets meet with no dead strip between
        // them; a row that only draws keeps its words and its bar.
        hitY: horizontal ? (pickable ? row - gap / 2 : row) : 0,
        hitWidth: horizontal ? px(width) : px(band),
        hitHeight: horizontal ? (pickable ? pitch : pitch - gap) : PLOT_HEIGHT,
        across: horizontal
          ? row + rowText
          : px(position * band + (band - thickness) / 2),
        thickness,
        person,
        labelX: horizontal ? inset : px(position * band + LABEL_INSET),
        labelY: horizontal
          ? row + (rowText === FACE_ROW_TEXT ? FACE_SIZE / 2 + 4 : rowText - 5)
          : PLOT_HEIGHT + LABEL_BAND - 6,
        segments,
      };
      return [mark];
    });
  });

  protected readonly hasLabels = computed(() =>
    this.uiBars().some(
      (bar) =>
        bar.label !== '' ||
        (this.uiOrientation() === 'horizontal' && (bar.detail ?? '') !== ''),
    ),
  );

  /**
   * The drawing's role. A group, so its bars are reached one by one —
   * unless nothing inside would be: bars that only draw and have no name
   * of their own leave a named group with every child hidden, which a
   * reader never hears. That chart is one image.
   */
  protected readonly drawingRole = computed(() =>
    this.uiPickable() || this.marks().some((mark) => mark.name !== null)
      ? 'group'
      : 'img',
  );

  constructor() {
    afterNextRender(() => {
      this.settled.set(true);
      // A web font that lands after the first frame changes every word's
      // width: the rows are fitted again in the face they are drawn in.
      const fonts = this.host.ownerDocument.fonts as FontFaceSet | undefined;
      if (fonts === undefined) return;
      const loaded = (): void => this.fontsLoaded.update((n) => n + 1);
      void fonts.ready.then(loaded);
      fonts.addEventListener('loadingdone', loaded);
      this.destroyRef.onDestroy(() =>
        fonts.removeEventListener('loadingdone', loaded),
      );
    });
  }

  /** The roving tab stop of a pickable chart; a drawing takes none. */
  protected tabIndex(position: number): number | null {
    if (!this.uiPickable()) return null;
    const focused = Math.min(this.focused(), this.marks().length - 1);
    return position === focused ? 0 : -1;
  }

  protected pick(index: number): void {
    if (!this.uiPickable()) return;
    this.uiBarPicked.emit(index);
  }

  // ── The scrub (the line chart's grammar, owner 2026-11-09: "why other
  // types of graphs … don't have those hover/tap animations?") ───────────

  /**
   * READ BY TOUCH: a finger down or dragging across the bars — a mouse on
   * hover — reads the bar under it: that bar keeps its paint, every other
   * dims, and its index goes out through `uiScrubbed` (`null` when the
   * finger lifts or the mouse leaves), so the screen's figure can read it.
   */
  readonly uiScrubbable = input(false, { transform: booleanAttribute });
  /** The index (in `uiBars`) of the bar under the pointer; `null` at rest. */
  readonly uiScrubbed = output<number | null>();

  protected readonly scrubIndex = signal<number | null>(null);
  private scrubbing = false;

  protected scrubStart(event: PointerEvent): void {
    if (!this.uiScrubbable()) return;
    this.scrubbing = true;
    this.scrubAt(event);
    const target = event.currentTarget as Element | null;
    try {
      target?.setPointerCapture?.(event.pointerId);
    } catch {
      /* no active pointer to capture */
    }
  }

  protected scrubMove(event: PointerEvent): void {
    if (!this.uiScrubbable()) return;
    // A mouse reads on hover; a finger or pen only while it is down.
    if (this.scrubbing || event.pointerType === 'mouse') this.scrubAt(event);
  }

  protected scrubEnd(event: PointerEvent): void {
    if (!this.uiScrubbable()) return;
    if (event.type === 'pointerleave' && this.scrubbing) return;
    this.scrubbing = false;
    this.setScrub(null);
  }

  /** The bar whose band (or row) holds the pointer, in display order. */
  private scrubAt(event: PointerEvent): void {
    const svg = this.svg()?.nativeElement;
    const marks = this.marks();
    if (svg === undefined || marks.length === 0) return;
    const box = svg.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const position =
      this.uiOrientation() === 'horizontal'
        ? Math.floor(
            ((event.clientY - box.top) * this.height()) /
              box.height /
              this.rowPitch(),
          )
        : Math.floor(((event.clientX - box.left) * marks.length) / box.width);
    const mark = marks[Math.min(Math.max(position, 0), marks.length - 1)];
    this.setScrub(mark === undefined ? null : mark.index);
  }

  private setScrub(index: number | null): void {
    if (index === this.scrubIndex()) return;
    this.scrubIndex.set(index);
    this.uiScrubbed.emit(index);
  }

  protected onKeydown(
    event: KeyboardEvent,
    position: number,
    index: number,
  ): void {
    if (!this.uiPickable()) return;
    const count = this.marks().length;
    let next: number;
    switch (event.key) {
      case 'Enter':
      case ' ':
        event.preventDefault();
        this.pick(index);
        return;
      case 'ArrowRight':
      case 'ArrowDown':
        next = Math.min(count - 1, position + 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = Math.max(0, position - 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = count - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.focused.set(next);
    this.host
      .querySelectorAll<SVGGElement>('.ui-bar-chart__bar')
      .item(next)
      ?.focus();
  }
}
