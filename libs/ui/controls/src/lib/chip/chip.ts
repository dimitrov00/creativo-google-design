import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  contentChild,
  input,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  provideUiEnvironment,
  uiEnvironment,
  uiLookAt,
  type UiButtonTint,
  type UiControlSize,
} from '@creativo/ui/environment';
import { UiAvatar } from '../avatar/avatar';
import { CHIP_LOOKS, resolveChipLook } from './chip.context';

/** The size a chip gives the face it holds: one rung under its own, so the
 *  disc clears the chip's block padding. */
const FACE_SIZE = {
  small: 'small',
  regular: 'small',
  large: 'regular',
} as const satisfies Record<UiControlSize, UiControlSize>;

/**
 * Native `<button>` element — a toggleable pill (filter/choice chip).
 *
 * Projects its content: text, a trailing `ui-icon` (a removable token's
 * ✕), and — projected FIRST — a `ui-avatar` or `ui-avatar-group` for a
 * chip that stands for people, which then sits nearly flush with the
 * leading edge (`data-face`, chip.css). The chip gives the face its size,
 * one rung under its own (`small` in a `regular` chip), through the
 * environment: the face writes none.
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.5). An unset
 * `uiControlSize` and `uiTint` take the look the container asks for
 * (`chip.context.ts`): regular with the ink fill when on, the small rung in
 * a top or bottom bar, and in a floating bar the accent wash when on (the
 * bar's filters). The chip's own input wins, then a value set on an
 * ancestor, then the theme's looks, then the table. The resolved size lands
 * on `data-control-size`, an accent tint on `data-tint="accent"`, and
 * `data-ui-context` says where it stands.
 *
 * @uiPurpose A pill that toggles on and off: a filter, a choice among several,
 *   or a removable token.
 * @uiSwiftUI `Toggle` with `.toggleStyle(.button)`
 * @uiAliases chip, filter chip, pill, tag, toggle button, token
 * @uiNotThis A label that cannot be pressed is `uiBadge`; one of a few views
 *   or scopes is `ui-segmented-control`.
 */
@Component({
  selector: 'button[uiChip]',
  template: `<ng-content />`,
  styleUrl: './chip.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-chip',
    '[attr.data-ui-context]': 'place().context',
    '[attr.data-selected]': 'uiSelected() ? "" : null',
    '[attr.data-control-size]': 'look().controlSize',
    '[attr.data-tint]': "look().tint === 'accent' ? 'accent' : null",
    '[attr.data-face]': "face() ? '' : null",
    '[attr.aria-pressed]': 'pressed()',
  },
  providers: [provideUiEnvironment(UiChip)],
})
export class UiChip {
  readonly uiSelected = input(false);
  /** `.controlSize(_:)`. Unset, the rung where it stands asks for. */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  /** `.tint(_:)` — what the chip wears when on: `neutral`, the ink fill;
   *  `accent`, the accent wash. Unset, where it stands decides. */
  readonly uiTint = input<UiButtonTint | undefined>(undefined);
  /**
   * Whether the chip is a toggle (the default: it announces pressed or not).
   * A chip that is an ACTION — a removable token's ✕ — sets it false and
   * announces as a plain button.
   */
  readonly uiToggle = input(true);

  /** Where the chip stands: the nearest container's environment. */
  protected readonly place = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** A face it holds, alone or in a group (a group's faces count too). */
  private readonly avatar = contentChild(UiAvatar);

  /** It stands for people: a face or a run of faces it holds. */
  protected readonly face = computed(() => this.avatar() !== undefined);

  /** What it gives what it holds: a face one rung under its own size. */
  readonly environment = uiEnvironment(() => ({
    controlSize: FACE_SIZE[this.look().controlSize],
  }));

  /** The look the chip draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.place();
    return resolveChipLook(
      { controlSize: this.uiControlSize(), tint: this.uiTint() },
      environment,
      uiLookAt(CHIP_LOOKS, this.looks().chip, environment.context),
    );
  });

  protected readonly pressed = computed(() =>
    this.uiToggle() ? this.uiSelected() : null,
  );
}
