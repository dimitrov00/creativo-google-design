import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ViewEncapsulation,
  input,
} from '@angular/core';
import {
  provideUiEnvironmentModifier,
  type UiEnvironmentModifier,
} from '@creativo/ui/environment';
import { UI_MEDIA_SLOT_ENVIRONMENT } from '../media-slot/media-slot';

/** What a fleck is cut as: a 6 pt dot, a 4 × 12 bar, a 12 pt four-point spark. */
export type UiOccasionFleckShape = 'dot' | 'bar' | 'spark';

/** The two inks, both at full strength: white and near-black. */
export type UiOccasionFleckInk = 'light' | 'dark';

/** One mark of the fixed map. */
export interface UiOccasionFleck {
  readonly shape: UiOccasionFleckShape;
  readonly ink: UiOccasionFleckInk;
  /** Its CENTRE, in percent of the band's inline size, from the leading edge. */
  readonly x: number;
  /** Its centre, in percent of the band's block size, from the top. */
  readonly y: number;
  /** Degrees. A bar's angle; a spark's tilt; nothing to a dot. */
  readonly turn: number;
  /** Stays in a container narrower than 22.5rem: a corner's, or one of the four nearest the trailing edge. */
  readonly kept: boolean;
}

/**
 * THE MAP. Fourteen marks over the WHOLE band, in percent so the map
 * scales with the band: six along the top, two in the space past the
 * title, six along the foot. It is read as a path (along the top, down
 * the trailing edge, back along the foot) and the inks alternate along
 * it, so no edge and no corner is all one ink. The bars stand at four
 * angles.
 *
 * The two rows stand clear of the title's row by construction (a mark's
 * centre is within 17 % of an edge and its half-height is 6 of the
 * band's 96), and what a long title still reaches it covers: the text
 * column paints the band's own colour behind its box.
 *
 * `kept` marks the eight a narrow band keeps: the four corners' and the
 * four nearest the trailing edge that no title can reach, four of each
 * ink. Beside the title's end stand a spark and a bar, never a dot: a
 * dot after «34 г.» reads as punctuation.
 */
export const UI_OCCASION_FLECKS: readonly UiOccasionFleck[] = [
  { shape: 'dot', ink: 'light', x: 4.5, y: 16, turn: 0, kept: true },
  { shape: 'bar', ink: 'dark', x: 19, y: 13, turn: 38, kept: false },
  { shape: 'spark', ink: 'light', x: 37, y: 15, turn: 0, kept: false },
  { shape: 'dot', ink: 'dark', x: 56, y: 12, turn: 0, kept: false },
  { shape: 'bar', ink: 'light', x: 73, y: 15, turn: -24, kept: true },
  { shape: 'spark', ink: 'dark', x: 93.5, y: 15, turn: 12, kept: true },
  { shape: 'spark', ink: 'light', x: 88, y: 39, turn: -8, kept: false },
  { shape: 'bar', ink: 'dark', x: 95.5, y: 58, turn: 74, kept: true },
  { shape: 'dot', ink: 'light', x: 94, y: 84, turn: 0, kept: true },
  { shape: 'bar', ink: 'dark', x: 80, y: 84, turn: 38, kept: true },
  { shape: 'dot', ink: 'light', x: 64, y: 85, turn: 0, kept: true },
  { shape: 'spark', ink: 'dark', x: 46, y: 83, turn: -10, kept: false },
  { shape: 'dot', ink: 'light', x: 27, y: 86, turn: 0, kept: false },
  { shape: 'bar', ink: 'dark', x: 5.5, y: 83, turn: 112, kept: true },
];

/**
 * The occasion band's detail slot: the one badge under its title. It gives
 * the badge the media behind it (`backdrop: media`), as the band is the
 * solid accent.
 *
 * @uiPartOf ui-occasion-band
 * @uiPurpose Marks the one badge under an occasion band's title and draws it
 *   on-media.
 */
@Directive({
  selector: '[uiOccasionDetail]',
  providers: [provideUiEnvironmentModifier(UiOccasionDetail)],
})
export class UiOccasionDetail implements UiEnvironmentModifier {
  /** It stands on the band: the media behind it. */
  readonly environmentValues = UI_MEDIA_SLOT_ENVIRONMENT;
}
/**
 * THE OCCASION BAND — a moment said in colour: «Рожден ден днес» as a
 * solid accent band, the occasion's glyph on a white disc at its leading
 * edge, the title in the display face beside it, a static scatter of
 * flecks over the rest (client card, revision 3 §3.4). A moment is a
 * banner, never a capsule in a row (owner, 2026-09-29: "it should be like
 * a banner or some colourful card so it's instantly recognisable").
 *
 * Two lives. STANDALONE it is a card of its own, fully rounded and
 * lifted, and the consumer gives it `role="note"`. INSIDE A TICKET it is
 * the first child of `[uiCouponCard]`, which finds it by this class
 * (`contentChild(UiOccasionBand)`), stamps `data-occasion` on itself,
 * moves its own tear and notches to the seam under it and, through the
 * band's hooks set on itself, squares the band's foot, takes its lift
 * (the ticket's shadow is the one shadow) and cuts the notches into it.
 *
 * `uiTitle` is the occasion in a few words, on ONE line; a title the band
 * cannot hold ends in an ellipsis, it never wraps. It is the only text on
 * the orange, and it is a display figure (24/700): small words do not
 * stand on the solid accent, so a fact that belongs to the occasion goes
 * in the title («Рожден ден · 34 г.») or on the ticket's white body.
 *
 * Slots (projected, so this pattern imports no control):
 * `[uiOccasionGlyph]`, a `ui-icon` on the white disc; `[uiOccasionDetail]`,
 * ONE `span[uiBadge]` under the title, for a consumer that needs it: the
 * slot gives it the media behind it, so it is the on-media plate.
 *
 * THE FLECKS are fourteen shapes in two inks at full strength, white and
 * near-black, on a fixed map (`UI_OCCASION_FLECKS`): no motion, no
 * gradient, no emoji, nothing random, so the band is the same band every
 * time it is seen. They lie in a layer UNDER the text column, which
 * paints the band's colour behind its own box: the title's row is solid
 * whatever the title's length. A NARROW band (the column of a sheet
 * under 22.5rem, the 330 pt phone's) keeps eight of them (the corners'
 * and the four nearest the trailing edge), never none, and sets its
 * title a step smaller, still a display figure, so «Рожден ден · 34 г.»
 * stays whole. Decoration to a reader: the layer is `aria-hidden`.
 *
 * Custom properties, each read with its default at the use site and
 * never declared on the band, so an ancestor may set them. Inside a ticket
 * the height is set on the TICKET, which places its tear by it; the band
 * inherits it.
 *
 * @uiCssVar --ui-occasion-band-height The band's block size, in place of
 *   6rem; a ticket places its tear by the same value.
 * @uiCssVar --ui-occasion-band-surface The band's fill, in place of the solid
 *   accent.
 * @uiCssVar --ui-occasion-band-foot-radius The band's bottom corners, in
 *   place of the prominent radius: a ticket squares them.
 * @uiCssVar --ui-occasion-band-shadow The band's lift, in place of the
 *   raised elevation: a ticket takes it (its own shadow is the one shadow).
 * @uiCssVar --ui-occasion-band-mask A mask on the band's box, in place of
 *   none: a ticket cuts its notches into the band's foot.
 * @uiPurpose A solid accent banner that announces a moment such as a birthday,
 *   as a card of its own or as the top of a coupon ticket.
 * @uiSwiftUI none
 * @uiAliases banner, occasion, birthday, celebration, hero band
 * @uiNotThis A message about a state, a warning or an error is `ui-notice`.
 */
@Component({
  selector: 'ui-occasion-band',
  template: `
    <span class="ui-occasion-band__flecks" aria-hidden="true">
      @for (fleck of flecks; track $index) {
        <span
          class="ui-occasion-band__fleck"
          aria-hidden="true"
          [attr.data-shape]="fleck.shape"
          [attr.data-ink]="fleck.ink"
          [attr.data-kept]="fleck.kept ? '' : null"
          [style.--ui-occasion-fleck-x]="fleck.x + '%'"
          [style.--ui-occasion-fleck-y]="fleck.y + '%'"
          [style.--ui-occasion-fleck-turn]="fleck.turn + 'deg'"
        ></span>
      }
    </span>
    <span class="ui-occasion-band__lead">
      <span class="ui-occasion-band__glyph" aria-hidden="true"
        ><ng-content select="[uiOccasionGlyph]"
      /></span>
      <span class="ui-occasion-band__lines">
        <span class="ui-occasion-band__title">{{ uiTitle() }}</span>
        <ng-content select="[uiOccasionDetail]" />
      </span>
    </span>
  `,
  styleUrl: './occasion-band.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like every pattern: `.ui-occasion-band__*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-occasion-band',
  },
})
export class UiOccasionBand {
  /** The occasion, in a few words and on ONE line: «Рожден ден днес». */
  readonly uiTitle = input.required<string>();

  protected readonly flecks = UI_OCCASION_FLECKS;
}
