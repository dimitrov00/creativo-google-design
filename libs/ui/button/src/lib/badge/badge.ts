import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
} from '@angular/core';
import { UiIcon, type UiIconName } from '@creativo/ui/icons';

export type UiBadgeTone =
  'neutral' | 'accent' | 'success' | 'warning' | 'destructive';
/** House size axis (list-row precedent): `regular` is the caption-tight
 *  status token; `large` is the chunky display capsule (sheet variant /
 *  bundle lists). */
export type UiBadgeSize = 'regular' | 'large';

/**
 * ≙ SwiftUI `.badgeProminence(_:)` — how loudly the badge asks to be
 * noticed. Orthogonal to `uiTone`, which says what it MEANS: tone picks
 * the colour, prominence picks how much of it you get.
 *
 * - `decreased` — quiet secondary text, no capsule. SwiftUI's own
 *   `.decreased`, and what a plain informational count looks like
 *   ("1,234 photos").
 * - `standard` — the tinted capsule (14% fill, tone ink). The default.
 * - `increased` — the SOLID badge: saturated fill, the ink made for that
 *   fill (white on the red; a near-black on the green and the amber, where
 *   white falls under AA), circular at one digit. This is the iOS
 *   notification badge, and it is the tier for a count someone is meant
 *   to ACT on.
 */
export type UiBadgeProminence = 'decreased' | 'standard' | 'increased';

/**
 * Native `<span>` element — a static status token, non-interactive.
 *
 * `uiIcon` is the ONE grammar for a glyph on a capsule (≙ `Label` in a
 * badge, 2026-09-28): it leads, decorative, and rides the caption's size
 * and the tone's ink, so a tier capsule («★ Злато») and a variant capsule
 * say it the same way — never a hand-projected `ui-icon`.
 *
 * `uiOnMedia` is a LABEL over media — the white capsule in the caption
 * face, the white-on-media pair a `uiButton` wears over media
 * (`uiBackdrop="media"`). It exists so
 * the system keeps "a label over media" apart from "a control over media":
 * a date on a photo tile is a label, and a button look on it would be a
 * second, smaller target inside the tappable tile.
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
 * layer and reads as it does at rest, in both themes, and the neutral
 * and the accent one stay under it, where they hold their contrast. The
 * shared grammar does both (modifiers.css); the capsule names no state
 * and takes no input for it.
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
    '[attr.data-tone]': 'uiTone()',
    '[attr.data-size]': 'uiSize()',
    '[attr.data-prominence]': 'uiProminence()',
    '[attr.data-on-media]': "uiOnMedia() ? '' : null",
  },
})
export class UiBadge {
  readonly uiTone = input<UiBadgeTone>('neutral');
  readonly uiSize = input<UiBadgeSize>('regular');
  readonly uiProminence = input<UiBadgeProminence>('standard');
  /** Leading glyph (registry key): caption-sized, the tone's ink. */
  readonly uiIcon = input<UiIconName | null>(null);
  /** A label over media: the white capsule, both themes. */
  readonly uiOnMedia = input(false);
}
