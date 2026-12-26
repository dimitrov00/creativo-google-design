import { Directive, computed, input, numberAttribute } from '@angular/core';

/**
 * ≙ SwiftUI `.lineLimit(_:)` — writes `data-line-limit` and the count as
 * `--ui-line-limit`.
 *
 * The text wraps up to that many lines, and the last one it shows ends in
 * an ellipsis. A one-off on one piece of text, as SwiftUI writes it on one
 * `Text`: a bag's service name gets two lines before it is cut, because
 * one line spent the row's most important words on «Класическа под…».
 * A word longer than the line breaks inside itself rather than run out of
 * the box. Unset, `null` or below 1, it writes nothing (≙ `.lineLimit(nil)`):
 * the text wraps freely. `uiText` carries it.
 *
 * At ONE line the text never wraps and is cut at its tail, mid-word if it
 * must (≙ `.lineLimit(1)` with the default `.truncationMode(.tail)`): a
 * person's name in the bag reads «Мария Иванова-Пет…», where a clamp would
 * stop at the last whole word, «Мария Иванова-…», with room to spare.
 *
 * ```html
 * <span uiText uiFont="body" uiLineLimit="2">{{ name }}</span>
 * ```
 *
 * A count written as an attribute reads as SwiftUI writes it; a bound one
 * (`[uiLineLimit]="lines()"`) takes a number or `null`.
 *
 * @uiPurpose Lets a piece of text wrap to a set number of lines, then end
 *   in an ellipsis.
 * @uiSwiftUI `.lineLimit(_:)`
 * @uiAliases line clamp, clamp, truncate, ellipsis, max lines, line limit
 * @uiNotThis A list row's label is one ellipsizing line by its own recipe;
 *   this is for a caller's own text.
 */
@Directive({
  selector: '[uiLineLimit]',
  host: {
    '[attr.data-line-limit]': 'limit()',
    '[style.--ui-line-limit]': 'limit()',
  },
})
export class UiLineLimitDirective {
  /** How many lines the text may take before it ends in an ellipsis; none, `null` or below 1 lets it wrap freely. */
  readonly uiLineLimit = input(Number.NaN, { transform: numberAttribute });

  /** A whole count of at least one line, or nothing. */
  protected readonly limit = computed(() => {
    const lines = this.uiLineLimit();
    return Number.isFinite(lines) && lines >= 1 ? Math.floor(lines) : null;
  });
}
