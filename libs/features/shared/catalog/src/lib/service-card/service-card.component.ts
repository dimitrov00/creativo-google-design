import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
  output,
} from '@angular/core';
import type { ServiceId } from '@core/primitives';
import { UiButton, UiIcon, UiMediaCard } from '@creativo/ui/controls';
import {
  UiInteractiveDirective,
  UiMaterialDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';

/**
 * One selectable cover-art service card — the shared surface BOTH the
 * onboarding services grid and the booking services step read in (one
 * service card, one register). Promoted out of onboarding when booking
 * needed the same anatomy; a second copy is exactly the drift the DS rules
 * forbid.
 *
 * The cover IS the card: `ui-media-card` owns the art, the scrim and the
 * inset name/meta caption. What this adds are the corner accessories and
 * the two states a catalog selection actually has.
 *
 * ### Selection is a COUNT, not a boolean
 * A booking seat may hold two lines of the same service (a genuine double
 * appointment), so the chip shows a number once past one. At exactly one it
 * stays a plain check — a "1" badge on a single selection is noise.
 *
 * ### Blocked ≠ disabled
 * A card that conflicts with something already chosen mutes — desaturated
 * under a scrim, its captions in secondary ink, and the "does not combine"
 * glyph in its ring — but stays FULLY INTERACTIVE. Disabling it would kill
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
    UiButton,
    UiIcon,
    UiInteractiveDirective,
    UiMaterialDirective,
    UiMediaCard,
    UiRadiusDirective,
    UiTextDirective,
  ],
  templateUrl: './service-card.component.html',
  styleUrl: './service-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.cr-service-card` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and the
  // host rule (`position: relative`) anchors the floating pills.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'cr-service-card',
    '[attr.data-selected]': 'uiSelectedCount() > 0 ? "" : null',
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

  /** How many lines of this service the active seat holds. 0 ⇒ unselected. */
  readonly uiSelectedCount = input(0);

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
   * The blocked and count states are unaffected: those always have something
   * to say, so they always show.
   */
  readonly uiSelectionIndicator = input<'always' | 'whenSet'>('always');

  readonly uiShowDetails = input(true);
  readonly uiDetailsLabel = input('');

  /** The card surface was pressed — toggle, or open details; the host decides. */
  readonly uiPressed = output<void>();
  /** The info pill was pressed. Only reachable while `uiShowDetails`. */
  readonly uiDetailsPressed = output<void>();

  /** A "1" badge on a single selection is noise; two is information. */
  protected readonly showCount = computed(() => this.uiSelectedCount() > 1);

  /** Whether the corner slot has anything to say at all. */
  protected readonly showIndicator = computed(
    () =>
      this.uiSelectionIndicator() === 'always' ||
      this.uiSelectedCount() > 0 ||
      this.uiBlocked(),
  );
}
