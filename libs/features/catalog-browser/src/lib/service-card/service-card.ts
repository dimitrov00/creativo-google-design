import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
  output,
} from '@angular/core';
import type { ServiceId } from '@creativo/domains/foundation/primitives';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiMediaCard } from '@creativo/ui/content';
import { UiSelectionMark } from '@creativo/ui/selection-and-input';
import {
  UiBackdropDirective,
  UiIcon,
  UiForegroundStyleDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiLabel } from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';

/**
 * One selectable cover-art service card — the shared surface BOTH the
 * onboarding services grid and the booking services step read in (one
 * service card, one register). Promoted out of onboarding when booking
 * needed the same anatomy; a second copy is exactly the drift the DS rules
 * forbid.
 *
 * The cover IS the card: `ui-media-card` owns the art, the scrim and the
 * inset name/meta caption. What this adds are the corner accessories and
 * the two states a catalog selection actually has. The corner's state is
 * the design system's selection mark (`ui-selection-mark`, ≙ Photos'
 * `checkmark.circle.fill`; owner ruling R12), the one a gallery's tile
 * draws too.
 *
 * ### Selection is on or off
 * A seat holds a service at most once (`BookingCart.addLine` refuses a
 * second), so a held service shows the plain check, never a number; the
 * same service for another guest is that guest's own pick (owner,
 * 2026-11-06).
 *
 * ### Blocked ≠ disabled
 * A card that conflicts with something already chosen mutes — desaturated
 * under a scrim, its captions in secondary ink, and the "does not combine"
 * glyph in its selection mark — but stays FULLY INTERACTIVE. Disabling it would kill
 * pointer events and make the explanation unreachable, and a control that
 * refuses input without ever saying why is the defect this design exists
 * to avoid — the press opens the sheet, which names the blockers and
 * offers to replace them. `uiCapBlocked` is the other, stricter state
 * (onboarding's cap), where there genuinely is nothing to explain beyond
 * the counter already on screen.
 *
 * ### The info pill
 * Present only when the card's own press does something ELSE (onboarding:
 * press toggles, so details need their own affordance). Booking's press
 * opens the sheet directly, so it passes `uiShowDetails=false` and the
 * pill disappears rather than duplicating the card's job.
 */
@Component({
  selector: 'cr-service-card',
  imports: [
    UiBackdropDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiIcon,
    UiLabel,
    UiInteractiveDirective,
    UiMediaCard,
    UiRadiusDirective,
    UiSelectionMark,
    UiTextDirective,
  ],
  templateUrl: './service-card.html',
  styleUrl: './service-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.cr-service-card` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and the
  // host rule (`position: relative`) anchors the floating pills.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'cr-service-card',
    '[attr.data-selected]': 'uiSelected() ? "" : null',
    '[attr.data-blocked]': 'uiBlocked() ? "" : null',
    '[attr.data-cap-blocked]': 'uiCapBlocked() ? "" : null',
    '[attr.data-caption]': 'uiCaption()',
  },
})
export class ServiceCardComponent {
  readonly uiServiceId = input.required<ServiceId>();
  readonly uiName = input.required<string>();
  /** Pre-formatted "45 мин · 15,00 €" line — locale work stays with the parent. */
  readonly uiMeta = input.required<string>();
  readonly uiCoverUrl = input<string | null>(null);
  /**
   * Where the name and meta sit: OVER the cover, on its scrim (the default,
   * the catalogue's art-led card), or BELOW it, in the page's own ink (≙ a
   * fitness library's row of cards, for a picker that reads names first —
   * the schedule search's services, 2026-11-05). Below, the selection ring
   * outlines the cover only.
   */
  readonly uiCaption = input<'overlay' | 'below'>('overlay');
  /** The cover's aspect ratio (`ui-media-card`'s): square by default. */
  readonly uiRatio = input('1 / 1');

  /** Whether the active seat holds this service. */
  readonly uiSelected = input(false);

  /**
   * Conflicts with something already chosen: muted, with the glyph in its
   * ring; still tappable.
   */
  readonly uiBlocked = input(false);
  /**
   * The accessible name of the ring's "does not combine" glyph
   * ("Conflicts").
   */
  readonly uiBlockedLabel = input('');

  /** Onboarding's cap: dimmed AND inert, because the counter already explains it. */
  readonly uiCapBlocked = input(false);

  /** Render the quiet info pill. Off when the card's own press opens details. */
  /**
   * When the corner indicator is drawn.
   *
   * - `always` (default) — an empty ring sits on every card, which is right
   *   where the card press IS the toggle: the ring is the checkbox, and its
   *   unselected state is what says "this can be picked" (onboarding).
   * - `whenSet` — the corner appears only once it has something to say. A
   *   card that opens a SHEET rather than toggling has no checkbox to
   *   advertise, and eight empty rings over eight photographs is eight
   *   promises the press does not keep (owner ruling 2026-07-31).
   *
   * The blocked and selected states are unaffected: those always have
   * something to say, so they always show.
   */
  readonly uiSelectionIndicator = input<'always' | 'whenSet'>('always');

  readonly uiShowDetails = input(true);
  readonly uiDetailsLabel = input('');

  /** The card surface was pressed — toggle, or open details; the host decides. */
  readonly uiPressed = output<void>();
  /** The info pill was pressed. Only reachable while `uiShowDetails`. */
  readonly uiDetailsPressed = output<void>();

  /** Whether the corner slot has anything to say at all. */
  protected readonly showIndicator = computed(
    () =>
      this.uiSelectionIndicator() === 'always' ||
      this.uiSelected() ||
      this.uiBlocked(),
  );
}
