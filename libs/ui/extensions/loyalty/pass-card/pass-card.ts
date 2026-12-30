import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';
import { UiAvatar } from '@creativo/ui/content';
import {
  provideUiEnvironmentModifier,
  type UiEnvironmentModifier,
  UI_MEDIA_SLOT_ENVIRONMENT,
} from '@creativo/ui/foundations';

/** The parts `uiTestId` stamps. */
type UiPassCardPart = 'figure' | 'holder' | 'detail' | 'state';

/**
 * The pass card's plate slot: the badge on the field's top row. It gives
 * the badge the media behind it (`backdrop: media`), as the field is the
 * solid accent.
 *
 * @uiPartOf ui-pass-card
 * @uiPurpose Marks the one plate on a pass card's field, such as a client's
 *   tier, and draws it on-media.
 */
@Directive({
  selector: '[uiPassBadge]',
  providers: [provideUiEnvironmentModifier(UiPassBadge)],
})
export class UiPassBadge implements UiEnvironmentModifier {
  /** It stands on the field: the media behind it. */
  readonly environmentValues = UI_MEDIA_SLOT_ENVIRONMENT;
}
/**
 * THE PASS CARD — what a client holds with the shop, drawn as the card in
 * their wallet (client card, revision 3 §3.5; owner, 2026-09-29: "could be
 * made like a WALLET"). One per page, and the page's one orange slab.
 *
 * TWO PARTS INSIDE ONE RADIUS. The FIELD is the solid accent, the same
 * orange in both themes: the shop's mark and ONE plate on its top row,
 * the balance written out at its foot («371 точки»), the figure and its
 * unit on one baseline. Only display sizes stand on the orange (the
 * accent law, rule 4): a white figure at 36/800 and a white unit at
 * 20/700 are large text, a small white word is not. The FOOT is the
 * elevated surface (white in light, the lighter surface in dark) and
 * carries what is small, in ordinary ink: the holder over a quiet line,
 * and the state beside the holder when it says something.
 *
 * THE RATIO IS A FLOOR. The card is as wide as its column and at least
 * an ISO card tall (1.586): the field takes 62 % of that height, the foot
 * 38 %. A holder on two lines grows the FOOT, and the card by the line;
 * the field never gives way. When the holder and the state do not fit
 * one line (a long name, a narrow phone) the state steps under the quiet
 * line. Only the HOLDER decides that: the quiet line runs under both and
 * is as wide as the foot, so two clients whose names are as long have
 * the same card whatever month each of them first came in. Nothing on
 * the card is ever cut.
 *
 * THE MOTIF is two discs of the field's own ink at 10 %, in the field's
 * trailing 40 %, clipped by the field: no gradient, no picture. The
 * balance keeps to the leading 60 %, so no white figure ever lies over a
 * disc and its contrast is the solid's. A balance that cannot fit there
 * puts its unit on a line of its own.
 *
 * An overview stacks a centered companion above the available balance.
 * The separate `button[uiPassCompanion]` opens its details.
 * `uiLabel` is the ONE accessible name, in the consumer's words («Карта
 * за лоялност: Георги Петров, Злато, 371 точки за размяна, клиент от март
 * 2025 г.»), and THE FIELD IS THE IMAGE that carries it (`role="img"`, as
 * the streak track's figure is): a reader lands on the card's face and
 * hears the one sentence, its mark, plate and balance presentational
 * inside it. The holder's lines are in the name already and hidden. The
 * STATE line is not: the name does not carry it, so it stands outside the
 * image and is read after it. The host used to be a `role="group"` named
 * by `aria-label` — but a group's name is only announced on entering its
 * content, and a card without a state line had none: it was never said.
 *
 * Slots (projected, so this pattern imports no control):
 * `[uiPassCurrency]` is the optional symbol beside the overview figure.
 * Include the spoken unit in `uiLabel` even when using a symbol.
 * `[uiPassHeading]` replaces the mark in the overview. The button and its
 * heading stay outside the named image. Otherwise, `[uiPassMark]`, top-leading, the shop's `ui-logo` (drawn 20 tall, in
 * the field's ink); `[uiPassBadge]`, top-trailing, ONE plate, a
 * `span[uiBadge]` (the tier): the slot gives it the media behind it, so
 * it is white, its ink near-black, with nothing more written.
 *
 * `uiFrozen` desaturates the FIELD and changes nothing else: the values
 * stay, the foot stays, and the consumer's state line says «Замразено».
 *
 * Custom properties, each read with its default at the use site, so they
 * may be set on the card or on anything above it:
 * `--ui-pass-card-surface` (the field; `--sys-color-accent`),
 * `--ui-pass-card-ink` (the field's ink; `--sys-color-on-accent`),
 * `--ui-pass-card-foot` (the foot; `--sys-color-surface-elevated`),
 * `--ui-pass-card-motif` (the discs; the field's ink at 10 %).
 *
 * The card measures itself (`container-type: inline-size`), so it needs a
 * column to stand in: a block, a stack, a grid cell. It is never sized by
 * its own content.
 *
 * @uiPurpose The client's loyalty card drawn as a wallet pass: the balance
 *   on an accent field, the holder and the state on the foot.
 * @uiSwiftUI none
 * @uiAliases wallet pass, loyalty card, membership card, points card
 * @uiNotThis A plain surface that groups content is `ui-card`.
 */
@Component({
  selector: 'ui-pass-card',
  imports: [UiAvatar],
  template: `
    <ng-content select="[uiPassCompanion]" />
    <div
      class="ui-pass-card__field"
      [attr.role]="uiOverview() ? null : 'img'"
      [attr.aria-label]="uiOverview() ? null : uiLabel()"
    >
      @if (!uiOverview()) {
        <span class="ui-pass-card__motif" data-disc="major"></span>
        <span class="ui-pass-card__motif" data-disc="minor"></span>
      }
      <div class="ui-pass-card__top">
        <ng-content select="[uiPassHeading]" />
        <span class="ui-pass-card__mark"
          ><ng-content select="[uiPassMark]"
        /></span>
        <span
          class="ui-pass-card__badge"
          [attr.aria-hidden]="uiOverview() ? 'true' : null"
          ><ng-content select="[uiPassBadge]"
        /></span>
      </div>
      <span
        class="ui-pass-card__balance"
        [attr.data-figure-size]="figureSize()"
        [attr.role]="uiOverview() ? 'img' : null"
        [attr.aria-label]="uiOverview() ? uiLabel() : null"
      >
        <ng-content select="[uiPassCurrency]" />
        <span
          class="ui-pass-card__figure"
          [attr.data-testid]="testIdOf('figure')"
          >{{ uiFigure() }}</span
        >
        @if (uiUnit(); as unit) {
          <span class="ui-pass-card__unit">{{ unit }}</span>
        }
      </span>
    </div>
    <span class="ui-pass-card__foot">
      @if (uiHolder() || uiDetail()) {
        <span class="ui-pass-card__lines" aria-hidden="true">
          @if (uiHolder(); as holder) {
            <span class="ui-pass-card__identity">
              <ui-avatar
                aria-hidden="true"
                uiControlSize="small"
                [uiName]="holder"
                [uiSrc]="uiHolderAvatarSrc()"
              />
              <span
                class="ui-pass-card__holder"
                [attr.data-testid]="testIdOf('holder')"
                >{{ holder }}</span
              >
            </span>
          }
          @if (uiDetail(); as detail) {
            <span
              class="ui-pass-card__detail"
              [attr.data-testid]="testIdOf('detail')"
              ><span class="ui-pass-card__detail-line">{{ detail }}</span></span
            >
          }
        </span>
      }
      @if (uiState(); as state) {
        <span
          class="ui-pass-card__state"
          [attr.data-testid]="testIdOf('state')"
          >{{ state }}</span
        >
      }
    </span>
  `,
  styleUrls: ['./pass-card.css', './pass-card.overview.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped like every pattern: `.ui-pass-card__*` is the styling contract.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-pass-card',
    '[attr.data-overview]': "uiOverview() ? '' : null",
    '[attr.data-frozen]': "uiFrozen() ? '' : null",
  },
})
export class UiPassCard {
  /** In the client overview a centered [uiPassHeading] opens a guide. The
   * balance carries the pass name so the heading can remain interactive. */
  readonly uiOverview = input(false, { transform: booleanAttribute });
  /** The balance, pre-formatted: «371», «1 250», «−40». The DS formats no number. */
  readonly uiFigure = input.required<string>();
  /** «точки» — on the figure's baseline, a step smaller. */
  readonly uiUnit = input<string | null>(null);
  /** Whose card it is: «Георги Петров». A second line grows the foot, never shrinks the field. */
  readonly uiHolder = input<string | null>(null);
  /** A photo the viewer can already see. The shared avatar supplies initials otherwise. */
  readonly uiHolderAvatarSrc = input<string | null>(null);
  /** The quiet line under the holder: «Клиент от март 2025 г.». */
  readonly uiDetail = input<string | null>(null);
  /** The state line, on the holder's line, trailing; only when it says something («40 т. изтичат на 31.12»). */
  readonly uiState = input<string | null>(null);
  /** A frozen card: the FIELD desaturates, nothing else changes. */
  readonly uiFrozen = input(false, { transform: booleanAttribute });
  /** The accessible name of the whole card, one sentence — carried by the field, the card's image. */
  readonly uiLabel = input.required<string>();
  /** Stamps `<id>-figure`, `<id>-holder`, `<id>-detail` and `<id>-state` on the parts, for a test. */
  readonly uiTestId = input<string | null>(null);

  /** Reserve space for all digits including locale-specific separators. */
  protected readonly figureSize = computed(() => {
    if (!this.uiOverview()) return null;
    const length = this.uiFigure().length;
    if (length <= 3) return null;
    if (length <= 5) return 'medium';
    return length <= 7 ? 'regular' : 'long';
  });

  protected testIdOf(part: UiPassCardPart): string | null {
    const id = this.uiTestId();
    return id ? `${id}-${part}` : null;
  }
}
