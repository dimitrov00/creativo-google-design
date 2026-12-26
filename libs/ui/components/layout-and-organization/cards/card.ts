import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
} from '@angular/core';
import {
  provideUiEnvironment,
  uiEnvironment,
  type UiBackdrop,
  type UiEnvironmentSource,
} from '@creativo/ui/foundations';

export type UiCardPadding =
  | 'none'
  | 'tight'
  | 'compact'
  | 'regular'
  | 'comfortable'
  | 'loose'
  | 'spacious';
/**
 * Card surface tones.
 *
 * `elevated` is the SwiftUI grouped-background step — parity with
 * `secondarySystemGroupedBackground` sitting on `systemGroupedBackground`:
 * the card renders one surface level ABOVE its container. In dark themes
 * elevation reads as a LIGHTER fill (`--sys-color-surface-elevated`); in
 * light themes the fill stays surface white and the card's elevation
 * shadow carries the lift (iOS white-card-on-grey grouping). Reach for it
 * whenever the card sits on an already-surface-colored container (e.g.
 * inside a sheet), where a `plain` card would be invisible in dark mode.
 */
export type UiCardTone = 'plain' | 'accent' | 'muted' | 'elevated';

/** What each tone paints behind the card's content (≙ `backgroundStyle`). */
const CARD_BACKDROP: Readonly<Record<UiCardTone, UiBackdrop>> = {
  plain: 'surface',
  accent: 'surface',
  muted: 'surfaceSecondary',
  elevated: 'surfaceElevated',
};

/**
 * Elevated content surface — the base card pattern.
 *
 * The `a[uiCard]` / `button[uiCard]` forms (≙ a `NavigationLink` or
 * `Button` whose label IS the card, same precedent as `a[uiListRow]` /
 * `button[uiListRow]`) make the whole card the actionable element — free
 * native semantics, zero ARIA hand-rolling. Use the button form when the
 * card opens something in place (a sheet destination) rather than
 * navigating to a URL. Pair either with `[uiInteractive]="true"` for the
 * shared press feedback. In light a lifting card (`plain`, `elevated`)
 * hovers by its lift alone and keeps the shared wash for press (owner,
 * 2026-12-02). In dark an interactive card carries no shadow in any state:
 * hover and press are the state layer's two alphas (owner, 2026-12-11).
 * The theme decides, through `--sys-elevation-interactive`,
 * `--sys-elevation-interactive-lifted` and
 * `--sys-state-layer-hover-lifted`. Rows, tiles and muted or accent cards
 * keep the wash in both themes. While the wash is on, the shared grammar
 * (`uiInteractive`) steps the card's quiet inks to the theme's highlighted
 * ones (≙ UIKit's `highlightedTextColor`): a rung up in dark, where the
 * wash would take a quiet word under 4.5:1, and themselves in light. A
 * row and a tile get the same.
 *
 * Neither form may contain further interactive content — nesting a control
 * inside a button is invalid HTML; reach for `ui-card` plus your own
 * control in that case.
 *
 * @uiPurpose An elevated surface that groups content; as a link or a button the
 *   whole card is one thing to press.
 * @uiSwiftUI `GroupBox`; the link and button forms are a `NavigationLink` or
 *   `Button` whose label is the card
 * @uiAliases card, surface, panel, tile, container
 * @uiNotThis A run of rows, each its own segment, is `ui-list-group`.
 */
@Component({
  selector: 'ui-card, a[uiCard], button[uiCard]',
  template: `<ng-content />`,
  styleUrl: './card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiCard)],
  host: {
    class: 'ui-card',
    '[attr.data-ui-provides]': 'environment().context',
    '[attr.data-padding]': 'uiPadding()',
    '[attr.data-tone]': 'uiTone()',
    '[attr.data-interactive]': "uiInteractive() ? '' : null",
  },
})
export class UiCard implements UiEnvironmentSource {
  readonly uiPadding = input<UiCardPadding>('comfortable');
  readonly uiTone = input<UiCardTone>('plain');
  readonly uiInteractive = input(false);

  /**
   * What the card gives its content (stamped as `data-ui-provides`): the
   * card, on its own surface (the grey one when muted, the lighter
   * elevated one when elevated, ≙ the elevated background level), raised
   * (≙ `backgroundProminence = .increased`) on the accent tint it paints.
   */
  readonly environment = uiEnvironment(() => ({
    context: 'card',
    backdrop: CARD_BACKDROP[this.uiTone()],
    backgroundProminence: this.uiTone() === 'accent' ? 'increased' : 'standard',
  }));
}
