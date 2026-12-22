import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  contentChildren,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  injectUiEnvironment,
  injectUiLooks,
  provideUiEnvironment,
  uiEnvironment,
  uiLookAt,
  type UiEnvironmentSource,
} from '@creativo/ui/environment';
import { UiIcon } from '@creativo/ui/icons';
import { LIST_ROW_LOOKS, resolveListRowLook } from './list-row.context';

/**
 * Row heights ride the control-size ladder (≙ .controlSize naming). On a
 * STACKED label (`uiAlignment="leading"`) the size also picks the block
 * padding: `large` is the settings row (16 round a 44 disc), `regular` the
 * picker row (12 round a 36 disc, ≈60 tall) — a list read down, a person
 * a row, fits seven where the settings row fits five.
 */
export type UiListRowSize = 'regular' | 'large';
export type UiListRowVariant = 'plain' | 'neutral' | 'prominent';

/**
 * Cross-axis placement of the accessories ≙ SwiftUI
 * `HStack(alignment:)` on a row — same `leading`/`center` vocabulary
 * `ui-stack` uses, read against the row's cross axis.
 *
 * `center` (default) is right for the one-line rows that are most of a
 * list. Reach for `leading` when the label stacks — a title over a
 * progress bar, a name over a detail line — because a centred glyph then
 * floats between the two lines instead of sitting with the title it
 * belongs to.
 */
export type UiListRowAlignment = 'leading' | 'center';

/**
 * ≙ SwiftUI `ButtonRole` on a row — the same name and value `uiButton`
 * takes (`Button(role: .destructive)` inside a `List`). The row reads in
 * the destructive INK, never a fill: a red row is a row that reads red,
 * not a button pretending to be one. A row that has become its own
 * confirm (the block sheet's arm) stamps `data-armed` itself and weighs
 * more, so the second tap reads as the decision it is. Hovered or
 * pressed, the shared grammar gives the ink its highlighted twin, so in
 * dark the red keeps its contrast under the layer (modifiers.css). In a
 * chosen row the ink and its twin are the ones for a fill (`uiSelected`).
 */
export type UiListRowRole = 'destructive';

/**
 * ≙ the `.foregroundStyle` of a List row's value. `secondary` (default) is
 * a detail — LabeledContent's grey (on a fill, the secondary ink made for
 * one: the row's `--ui-quiet-ink`). `primary` is a FIGURE the row exists
 * to show — a price charged, a cost the balance covers, a signed amount —
 * and keeps the label's ink. Either way an element in the slot that draws
 * its own ink keeps it: a style it asks for (`uiForegroundStyle`, a struck
 * amount), a control, a badge. On a prominent or a chosen row the slot
 * inherits the row's own ink, whatever this says.
 */
export type UiListRowTrailingProminence = 'secondary' | 'primary';

/**
 * ≙ SwiftUI `Visibility` for `.navigationLinkIndicatorVisibility(_:)`:
 * `automatic` draws the disclosure where the row's place does (a router
 * row in a grouped list), `hidden` never.
 */
export type UiListRowIndicatorVisibility = 'automatic' | 'hidden';

/**
 * List row — the leading-glyph / label / trailing-detail shape of a
 * SwiftUI `List` row (HStack with a LabeledContent-style trailing detail).
 * One recipe for navigation menus, performer/person rows and the booking
 * apps' account/settings surfaces.
 *
 * Markup contract (attribute-marked slots like ui-section-header; every
 * slot is optional, default projection is the label/identity content):
 * ```html
 * <a uiListRow routerLink="…" [uiInteractive]="true">
 *   <span uiLeading>…glyph/avatar…</span>
 *   Label
 *   <span uiTrailing>Detail</span>
 * </a>
 * ```
 * Prefer the `a[uiListRow]`/`button[uiListRow]` forms for navigable or
 * actionable rows (free native semantics, zero ARIA hand-rolling); the
 * `ui-list-row` element form is for static rows. `uiInteractive` stamps
 * `data-interactive`, reusing the ONE sanctioned hover/press grammar from
 * libs/ui/modifiers (state layer, press scale, focus ring) — rows never
 * invent their own hover treatment.
 *
 * `uiVariant` follows the DS button vocabulary (SwiftUI parity: a
 * tinted/prominent list row, `.listRowBackground(Color.accentColor)`):
 * `plain` (default) is the transparent row; `prominent` fills the row
 * with `--sys-color-primary` and flips label AND glyph ink to
 * `--sys-color-on-primary` — the "primary CTA that reads as a list row"
 * shape. The state-layer hover grammar composes on the filled surface
 * for free (currentColor = on-primary, exactly how uiButton prominent
 * hovers).
 *
 * `neutral` is the middle rung: the same segment fill a row gets inside a
 * `ui-list-group`, at the standalone radius, applied to a row that stands
 * ALONE. It exists for the second standalone row in a stack — the
 * one that must read as a real destination without becoming a second
 * primary. Two adjacent `prominent` rows are two competing primaries and
 * the eye picks neither.
 *
 * There was briefly a `tinted` rung here — an accent wash — and it was
 * removed rather than kept. In this system an accent wash on a row
 * already MEANS something: `[data-selected]` paints the identical fill
 * from the identical alpha rung. A permanently-tinted row is therefore a
 * permanently selected-looking row, and the first real picker built on
 * `uiSelected` would have rendered its selection indistinguishable from
 * it. Emphasis that borrows a state's signal is not emphasis; it is
 * ambiguity.
 *
 * TWO LINES (owner, 2026-12-22: the same row read in two sizes on two
 * pages; ≙ a List row whose label holds two `Text`s, which SwiftUI draws as
 * a title and its subtitle, `UIListContentConfiguration.subtitleCell()`). A
 * detail line goes in the `uiSubtitle` slot and the ROW draws it: under the
 * title, a tight step below, in the footnote role and the quiet ink. The
 * title keeps the row's own type, so it reads as the one-line rows round it
 * do, and the caller sets no font, weight or gap.
 * ```html
 * <a uiListRow routerLink="…" [uiInteractive]="true">
 *   <ui-icon uiLeading uiName="…" />
 *   Title
 *   <span uiSubtitle>Detail</span>
 * </a>
 * ```
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.8,
 * `list-row.context.ts`): the row stamps `data-ui-context`, and draws what
 * its place gives it, stamped as `data-row-background` and
 * `data-row-layout`. In a list it is a segment (`segment`, or `glass` over
 * a menu's material): its own fill, the group's seams and outer corners
 * (the group writes `--ui-list-row-start-radius` and
 * `--ui-list-row-end-radius` on its first and last child). In a form it is
 * a segment with a label column and a trailing control column. In a card
 * its variants go square, and a row at the edge of a `uiPadding="none"`
 * card takes the card's corners (`--ui-card-edge-radius`, which the card
 * writes). It gives its content the row (`listRow`), raised where it paints
 * the chosen or the prominent fill; where it paints a fill under a quiet
 * line (chosen, or a glass segment that is not disabled) it writes
 * `--ui-quiet-ink`, the ink a quiet line and a status line's detail read.
 *
 * ITS GLYPHS (≙ a List row's image box, `UIListContentConfiguration`): the
 * row gives its leading and trailing slots the medium step of the glyph
 * ladder through `--ui-icon-size`, the knob `ui-icon` reads, so a glyph that
 * is a slot or stands directly in one is 20 whatever font is round it. One
 * level only: what a slot's child holds in turn (a badge's glyph, a
 * trigger's ⌃⌄, a menu opened from the slot) rides its own font, and a
 * button keeps its own tier. An explicit `uiImageScale` still wins.
 *
 * A ROW THAT PUSHES DRAWS ITS OWN DISCLOSURE (≙ a `NavigationLink` in a
 * `List` or a `Form`, which draws its chevron by itself, by its place). A
 * row that is a router link (`routerLink` on the row) and is a cell of a
 * grouped list — a segment in a list (`ui-list-group`) or in a form
 * (`form[uiForm]`) — ends in the disclosure chevron, `nav.disclosure`,
 * after whatever its trailing slot holds, a tight step after it (the gap a
 * value run keeps before its mark). Nowhere else: a standalone row (the
 * filled booking row), a row on a menu's glass (≙ a `Menu`'s item, which
 * SwiftUI draws bare), an in-page anchor (`href`, ≙ a `Link`), a button
 * that opens a sheet (≙ a `Button`, drawn bare) and a static row draw
 * none — a caller who means «goes to a new page» there writes the glyph in
 * the trailing slot itself. A caller who already wrote `nav.disclosure` in
 * the row gets that one alone: the row never draws a second. A screen that
 * keeps a column of values lined up across rows that push and rows that
 * do not hides it with `uiLinkIndicatorVisibility="hidden"` (≙
 * `.navigationLinkIndicatorVisibility(.hidden)`).
 *
 * THE DISCLOSURE'S INK (R2; ≙ the tertiary ink iOS draws a cell's
 * disclosure indicator in, which UIKit has the cell tint through the
 * accessory's own option, `UICellAccessory.DisclosureIndicatorOptions
 * .tintColor`): every `nav.disclosure` a row ends in — its own, and one a
 * caller wrote as the trailing slot or directly in it — is a mark, in the
 * tertiary ink, on a plain, a chosen and a disabled row alike, stepped
 * under the hover and press layer as every tertiary mark is. The row says
 * it as `--ui-disclosure-ink` on its trailing slot and its own disclosure,
 * the knob `ui-icon` reads on a chevron (one level only, as the glyph box
 * is): the row names no glyph. A prominent row keeps its on-primary ink;
 * a glyph a caller inks itself (`uiForegroundStyle`) keeps its own.
 *
 * DISABLED (≙ `.disabled(true)` on a row's Button): a disabled `button`
 * row, or one marked `aria-disabled="true"`, draws its words in the
 * tertiary ink, the ink of a disabled control's words; a menu draws its own
 * disabled commands (menu.css).
 *
 * KNOBS (set by `libs/ui/tokens/theme-contexts.css` on the row by its
 * `data-ui-context`, or by a caller on the row itself; each falls back to
 * today's token): `--ui-list-row-fill` (a segment's fill, which a chosen
 * segment's wash is laid over) and `--ui-list-row-radius` (the radius of
 * a `neutral` or `prominent` row). A segment's corners are custom
 * properties too, the run's: the list group writes
 * `--ui-list-row-start-radius` and `--ui-list-row-end-radius` on its first
 * and last child (a form's first and last row write their own), and each
 * falls back to the subtle rung. A caller whose segment continues past its
 * row (a fold beneath it) sets the end pair to `0` on that row, at rest
 * (`--ui-list-row-end-radius`) and pressed
 * (`--ui-list-row-press-end-radius`). The two at rest are not index knobs:
 * the row's own sheet writes them in a form.
 *
 * WHAT IT TELLS ITS TRAILING CONTROL (written by the row on its trailing
 * slot, read by a control that rides the row's floor; no index knob, the
 * row's own sheet writes it): `--ui-list-row-accessory-padding`, the block
 * padding still standing round the slot. None where the slot gives the
 * row's padding back itself (a centred or a leading row), the compact step
 * where it keeps it (a value row, `uiTrailingWraps` / `uiTrailingDrops`, and
 * a form's columns). A picker's row value (`ui-choice-menu`) gives that much
 * back, so it rides the floor in every row, and the padding is given back
 * once.
 *
 * @uiPurpose One row of a list: a leading glyph or avatar, a label with an
 *   optional second line and a trailing detail, as a link, a button or a
 *   static row.
 * @uiSwiftUI a `List` row / `LabeledContent`; the prominent rung is
 *   `.listRowBackground`
 * @uiAliases row, list item, cell, table row, nav row, settings row,
 *   subtitle row, two-line row
 * @uiNotThis An action inside a `ui-menu` is `uiMenuItem`.
 * @uiCssVar --ui-list-row-fill A segment's fill, in place of the segment grey: a context block sets the control fill for a glass segment in a menu.
 * @uiCssVar --ui-list-row-radius The radius of a `neutral` or `prominent` row, in place of the prominent rung: a context block squares them in a card.
 * @uiCssVar --ui-list-row-press-start-radius A pressed segment's top corners, in place of the prominent rung the press morphs to.
 * @uiCssVar --ui-list-row-press-end-radius A pressed segment's bottom corners, in place of the prominent rung the press morphs to: `0` on a row whose segment continues beneath it.
 * @uiCssVar --ui-list-row-indent How far the row's words start in past its own inset (≙ the leading edge of `.listRowInsets`): a disclosure group sets one step on the rows it folds, so they read as the label's.
 */
@Component({
  // `li[uiListRow]` — semantic-list rows (schedules, menus that must stay
  // real <ul>/<li> for AT counts) take the same recipe without wrappers.
  selector:
    'ui-list-row, a[uiListRow], button[uiListRow], label[uiListRow], li[uiListRow]',
  template: `
    <ng-content select="[uiLeading]" />
    <span class="ui-list-row__label"
      ><ng-content /><ng-content select="[uiSubtitle]"
    /></span>
    <ng-content select="[uiTrailing]" />
    @if (pushes()) {
      <ui-icon class="ui-list-row__disclosure" uiName="nav.disclosure" />
    }
  `,
  imports: [UiIcon],
  // Two sheets, appended in this order, the cascade's (each inside the
  // 10 kB budget Angular holds every component sheet to): the row, then
  // what its slots hold (list-row.slots.css).
  styleUrls: ['./list-row.css', './list-row.slots.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiListRow)],
  host: {
    class: 'ui-list-row',
    '[attr.data-ui-context]': 'standing().context',
    '[attr.data-ui-provides]': 'environment().context',
    '[attr.data-row-background]': 'look().background',
    '[attr.data-row-layout]': 'look().layout',
    '[attr.data-size]': 'uiSize()',
    '[attr.data-alignment]': 'uiAlignment()',
    '[attr.data-variant]': 'uiVariant()',
    '[attr.data-interactive]': "uiInteractive() ? '' : null",
    '[attr.data-selected]': "uiSelected() ? '' : null",
    '[attr.data-role]': 'uiRole()',
    '[attr.data-trailing-prominence]':
      "uiTrailingProminence() === 'primary' ? 'primary' : null",
    '[attr.data-label-wraps]': "uiLabelWraps() ? '' : null",
    '[attr.data-trailing-wraps]': "uiTrailingWraps() ? '' : null",
    '[attr.data-trailing-drops]': "uiTrailingDrops() ? '' : null",
    '[attr.data-active]': "uiActive() ? '' : null",
  },
})
export class UiListRow implements UiEnvironmentSource {
  readonly uiSize = input<UiListRowSize>('large');
  readonly uiAlignment = input<UiListRowAlignment>('center');
  readonly uiVariant = input<UiListRowVariant>('plain');
  readonly uiInteractive = input(false);
  /**
   * SwiftUI List selection — the accent segment tint (a schedule's "today"
   * row, a picked option). PAINT ONLY: it stamps `data-selected` and tells
   * a screen reader nothing, because which ARIA state is true depends on
   * what the row is, and only its consumer knows that. A row bound to
   * `uiSelected` owes one of these on the same element, from the same
   * signal — a chosen row that says nothing is a picker a reader cannot
   * use (the client's time sheet shipped that way until 2026-12-01):
   *
   * - a `button` row that picks or toggles, alone or one of a set (a shop,
   *   a time, a day): `[attr.aria-pressed]` — `true` and `false` both, so
   *   every row of the set reads as a choice;
   * - a `uiMenuItem` row: nothing here — bind the item's own `uiSelected`
   *   (`menuitemradio`) or `uiChecked` (`menuitemcheckbox`), which set
   *   `aria-checked`;
   * - a link row that IS where the person already is (the current page, the
   *   current step): `aria-current="page"` (or `"step"`, `"date"`, `"true"`);
   * - a row inside a `role="listbox"` its consumer built: `role="option"`
   *   with `[attr.aria-selected]`;
   * - a static row (`ui-list-row`, `li[uiListRow]`) that is merely marked —
   *   "today" in a schedule: a `uiVisuallyHidden` phrase in the label, or
   *   `aria-current="date"`; a static row has no pressed or selected state.
   *
   * THE TINT IS A FILL under what the row holds, and the row gives its
   * words the inks made for one: a quiet line
   * (`uiForegroundStyle="secondary"`, a status line's detail) reads the
   * secondary ink for a fill, and a word drawn in a tone's ink (a status
   * indicator, a green, amber or red stamp, `uiRole="destructive"`) its
   * tone's ink for a fill, at rest and under the hover and press layer.
   * Consumers write the ordinary ink; the chosen row re-points it
   * (list-row.css).
   */
  readonly uiSelected = input(false);
  /** The destructive exit's ink (the leading glyph inherits it). */
  readonly uiRole = input<UiListRowRole | null>(null);
  /** The trailing value's ink: a detail (secondary) or the row's figure (primary). */
  readonly uiTrailingProminence =
    input<UiListRowTrailingProminence>('secondary');
  /**
   * ≙ `.lineLimit(nil)` on the label: its words wrap onto more lines
   * instead of ending in an ellipsis — a reward's name beside its cost on a
   * 330 phone, a ledger line that names a medal. Pair with
   * `uiAlignment="leading"` so the accessories ride the first line.
   */
  readonly uiLabelWraps = input(false, { transform: booleanAttribute });
  /**
   * ≙ LabeledContent's VALUE in a Form: a long value gives way, the label
   * never. For a VALUE ROW — a one-word label beside the long part
   * («Приложени» · «Безплатно подстригване (17,50 €)») — where the default
   * (the label ellipsizes, the trailing run never shrinks) cut the label to
   * «Пр…». The trailing run shrinks to three fifths of the row; its words
   * wrap at the trailing edge, two lines at most, then an ellipsis; a glyph
   * in it (the disclosure, the chevron) never shrinks. Short values never
   * reach the cap.
   */
  readonly uiTrailingWraps = input(false, { transform: booleanAttribute });
  /**
   * ≙ `ViewThatFits(in: .horizontal) { HStack { label; Spacer(); value };
   * VStack(alignment: .trailing) { label; value } }` — for a VALUE ROW
   * whose value is a control or a reading the row shows (a menu picker's
   * value with its ⌃⌄, a sheet's value with its disclosure, a history
   * line's by-line). The label keeps its words: it wraps, and never ends in
   * an ellipsis. The value keeps its line: when the two cannot share one,
   * the value drops under the label, a tight step below, still at the
   * trailing edge. A row whose trailing is a fixed control (a switch, a
   * stepper, a typed figure's pill) wraps its label beside the control
   * instead (`uiLabelWraps`), as a Toggle's label wraps beside its switch.
   * Not a place's look: a row gives way like this only where it says so.
   */
  readonly uiTrailingDrops = input(false, { transform: booleanAttribute });
  /**
   * The option a field's `aria-activedescendant` names: the keyboard is on
   * it while the focus stays in the field (a country picker's search box).
   * PAINT ONLY: the row draws the house focus ring inside its edge
   * (`data-active`), the ring a focused row would draw; the field owns the
   * `aria-activedescendant` that names it.
   */
  readonly uiActive = input(false, { transform: booleanAttribute });
  /**
   * ≙ `.navigationLinkIndicatorVisibility(_:)`: `hidden` keeps a row that
   * pushes from drawing its own disclosure chevron, for a screen whose
   * trailing values line up across rows that push and rows that do not.
   * `automatic` draws it where the place does (a router row in a grouped
   * list, «A ROW THAT PUSHES»).
   */
  readonly uiLinkIndicatorVisibility =
    input<UiListRowIndicatorVisibility>('automatic');

  /** Where the row itself stands: its group's `list`, a card, a form, … */
  protected readonly standing = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The router link on the row itself, when the row navigates. */
  private readonly link = inject(RouterLink, { self: true, optional: true });
  /** The glyphs the caller wrote in the row. */
  private readonly glyphs = contentChildren(UiIcon, { descendants: true });

  /**
   * Whether the row draws the disclosure chevron itself (≙ a
   * `NavigationLink` in a `List` or a `Form`): a router link that is a cell
   * of a grouped list — it draws the segment, a list's or a form's; on a
   * menu's material the segment is glass, a menu's item, and draws none —
   * whose caller neither wrote a `nav.disclosure` of their own nor hid it.
   */
  protected readonly pushes = computed(
    () =>
      this.link !== null &&
      this.uiLinkIndicatorVisibility() === 'automatic' &&
      this.look().background === 'segment' &&
      !this.glyphs().some((glyph) => glyph.uiName() === 'nav.disclosure'),
  );

  /** The look the row draws there (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() =>
    resolveListRowLook(
      uiLookAt(LIST_ROW_LOOKS, this.looks().listRow, this.standing().context),
      this.standing().backdrop,
    ),
  );

  /**
   * What the row gives its accessories (stamped as `data-ui-provides`): the
   * row, over what is behind it, raised (≙ `backgroundProminence =
   * .increased`) where it paints the chosen or the prominent fill.
   */
  readonly environment = uiEnvironment(() => ({
    context: 'listRow',
    backgroundProminence:
      this.uiSelected() || this.uiVariant() === 'prominent'
        ? 'increased'
        : 'standard',
  }));
}
