import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
  type UiControlSize,
} from '@creativo/ui/environment';
import { UiAsyncImage } from '../async-image/async-image';
import { UiIcon } from '@creativo/ui/icons';
import type { UiIconName } from '@creativo/ui/icons';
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
 * `--ui-avatar-fit` is an INHERITED knob for a control that holds a face
 * INSET, its fill a ring round the disc (a scope trigger, a person chip):
 * set on that control, it is the disc's diameter at the control sizes, in
 * place of the size's own; the monogram keeps its size's type, and the
 * glyph follows the disc. The display tiers ignore it.
 *
 * @uiPurpose One person as a round disc: their photo, or their initial while
 *   it loads or when there is none.
 * @uiSwiftUI `AsyncImage` with `.clipShape(Circle())`
 * @uiAliases avatar, profile picture, user photo, initials, monogram, face
 * @uiNotThis Several people as one mark are `ui-avatar-group`; a face over a
 *   name to choose from is `uiPersonTile`.
 */
@Component({
  selector: 'ui-avatar',
  imports: [UiAsyncImage, UiIcon],
  template: `
    <ui-async-image
      class="ui-avatar__media"
      [uiSrc]="uiSrc()"
      [uiAlt]="uiName()"
    >
      <span uiPlaceholder class="ui-avatar__fallback" aria-hidden="true">
        @if (uiIcon(); as glyph) {
          <ui-icon [uiName]="glyph" />
        } @else if (initial(); as monogram) {
          {{ monogram }}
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
   * The glyph rides the tier's own font (icons inherit font size), so it
   * scales with the disc's size for free, and takes the avatar's ink, so
   * `--ui-avatar-ink` tints it exactly as it tints a monogram.
   *
   * It is a PLACEHOLDER, like the monogram: a real `uiSrc` still wins.
   */
  readonly uiIcon = input<UiIconName | null>(null);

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
