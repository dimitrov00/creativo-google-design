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
  type UiBadgeProminence,
} from '@creativo/ui/environment';
import { UiIcon, type UiIconName } from '@creativo/ui/icons';
import {
  BADGE_LOOKS,
  resolveBadgeLook,
  type UiBadgeTone,
} from './badge.context';

/** House size axis (list-row precedent): `regular` is the caption-tight
 *  status token; `large` is the chunky display capsule (sheet variant /
 *  bundle lists). */
export type UiBadgeSize = 'regular' | 'large';

/**
 * Native `<span>` element — a static status token, non-interactive.
 *
 * `uiIcon` is the ONE grammar for a glyph on a capsule (≙ `Label` in a
 * badge, 2026-09-28): it leads, decorative, and rides the caption's size
 * and the tone's ink, so a tier capsule («★ Злато») and a variant capsule
 * say it the same way — never a hand-projected `ui-icon`.
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.3). Unset, the
 * prominence and the tone are the ones where the badge stands asks for
 * (`badge.context.ts`): the neutral tinted capsule in content and on a card,
 * the accent's tinted capsule as a list row's count, quiet words in a menu.
 * For each, the badge's own input wins, then what a caller set on an
 * ancestor (`[uiBadgeProminence]`, ≙ `.badgeProminence(_:)`), then the
 * theme's looks (`provideUiLooks`), then the table. A status is meaning:
 * success, warning and destructive are only ever written by the caller.
 * `data-ui-context` says where it stands.
 *
 * ITS WORDS ARE ITS OWN FOREGROUND (client card #4, owner ruling R13,
 * 2026-12-16; ≙ `.badge(_:)`, whose text SwiftUI draws in the badge's own
 * foreground at each `.badgeProminence`, never in the row's detail style).
 * Decided from the code: `standard` prints the tone's ink on its tint
 * (the primary ink on the accent's wash), `increased` the ink made for its
 * solid face, `decreased` the quiet secondary ink, and nothing around it
 * repaints them. A list row greys its trailing detail at a single type
 * selector's weight (list-row.css), under any class an element draws its
 * ink with, so a row's count keeps the badge's ink on the badge's capsule
 * (#4 found the row's grey printed on the accent's wash, the row's rule
 * then outranking the badge's; it no longer does). The quiet words of
 * `decreased` are the one ink that answers to the place, as any quiet line
 * does: they read the channel a row writes under them (`--ui-quiet-ink`:
 * the secondary ink made for a fill on a chosen row's wash or a menu's
 * glass, the tertiary on a disabled row, which dims everything it holds as
 * SwiftUI's `\.isEnabled` does), the plain secondary ink elsewhere.
 *
 * OVER MEDIA (`uiBackdrop="media"` on it or around it; a `ui-media-card`
 * says so itself) it is a LABEL over media — the white capsule in the
 * caption face, the white-on-media pair a `uiButton` wears over media. It
 * keeps "a label over media" apart from "a control over media": a date on a
 * photo tile is a label, and a button look on it would be a second, smaller
 * target inside the tappable tile.
 *
 * ON A CONTROL'S CORNER (`uiCorner`, what `uiBadgeCount` on a `uiButton` and
 * a `uiTab` draw): the solid count hung half outside the top-trailing corner
 * and cut out of the control by a ring of the page's ground (≙ a toolbar
 * item's count, the tab bar's oval). One part, so the button and the tab
 * draw the same one; its host must be positioned.
 *
 * Two or more static capsules form a `ui-flow` list; a single badge stands
 * alone.
 *
 * Inside a pressable surface (a row, a card, a tile with `uiInteractive`)
 * the surface's hover and press layer is painted over the capsule too. So
 * while it shows, a green, amber or red tinted capsule's word keeps less
 * of its tone and more of the primary ink (`--sys-tone-ink-strength`,
 * 60% at rest; 35% under the layer in dark, where it would otherwise fall
 * under 4.5:1; the same in light). A SOLID green, amber or red capsule
 * (`increased`) has no ink left to step: it stands one level above the
 * layer and reads as it does at rest, in both themes (≙ UIKit, where a
 * cell's highlight is drawn behind its content), and the neutral and the
 * accent one stay under it, where they hold their contrast. The capsule
 * says so on itself, `data-over-state-layer`, which its own look decides
 * (`increased` with the success, warning or destructive tone), and the
 * shared grammar lifts it by that one stamp (modifiers.css). The capsule
 * names no state and takes no input for it.
 *
 * What is behind it lands on `data-backdrop` (`environment.ts`
 * `UiBackdrop`): on a muted card's or a list group's grey
 * (`surfaceSecondary`) the neutral capsule, that same grey, takes the
 * translucent control fill instead, a step off the ground in either theme.
 *
 * @uiPurpose A small static capsule that states a status, tier or count; it is
 *   never pressed.
 * @uiSwiftUI none
 * @uiAliases badge, tag, label, status pill, capsule, lozenge
 * @uiNotThis A pill somebody presses is `uiChip`; a dot with a word for a live
 *   state is `ui-status-indicator`.
 */
@Component({
  selector: 'span[uiBadge]',
  imports: [UiIcon],
  template: `
    @if (uiIcon(); as icon) {
      <ui-icon class="ui-badge__glyph" [uiName]="icon" />
    }
    <ng-content />
  `,
  styleUrl: './badge.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-badge',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-tone]': 'look().tone',
    '[attr.data-size]': 'uiSize()',
    '[attr.data-prominence]': 'look().prominence',
    '[attr.data-on-media]': "look().onMedia ? '' : null",
    '[attr.data-backdrop]': 'environment().backdrop ?? null',
    '[attr.data-corner]': "uiCorner() ? '' : null",
    '[attr.data-over-state-layer]': "overStateLayer() ? '' : null",
  },
})
export class UiBadge {
  /** What it means: the colour. Unset, the one where it stands asks for
   *  (neutral; the accent as a list row's count). */
  readonly uiTone = input<UiBadgeTone | undefined>(undefined);
  readonly uiSize = input<UiBadgeSize>('regular');
  /** ≙ `.badgeProminence(_:)`: how loudly it asks. Unset, what a caller set
   *  around it, else the one where it stands asks for (`standard`). */
  readonly uiProminence = input<UiBadgeProminence | undefined>(undefined);
  /** Leading glyph (registry key): caption-sized, the tone's ink. */
  readonly uiIcon = input<UiIconName | null>(null);
  /** The count on a control's top-trailing corner (`uiBadgeCount`): the
   *  solid accent count, placed and ringed. */
  readonly uiCorner = input(false, { transform: booleanAttribute });

  /** Where the badge stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look the badge draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveBadgeLook(
      {
        prominence: this.uiProminence(),
        tone: this.uiTone(),
        corner: this.uiCorner(),
      },
      environment,
      uiLookAt(BADGE_LOOKS, this.looks().badge, environment.context),
    );
  });

  /** A solid green, amber or red capsule stands over a pressable surface's
   *  hover and press layer (its ink has no contrast to spare under it);
   *  the neutral and the accent one stay under the layer. */
  protected readonly overStateLayer = computed(() => {
    const look = this.look();
    return (
      look.prominence === 'increased' &&
      (look.tone === 'success' ||
        look.tone === 'warning' ||
        look.tone === 'destructive')
    );
  });
}
