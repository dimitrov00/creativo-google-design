import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  input,
} from '@angular/core';
import { UiIcon } from '@creativo/ui/foundations';

/**
 * Star-rating stat cluster — SwiftUI parity:
 * `Label("4.9", systemImage: "star.fill")`. A filled star glyph plus the
 * numeric value (tabular-nums so lists of ratings align), with optional
 * projected trailing content (e.g. a review count).
 *
 * Ink is `currentColor` — consumers set `uiForegroundStyle` (or leave the
 * inherited ink) on the host; the cluster never picks its own color.
 * ```html
 * <ui-rating [uiValue]="barber.rating">(128)</ui-rating>
 * ```
 *
 * Accessibility: the star is decoration, so without words the cluster is
 * read as a bare «4,9 (128)» — a number that never says it is a rating.
 * `uiLabel` says it («Оценка 4,9 от 5, 128 отзива»): the host becomes one
 * `role="img"` with that name, and the figures inside it are the image's
 * drawing, not a second reading. Leave it out only where the words around
 * the cluster already say what the number is.
 *
 * @uiPurpose Shows a rating as a filled star beside its number, with room
 *   for a trailing detail such as the review count; display only.
 * @uiSwiftUI `Label("4.9", systemImage: "star.fill")`
 * @uiAliases rating, stars, star rating, score, review score
 */
@Component({
  selector: 'ui-rating',
  imports: [UiIcon],
  template: `
    <ui-icon uiName="rating.star" />
    <span
      class="ui-rating__value"
      [attr.aria-hidden]="uiLabel() ? 'true' : null"
      >{{ uiValue() }}</span
    >
    <ng-content />
  `,
  styleUrl: './rating.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-rating',
    '[attr.role]': "uiLabel() ? 'img' : null",
    '[attr.aria-label]': 'uiLabel() || null',
  },
})
export class UiRating {
  readonly uiValue = input.required<number>();
  /**
   * The cluster in words, written by the presenter («Оценка 4,9 от 5, 128
   * отзива»). With it the host is one named image and its figures are
   * hidden from a reader; without it nothing changes — the number and the
   * projected detail are read as plain text.
   */
  readonly uiLabel = input<string | null>(null);
}
