import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
} from '@angular/core';
import { UiIcon, type UiIconName } from '@creativo/ui/foundations';

export type UiStatusIndicatorTone = 'success' | 'warning' | 'destructive';

/**
 * Status line — SwiftUI parity: a `Label` whose icon is
 * `Circle().fill(tone)`. A colored dot plus label text (open/closed,
 * availability states), with an optional muted trailing detail.
 *
 * A GLYPH IN THE DOT'S PLACE (owner, 2026-12-18: «display with some warning
 * icon … when something wrong or missing … with the correct icon»): a
 * state that asks for a hand — a translation missing, a field left wrong —
 * names a symbol with `uiIcon`, drawn in the tone's ink where the dot
 * stands (≙ `Label(_:systemImage: "exclamationmark.triangle.fill")` with
 * `.foregroundStyle(.orange)`). A live state (open, closed) keeps the dot.
 * The glyph is decoration as the dot is: the words say the state.
 *
 * Deliberately NOT ui-badge: this is a flat status line (leading dot +
 * text + detail), not a tinted capsule — the badge control has no
 * leading-dot slot and its fill would add a pill where designs want plain
 * text (comment inherited from the locations call site it replaces).
 *
 * The dot and the label read the tone's `-label` ink. Inside a pressable
 * surface (the shop list's row) the shared grammar gives that ink its
 * highlighted twin while the surface is hovered or pressed, so in dark
 * the word keeps its contrast under the layer (modifiers.css). In a
 * chosen row, whose tint is a fill, the row gives it the tone's ink for a
 * fill instead, and the detail the secondary ink for one (list-row.css).
 * A popover's row is a fill as well: there the detail reads the
 * secondary ink for a fill (list-group.css), and the word keeps its
 * tone's ink.
 * The element names no state and no surface of its own.
 *
 * Markup contract (default projection = label, detail is attribute-marked):
 * ```html
 * <ui-status-indicator [uiTone]="isOpen ? 'success' : 'destructive'">
 *   {{ statusLabel }}
 *   <span uiDetail>{{ closesAt }}</span>
 * </ui-status-indicator>
 * ```
 *
 * @uiPurpose A flat status line: a coloured dot, the state in words (open,
 *   closed, available) and an optional quiet detail after it; a glyph in
 *   the dot's place for a state that asks for a hand (a translation missing).
 * @uiSwiftUI a `Label` whose icon is `Circle().fill(tone)`, or a tinted SF Symbol
 * @uiAliases status dot, status line, open closed, availability, presence
 * @uiNotThis A state drawn as a tinted capsule is `uiBadge`.
 */
@Component({
  selector: 'ui-status-indicator',
  imports: [UiIcon],
  template: `
    @if (uiIcon(); as name) {
      <ui-icon
        class="ui-status-indicator__glyph"
        [uiName]="name"
        aria-hidden="true"
      />
    } @else {
      <span class="ui-status-indicator__dot" aria-hidden="true"></span>
    }
    <ng-content />
  `,
  styleUrl: './status-indicator.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-status-indicator',
    '[attr.data-tone]': 'uiTone()',
  },
})
export class UiStatusIndicator {
  readonly uiTone = input.required<UiStatusIndicatorTone>();
  /** A glyph in the dot's place, in the tone's ink (≙ `Label`'s
   *  `systemImage:`): for a state that asks for a hand. Unset, the dot. */
  readonly uiIcon = input<UiIconName | undefined>(undefined);
}
