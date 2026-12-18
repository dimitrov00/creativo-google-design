import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  contentChildren,
  input,
  model,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  uiLookAt,
} from '@creativo/ui/environment';
import { UiIcon } from '@creativo/ui/icons';
import { UiListRow, type UiListRowAlignment } from '../list-row/list-row';
import {
  LIST_ROW_LOOKS,
  resolveListRowLook,
} from '../list-row/list-row.context';

let nextContentId = 0;

/**
 * Disclosure group (≙ SwiftUI `DisclosureGroup(_:isExpanded:content:)`, and
 * `DisclosureGroup(isExpanded:content:label:)` for a label of its own): a
 * row that shows or hides the content under it. The label row says what is
 * folded away — and, in its trailing slot, the value it comes to — and a
 * press on it unfolds the content beneath it and folds it back.
 *
 * WHAT IT DRAWS
 * - The LABEL ROW is a list row (`button uiListRow`), so it stands, reads
 *   and presses as every row of its place: a segment in a list or a form,
 *   a plain row elsewhere. Its label is `uiLabel`; a leading glyph
 *   (`[uiLeading]`) and a trailing value (`[uiTrailing]`) the caller writes
 *   on the group land in the row's own slots, and the value gives way as a
 *   value row's does (`uiTrailingWraps`).
 * - A LABEL OF ITS OWN (≙ the `label:` view of
 *   `DisclosureGroup(isExpanded:content:label:)`): what the caller marks
 *   `[uiDisclosureLabel]` stands in the row's label in place of the
 *   string — a title over a secondary line («Бакшиш» over what a tip is,
 *   «Салон» over the shop's name). The row reads it as its name, as
 *   SwiftUI reads a label view. A label that stacks says so with
 *   `uiAlignment="leading"`, the row's own (list-row.css): the row then
 *   pads its lines as a stacked row does, a leading glyph rides the
 *   title's line, and the value and the chevron stay centred on the row.
 * - THE MARK is the house unfold chevron (`field.expand`, ⌄), after the
 *   value, in the value's quiet ink; it turns to point up while the group
 *   is open (icon.css answers the row's `aria-expanded`). Not the push
 *   chevron (›), which says «goes to a new page» (ruling I27).
 * - THE CONTENT unfolds under the label, inside the same segment: in a
 *   list or a form the group paints the segment itself (the row's fill and
 *   corners, the run's outer ones when it ends the run), the row lays no
 *   fill of its own over it, and while open the row's lower corners square
 *   off so the segment grows out of the row (owner, 2026-09-17: «extend,
 *   animate beautifully … the body being inside that row»). The content is
 *   inset as a row's words are. It stands where the group stands, as a
 *   SwiftUI DisclosureGroup's content does.
 * - CONTENT MADE OF ROWS (≙ a DisclosureGroup whose content is rows, in a
 *   `Form`; owner, 2026-12-18): when what the caller folds is rows
 *   (`ui-list-row`), they unfold as further segments of the same run,
 *   under the label row and parted by the list's seam, their words one
 *   step in, so they read as the label's. The group finds them in its
 *   content and says so on its host (`data-content="rows"`); anything else
 *   it folds (a ticket, a line of words) unfolds inside the segment, inset
 *   as a row's words are.
 *
 * HOW IT MOVES (a fold, «Motion by job» row 5 in
 * docs/styling-conventions.md): the segment's height eases from nothing to
 * what the content needs (a one-track grid, `0fr → 1fr`, the one height
 * animation CSS has for content it has not measured) on the deliberate
 * step, the content fading on the same timing and settling its last step
 * on the snappy spring. Under «Reduce motion» the global switch
 * (`reduced-motion.css`) cuts every duration, so the group snaps open and
 * shut and the chevron snaps with it — the state stays, only the motion
 * goes.
 *
 * WHAT A READER HEARS: the row is a native `button` with `aria-expanded`
 * and `aria-controls` naming the content, so Return and Space toggle it
 * and a screen reader says «collapsed» or «expanded». Folded, the content
 * is `inert` and hidden from the reader: nothing in it takes focus or
 * reads. `uiDisabled` disables the row (≙ `.disabled(true)`): its words
 * and its mark in the tertiary ink, as a disabled row's, and the group
 * stays as it is.
 * ```html
 * <ui-list-group>
 *   <ui-disclosure-group uiLabel="Приложени" [(uiExpanded)]="open">
 *     <span uiTrailing>2 отстъпки</span>
 *     …what it folds…
 *   </ui-disclosure-group>
 * </ui-list-group>
 * ```
 *
 * @uiPurpose Shows or hides the content under a label row, with a chevron that
 *   turns as it opens.
 * @uiSwiftUI `DisclosureGroup(_:isExpanded:content:)` /
 *   `DisclosureGroup(isExpanded:content:label:)`
 * @uiAliases accordion, collapsible, expander, expandable row, fold, details,
 *   show more
 * @uiNotThis A row that opens a page of its own is a router-link `ui-list-row`
 *   (it draws the push chevron); one that opens a sheet is a `button
 *   uiListRow`.
 * @uiSlot [uiLeading] A glyph before the label, in the label row's leading slot.
 * @uiSlot [uiDisclosureLabel] A label of the caller's own in place of `uiLabel`
 *   (≙ `label:`): a title over a secondary line. A stacked label wants
 *   `uiAlignment="leading"`.
 * @uiSlot [uiTrailing] The value the folded content comes to («2 приложени»,
 *   «Няма»), before the chevron; it gives way as a value row's does. A value
 *   shown only while folded is the caller's to step aside (≙ a label that
 *   reads `isExpanded`): a class of its own on it, bound to the
 *   `uiExpanded` it binds, fades it out and back.
 * @uiSlot default What unfolds under the label, inset as a row's words are;
 *   rows (`ui-list-row`) unfold as segments of the run, one step in.
 */
@Component({
  selector: 'ui-disclosure-group',
  imports: [UiIcon, UiListRow],
  template: `
    <button
      type="button"
      uiListRow
      uiTrailingWraps
      class="ui-disclosure-group__label"
      [uiAlignment]="uiAlignment()"
      [uiInteractive]="true"
      [disabled]="uiDisabled()"
      [attr.aria-expanded]="uiExpanded()"
      [attr.aria-controls]="contentId"
      [attr.data-testid]="uiTestId()"
      (click)="toggle()"
    >
      <ng-content select="[uiLeading]" ngProjectAs="[uiLeading]" />
      <ng-content select="[uiDisclosureLabel]" />
      {{ uiLabel() }}
      <span uiTrailing class="ui-disclosure-group__trailing">
        <ng-content select="[uiTrailing]" />
        <ui-icon class="ui-disclosure-group__mark" uiName="field.expand" />
      </span>
    </button>
    <div class="ui-disclosure-group__fold">
      <div
        class="ui-disclosure-group__content"
        [id]="contentId"
        [attr.inert]="uiExpanded() ? null : ''"
        [attr.aria-hidden]="uiExpanded() ? null : 'true'"
        [attr.data-testid]="
          uiTestId() === null ? null : uiTestId() + '-content'
        "
      >
        <div class="ui-disclosure-group__body"><ng-content /></div>
      </div>
    </div>
  `,
  styleUrl: './disclosure-group.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-disclosure-group',
    '[attr.data-ui-context]': 'standing().context',
    '[attr.data-group-background]': 'background()',
    '[attr.data-expanded]': "uiExpanded() ? '' : null",
    '[attr.data-content]': "contentRows().length > 0 ? 'rows' : null",
  },
})
export class UiDisclosureGroup {
  /**
   * What is folded away: the label row's words. Left empty when the caller
   * writes a label of its own (`[uiDisclosureLabel]`).
   */
  readonly uiLabel = input('');
  /**
   * How the label row stands round its label: `center`, or `leading` for a
   * label that stacks (a title over a second line), which pads the lines as
   * a stacked row does and puts a leading glyph on the title's line; the
   * value and the chevron stay centred either way. The row's own
   * `uiAlignment` (list-row.css).
   */
  readonly uiAlignment = input<UiListRowAlignment>('center');
  /** ≙ `isExpanded:` — whether the content shows. Two-way: the group
   *  toggles it on a press, and a caller may open or shut it. */
  readonly uiExpanded = model(false);
  /** ≙ `.disabled(true)` on the group: the row takes no press and dims. */
  readonly uiDisabled = input(false, { transform: booleanAttribute });
  /**
   * The test hook: the label row takes it as its `data-testid`, the
   * content `<id>-content`.
   */
  readonly uiTestId = input<string | null>(null);

  /** The content's id, which the row's `aria-controls` names. */
  protected readonly contentId = `ui-disclosure-group-${nextContentId++}`;

  /**
   * The rows the caller folds (its own label row is the template's, not
   * the content's): any at all, and the content unfolds as a run of rows.
   */
  protected readonly contentRows = contentChildren(UiListRow);

  /** Where the group stands; its label row and its content stand there too. */
  protected readonly standing = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /**
   * What the group paints behind its row and its content: the segment its
   * row would draw where it stands (the row's own table), so the content
   * unfolds inside it.
   */
  protected readonly background = computed(
    () =>
      resolveListRowLook(
        uiLookAt(LIST_ROW_LOOKS, this.looks().listRow, this.standing().context),
        this.standing().backdrop,
      ).background,
  );

  protected toggle(): void {
    this.uiExpanded.update((expanded) => !expanded);
  }
}
