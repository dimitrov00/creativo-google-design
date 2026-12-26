import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';
import { UiIcon } from '@creativo/ui/foundations';

/**
 * Custom element — the round mark Photos puts in the corner of a picture
 * while you choose pictures (≙ `Image(systemName: "checkmark.circle.fill")`
 * over a selected item, an empty `circle` over the rest; owner ruling R12,
 * 2026-12-16). One mark for every picture that can be chosen: a service
 * card's cover, a gallery's tile. A face is not such a picture: a person
 * tile ticks its person with a badge of its own at the face's foot, cut
 * out of the ground the tile stands on (as an avatar wears a badge), not a
 * mark in a photograph's corner.
 *
 * - At rest it is an empty white ring over a light film, which says «this
 *   can be chosen» over any photograph.
 * - `uiSelected` fills the ring's inside with the accent and draws the
 *   check in white: the white ring stays round the disc, so it holds over
 *   an orange photo as over a dark one.
 * - `uiUnavailable` says the picture cannot be chosen now (it does not
 *   combine with what is chosen): the ring dims over the scrim and holds
 *   `nosign` in place of the check. A chosen picture shows the check
 *   whatever else is true.
 *
 * The mark is a picture's state, never a control: the control is the
 * button the picture is the face of, and it carries the state for a reader
 * (`aria-pressed`, `role="checkbox"` + `aria-checked`). So the mark is
 * hidden from assistive technology, unless it says something the control
 * does not: `uiLabel` names it (`role="img"`), as a card names why it is
 * unavailable. It takes no pointer events, so a press always reaches the
 * control under it.
 *
 * It sits where its caller places it (a media card's `uiOverlayTrailing`
 * slot, a tile's own corner class) and is always drawn on a picture: its
 * inks are the white ramp of media, never the theme's.
 *
 * @uiPurpose The round mark in a picture's corner that says whether it is
 *   chosen: an empty ring at rest, an accent disc with a check when chosen.
 * @uiSwiftUI `Image(systemName: "checkmark.circle.fill")` (Photos' selection
 *   mark)
 * @uiAliases selection check, selection indicator, check circle, checkmark
 *   badge, selected mark, pick mark, photo check, tick
 * @uiNotThis A chosen row in a list is `ui-list-row` with `uiSelected`; a
 *   choice among a few options is `ui-choice-tiles`; a chosen person is
 *   `uiPersonTile` with `uiSelected` (its badge at the face's foot); an
 *   item done is `ui-icon` `checklist.complete`.
 * @uiState data-selected Present while the picture is chosen.
 * @uiState data-unavailable Present while the picture cannot be chosen and is not chosen.
 */
@Component({
  selector: 'ui-selection-mark',
  imports: [UiIcon],
  template: `
    <ui-icon
      class="ui-selection-mark__glyph"
      [uiName]="unavailable() ? 'selection.unavailable' : 'checklist.done'"
      uiImageScale="small"
    />
  `,
  styleUrl: './selection-mark.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-selection-mark',
    '[attr.data-selected]': 'uiSelected() ? "" : null',
    '[attr.data-unavailable]': 'unavailable() ? "" : null',
    '[attr.role]': 'uiLabel() ? "img" : null',
    '[attr.aria-label]': 'uiLabel() || null',
    '[attr.aria-hidden]': 'uiLabel() ? null : "true"',
  },
})
export class UiSelectionMark {
  /** Whether the picture is chosen: the accent disc and its check. */
  readonly uiSelected = input(false, { transform: booleanAttribute });
  /** Whether the picture cannot be chosen now: a dim ring holding
   *  `nosign`. A chosen picture shows the check whatever this says. */
  readonly uiUnavailable = input(false, { transform: booleanAttribute });
  /** The mark's accessible name, for a mark that says what its control
   *  does not («Не се комбинира»). Empty, the mark is decoration. */
  readonly uiLabel = input('');

  /** Unavailable, and not chosen: the one state the glyph changes for. */
  protected readonly unavailable = computed(
    () => this.uiUnavailable() && !this.uiSelected(),
  );
}
