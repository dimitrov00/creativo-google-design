import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';
import {
  injectUiEnvironment,
  provideUiEnvironment,
  uiEnvironment,
  type UiControlSize,
} from '@creativo/ui/environment';

/**
 * THE AVATAR GROUP — several people as ONE mark (2026-09-17; owner:
 * "shouldn't it be an avatar group?"): the projected `ui-avatar`s overlap
 * by a third of their disc, each cut out of the one behind it by a ring of
 * the ground they sit on, the first in front — Photos' people at a
 * picture's corner, Messages' group. The ring is a hook
 * (`--ui-avatar-group-ring`): the surface on a page, white over media, the
 * consumer says. More people than fit are a count in the last disc's
 * place. The group is one thing to assistive tech — `role="group"` and the
 * consumer's `aria-label` naming everyone — so the discs are decoration.
 *
 * Its size is its own `uiControlSize`, then the size where it stands (a
 * chip gives one rung under its own, a button its own), then `regular`;
 * it gives that size to the faces inside, which write none.
 *
 * @uiPurpose Several people as one mark: overlapping avatars with a +N count
 *   when they do not all fit.
 * @uiSwiftUI none
 * @uiAliases avatar stack, facepile, avatar group, people, overlapping avatars
 * @uiNotThis One person is `ui-avatar`; a welcome hero of faces circling one
 *   person is `ui-avatar-orbit`.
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
  /** The discs' tier. Unset, the size where it stands asks for, else
   *  `regular`; the faces inside take it. */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  /** How many more people than the discs shown; `0` draws nothing. */
  readonly uiOverflow = input(0);

  /** Where the group stands: the nearest container's environment. */
  private readonly place = injectUiEnvironment();

  /** The discs' tier it draws. */
  protected readonly size = computed<UiControlSize>(
    () => this.uiControlSize() ?? this.place().controlSize ?? 'regular',
  );

  /** What it gives the faces inside: its size. */
  readonly environment = uiEnvironment(() => ({ controlSize: this.size() }));
}
