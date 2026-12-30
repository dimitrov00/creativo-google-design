import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
  type UiControlSize,
  UiIcon,
  type UiIconName,
} from '@creativo/ui/foundations';
import { UiAsyncImage } from '../../image-views/async-image/async-image';

import {
  AVATAR_LOOKS,
  resolveAvatarLook,
  type UiAvatarDisplaySize,
} from './avatar.context';

/**
 * Custom element — composes `ui-async-image` internally, mirroring SwiftUI
 * `AsyncImage(url:) { image } placeholder: { monogram }`: the initial IS
 * the placeholder, shown while bytes load, kept on error, and permanent
 * for a null src.
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.10). Unset, the
 * disc is the size where it stands asks for (`avatar.context.ts`): regular,
 * filling a bar button's box and a row's leading column; small in a menu's
 * leading column. Its own `uiControlSize` wins, then a size a caller set on
 * an ancestor (`[uiControlSize]`), then the theme's looks, then the table.
 * The display tiers are written, never chosen by a context: `uiDisplaySize`
 * (`tile`, 64; `extraLarge`, the 112 portrait) wins over all of them.
 * Over media (`uiBackdrop="media"`) it stamps `data-on-media`, and the
 * shared grammar rings it, and any ring inside it, in the on-media ink.
 * `data-ui-context` says where it stands. A button gives what it holds its
 * own size, so a face in a button is the button's size unless it says its
 * own.
 *
 * KNOBS — each a one-off the caller or the composite writes, as SwiftUI
 * writes `.frame`, `.foregroundStyle` or `.background` on one view; none
 * comes from where the avatar stands:
 * - `--ui-avatar-fit` (inherited) is for a control or a label that holds a
 *   face INSET, its fill a ring round the disc (a scope trigger, a person
 *   chip, a grid column's name), or a picture that scales its faces with
 *   its own width (the orbit's seats): the disc's diameter at the control
 *   sizes, in place of the size's own. The monogram keeps its size's type,
 *   the glyph follows the disc, and the display tiers ignore it.
 * - `--ui-avatar-display-fit` is the same at the display tiers, set on the
 *   avatar itself (the orbit's centre portrait).
 * - `--ui-avatar-ink` is the ink of the monogram, the glyph and the film.
 * - `--ui-avatar-fill` is the disc's fill in place of the film, for a disc
 *   that is a mark rather than a face (a solid accent behind a white glyph).
 * - `--ui-avatar-ground` and `--ui-avatar-ring` are what a composite that
 *   lays faces over each other or over a line (a group, an orbit) gives
 *   them: an opaque ground under the film and a ring of it round the disc.
 * - `--ui-avatar-glyph-size` sizes a glyph placeholder on the icon ladder
 *   in place of its 55% of the disc (a caller's emblem).
 * - `--ui-avatar-monogram-font` is the monogram's type, a `font` shorthand
 *   (≙ `.font(.system(size:weight:))` on the monogram's `Text`), for a disc
 *   at a fit of its own whose letters the size's role overfills (the staff
 *   day's 22px barber mark: `700 0.5625rem/1.35 var(--sys-font-family-text)`).
 *   Unset, the monogram takes its size's role. The caller answers for the
 *   contrast of the ink it pairs with it.
 *
 * `--ui-avatar-disc` is not a knob: it is the disc's resolved diameter,
 * published on the host for what lays faces out to read (the group's
 * overlap) and for the glyph. To change it, set `--ui-avatar-fit` (the
 * control sizes) or `--ui-avatar-display-fit` (the display tiers).
 *
 * @uiPurpose One person as a round disc: their photo, or their initial while
 *   it loads or when there is none.
 * @uiSwiftUI `AsyncImage` with `.clipShape(Circle())`
 * @uiAliases avatar, profile picture, user photo, initials, monogram, face
 * @uiNotThis Several people as one mark are `ui-avatar-group`; a face over a
 *   name to choose from is `uiPersonTile`.
 * @uiCssVar --ui-avatar-fit The disc's diameter at the control sizes (small, regular, large), in place of the size's own. Inherited: set on the control or label that holds the face inset, or by a picture that scales its faces with its own width; the monogram keeps its size's type and the display tiers ignore it.
 * @uiCssVar --ui-avatar-display-fit The disc's diameter at the display tiers (tile, extraLarge), in place of the tier's own, for a picture that scales its faces with its own width (the orbit's centre); the monogram keeps its tier's type.
 * @uiCssVar --ui-avatar-ink The ink of the monogram, the glyph and the film behind them, in place of the surrounding ink (`currentColor`): the quiet rung is `var(--sys-color-secondary-label-on-fill)`.
 * @uiCssVar --ui-avatar-fill The disc's fill in place of the film of its ink, for a disc that is a mark rather than a face: `var(--sys-color-accent)` behind a white glyph (`--ui-avatar-ink: var(--sys-color-on-accent)`). A photo still covers it.
 * @uiCssVar --ui-avatar-ground The opaque ground under the disc's film, for a face laid over another face or a line (a group, an orbit); unset, the film is see-through.
 * @uiCssVar --ui-avatar-ring The disc's ring, as a box-shadow: a ring of the ground that cuts the face out of what it overlaps; unset, none.
 * @uiCssVar --ui-avatar-glyph-size The glyph placeholder's size, in place of 55% of the disc: a caller's emblem sets a step of the icon ladder (`var(--ui-icon-large)`).
 * @uiCssVar --ui-avatar-monogram-font The monogram's type, a `font` shorthand (`700 0.5625rem/1.35 var(--sys-font-family-text)`), in place of its size's role: for a disc at a fit of its own whose letters the role overfills. Inherited; set on the avatar's own class.
 */
@Component({
  selector: 'ui-avatar',
  imports: [UiAsyncImage, UiIcon],
  template: `
    <ui-async-image
      class="ui-avatar__media"
      [uiSrc]="uiSrc()"
      [uiAlt]="uiDecorative() ? '' : uiName()"
    >
      <span uiPlaceholder class="ui-avatar__fallback" aria-hidden="true">
        @if (uiIcon(); as glyph) {
          <ui-icon [uiName]="glyph" />
        } @else if (initial(); as monogram) {
          @if (uiDecorative()) {
            <span
              class="ui-avatar__mark"
              [attr.data-monogram]="monogram"
            ></span>
          } @else {
            {{ monogram }}
          }
        } @else {
          <ui-icon uiName="account.anonymous" />
        }
      </span>
    </ui-async-image>
  `,
  styleUrl: './avatar.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped by design: `.ui-*` + `[data-*]` selectors are the design
  // system's entire styling contract (§3.1) — a global cascade-layer
  // vocabulary, not per-component shadow-DOM isolation. It's also required
  // for correctness: Angular's emulated encapsulation only stamps the
  // `_ngcontent-<id>` attribute selectors need onto a component's CONTENT
  // nodes, never onto its own HOST element, so a bare `.ui-avatar { … }`
  // rule in avatar.css would silently never match `<ui-avatar>` itself.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-avatar',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-control-size]': 'look().size',
    '[attr.data-on-media]': "look().onMedia ? '' : null",
  },
})
export class UiAvatar {
  readonly uiSrc = input<string | null>(null);
  readonly uiName = input('');
  /** Beside a control's complete person label, the portrait is decoration.
   *  Keep initials visible as a graphic and leave the photo's alt empty,
   *  so neither contributes a second label to the control. */
  readonly uiDecorative = input(false, { transform: booleanAttribute });
  /** `.controlSize(_:)` — the disc on the control scale (36 / 44 / 52).
   *  Unset, the size where it stands asks for (`regular` in plain content). */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  /** A display tier, past the control scale: `tile` (64, a person tile's
   *  face) or `extraLarge` (112, the portrait a page is about). Wins over
   *  `uiControlSize` and the context (§ 8, Q6). */
  readonly uiDisplaySize = input<UiAvatarDisplaySize | undefined>(undefined);

  /**
   * A GLYPH in place of the monogram — for a disc that stands for something
   * other than a person: "anyone", a team, an unassigned lane.
   *
   * It exists so that "a face-shaped mark where a face would go" is one
   * recipe rather than a hand-rolled capsule per feature. Both the booking
   * flow's "Anyone" and the staff scope picker's "All barbers" drew their own
   * disc — same radius, same fill, same size ladder, two definitions — until
   * this input made them the same control.
   *
   * The glyph is sized by the DISC, not by the tier's font: 55% of its
   * diameter, said as `--ui-icon-size` on the avatar's fallback part (a
   * caller's emblem picks a ladder step instead with
   * `--ui-avatar-glyph-size`). It takes the avatar's ink, so
   * `--ui-avatar-ink` tints it exactly as it tints a monogram.
   *
   * It is a PLACEHOLDER, like the monogram: a real `uiSrc` still wins.
   */
  readonly uiIcon = input<UiIconName | null>(null);

  /** Where it stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look it draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveAvatarLook(
      {
        controlSize: this.uiControlSize(),
        displaySize: this.uiDisplaySize(),
      },
      environment,
      uiLookAt(AVATAR_LOOKS, this.looks().avatar, environment.context),
    );
  });

  /**
   * Apple-monogram initials: first letters of the first two words
   * ("Ана Чек" → "АЧ"), a single letter for one word, and EMPTY when there is
   * no name.
   *
   * Empty rather than "?": a question mark is a glyph that asks the viewer
   * something, and nobody is being asked anything — we simply do not have the
   * name yet. The template falls back to the person silhouette, which is what
   * every system avatar shows for an unknown someone.
   */
  protected readonly initial = computed(() => {
    const words = this.uiName().trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return '';
    return words
      .slice(0, 2)
      .map((word) => word.charAt(0))
      .join('')
      .toUpperCase();
  });
}
