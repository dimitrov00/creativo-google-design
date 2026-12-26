import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  contentChild,
  effect,
  input,
  isDevMode,
} from '@angular/core';
import {
  provideUiEnvironmentModifier,
  type UiEnvironmentModifier,
  UI_MEDIA_SLOT_ENVIRONMENT,
} from '@creativo/ui/foundations';
import { UiGauge } from './headline-gauge';

/**
 * The ring a headline's face can wear. `warning` is the one tone the head
 * needs today: a client whose online booking is paused (the state line says
 * it in words; the ring is decoration, as the Contacts card's is).
 */
export type UiHeadlineMediaTone = 'warning';

/**
 * ≙ a navigation title's display mode, said for a PAGE'S HEAD. `standard`
 * is every sheet page's head: the title on the leading edge, the face (when
 * there is one) a `large` disc at the trailing edge. `hero` is a PROFILE:
 * the face on top, centred and `extraLarge`, the name under it — the page
 * is about that one person, or that one medal (revision 3, R2-C).
 */
export type UiHeadlineStyle = 'standard' | 'hero';

/**
 * THE HEAD'S FACE (≙ a Contacts card photo, 2026-09-28) — exactly one per
 * headline: `ui-avatar`, `ui-medal`. In the `standard` layout it is a
 * `large` (52) control at the TRAILING edge, so the leading title edge
 * stays every other sheet page's edge, and it fades on the large title's
 * exit timeline (sheet-headline.css), so the disc never ghosts behind the
 * bar's chips.
 * In the `hero` layout it is `extraLarge` (112), centred over the name, and
 * leaves on a timeline of its OWN (sheet-headline.css).
 *
 * The media is projected, never imported: a pattern cannot know which
 * control is the face. The head only needs to KNOW one is there, and
 * `contentChild` sees only an imported directive — hence the bundle,
 * `UI_SHEET_HEADLINE`, which every consumer with a face imports.
 *
 * @uiPartOf ui-sheet-headline
 * @uiPurpose Marks the one projected avatar or medal as the headline's
 *   face.
 */
@Directive({
  selector: '[uiHeadlineMedia]',
  host: { class: 'ui-headline-media' },
})
export class UiHeadlineMedia {}

/**
 * THE FACE'S PLATE (revision 3, hero only) — one white capsule on the
 * face's lower rim, half over it: a client's tier. It is the consumer's
 * `span[uiBadge]` (a pattern imports no control), and the plate gives it
 * the media behind it (`backdrop: media`), so it is the white on-media
 * plate with nothing more written. It is
 * projected INSIDE the media, so whatever happens to the face happens to
 * it: it rises with it, it leaves with it, it is `aria-hidden` with it.
 * The consumer says its words in a visually hidden `span` after the quiet
 * line.
 *
 * @uiPartOf ui-sheet-headline
 * @uiPurpose Marks the badge that stands on the lower rim of a hero
 *   headline's face, such as a client's tier.
 */
@Directive({
  selector: '[uiHeadlinePlate]',
  host: { class: 'ui-headline-plate' },
  providers: [provideUiEnvironmentModifier(UiHeadlinePlate)],
})
export class UiHeadlinePlate implements UiEnvironmentModifier {
  /** It stands on the face: the media behind it. */
  readonly environmentValues = UI_MEDIA_SLOT_ENVIRONMENT;
}

/** The ring the hero draws round its face: how full, and in which tone. */
interface HeadlineRing {
  readonly value: number;
  readonly tone: UiHeadlineMediaTone | null;
}

/**
 * A SHEET PAGE'S HEAD — its large title and the lines under it, said
 * once (2026-09-24).
 *
 * The visit sheet's pages had drifted into four heads: a bare title, a
 * title in a compact stack with a description, a title with a "consequence"
 * line at the page's own gap in a tertiary footnote (2.85:1 on a light
 * sheet), and — on the one page with a search — a title in a wrapper that
 * FOLDS while the search is engaged. The day's own sheets used a fifth, a
 * tight stack. This is the one head: the title (`uiSheetLargeTitle`, the
 * sheet header's sentinel) and at most TWO quiet lines under it, tight, the
 * platform's navigation subtitle (two since revision 3: the history's
 * facts take a second).
 *
 * `uiFolded` is the `.searchable` grammar: while a search is engaged the
 * head folds away and the field rises under the bar, where the compact
 * title lands — the owner tells the sheet (`titleCollapsed`), because a
 * title folded in place never scrolls under the bar for the observer to
 * see it cross. The folded title also gives up its view-timeline, so the
 * scroll-linked reveal goes inert and the shell's flip shows the compact
 * title instead.
 *
 * ```html
 * <ui-sheet-headline [uiFolded]="searching()">
 *   <h2 uiSheetLargeTitle id="page-title" uiText uiFont="largeTitle">…</h2>
 *   <p uiText uiFont="subheadline" uiForegroundStyle="secondary">…</p>
 * </ui-sheet-headline>
 * ```
 *
 * Ink and type stay with the projected content, as `ui-empty-state` keeps
 * them. The fold takes the page's own gap with it; a container spaced other
 * than `comfortable` says so with `--ui-sheet-headline-gap`.
 *
 * WHERE IT STANDS (docs/styling-conventions.md «Large titles»). The head
 * is its bar's second row, as UINavigationBar's large-title row is the row
 * under its 44 pt one, and it places itself, as SwiftUI places a
 * `.navigationTitle`: its title's line box stands `--sys-large-title-gap`
 * (18) under the bar's buttons — the capitals ≈22, as iOS 26 — on a page
 * and in a sheet, under a `ui-sheet-header` or a one-row sticky
 * `ui-toolbar` alike. The bar leaves `--sys-bar-edge-room` under its
 * buttons (a page under a toolbar starts at `--ui-toolbar-large-title-inset`,
 * which says the same) and the head's own top margin adds the rest, so its
 * container pads nothing above it and no screen does the sum. A hero rises
 * into the bar's row instead (`--ui-sheet-headline-rise`); a folded head
 * gives its row back. The room is BELOW the head: what follows stands at
 * the container's own gap (`comfortable`, 24).
 *
 * A FACE, TRAILING (2026-09-28; `standard`): one `[uiHeadlineMedia]`
 * control at the trailing edge, the title column floored at the disc's
 * height and centred in it — a one-line title with its line sits balanced
 * beside the 52 disc; a longer title grows downward while the disc stays on
 * its first line. `uiMediaTone` rings the face (inset: the body clips).
 * Still in the system; no page of the client stack uses it.
 *
 * ```html
 * <ui-sheet-headline [uiMediaTone]="paused() ? 'warning' : null">
 *   <h2 uiSheetLargeTitle id="page-title" uiText uiFont="title2">…</h2>
 *   <p uiText uiFont="subheadline" uiForegroundStyle="secondary">…</p>
 *   <ui-avatar uiHeadlineMedia uiControlSize="large" [uiName]="name()" />
 * </ui-sheet-headline>
 * ```
 *
 * THE HERO (revision 3; `uiHeadlineStyle="hero"`): you are in somebody's
 * profile, and the head says so. One centred column: the face
 * (`extraLarge`, 112) in a ring box of 128, the name under it (`title`
 * 28/700, the page's one 28), the quiet lines under the name. The DOM stays
 * title first — the media is `aria-hidden` and only MOVED above.
 *
 * - THE RING (`uiMediaValue`, 0 … 1) is a `ui-gauge` of the circular style
 *   round the face: progress to the next tier. `null` draws none and keeps
 *   the box, so nothing moves when a flag flips. `uiMediaTone="warning"`
 *   wins over it: a FULL ring in the warning tone. A projected `ui-medal`
 *   wears its own ring: leave the value `null`.
 *   LOADED ONLY FOR A HERO THAT RINGS (2026-12-16): the gauge (and the mark
 *   scale it carries) is a deferred block (`@defer (on immediate)`), fetched
 *   the first time a hero draws a ring and never for a standard head or a
 *   ringless face, so a page with no ring ships none of it. Nothing jumps
 *   when it arrives: the ring box is held whether a ring is drawn or not,
 *   and the ring paints into it under the face, where it always stood (SwiftUI
 *   has no bundle to split; ≙ a view a `Gauge` appears in once its data is
 *   there, its frame fixed beforehand).
 * - THE PLATE (`[uiHeadlinePlate]`) stands on the ring box's bottom edge.
 * - THE RISE (`--ui-sheet-headline-rise`, the consumer's) lifts the head
 *   into the bar's row, between ‹ and ✕. The glance sets
 *   `calc(var(--modal-sheet-chrome-height) - var(--sys-space-comfortable))`;
 *   the medal's page sets none.
 * - THE STAGE (`uiMediaStage`) gives the face a panel of its own: an
 *   accent wash the column wide, a white spotlight under the ring, the
 *   pass's two discs in its trailing part. A medal's page, not a person's.
 * - THE EXIT: the face, its ring, its plate and its stage leave together,
 *   on the media's OWN view-timeline, before they reach the bar; without
 *   scroll-driven animations they leave with the bar's flip, which the
 *   sheet holding the head says in `--ui-sheet-bar-landed` (1 once the bar
 *   above has landed, else 0; ui-modal-sheet writes it on its scroller,
 *   and a page writes none, so its face stays).
 *
 * A trailing face leaves with the large title, on the title's timeline and
 * over the same first half of its exit (sheet-headline.css owns that fade).
 *
 * ```html
 * <ui-sheet-headline
 *   uiHeadlineStyle="hero"
 *   [uiMediaTone]="paused() ? 'warning' : null"
 *   [uiMediaValue]="tierProgress()"
 * >
 *   <h2 uiSheetLargeTitle id="page-title" uiText uiFont="title">…</h2>
 *   <p uiText uiFont="callout" uiForegroundStyle="secondary">…</p>
 *   <span uiVisuallyHidden>Злато, още 7 посещения до Платина</span>
 *   <ui-avatar uiHeadlineMedia uiDisplaySize="extraLarge" [uiName]="name()" />
 *   <span uiHeadlinePlate uiBadge uiIcon="loyalty.tier">Злато</span>
 * </ui-sheet-headline>
 * ```
 *
 * The ring, the plate and the stage belong to the hero: on a `standard`
 * head they draw nothing, and development says so once.
 *
 * @uiPurpose The head of a page or a sheet page in its content, straight
 *   under its bar: the large title, up to two quiet lines under it and an
 *   optional face, folding away while a search is engaged.
 * @uiSwiftUI a large `.navigationTitle` with a `.navigationSubtitle`; the
 *   fold is the `.searchable` grammar
 * @uiAliases large title, page title, headline, hero header, profile
 *   header, subtitle
 * @uiNotThis The bar pinned above it, with the grabber and the compact
 *   title, is `ui-sheet-header`; a heading inside the page is
 *   `ui-section-header`.
 */
@Component({
  selector: 'ui-sheet-headline',
  imports: [UiGauge],
  template: `
    <div class="ui-sheet-headline__body">
      <div class="ui-sheet-headline__text"><ng-content /></div>
      <span class="ui-sheet-headline__media" aria-hidden="true">
        @if (stage()) {
          <span class="ui-sheet-headline__spot"></span>
          <span class="ui-sheet-headline__motif" data-disc="major"></span>
          <span class="ui-sheet-headline__motif" data-disc="minor"></span>
        }
        @if (ring(); as ring) {
          @defer (on immediate) {
            <ui-gauge
              class="ui-sheet-headline__ring"
              aria-hidden="true"
              uiGaugeStyle="circularCapacity"
              uiControlSize="extraLarge"
              [uiValue]="ring.value"
              [uiMin]="0"
              [uiMax]="1"
              uiLabel=""
              uiValueText=""
              [attr.data-tone]="ring.tone"
            />
          }
        }
        <ng-content select="[uiHeadlineMedia]" />
        <ng-content select="[uiHeadlinePlate]" />
      </span>
    </div>
  `,
  styleUrl: './sheet-headline.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped, as every DS component: bare `.ui-*` selectors never match a
  // component's own host under emulated encapsulation.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-sheet-headline',
    '[attr.data-headline-style]': 'uiHeadlineStyle()',
    '[attr.data-foldable]': 'uiFolded() === undefined ? null : ""',
    '[attr.data-folded]': 'uiFolded() ? "" : null',
    '[attr.data-media]': 'media() ? "" : null',
    '[attr.data-media-tone]': 'media() ? uiMediaTone() : null',
    '[attr.data-media-stage]': 'stage() ? "" : null',
    '[attr.data-plate]': 'plated() ? "" : null',
  },
})
export class UiSheetHeadline {
  /** Set during search. With no binding the headline never folds. */
  readonly uiFolded = input<boolean, unknown>(undefined, {
    transform: booleanAttribute,
  });
  /** ≙ the head's display mode: `hero` centres an `extraLarge` face over the name. */
  readonly uiHeadlineStyle = input<UiHeadlineStyle>('standard');
  /** The ring the face wears; `null` (the default) is no ring. In the hero it wins over `uiMediaValue`. */
  readonly uiMediaTone = input<UiHeadlineMediaTone | null>(null);
  /** Hero only: how full the ring round the face is, 0 … 1; `null` draws no ring and keeps its box. */
  readonly uiMediaValue = input<number | null>(null);
  /** Hero only: the face stands on a stage (a medal's page). */
  readonly uiMediaStage = input(false, { transform: booleanAttribute });

  /** The projected face, when the consumer imported the directive. */
  protected readonly media = contentChild(UiHeadlineMedia);
  /** The projected plate, when the consumer imported the directive. */
  private readonly plate = contentChild(UiHeadlinePlate);

  /** A hero with a face: the one head that draws a ring, a plate, a stage. */
  private readonly heroFace = computed(
    () => this.uiHeadlineStyle() === 'hero' && this.media() !== undefined,
  );

  protected readonly stage = computed(
    () => this.heroFace() && this.uiMediaStage(),
  );

  protected readonly plated = computed(
    () => this.heroFace() && this.plate() !== undefined,
  );

  /** The warning ring is FULL and wins; else the value's arc; else no ring. */
  protected readonly ring = computed<HeadlineRing | null>(() => {
    if (!this.heroFace()) return null;
    if (this.uiMediaTone() === 'warning') return { value: 1, tone: 'warning' };
    const value = this.uiMediaValue();
    if (value === null) return null;
    return {
      value: Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0,
      tone: null,
    };
  });

  constructor() {
    if (isDevMode()) {
      let warned = false;
      effect(() => {
        if (warned || this.uiHeadlineStyle() === 'hero') return;
        const asked = [
          this.uiMediaValue() !== null ? 'uiMediaValue' : null,
          this.uiMediaStage() ? 'uiMediaStage' : null,
          this.plate() !== undefined ? '[uiHeadlinePlate]' : null,
        ].filter((name) => name !== null);
        if (asked.length === 0) return;
        warned = true;
        console.warn(
          `[ui-sheet-headline] ${asked.join(', ')}: the ring, the plate and ` +
            `the stage belong to uiHeadlineStyle="hero"; a standard head ` +
            `draws none of them.`,
        );
      });
    }
  }
}

/**
 * Import bundle: `contentChild` matches only an IMPORTED directive, so a
 * head with a face imports all of it — `UiSheetHeadline` alone projects the
 * face's node but never learns it is there, and draws no media column.
 */
export const UI_SHEET_HEADLINE = [
  UiSheetHeadline,
  UiHeadlineMedia,
  UiHeadlinePlate,
] as const;
