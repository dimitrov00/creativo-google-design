import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  Injector,
  TemplateRef,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  computed,
  contentChild,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  createUiEnvironmentInjector,
  injectUiEnvironment,
  injectUiLooks,
  provideUiEnvironment,
  uiEnvironment,
  uiLookAt,
  type UiEnvironmentSource,
  UiForegroundStyleDirective,
  UiTextDirective,
  UiIcon,
  UiIconName,
} from '@creativo/ui/foundations';
import {
  MENU_LOOKS,
  UiMenu,
  UiMenuAlignment,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import {
  CHOICE_MENU_LOOKS,
  CHOICE_MENU_TRIGGERS,
  resolveChoiceMenuLook,
  type ChoiceMenuTrigger,
} from './choice-menu.context';
import { UiInteractiveDirective } from '@creativo/ui/inputs';
import { UiAvatar } from '@creativo/ui/content';

/**
 * One option in a `ui-choice-menu`.
 *
 * `avatarSrc` present (even `null`) means "this option is a person" — the
 * row leads with a portrait, initials when there is no image. `icon` leads
 * with a glyph. Neither means a bare label. A consumer that needs a leading
 * rail the DS does not draw (a colour legend badged to a portrait) projects
 * an `<ng-template uiChoiceLeading let-option>` instead.
 */
export interface UiChoiceOption {
  readonly id: string;
  readonly label: string;
  readonly avatarSrc?: string | null;
  /** Name alone when the label also includes a time, role or other detail. */
  readonly avatarName?: string;
  readonly icon?: UiIconName;
  readonly disabled?: boolean;
  /**
   * A figure the option carries — «1,40 €» on «5%» — drawn at the trailing
   * edge in the quiet ink for a fill (a menu's row is one), never folded
   * into the label (owner, 2026-09-10: «5% · 1,40 €» as one label read as
   * confusing).
   */
  readonly detail?: string;
  /**
   * A second line under the label — what the option IS, where the word
   * alone would not say it («Код» · «Промо код или ваучер»; «Купон на
   * клиента» · the coupon's name). Footnote, in the quiet ink for a fill
   * (a menu's row is one), wraps.
   */
  readonly description?: string;
  /** The row's `data-testid`, when a test needs to find this option. */
  readonly testId?: string;
  /**
   * Whether the row reads chosen — the tint and the accent check —
   * outranking `uiSelectedId` (a menu of two lists, each with its own
   * «all», may hold two chosen rows at once).
   */
  readonly selected?: boolean;
  /**
   * A SUBMENU of tick boxes — a FILTER, not a choice (owner review
   * 2026-11-09: "the selection is either salons either barbers right?").
   * The row is then iOS's nested picker row: the dimension's name, its
   * current value under it (`description`) and a chevron; it picks
   * nothing and carries no check — two such rows are two filters in force
   * at once. A tap opens these options in the menu's place (on a phone
   * there is no room beside it), each a box that toggles (`uiToggled`)
   * while the menu stays open, under a back row titled `childrenTitle`.
   */
  readonly children?: readonly UiChoiceOption[];
  /** The submenu's title on its back row — «Салони». */
  readonly childrenTitle?: string;
  /** On a submenu's option: its box is ticked. */
  readonly checked?: boolean;
  /**
   * On a submenu's option: this box stands for EVERY other box («Всички
   * салони») — it leads the submenu in a run of its own, so "all" and
   * "these" never read as one more item of the list.
   */
  readonly all?: boolean;
  /**
   * The SECTION the option belongs to. Consecutive options of one group
   * are one segmented run; a new group starts a new run, parted by the
   * menu's section seam and captioned with this word when it is not empty
   * («Салони» · «Екип») — HIG menu sections. Absent: one run, no caption.
   */
  readonly group?: string;
}

/** A submenu's tick box flipped: the row it opened from, and the option's id. */
export type UiChoiceToggle = {
  readonly row: string;
  readonly id: string;
};

/**
 * One run of a choice menu — a section, or a submenu's run: its options,
 * and whether it holds its leading column open as a portrait rail.
 */
type UiChoiceRun = {
  readonly options: readonly UiChoiceOption[];
  readonly railed: boolean;
  /**
   * A run of glyphs with a row that has none («Без икона» over the icons):
   * that row keeps the glyph's column blank, so every label starts on one
   * edge (HIG — list rows keep one leading rail).
   */
  readonly glyphed: boolean;
};

/** One section of a choice menu: its caption (or none) and its run. */
type UiChoiceSection = UiChoiceRun & {
  readonly title: string;
};

/**
 * The consumer's own leading rail: `<ng-template uiChoiceLeading let-option>`.
 *
 * @uiPartOf  ui-choice-menu
 * @uiPurpose The consumer's own leading content (a portrait, a glyph) for each
 *   option row of the menu.
 */
@Directive({ selector: 'ng-template[uiChoiceLeading]' })
export class UiChoiceLeading {
  readonly template =
    inject<TemplateRef<{ $implicit: UiChoiceOption }>>(TemplateRef);
}

/**
 * THE CHOICE MENU — one option out of a few, in a popover (owner ruling
 * 2026-09-09: "any other choice menu should be styled the same way, and it
 * should be a reusable component").
 *
 * It is the composition the booking flow's pickers and the staff sheet's
 * barber picker had each assembled by hand: a `ui-menu` (the rounded,
 * translucent, blurred surface with its keyboard model and light dismiss),
 * a `ui-list-group` inside it (the segmented run), one `uiMenuItem uiListRow`
 * per option (`menuitemradio` + `aria-checked`, the selected-row tint), a
 * leading portrait or glyph, and the accent check on the chosen one.
 * Assembled here once, so a menu of two words and a menu of four faces
 * are the same control.
 *
 * The TRIGGER is the consumer's — a pill, a chip, an avatar button — and is
 * projected by `[uiMenuTrigger]`, exactly as with a bare `ui-menu`.
 *
 * AS A ROW'S VALUE IT DRAWS ITS OWN (≙ a `Picker` with `.pickerStyle(.menu)`
 * in a `Form` or `List` row, which SwiftUI draws as the row's trailing
 * value: the selection and the ⌃⌄). Standing in a list row's trailing slot
 * (`listRow`) or in a form, with no `[uiMenuTrigger]` projected, the picker
 * draws the trigger itself (`CHOICE_MENU_TRIGGERS`): the chosen option's
 * label in the row's quiet trailing ink, then `field.popUp` on the row's
 * glyph step, its press capsule the small rung (36) — the whole of what
 * hover, press and the focus ring paint — and a 44 target past it that
 * paints nothing. Its trailing padding hangs into the row's inset, so the
 * ⌃⌄ ends where the row's content ends; and it gives back the block
 * padding its row still keeps round it (`--ui-list-row-accessory-padding`,
 * list-row.ts), so a row with a picker stays its own floor (44 at
 * `regular`), its value on the label's line or dropped under it
 * (`uiTrailingDrops`). Opening it is the picker's own: a press presents
 * the menu. Its accessible name is `uiLabel`, then the value («Брои се:
 * Всяко посещение»). A VALUE THAT MAY RUN LONG wants its row to say
 * `uiTrailingDrops` (≙ the `ViewThatFits` a value row is): the value then
 * drops under the label when the two cannot share a line, and wraps
 * if it is wider than the whole row. A plain row never shrinks its
 * trailing slot (list-row.ts), so there a value wider than the room the
 * row leaves would push the label out. The row's label says what the
 * choice is of:
 * ```html
 * <li uiListRow uiSize="regular" uiTrailingDrops>
 *   Брои се
 *   <ui-choice-menu uiTrailing uiLabel="Брои се" uiTestId="qualifier"
 *     [uiOptions]="options" [uiSelectedId]="chosen()"
 *     [(uiPresented)]="open" (uiPicked)="chosen.set($event)" />
 * </li>
 * ```
 * A consumer that projects its own trigger there keeps it. Extra
 * content after the options (a second group holding an action) projects
 * into the default slot. The picker shrinks with the column it stands in
 * (`max-inline-size: 100%`), as its menu does; standing in a list, the
 * picker is the row: it and its menu take the row's width, so a
 * `uiListRow` trigger fills the run (≙ a Picker in a List).
 *
 * AS A ROW'S LABEL (`uiRowLabel`; ≙ a menu `Picker` with `.labelsHidden()`
 * written as a row's label, `LabeledContent { field } label: { Picker }`):
 * the choice IS the row's title — «Времетраене ⌃⌄» or «Край ⌃⌄» over a
 * field that takes the duration or the end. SwiftUI draws the picker by
 * where it stands in the row, but our row gives its label no place of its
 * own to read (everything it holds stands in `listRow`), so the caller
 * says it. The picker then draws its trigger in the label's place: the
 * chosen option's words in the label's own ink and face, the ⌃⌄ after
 * them in the quiet ink — the only mark that says the title opens — the
 * same capsule and 44 target as the value's, its leading padding hung
 * into the row's inset so the words start where the other rows' labels
 * start. Its face rides into the padding the row keeps round its label, so
 * the target spans the row and a row with it stays its own floor (44 at
 * `regular`), as a Form row whose label is a Picker keeps the standard
 * height. Its menu lines up with its leading edge. Anything under the
 * title (a footnote) is the caller's, beside the picker in the label:
 * ```html
 * <li uiListRow uiSize="regular">
 *   <ui-choice-menu uiRowLabel uiLabel="Времетраене или край"
 *     uiTestId="timing" [uiOptions]="modes" [uiSelectedId]="mode()"
 *     [(uiPresented)]="open" (uiPicked)="mode.set($event)" />
 *   <ui-unit-field uiTrailing … />
 * </li>
 * ```
 *
 * DISABLED (`uiDisabled`; ≙ `.disabled(_:)` on the Picker): the trigger it
 * draws takes no press (`disabled`) and reads in the tertiary ink, the ink
 * a disabled row's value takes (list-row.css «DISABLED»), the ⌃⌄ with it;
 * the menu never opens, and one open when the picker turns disabled
 * closes. A trigger the consumer projects says its own `disabled`.
 *
 * WHERE ITS CONTENT STANDS (docs/designs/contextual-styling.md § 3.5, § 4):
 * what the consumer writes inside it lands on the menu's surface, so the
 * picker gives it `menu` itself, as its menu does (stamped as
 * `data-ui-provides`); the trigger re-provides the context the picker stands
 * in (`uiMenuTrigger`). The consumer's `uiChoiceLeading` template is drawn
 * in a row's leading slot, so it is handed the row's environment, as the
 * picker's own portrait and glyph there read it.
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.6). An unset
 * `uiAlignment` lines the menu up with the picker's trailing edge as a
 * row's value (a list row, a form row) and with its leading edge elsewhere
 * (`choice-menu.context.ts`); where the menu opens is the menu's own table,
 * read where the picker stands (its own menu stands in the `menu` the
 * picker provides, so the picker hands it the side). As a row's label
 * (`uiRowLabel`) the menu lines up with its leading edge, where the
 * trigger stands. The host stamps `data-ui-context`, the resolved
 * `data-alignment` and the trigger it draws (`data-trigger`).
 *
 * `uiPresented` is a model: the consumer opens it from the trigger's click
 * and may close it when another popover opens; a pick closes it here.
 *
 * THE KEYBOARD is its menu's (≙ a menu `Picker` under a hardware keyboard,
 * which opens on its selection as `NSPopUpButton` does): Return, Space or
 * ↓ on the trigger opens the menu on the chosen option, ↑ on the last; the
 * arrows, Home and End move, Escape closes and hands the focus back.
 *
 * @uiPurpose The select: one option out of a list, picked from a popover that
 *   opens from the consumer's own trigger, or, as a list row's value, from the
 *   value and ⌃⌄ it draws itself.
 * @uiSwiftUI `Picker` with `.pickerStyle(.menu)`
 * @uiAliases select, dropdown, combobox, picker, option list, popover menu
 * @uiState data-trigger The trigger the picker draws itself: `rowValue` as a
 *   row's value, `rowLabel` as a row's label (`uiRowLabel`); absent when the
 *   trigger is the consumer's.
 * @uiNotThis Two to five short answers all worth seeing are
 *   `ui-segmented-control`; a few figures as a grid are `ui-choice-tiles`; a
 *   menu of actions is `ui-menu`.
 */
@Component({
  selector: 'ui-choice-menu',
  imports: [
    NgTemplateOutlet,
    UiAvatar,
    UiForegroundStyleDirective,
    UiIcon,
    UiInteractiveDirective,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiTextDirective,
  ],
  template: `
    <!-- THE ROW'S VALUE, the trigger the picker draws as a row's value.
         Declared here, outside the menu, so it stands where the picker
         stands (the trigger re-provides the place of the container it is
         declared in) and keeps the row's look, as a consumer's trigger
         does. -->
    <ng-template #rowValue>
      <button
        type="button"
        uiMenuTrigger
        uiInteractive
        class="ui-choice-menu__trigger"
        [disabled]="uiDisabled()"
        [attr.aria-label]="triggerLabel()"
        [attr.data-testid]="uiTestId()"
        (click)="present()"
      >
        @if (selected(); as option) {
          @if (!leading() && option.avatarSrc !== undefined) {
            <ui-avatar
              aria-hidden="true"
              uiControlSize="small"
              [uiName]="option.avatarName ?? option.label"
              [uiSrc]="option.avatarSrc"
              [uiIcon]="option.icon ?? null"
            />
          }
        }
        <span
          class="ui-choice-menu__trigger-value"
          [attr.data-testid]="
            uiTestId() === null ? null : uiTestId() + '-value'
          "
          >{{ value() }}</span
        >
        <!-- As a row's label the ⌃⌄ alone reads quiet: the words are the
             label's. As a row's value the slot's quiet ink is the whole
             trigger's already. -->
        <ui-icon
          uiName="field.popUp"
          [uiForegroundStyle]="
            drawnTrigger() === 'rowLabel' ? 'secondary' : undefined
          "
        />
      </button>
    </ng-template>
    <ui-menu
      class="ui-choice-menu__menu"
      [uiAlignment]="look().alignment"
      [uiPlacement]="placement()"
      [uiPresented]="uiPresented() && !uiDisabled()"
      [uiLabel]="uiLabel()"
      (uiDismissed)="uiPresented.set(false)"
    >
      <ng-content select="[uiMenuTrigger]" ngProjectAs="[uiMenuTrigger]" />
      @if (drawnTrigger() !== null) {
        <ng-container
          ngProjectAs="[uiMenuTrigger]"
          [ngTemplateOutlet]="rowValue"
        />
      }
      @if (submenu(); as page) {
        <!-- THE SUBMENU, in the menu's place: a back row titled with the
             list, then a tick box per option — a toggle keeps the menu up. -->
        <ui-list-group>
          <button
            type="button"
            uiMenuItem
            uiListRow
            uiLabelWraps
            [uiInteractive]="true"
            class="ui-choice-menu__back"
            [uiKeepsOpen]="true"
            [attr.data-testid]="(page.testId ?? page.id) + '-back'"
            (click)="closePage()"
          >
            <ui-icon uiLeading uiName="nav.back" />
            {{ page.childrenTitle ?? page.label }}
          </button>
        </ui-list-group>
        @for (run of submenuRuns(); track $index) {
          <ui-list-group
            role="group"
            [attr.aria-label]="page.childrenTitle ?? page.label"
          >
            @for (option of run.options; track option.id) {
              <button
                type="button"
                uiMenuItem
                uiListRow
                uiLabelWraps
                [uiInteractive]="true"
                [uiChecked]="option.checked ?? false"
                [disabled]="option.disabled ?? false"
                [attr.data-testid]="option.testId ?? null"
                #row
                (click)="toggle(page, option)"
              >
                <!-- The leading rail is STATIC per branch — a slot that only
                 exists inside a block is projected by that block's single root,
                 so each branch has exactly one. -->
                @if (leading(); as slot) {
                  <span
                    uiLeading
                    class="ui-choice-menu__leading"
                    [attr.data-rail]="run.railed ? '' : null"
                  >
                    <ng-container
                      *ngTemplateOutlet="
                        slot.template;
                        context: { $implicit: option };
                        injector: leadingInjector(row)
                      "
                    />
                  </span>
                } @else if (option.avatarSrc !== undefined) {
                  <span
                    uiLeading
                    class="ui-choice-menu__leading"
                    [attr.data-rail]="run.railed ? '' : null"
                  >
                    <ui-avatar
                      [uiSrc]="option.avatarSrc"
                      aria-hidden="true"
                      [uiName]="option.avatarName ?? option.label"
                      [uiIcon]="option.icon ?? null"
                      uiControlSize="regular"
                    />
                  </span>
                } @else if (option.icon) {
                  <ui-icon
                    uiLeading
                    class="ui-choice-menu__leading"
                    [attr.data-rail]="run.railed ? '' : null"
                    [uiName]="option.icon"
                  />
                } @else if (run.glyphed) {
                  <ui-icon
                    uiLeading
                    class="ui-choice-menu__leading ui-choice-menu__glyph-space"
                    uiName="checklist.done"
                    aria-hidden="true"
                  />
                }
                {{ option.label }}
                <span
                  uiTrailing
                  class="ui-choice-menu__box"
                  [attr.data-checked]="option.checked ? '' : null"
                  aria-hidden="true"
                >
                  @if (option.checked) {
                    <ui-icon
                      class="ui-choice-menu__check"
                      uiName="checklist.done"
                    />
                  }
                </span>
              </button>
            }
          </ui-list-group>
        }
      } @else {
        @for (section of sections(); track $index; let first = $first) {
          @if (section.title) {
            <span
              class="ui-menu__caption ui-choice-menu__section"
              [attr.data-after-section]="first ? null : ''"
              aria-hidden="true"
              >{{ section.title }}</span
            >
          }
          <ui-list-group
            [attr.role]="section.title ? 'group' : null"
            [attr.aria-label]="section.title || null"
          >
            @for (option of section.options; track option.id) {
              @if (option.children) {
                <!-- A SUBMENU ROW — a filter: the dimension, its value under
                   it, a chevron. It opens the boxes; it picks nothing. -->
                <button
                  type="button"
                  uiMenuItem
                  uiListRow
                  uiLabelWraps
                  [uiInteractive]="true"
                  [uiKeepsOpen]="true"
                  class="ui-choice-menu__submenu"
                  [disabled]="option.disabled ?? false"
                  [attr.data-choice-open]="option.id"
                  aria-haspopup="menu"
                  [attr.data-testid]="option.testId ?? null"
                  #row
                  (click)="openPage(option)"
                >
                  <!-- The leading rail is STATIC per branch — a slot that only
                   exists inside a block is projected by that block's single root,
                   so each branch has exactly one. -->
                  @if (leading(); as slot) {
                    <span
                      uiLeading
                      class="ui-choice-menu__leading"
                      [attr.data-rail]="section.railed ? '' : null"
                    >
                      <ng-container
                        *ngTemplateOutlet="
                          slot.template;
                          context: { $implicit: option };
                          injector: leadingInjector(row)
                        "
                      />
                    </span>
                  } @else if (option.avatarSrc !== undefined) {
                    <span
                      uiLeading
                      class="ui-choice-menu__leading"
                      [attr.data-rail]="section.railed ? '' : null"
                    >
                      <ui-avatar
                        [uiSrc]="option.avatarSrc"
                        aria-hidden="true"
                        [uiName]="option.avatarName ?? option.label"
                        [uiIcon]="option.icon ?? null"
                        uiControlSize="regular"
                      />
                    </span>
                  } @else if (option.icon) {
                    <ui-icon
                      uiLeading
                      class="ui-choice-menu__leading"
                      [attr.data-rail]="section.railed ? '' : null"
                      [uiName]="option.icon"
                    />
                  } @else if (section.glyphed) {
                    <ui-icon
                      uiLeading
                      class="ui-choice-menu__leading ui-choice-menu__glyph-space"
                      uiName="checklist.done"
                      aria-hidden="true"
                    />
                  }
                  <span class="ui-choice-menu__lines">
                    <span>{{ option.label }}</span>
                    @if (option.description) {
                      <span
                        class="ui-choice-menu__value"
                        uiText
                        uiFont="footnote"
                        uiForegroundStyle="secondary"
                        >{{ option.description }}</span
                      >
                    }
                  </span>
                  <ui-icon
                    uiTrailing
                    class="ui-choice-menu__chevron"
                    uiName="nav.disclosure"
                  />
                </button>
              } @else {
                <button
                  type="button"
                  uiMenuItem
                  uiListRow
                  uiLabelWraps
                  [uiInteractive]="true"
                  [uiSelected]="isSelected(option)"
                  [disabled]="option.disabled ?? false"
                  [attr.data-testid]="option.testId ?? null"
                  #row
                  (click)="pick(option)"
                >
                  <!-- The leading rail is STATIC per branch — a slot that only
                 exists inside a block is projected by that block's single root,
                 so each branch has exactly one. -->
                  @if (leading(); as slot) {
                    <span
                      uiLeading
                      class="ui-choice-menu__leading"
                      [attr.data-rail]="section.railed ? '' : null"
                    >
                      <ng-container
                        *ngTemplateOutlet="
                          slot.template;
                          context: { $implicit: option };
                          injector: leadingInjector(row)
                        "
                      />
                    </span>
                  } @else if (option.avatarSrc !== undefined) {
                    <span
                      uiLeading
                      class="ui-choice-menu__leading"
                      [attr.data-rail]="section.railed ? '' : null"
                    >
                      <ui-avatar
                        [uiSrc]="option.avatarSrc"
                        aria-hidden="true"
                        [uiName]="option.avatarName ?? option.label"
                        [uiIcon]="option.icon ?? null"
                        uiControlSize="regular"
                      />
                    </span>
                  } @else if (option.icon) {
                    <ui-icon
                      uiLeading
                      class="ui-choice-menu__leading"
                      [attr.data-rail]="section.railed ? '' : null"
                      [uiName]="option.icon"
                    />
                  } @else if (section.glyphed) {
                    <ui-icon
                      uiLeading
                      class="ui-choice-menu__leading ui-choice-menu__glyph-space"
                      uiName="checklist.done"
                      aria-hidden="true"
                    />
                  }
                  @if (option.description) {
                    <span class="ui-choice-menu__lines">
                      <span>{{ option.label }}</span>
                      <span
                        class="ui-choice-menu__description"
                        uiText
                        uiFont="footnote"
                        uiForegroundStyle="secondary"
                        >{{ option.description }}</span
                      >
                    </span>
                  } @else {
                    {{ option.label }}
                  }
                  <!-- The DETAIL reads muted on the chosen row too, and the check
                 keeps its column on every row that carries a detail, so the
                 figures line up down the run. -->
                  <span uiTrailing class="ui-choice-menu__trailing">
                    @if (option.detail) {
                      <span
                        class="ui-choice-menu__detail"
                        uiForegroundStyle="secondary"
                        >{{ option.detail }}</span
                      >
                    }
                    @if (isSelected(option)) {
                      <ui-icon
                        uiName="checklist.done"
                        uiForegroundStyle="accent"
                      />
                    } @else if (option.detail) {
                      <ui-icon
                        class="ui-choice-menu__check-space"
                        uiName="checklist.done"
                      />
                    }
                  </span>
                </button>
              }
            }
          </ui-list-group>
        }
      }
      <ng-content />
    </ui-menu>
  `,
  styleUrl: './choice-menu.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped, like every DS composition: `.ui-*` is the styling contract,
  // and the menu's own stylesheet already lays a picker run out.
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiChoiceMenu)],
  host: {
    class: 'ui-choice-menu',
    '[attr.data-ui-context]': 'standing().context',
    '[attr.data-ui-provides]': 'environment().context',
    '[attr.data-alignment]': 'look().alignment',
    '[attr.data-placement]': 'placement()',
    '[attr.data-trigger]': 'drawnTrigger()',
  },
})
export class UiChoiceMenu implements UiEnvironmentSource {
  readonly uiOptions = input.required<readonly UiChoiceOption[]>();
  readonly uiSelectedId = input<string | null>(null);
  /** Prompt for a row with no matching choice. Never a selectable option. */
  readonly uiPlaceholder = input('');
  /** The menu's accessible name — what the choice is OF. */
  readonly uiLabel = input('');
  /** Which edge of the picker the menu lines up with. Unset, where it
   *  stands decides: `trailing` as a row's value, else `leading`. */
  readonly uiAlignment = input<UiMenuAlignment | undefined>(undefined);
  /**
   * The test hook of the trigger the picker draws as a row's value: the
   * trigger takes it as its `data-testid`, its value `<id>-value`. Unused
   * where the trigger is the consumer's, which carries its own.
   */
  readonly uiTestId = input<string | null>(null);
  /**
   * ≙ `.disabled(_:)` on the Picker: the trigger it draws takes no press
   * and reads in the tertiary ink; the menu never opens, and one open
   * closes. A trigger the consumer projects says its own `disabled`.
   */
  readonly uiDisabled = input(false, { transform: booleanAttribute });
  /**
   * The picker IS its row's label (≙ a menu `Picker` with `.labelsHidden()`
   * as a row's label): it draws its trigger in the label's place — the
   * label's ink, the ⌃⌄ quiet, the words on the other rows' labels' edge —
   * and its menu hangs from its leading edge. Said by the caller: our row
   * gives its label no place of its own to read.
   */
  readonly uiRowLabel = input(false, { transform: booleanAttribute });

  /** Where the picker itself stands (it provides `menu` to its content). */
  protected readonly standing = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look the picker draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() =>
    resolveChoiceMenuLook(
      { alignment: this.uiAlignment(), rowLabel: this.uiRowLabel() },
      uiLookAt(
        CHOICE_MENU_LOOKS,
        this.looks().choiceMenu,
        this.standing().context,
      ),
    ),
  );

  /** The trigger the consumer projected, if any. */
  private readonly ownTrigger = contentChild(UiMenuTrigger, {
    descendants: true,
  });

  /**
   * The trigger the picker draws itself, or `null` when it draws none: the
   * consumer brought none, and the caller said it is its row's label
   * (`rowLabel`) or where it stands asks for one (`CHOICE_MENU_TRIGGERS`,
   * a row's value).
   */
  protected readonly drawnTrigger = computed<ChoiceMenuTrigger>(() => {
    if (this.ownTrigger() !== undefined) return null;
    if (this.uiRowLabel()) return 'rowLabel';
    return CHOICE_MENU_TRIGGERS[this.standing().context];
  });

  /** The chosen option's label: what the row's value reads. */
  protected readonly selected = computed(() =>
    this.uiOptions().find((option) => this.isSelected(option)),
  );
  protected readonly value = computed(
    () => this.selected()?.label ?? this.uiPlaceholder(),
  );

  /** The drawn trigger's name: what the choice is of, then its value. */
  protected readonly triggerLabel = computed(() => {
    const label = this.uiLabel();
    const value = this.value();
    if (label === '') return value === '' ? null : value;
    return value === '' ? label : `${label}: ${value}`;
  });

  /** Where its menu opens: the menu's table, where the picker stands. */
  protected readonly placement = computed(
    () =>
      uiLookAt(MENU_LOOKS, this.looks().menu, this.standing().context)
        .placement,
  );

  /**
   * On forms with many pickers, build option rows on first presentation.
   * The trigger and its accessible value are always available. Keep the
   * rows through dismissal so the menu can animate out and restore focus.
   */
  readonly uiLazyOptions = input(false, { transform: booleanAttribute });
  /** Projected actions can use the same lifetime as the built-in options. */
  readonly optionsMounted = linkedSignal<boolean, boolean>({
    source: () =>
      !this.uiLazyOptions() || (this.uiPresented() && !this.uiDisabled()),
    computation: (mount, previous) => mount || previous?.value === true,
  }).asReadonly();

  /** The options cut into sections at each change of `group`. */
  protected readonly sections = computed<readonly UiChoiceSection[]>(() => {
    if (!this.optionsMounted()) return [];
    const out: { title: string; options: UiChoiceOption[] }[] = [];
    for (const option of this.uiOptions()) {
      const title = option.group ?? '';
      const last = out.at(-1);
      if (last !== undefined && last.title === title) last.options.push(option);
      else out.push({ title, options: [option] });
    }
    return out.map((section) => ({
      ...section,
      railed: this.railed(section.options),
      glyphed: this.glyphed(section.options),
    }));
  });
  readonly uiPresented = model(false);
  readonly uiPicked = output<string>();
  /** A submenu's box flipped — the menu stays open (`UiChoiceOption.children`). */
  readonly uiToggled = output<UiChoiceToggle>();

  protected readonly leading = contentChild(UiChoiceLeading);

  /** The row whose submenu stands in the menu's place; `null` for the top. */
  private readonly page = signal<string | null>(null);
  protected readonly submenu = computed(() => {
    const id = this.page();
    if (id === null || !this.uiPresented()) return null;
    return this.uiOptions().find((option) => option.id === id) ?? null;
  });
  /** The submenu's runs: its «all» box alone first, then the list's boxes. */
  protected readonly submenuRuns = computed<readonly UiChoiceRun[]>(() => {
    const children = this.submenu()?.children ?? [];
    const all = children.filter((option) => option.all === true);
    const rest = children.filter((option) => option.all !== true);
    return [all, rest]
      .filter((run) => run.length > 0)
      .map((options) => ({
        options,
        railed: this.railed(options),
        glyphed: this.glyphed(options),
      }));
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** What the consumer's content stands in: the menu's surface. */
  readonly environment = uiEnvironment(() => ({
    context: 'menu',
    backdrop: 'material',
    backgroundProminence: 'standard',
  }));

  /** One injector per row for the consumer's leading template: the row's
   *  environment, not the picker's. */
  private readonly leadingInjectors = new WeakMap<UiListRow, Injector>();

  protected leadingInjector(row: UiListRow): Injector {
    let injector = this.leadingInjectors.get(row);
    if (injector === undefined) {
      injector = createUiEnvironmentInjector(row.environment, this.injector);
      this.leadingInjectors.set(row, injector);
    }
    return injector;
  }

  constructor() {
    // A menu always opens on its top level.
    effect(() => {
      if (!this.uiPresented()) untracked(() => this.page.set(null));
    });
    // A picker that turns disabled stands its menu down, and the
    // consumer's model reads closed: the menu does not spring open when
    // the picker is enabled again.
    effect(() => {
      if (this.uiDisabled() && this.uiPresented()) {
        untracked(() => this.uiPresented.set(false));
      }
    });
  }

  /** The drawn trigger's press: the menu opens, unless the picker is disabled. */
  protected present(): void {
    if (!this.uiDisabled()) this.uiPresented.set(true);
  }

  /**
   * A PICKER's leading column, held open by the RUN: only when portraits
   * are in it (an option that is a person, or the consumer's own leading
   * template, which draws one). A row WITHOUT a face in a run that has
   * them still owes the same rail, or every name below it steps sideways
   * (HIG — list rows keep one leading rail). A run of plain glyphs wants
   * no rail.
   */
  private railed(options: readonly UiChoiceOption[]): boolean {
    return (
      this.leading() !== undefined ||
      options.some((option) => option.avatarSrc !== undefined)
    );
  }

  /** A run of plain glyphs (no rail) that some row leads with. */
  private glyphed(options: readonly UiChoiceOption[]): boolean {
    return (
      !this.railed(options) &&
      options.some((option) => option.icon !== undefined)
    );
  }

  protected isSelected(option: UiChoiceOption): boolean {
    return option.selected ?? option.id === this.uiSelectedId();
  }

  protected pick(option: UiChoiceOption): void {
    this.uiPresented.set(false);
    this.uiPicked.emit(option.id);
  }

  protected openPage(option: UiChoiceOption): void {
    this.page.set(option.id);
    this.focusFirstItem();
  }

  protected closePage(): void {
    const from = this.page();
    this.page.set(null);
    this.focusFirstItem(from);
  }

  protected toggle(page: UiChoiceOption, option: UiChoiceOption): void {
    this.uiToggled.emit({ row: page.id, id: option.id });
  }

  /**
   * Focus follows the page: its first item — or, back on the top level,
   * the row the submenu was opened from — so the arrow keys and
   * Escape keep a home.
   */
  private focusFirstItem(fromId: string | null = null): void {
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        // Matched by dataset, not by a selector: an id is the consumer's
        // own string and `CSS.escape` is not everywhere a test runs.
        const back =
          fromId === null
            ? null
            : (Array.from(
                root.querySelectorAll<HTMLElement>('[data-choice-open]'),
              ).find((row) => row.dataset['choiceOpen'] === fromId) ?? null);
        const target =
          back ??
          root.querySelector<HTMLElement>('.ui-menu__item:not([disabled])');
        target?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
}
