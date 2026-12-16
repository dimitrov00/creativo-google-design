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
  provideUiEnvironment,
  uiEnvironment,
  uiLookAt,
  type UiControlSize,
} from '@creativo/ui/environment';
import { AVATAR_LOOKS } from '../avatar/avatar.context';

/**
 * THE AVATAR GROUP — several people as ONE mark (2026-09-17; owner:
 * "shouldn't it be an avatar group?"): the projected `ui-avatar`s overlap
 * by a third of their disc, each cut out of the one behind it by a ring of
 * the ground they sit on, the first in front — Photos' people at a
 * picture's corner, Messages' group. The ring is a hook
 * (`--ui-avatar-group-ring`): the surface on a page, white over media, the
 * consumer says. The group gives it to its faces as the avatar's own
 * `--ui-avatar-ground` and `--ui-avatar-ring`, and overlaps them by their
 * own `--ui-avatar-disc`. More people than fit are a count in the last
 * disc's place, the same size as the faces (a holder's `--ui-avatar-fit`
 * included). The group is one thing to assistive tech — `role="group"` and the
 * consumer's `aria-label` naming everyone — so the discs are decoration.
 *
 * Its size is its own `uiControlSize`, then the size where it stands (a
 * chip gives one rung under its own, a button its own), then the size a
 * lone face takes there (the avatar's table: `regular`, and `small` in a
 * menu's leading column, ≙ a menu sizing its rows' images); it gives that
 * size to the faces inside, which write none.
 *
 * @uiPurpose Several people as one mark: overlapping avatars with a +N count
 *   when they do not all fit.
 * @uiSwiftUI none
 * @uiAliases avatar stack, facepile, avatar group, people, overlapping avatars
 * @uiNotThis One person is `ui-avatar`; a welcome hero of faces circling one
 *   person is `ui-avatar-orbit`.
 * @uiCssVar --ui-avatar-group-ring The ground the faces are laid on and cut out of each other by, in place of the surface: the fill of the card or chip the group stands on, white over media.
 * @uiCssVar --ui-avatar-fit The faces' diameter in place of their size's own (the avatar's knob): the inset fit a control holding the group gives its faces; the count takes the same diameter.
 * @uiCssVar --ui-avatar-ink The ink the count's film is laid in, as a face's is (the avatar's knob), in place of the surrounding ink (`currentColor`).
 */
@Component({
  selector: 'ui-avatar-group',
  template: `<ng-content />
    @if (uiOverflow() > 0) {
      <span class="ui-avatar-group__more" aria-hidden="true"
        >+{{ uiOverflow() }}</span
      >
    }`,
  styleUrl: './avatar-group.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-avatar-group',
    role: 'group',
    '[attr.data-control-size]': 'size()',
  },
  providers: [provideUiEnvironment(UiAvatarGroup)],
})
export class UiAvatarGroup {
  /** The discs' tier. Unset, the size where it stands asks for, else the
   *  size a lone face takes there; the faces inside take it. */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  /** How many more people than the discs shown; `0` draws nothing. */
  readonly uiOverflow = input(0);

  /** Where the group stands: the nearest container's environment. */
  private readonly place = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The discs' tier it draws: a lone face's size where it stands, unless
   *  a size is written on it or set around it. */
  protected readonly size = computed<UiControlSize>(() => {
    const place = this.place();
    return (
      this.uiControlSize() ??
      place.controlSize ??
      uiLookAt(AVATAR_LOOKS, this.looks().avatar, place.context).controlSize
    );
  });

  /** What it gives the faces inside: its size. */
  readonly environment = uiEnvironment(() => ({ controlSize: this.size() }));
}
