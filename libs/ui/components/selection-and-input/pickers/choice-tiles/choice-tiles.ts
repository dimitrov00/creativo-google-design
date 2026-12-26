import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { UiIcon, type UiIconName } from '@creativo/ui/foundations';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import {
  radioGroupStep,
  radioGroupTabStop,
} from '../../radio-groups/radio-group';

export type UiChoiceTileSize = 'regular' | 'large' | 'wide';

/** One tile in a `ui-choice-tiles` grid. */
export interface UiChoiceTile {
  readonly id: string;
  /** The figure or word the tile is — «2,00 €», «Без». */
  readonly label: string;
  /**
   * A glyph the tile is, drawn ALONE (≙ a `Label` under
   * `.labelStyle(.iconOnly)`): the label is no longer drawn but stays the
   * tile's name — read aloud, and the tip a pointer's hover shows, as the
   * text editor's glyph tools do. A grid of icons reads by its glyphs;
   * words under each would say twice what the glyph says (owner,
   * 2026-12-18).
   */
  readonly icon?: UiIconName;
  /** A quieter second line — the share, the sum a round-up adds. */
  readonly detail?: string;
  /**
   * How much of the grid the tile takes — a BENTO, not a row of equals
   * (owner, 2026-09-16): `regular` is one cell, `large` two by two for a
   * tile that carries two facts (a round-up's target and what it adds),
   * `wide` a full row for the one that is a different kind of thing
   * («Друга сума»). Cells pack densely, so order the tiles for the eye.
   */
  readonly size?: UiChoiceTileSize;
  /** Shown, not removed, and picks nothing (the menus' own rule). */
  readonly disabled?: boolean;
  /** The tile's `data-testid`, when a test needs to find it. */
  readonly testId?: string;
}

/**
 * The least a tile's label is drawn at, of its own size, to keep its widest
 * piece whole (≙ `.lineLimit(1).minimumScaleFactor(0.75)`): «10,00 €» in a
 * quarter of a 320px sheet. A label breaks only where its words do; a
 * figure and its unit (a no-break space apart) never break.
 */
export const UI_CHOICE_TILE_MIN_SCALE = 0.75;

/**
 * The scale a label is drawn at: whole while its widest piece (`needed`)
 * fits the tile's room, else what fits, never under the floor.
 */
export function choiceTileScale(room: number, needed: number): number {
  if (room <= 0 || needed <= room) return 1;
  return Math.max(UI_CHOICE_TILE_MIN_SCALE, room / needed);
}

/**
 * THE CHOICE TILES — one option out of a few, laid out as a grid of tiles
 * rather than a column of rows (owner, 2026-09-15: "predefined tiles plus a
 * custom option … more Apple-like"). Apple Cash's quick amounts over the
 * keypad, the tip grids of Uber and Square: a figure per tile, its share
 * beneath, the chosen one washed and ringed in the accent. A tile may be
 * a GLYPH alone instead (`icon`), its word kept as its name: a grid of
 * icons to choose one from, as Reminders and Microsoft Calendar offer a
 * list or an event.
 *
 * Semantics are a RADIO GROUP: `role="radiogroup"` on the grid, `role="radio"`
 * + `aria-checked` on every tile, the arrow keys (and Home and End) moving
 * the check the way native radios do, and ONE tab stop for the whole grid —
 * the keyboard model `ui-segmented-control` has, from the same two functions
 * (`radio-group.ts`). The consumer owns the selection and answers `uiPicked`
 * with a new `uiSelectedId`, exactly like `ui-choice-menu`.
 *
 * Every tile takes the house `[data-interactive]` grammar, so hover, press
 * and focus read like every row and card in the app.
 *
 * @uiPurpose One option out of a few, shown as a grid of tiles with a figure
 *   and a second line each, or a glyph alone, such as tip amounts or an icon.
 * @uiSwiftUI none
 * @uiAliases radio group, radio tiles, option grid, tip picker, quick amounts,
 *   icon grid, icon picker, symbol picker
 * @uiNotThis Short one-word answers are `ui-segmented-control`; a long list is
 *   `ui-choice-menu`.
 */
@Component({
  selector: 'ui-choice-tiles',
  imports: [UiIcon, UiInteractiveDirective],
  template: `
    <div
      role="radiogroup"
      class="ui-choice-tiles__grid"
      [style.--ui-choice-tiles-columns]="uiColumns()"
      [attr.aria-label]="uiLabel() || null"
    >
      @for (tile of uiTiles(); track tile.id) {
        <button
          type="button"
          role="radio"
          class="ui-choice-tile"
          uiInteractive
          [attr.aria-checked]="tile.id === uiSelectedId()"
          [attr.data-selected]="tile.id === uiSelectedId() ? '' : null"
          [attr.data-size]="tile.size ?? 'regular'"
          [attr.data-glyphed]="tile.icon ? '' : null"
          [attr.title]="tile.icon ? tile.label : null"
          [attr.data-tile-id]="tile.id"
          [attr.data-testid]="tile.testId ?? null"
          [attr.tabindex]="tile.id === tabStop() ? 0 : -1"
          [disabled]="tile.disabled ?? false"
          (click)="pick(tile)"
          (keydown)="onKeydown($event)"
        >
          @if (tile.icon) {
            <!-- The glyph is the tile's figure, at the prominent step (24). -->
            <ui-icon
              class="ui-choice-tile__glyph"
              uiImageScale="large"
              [uiName]="tile.icon"
            />
          }
          <!-- A glyph tile's word is its name only: the shared
               visually-hidden recipe keeps it in the tree, out of sight. -->
          <span
            class="ui-choice-tile__label"
            [attr.data-visually-hidden]="tile.icon ? '' : null"
            >{{ tile.label }}</span
          >
          @if (tile.detail) {
            <span class="ui-choice-tile__detail">{{ tile.detail }}</span>
          }
        </button>
      }
    </div>
  `,
  styleUrl: './choice-tiles.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped, like every DS composition: `.ui-*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'ui-choice-tiles' },
})
export class UiChoiceTiles {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly uiTiles = input.required<readonly UiChoiceTile[]>();
  readonly uiSelectedId = input<string | null>(null);
  /** The group's accessible name — what the choice is OF. */
  readonly uiLabel = input('');
  /** Cells across. Three for a plain grid; four makes room for a bento of large and regular tiles. */
  readonly uiColumns = input(3);
  readonly uiPicked = output<string>();

  constructor() {
    this.fitsTheLabels();
  }

  /**
   * THE LABELS AT THE SIZE THAT FITS (`choiceTileScale`). Each label is laid
   * out at its own size first; one whose widest piece runs past its tile
   * is drawn smaller, down to the floor. Asked again when the tiles change,
   * when the grid's width does, and when the page's fonts finish loading.
   * All labels are reset, then all read, then all written: one layout.
   * Transitions are held off while it measures and writes: under reduced
   * motion the house gives every property a 1 ms transition, and a reset
   * size read back at once is still the old one, so the words were judged
   * to fit at the size they were drawn at and a refit (a resize) left
   * «10,00 €» whole-size and cut. (The segmented control's fit, which
   * found it, does the same.)
   */
  private fitsTheLabels(): void {
    if (typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const fit = (): void => {
      frame = 0;
      const labels = Array.from(
        this.host.nativeElement.querySelectorAll<HTMLElement>(
          // A glyph tile's hidden name has no room to fit.
          '.ui-choice-tile__label:not([data-visually-hidden])',
        ),
      );
      for (const label of labels) {
        label.style.transition = 'none';
        label.style.removeProperty('font-size');
      }
      // Measured to the fraction: `clientWidth` and `scrollWidth` round, and
      // 52.2 of words in a 51.7 box read as a fit. The words' own width is
      // a range over them; the room is the label's box.
      const words = document.createRange();
      const read = labels.map((label) => {
        words.selectNodeContents(label);
        return {
          scale: choiceTileScale(
            label.getBoundingClientRect().width,
            words.getBoundingClientRect().width,
          ),
          size: parseFloat(getComputedStyle(label).fontSize),
        };
      });
      labels.forEach((label, index) => {
        const { scale, size } = read[index] ?? { scale: 1, size: 0 };
        // Rounded down to a tenth of a pixel, so the words land inside.
        if (scale < 1) {
          label.style.fontSize = `${Math.floor(size * scale * 10) / 10}px`;
        }
      });
      // The written sizes take hold (one style read flushes them) before
      // the transitions come back.
      if (labels[0] !== undefined) void getComputedStyle(labels[0]).fontSize;
      for (const label of labels) label.style.removeProperty('transition');
    };
    const ask = (): void => {
      if (frame === 0) frame = requestAnimationFrame(fit);
    };
    const observer = new ResizeObserver(ask);
    observer.observe(this.host.nativeElement);
    const fonts = typeof document === 'undefined' ? undefined : document.fonts;
    fonts?.addEventListener('loadingdone', ask);
    afterRenderEffect(() => {
      this.uiTiles();
      ask();
    });
    inject(DestroyRef).onDestroy(() => {
      observer.disconnect();
      fonts?.removeEventListener('loadingdone', ask);
      if (frame !== 0) cancelAnimationFrame(frame);
    });
  }

  /** One tab stop: the chosen tile, else the first that can be. */
  protected readonly tabStop = computed(() =>
    radioGroupTabStop(this.uiTiles(), this.uiSelectedId()),
  );

  protected pick(tile: UiChoiceTile): void {
    if (tile.disabled) return;
    this.uiPicked.emit(tile.id);
  }

  /** The arrows, Home and End move the check through the enabled tiles — native radios. */
  protected onKeydown(event: KeyboardEvent): void {
    const tiles = this.uiTiles().filter((tile) => !tile.disabled);
    const current = tiles.findIndex((tile) => tile.id === this.uiSelectedId());
    const step = radioGroupStep(event.key, current, tiles.length);
    if (step === null) return;
    const next = tiles[step];
    if (next === undefined) return;
    event.preventDefault();
    this.uiPicked.emit(next.id);
    // Matched by dataset, not by a selector: an id is the consumer's own
    // string and `CSS.escape` is not everywhere a test runs.
    Array.from(
      this.host.nativeElement.querySelectorAll<HTMLElement>('[data-tile-id]'),
    )
      .find((tile) => tile.dataset['tileId'] === next.id)
      ?.focus();
  }
}
