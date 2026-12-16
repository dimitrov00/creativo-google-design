import {
  ChangeDetectionStrategy,
  Component,
  InjectionToken,
  ViewEncapsulation,
  computed,
  inject,
  input,
  type Signal,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
  type UiDrawnLabelStyle,
  type UiLabelStyle,
} from '@creativo/ui/environment';
import { UiIcon } from '../icon/icon';
import type { UiIconName } from '../manifest/icon-vocabulary';
import { LABEL_LOOKS, resolveLabelLook } from './label.context';

/**
 * What a control gives a label that names no glyph of its own: the
 * standard glyph of its role (≙ the default label SwiftUI draws for
 * `Button(role: .close)`, the ✕). `uiButton` provides it for `close` and
 * `confirm`; a `ui-label` inside with no `uiIcon` and nothing projected as
 * `uiLabelIcon` draws it, so a caller writes the words and the role brings
 * the glyph. Null where the role has none.
 */
export const UI_LABEL_STANDARD_ICON = new InjectionToken<
  Signal<UiIconName | null>
>('UiLabelStandardIcon');

/**
 * ≙ SwiftUI `Label`: a title and a glyph that say one thing, read the way
 * the place it stands in reads labels (docs/designs/contextual-styling.md
 * § 5.2).
 *
 * WHERE IT STANDS (≙ `LabelStyle.automatic`, `label.context.ts`). In a top
 * or bottom bar a label shows its glyph alone and keeps its title as the
 * accessible name, so a bar's button needs neither an `aria-label` nor a
 * flag: the button reads its label and draws the circle. Everywhere else it
 * shows its glyph and its title; an alert shows the title alone. The
 * label's own `uiLabelStyle` wins, then a `[uiLabelStyle]` a caller set
 * around it, then the theme's looks (`provideUiLooks`), then the table.
 *
 * The TITLE is always the name. When the label shows the glyph alone, the
 * title is visually hidden but stays in the accessibility tree, so it names
 * the button it stands in; write the words a person would say, never a
 * description of the glyph. The glyph is decoration (`ui-icon`'s default).
 *
 * The GLYPH is `uiIcon`, a semantic key, or any glyph projected with
 * `uiLabelIcon` (≙ `Label(title:icon:)`): an avatar, a glyph with a scale or
 * an ink of its own, a drawing. A label that names neither, inside a button
 * whose role has a standard glyph (`close`, `confirm`), draws the role's.
 *
 *   <button uiButton><ui-label uiIcon="action.add">Добави</ui-label></button>
 *   <button uiButton>
 *     <ui-label uiLabelStyle="iconOnly">
 *       <ui-avatar uiLabelIcon [uiName]="name" />{{ name }}
 *     </ui-label>
 *   </button>
 *
 * @uiPurpose A title and a glyph that say one thing, showing the glyph alone in
 *   a bar and keeping the title as the name.
 * @uiSwiftUI `Label` with `.labelStyle(_:)`
 * @uiAliases label, icon and text, icon button label, icon only, title and icon,
 *   accessible name, glyph with words
 * @uiNotThis A glyph that carries meaning alone, with no words beside it
 *   anywhere, is `ui-icon` with its `uiLabel`.
 * @uiSlot [uiLabelIcon] A glyph of the caller's own in place of `uiIcon`: an avatar, a scaled or inked `ui-icon`, a drawing.
 * @uiSlot default The title: the words the label says, and the name of the control it stands in.
 * @uiState data-label-style What the label shows where it stands: `titleAndIcon`, `iconOnly` or `titleOnly`.
 * @uiState data-ui-context The context it stands in.
 */
@Component({
  selector: 'ui-label',
  imports: [UiIcon],
  // `titleOnly` draws no glyph of its own: the label leaves its `uiIcon` and
  // its role's glyph out of the template, and its sheet hides a glyph the
  // caller projected (`[uiLabelIcon]`, which a conditional `<ng-content>`
  // could not drop).
  template: `<ng-content select="[uiLabelIcon]" />
    @if (look().labelStyle !== 'titleOnly') {
      @if (uiIcon(); as name) {
        <ui-icon [uiName]="name" />
      } @else if (standardIcon(); as name) {
        <ui-icon class="ui-label__standard-glyph" [uiName]="name" />
      }
    }
    <span
      class="ui-label__title"
      [attr.data-visually-hidden]="look().labelStyle === 'iconOnly' ? '' : null"
      ><ng-content
    /></span>`,
  styleUrl: './label.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation — and global `.ui-*`
  // classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-label',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-label-style]': 'look().labelStyle',
  },
})
export class UiLabel {
  /** The glyph, by its semantic key (≙ `Label(_:systemImage:)`). Leave it
   *  out to project one with `uiLabelIcon`. */
  readonly uiIcon = input<UiIconName | undefined>(undefined);
  /** `.labelStyle(_:)` — `titleAndIcon`, `iconOnly` or `titleOnly`.
   *  `automatic` (the default) takes the style where it stands asks for. */
  readonly uiLabelStyle = input<UiLabelStyle>('automatic');

  /** Where the label stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();
  private readonly standard = inject(UI_LABEL_STANDARD_ICON, {
    optional: true,
  });

  /** The glyph its control's role gives a label that names none. */
  protected readonly standardIcon = computed(() => this.standard?.() ?? null);

  /** The look it draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveLabelLook(
      { labelStyle: this.uiLabelStyle() },
      environment,
      uiLookAt(LABEL_LOOKS, this.looks().label, environment.context),
    );
  });

  /** What it shows where it stands; a control reads it to draw its
   *  icon-only box. */
  readonly labelStyle = computed<UiDrawnLabelStyle>(
    () => this.look().labelStyle,
  );
}
