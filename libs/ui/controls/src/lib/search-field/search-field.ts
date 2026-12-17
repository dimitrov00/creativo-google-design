import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ElementRef,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  contentChildren,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import type { UiIconName } from '@creativo/ui/icons';
import { UiAvatar } from '../avatar/avatar';
import { UiAvatarGroup } from '../avatar-group/avatar-group';
import { UiButton, UiProgressView } from '@creativo/ui/button';
import {
  injectUiEnvironment,
  injectUiLooks,
  provideUiEnvironmentModifier,
  uiLookAt,
  type UiControlSize,
  type UiEnvironment,
  type UiEnvironmentModifier,
} from '@creativo/ui/environment';
import { UiListGroup } from '@creativo/ui/patterns';
import { UiTextField } from '../text-field/text-field';
import {
  SEARCH_FIELD_LOOKS,
  resolveSearchFieldLook,
} from './search-field.context';

/** A face a token leads its value with — a barber's portrait, or their monogram. */
export interface UiSearchFieldTokenFace {
  readonly src: string | null;
  readonly name: string;
}

/**
 * One token in the field — a filter the owner holds beside the text, drawn
 * as a key and its value («Бръснар │ Иван, Стефан»), ≙ GitLab's filtered
 * search token. An empty `value` is a token still being built: its key, and
 * a value segment holding the field's `uiTokenPlaceholder`.
 */
export interface UiSearchFieldToken {
  readonly id: string;
  /** What the token filters by: «Бръснар». */
  readonly key: string;
  /** What it holds: «Иван, Стефан»; '' while the token is still being built. */
  readonly value: string;
  /** Faces the value leads with (barbers); none for most kinds. */
  readonly faces: readonly UiSearchFieldTokenFace[];
  /** The token's accessible name: what it holds and what pressing it does. */
  readonly label: string;
  /** What Backspace says when it takes the token off («Махни филтъра Бръснар»). */
  readonly removeLabel: string;
}

let nextDropdownId = 0;

/** Where the dropdown opens: under the field, or over it (Photos' card, for a field on the floor). */
export type UiSearchFieldDropdownPlacement = 'below' | 'above';

/**
 * The search field's dropdown slot, `[uiSearchDropdown]`: what a consumer
 * projects there hangs in the field's card of suggestions, a floating
 * surface on the menu's material, so it stands where a menu's content
 * stands (`menu`), not where the field was written, which is where DI would
 * put it (it follows the declaration: docs/designs/contextual-styling.md
 * § 3.5). A `ui-list-group` projected as the dropdown then draws the glass
 * segments `ui-menu`'s runs draw. Import it beside `UiSearchField` wherever
 * a template fills the slot.
 *
 * @uiPartOf ui-search-field
 * @uiPurpose Stands what fills the field's dropdown in a menu's context, on
 *   its material, rather than the page's.
 */
@Directive({
  selector: '[uiSearchDropdown]',
  providers: [provideUiEnvironmentModifier(UiSearchDropdown)],
})
export class UiSearchDropdown implements UiEnvironmentModifier {
  readonly environmentValues = computed<Partial<UiEnvironment>>(() => ({
    context: 'menu',
    backdrop: 'material',
    backgroundProminence: 'standard',
  }));
}

/**
 * ≙ SwiftUI `.searchable` — the ONE search field (2026-09-24).
 *
 * Three were hand-assembled in features before this: the visit sheet's
 * client search and its service search, each a band of material around a
 * text field whose padding the feature overrode to make room for a glyph
 * (a feature styling an input — the DS ruling says never), and the day's
 * search sheet, a bare field with no glyph and nothing pinned. They had
 * already drifted: one carried `autocomplete`, `spellcheck` and a Return
 * key hint, the other none of them.
 *
 * The anatomy is the platform's: the glyph leads INSIDE the field, the
 * field's own circled clear trails while there is a query — drawn here in
 * secondary ink at a full control's reach, because the engine's own ✕ is
 * a small blue glyph in one browser and nothing in another — and a lookup
 * in flight turns a quiet ring just clear of it. `uiPinned` makes the host the band that sticks
 * under a sheet's chrome while the list scrolls — full-bleed across the
 * sheet's inset, on the regular material the shell's own accessory wears,
 * exactly under the chrome whatever it measures (`ui-modal-sheet`
 * publishes `--modal-sheet-chrome-height`).
 *
 * ```html
 * <ui-search-field
 *   uiPinned
 *   [uiValue]="query()"
 *   [uiPlaceholder]="t('search')"
 *   uiTestId="people-search"
 *   (uiInput)="query.set($event)"
 *   (uiFocusChange)="searching.set($event)"
 * />
 * ```
 *
 * TOKENS (2026-11-04, keyed the same day). `uiTokens` puts the owner's
 * filters in the field BEFORE the text (≙ `.searchable(tokens:)`, drawn as
 * GitLab's filtered-search token): each a key segment on the plain fill and
 * a value segment on the value pill's stronger fill, both translucent, so
 * they stack over the field's own fill. A token is ONE button with no ✕:
 * pressing it emits `uiTokenActivate` — the owner opens its values, where
 * removing lives. Backspace in an empty field emits `uiTokenRemove` with the
 * last token's id (and says what it took off in a live region).
 * `uiActiveToken` rings the token being edited. Tokens and text wrap
 * together and the field grows a line; the text keeps a readable width
 * rather than shrinking to a few letters. The default is none, and a field
 * without tokens is unchanged. The owner holds the tokens, as it holds the
 * value.
 *
 * THE DROPDOWN (2026-11-04). Content projected with `uiSearchDropdown` hangs
 * under the field while `uiDropdownOpen` — a `ui-list-group` projected as
 * the dropdown itself wears the popover list recipe `ui-menu` wears (the
 * marker stands it in a menu, on its material, and the card draws the
 * recipe on its own part, `data-holds-list`) — the
 * suggestions of a filtered search, ≙ GitLab's and Jira's. It covers what
 * is under the field and never moves it. A press inside it keeps the focus
 * where it was (Safari focuses no button on a press, so the field's focus
 * would otherwise be lost before the click lands). `uiFocusChange` reports
 * the focus of the WHOLE field — the text, its tokens and the dropdown — so
 * moving from the text into the list is no blur. Escape emits `uiEscape`.
 *
 * ON THE FLOOR (2026-11-05, ≙ iOS 26 Mail and Photos). The field does not
 * dock itself: a bottom search rides the page's own bar
 * (`ui-page-action-bar`, as its fill), which owns the fade, the floor, the
 * safe area and the keyboard. There the field takes the bar's large rung
 * for itself and its ✕, and fills the room between the bar's other
 * controls, from where it stands (below); content projected with
 * `uiSearchAccessory` rides ABOVE the field (Photos' chips);
 * `uiDismissLabel` puts the ✕ beside it that ends the search (`uiDismiss`),
 * Mail's; and `uiDropdownPlacement="above"` opens the dropdown OVER the
 * field, hugging its rows at the leading edge — Photos' floating card.
 * `uiEscapeClaimed` says the owner has something of its own open that
 * Escape closes first (a key's values listed beside the field): Escape then
 * emits `uiEscape` instead of reaching the sheet.
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.4). An unset
 * `uiControlSize` and `uiFill` take the look the container asks for
 * (`search-field.context.ts`): regular almost everywhere, and in a floating
 * bar `large`, filling the room between (stamped `data-fill`, which the
 * bars read as they read a child's `uiFill`). The field's own input wins,
 * then a size set on an ancestor, then the theme's looks, then the table.
 * The text inside is always the bordered field (`roundedBorder`): the
 * capsule is the search field's anatomy, whatever a form asks of a field.
 *
 * In a bar that content scrolls under, its capsule frosts from the bar's
 * `--ui-control-backdrop` (control-backdrop.ts, `@creativo/ui/environment`); none
 * elsewhere, and none in its dropdown, a surface of its own.
 *
 * ON GLASS (2026-12-17, ≙ iOS 26: a `.searchable` field in the bottom
 * toolbar, `DefaultToolbarItem(kind: .search, placement: .bottomBar)`, is a
 * Liquid Glass capsule beside the bar's glass buttons; SwiftUI has no
 * modifier for it, the place draws it). In a floating bar the table says
 * `glass` (stamped `data-glass`): the capsule wears the glass button's
 * material and film — the regular material's blur and saturation, the
 * foreground at the interactive alpha mixed into the material's fill — laid
 * once: the text inside lays neither its fill nor the bar's frost over it.
 * So the field and a glass disc beside it («Нов клиент») are one surface in
 * both themes, at the bar's large rung. Its prompt there is a quiet word on
 * a fill (the secondary ink for one), and its ✕ (`uiDismissLabel`) a glass
 * disc. Elsewhere it keeps the text field's own fill. No input asks for it;
 * a theme may (`provideUiLooks`).
 *
 * WHAT IT DOES NOT DO. It does not fold the page's large title — that is
 * the page's (`ui-sheet-headline`), told by the focus this reports — and it
 * holds no query of its own: the owner's value is the value.
 *
 * @uiPurpose The search field: leading glyph, clear button, busy ring,
 *   optional filter tokens and a suggestions dropdown.
 * @uiSwiftUI `.searchable(text:)`, with `.searchable(text:tokens:)` for the
 *   tokens
 * @uiAliases search, search box, search bar, filter, autocomplete, typeahead
 * @uiNotThis Free text that is not a search is `uiTextField`.
 */
@Component({
  selector: 'ui-search-field',
  imports: [
    UiAvatar,
    UiAvatarGroup,
    UiButton,
    UiIcon,
    UiLabel,
    UiProgressView,
    UiTextField,
  ],
  template: `
    <!-- Above the field (Photos' chips). A press keeps the field's focus. -->
    <div class="ui-search-field__accessory" (mousedown)="keepFocus($event)">
      <ng-content select="[uiSearchAccessory]" />
    </div>
    <span
      class="ui-search-field__frame"
      [style.view-transition-name]="uiTransitionName()"
    >
      <!-- The glyph may say what the typing was taken for (a handset for a
           number, an envelope for a mail) — detection the reader can see,
           never a mode to pick. -->
      <ui-icon
        class="ui-search-field__glyph"
        aria-hidden="true"
        [uiName]="uiIcon()"
        [attr.data-kind]="uiIconKind()"
        [attr.data-testid]="uiTestId() ? uiTestId() + '-glyph' : null"
      />
      @for (token of uiTokens(); track token.id) {
        <!-- One button, two segments: the key on the plain fill, the value
             on the value pill's. A press keeps the field's focus (mousedown)
             and asks the owner to open the token's values. -->
        <button
          type="button"
          class="ui-search-field__token"
          [attr.aria-label]="token.label"
          [attr.data-active]="uiActiveToken() === token.id ? '' : null"
          [attr.data-building]="token.value === '' ? '' : null"
          [attr.data-testid]="
            uiTestId() ? uiTestId() + '-token-' + token.id : null
          "
          (mousedown)="$event.preventDefault()"
          (click)="activateToken(token)"
        >
          <span class="ui-search-field__token-key">{{ token.key }}</span>
          @if (token.value === '') {
            <!-- Still being built: the value segment is there, holding the
                 placeholder, so the token is already the shape it will be. -->
            <span class="ui-search-field__token-value" aria-hidden="true">
              <span class="ui-search-field__token-text">{{
                uiTokenPlaceholder()
              }}</span>
            </span>
          } @else {
            <span class="ui-search-field__token-value">
              @if (token.faces.length > 0) {
                <!-- The faces are one mark, the DS's group, at the small
                     rung; the words beside them name everyone. -->
                <ui-avatar-group
                  class="ui-search-field__faces"
                  uiControlSize="small"
                  aria-hidden="true"
                >
                  @for (face of token.faces; track $index) {
                    <ui-avatar [uiSrc]="face.src" [uiName]="face.name" />
                  }
                </ui-avatar-group>
              }
              <span class="ui-search-field__token-text">{{ token.value }}</span>
            </span>
          }
        </button>
      }
      <!-- The value is read off the event: uiTextField is a COMPONENT,
           so a template reference here would name it, not the input. -->
      <input
        #field
        uiTextField
        uiTextFieldStyle="roundedBorder"
        [uiControlSize]="look().controlSize"
        type="search"
        class="ui-search-field__native"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="search"
        [attr.autocapitalize]="uiAutocapitalize()"
        [value]="uiValue()"
        [attr.placeholder]="uiPlaceholder() || null"
        [attr.aria-label]="uiLabel() || uiPlaceholder() || null"
        [attr.aria-controls]="uiDropdownOpen() ? dropdownId : null"
        [attr.data-testid]="uiTestId()"
        (input)="uiInput.emit($any($event.target).value)"
        (focus)="focusIn()"
        (blur)="focusOut($any($event))"
        (keydown.enter)="uiSubmit.emit($any($event))"
        (keydown.arrowdown)="uiNavigate.emit($any($event))"
        (keydown.backspace)="backspace($any($event))"
        (keydown.escape)="escape($any($event))"
      />
      @if (uiValue() && uiClearLabel()) {
        <button
          type="button"
          class="ui-search-field__clear"
          [attr.aria-label]="uiClearLabel()"
          [attr.data-testid]="uiTestId() ? uiTestId() + '-clear' : null"
          (mousedown)="$event.preventDefault()"
          (click)="clear()"
        >
          <ui-icon uiName="field.clear" aria-hidden="true" />
        </button>
      }
      <!-- What Backspace took off, said once for a reader who cannot see the chip go. -->
      <span
        data-visually-hidden
        role="status"
        aria-live="polite"
        [attr.data-testid]="uiTestId() ? uiTestId() + '-announce' : null"
        >{{ announcement() }}</span
      >
      @if (uiBusy()) {
        <ui-progress-view
          uiControlSize="small"
          class="ui-search-field__busy"
          [attr.data-testid]="uiBusyTestId()"
        />
      }
    </span>
    @if (uiDismissLabel()) {
      <!-- Ends the search, beside the field (Mail's ✕). -->
      <!-- On glass, the glass disc the bar's other controls are (≙ Mail's
           ✕ in the iOS 26 bottom toolbar); elsewhere the gray chip. -->
      <button
        type="button"
        uiButton
        [uiButtonStyle]="look().glass ? 'glass' : 'bordered'"
        uiTint="neutral"
        [uiControlSize]="look().controlSize"
        class="ui-search-field__dismiss"
        [attr.data-testid]="uiTestId() ? uiTestId() + '-dismiss' : null"
        (click)="uiDismiss.emit()"
      >
        <ui-label uiIcon="sheet.close" uiLabelStyle="iconOnly">{{
          uiDismissLabel()
        }}</ui-label>
      </button>
    }
    <!-- THE DROPDOWN: mounted while open, under the field (or over it), over
         the list. A press inside keeps the focus where it was; Escape inside
         closes it. -->
    @if (uiDropdownOpen()) {
      <div
        class="ui-search-field__dropdown"
        data-popover-surface
        [attr.data-holds-list]="holdsList() ? '' : null"
        role="region"
        [id]="dropdownId"
        [attr.aria-label]="uiDropdownLabel() || null"
        [attr.data-testid]="uiTestId() ? uiTestId() + '-dropdown' : null"
        (mousedown)="keepFocus($event)"
        (keydown.escape)="escape($any($event))"
      >
        <ng-content select="[uiSearchDropdown]" />
      </div>
    }
  `,
  styleUrl: './search-field.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped, as every DS component: bare `.ui-*` selectors never match a
  // component's own host under emulated encapsulation.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-search-field',
    '[attr.data-pinned]': 'uiPinned() ? "" : null',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-control-size]': 'look().controlSize',
    '[attr.data-fill]': 'look().fill ? "" : null',
    '[attr.data-glass]': 'look().glass ? "" : null',
    '[attr.data-dropdown-placement]': 'uiDropdownPlacement()',
    '[attr.data-has-dismiss]': 'uiDismissLabel() ? "" : null',
    '[attr.data-has-value]': 'uiValue() ? "" : null',
    '[attr.data-has-tokens]': 'uiTokens().length > 0 ? "" : null',
    '[attr.data-dropdown-open]': 'uiDropdownOpen() ? "" : null',
    // The material modifier's own contract (`uiMaterial` → `data-material`),
    // stamped only while the band is pinned: a field in a form wears none.
    '[attr.data-material]': 'uiPinned() ? "regular" : null',
    '(focusin)': 'focusIn()',
    '(focusout)': 'focusOut($event)',
  },
})
export class UiSearchField {
  readonly uiValue = input('');
  readonly uiPlaceholder = input('');
  /** The accessible name when it should differ from the placeholder. */
  readonly uiLabel = input('');
  /** The leading glyph — the magnifier unless the owner detects more. */
  readonly uiIcon = input<UiIconName>('action.search');
  /** What the glyph says the typing was taken for, as a data attribute. */
  readonly uiIconKind = input<string | null>(null);
  readonly uiAutocapitalize = input<'off' | 'words' | 'sentences'>('off');
  /** A lookup in flight: the quiet ring at the trailing edge. */
  readonly uiBusy = input(false);
  readonly uiBusyTestId = input<string | null>(null);
  readonly uiTestId = input<string | null>(null);
  /** The band that sticks under a sheet's chrome while the list scrolls. */
  readonly uiPinned = input(false, { transform: booleanAttribute });
  /** The field's rung and its ✕'s. Unset, the rung where it stands asks
   *  for: `large` beside a floating bar's other controls, else `regular`. */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  /** Takes the room between a bar's leading controls and its primary.
   *  Unset, where it stands decides: a floating bar's search fills. */
  readonly uiFill = input<boolean | undefined, unknown>(undefined, {
    transform: (value: unknown) =>
      value === undefined ? undefined : booleanAttribute(value),
  });
  /** The ✕ beside the field that ends the search; without a name there is none. */
  readonly uiDismissLabel = input('');
  /** The owner has something open that Escape closes before the sheet does. */
  readonly uiEscapeClaimed = input(false);
  /**
   * A `view-transition-name` for the field's capsule, so a view transition
   * can grow another element sharing the name — a bar's search button —
   * into it and back. None by default.
   */
  readonly uiTransitionName = input<string | null>(null);
  /** The clear control's name; without one there is no clear control. */
  readonly uiClearLabel = input('');
  /** The filters before the text — none by default. */
  readonly uiTokens = input<readonly UiSearchFieldToken[]>([]);
  /** What the value segment of a token still being built says: «избери…». */
  readonly uiTokenPlaceholder = input('');
  /** The token whose values the owner has open: it wears the focus ring. */
  readonly uiActiveToken = input<string | null>(null);
  /** The projected `uiSearchDropdown` content hangs under the field. */
  readonly uiDropdownOpen = input(false);
  /** The dropdown's accessible name («Филтри»). */
  readonly uiDropdownLabel = input('');
  /** Under the field (the default), or over it, hugging its rows — a field on the floor. */
  readonly uiDropdownPlacement = input<UiSearchFieldDropdownPlacement>('below');

  readonly uiInput = output<string>();
  /** Focus into and out of the whole field — the text, its tokens, its dropdown. */
  readonly uiFocusChange = output<boolean>();
  /** Return: the owner decides what a submitted search does. */
  readonly uiSubmit = output<KeyboardEvent>();
  /** ↓ from the field: the owner moves focus into its results. */
  readonly uiNavigate = output<KeyboardEvent>();
  /** Backspace on an empty field: the id of the last token, to take off. */
  readonly uiTokenRemove = output<string>();
  /** A token pressed: the owner opens its values. */
  readonly uiTokenActivate = output<string>();
  /** Escape while the dropdown is open, or the owner claims it: the owner closes its thing. */
  readonly uiEscape = output<void>();
  /** The ✕ beside the field: the owner ends the search. */
  readonly uiDismiss = output<void>();

  /** Where the field stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look the field draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.environment();
    return resolveSearchFieldLook(
      { controlSize: this.uiControlSize(), fill: this.uiFill() },
      environment,
      uiLookAt(
        SEARCH_FIELD_LOOKS,
        this.looks().searchField,
        environment.context,
      ),
    );
  });

  /**
   * The dropdown slots that ARE a run: a `uiSearchDropdown` that is also a
   * `ui-list-group` (read off the same element, so a run nested inside a
   * plain dropdown is not one). Direct children only, as the slot's
   * `ng-content` projects them: a run nested deeper is never shown, so it
   * never puts the recipe on the card. Read here, not injected by the slot:
   * the run takes its environment through the slot, which would make a
   * cycle.
   */
  private readonly dropdownRuns = contentChildren(UiSearchDropdown, {
    descendants: false,
    read: UiListGroup,
  });
  /**
   * The dropdown IS a run: the card wears the popover list recipe, the ＋
   * menu's, on its own part (`data-holds-list`).
   */
  protected readonly holdsList = computed(() => this.dropdownRuns().length > 0);

  /** The live region's text: the last token Backspace removed. */
  protected readonly announcement = signal('');
  protected readonly dropdownId = `ui-search-field-dropdown-${nextDropdownId++}`;

  // `read: ElementRef`: the field is a COMPONENT host, not a bare input.
  private readonly field = viewChild('field', { read: ElementRef });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private focused = false;

  /** Puts the caret in the text — the owner's way back into the field. */
  focus(): void {
    (this.field()?.nativeElement as HTMLInputElement | undefined)?.focus();
  }

  protected activateToken(token: UiSearchFieldToken): void {
    this.uiTokenActivate.emit(token.id);
    this.focus();
  }

  /** Backspace in an empty field takes the last token off (and says so). */
  protected backspace(event: KeyboardEvent): void {
    const tokens = this.uiTokens();
    const last = tokens[tokens.length - 1];
    if (last === undefined || (event.target as HTMLInputElement).value !== '') {
      return;
    }
    event.preventDefault();
    this.announcement.set(last.removeLabel);
    this.uiTokenRemove.emit(last.id);
  }

  /** Escape closes the dropdown, or what the owner claims, first; with neither it is the sheet's. */
  protected escape(event: KeyboardEvent): void {
    if (!this.uiDropdownOpen() && !this.uiEscapeClaimed()) return;
    event.preventDefault();
    event.stopPropagation();
    this.uiEscape.emit();
    this.focus();
  }

  /** A press in the dropdown or the accessory keeps the focus where it is, unless it lands on a text input. */
  protected keepFocus(event: MouseEvent): void {
    if (event.target instanceof HTMLInputElement) return;
    event.preventDefault();
  }

  /** The platform's clear: the query goes, the keyboard stays. */
  protected clear(): void {
    this.uiInput.emit('');
    this.focus();
  }

  /** Focus arrived — on the text, or anywhere in the field. Reported once. */
  protected focusIn(): void {
    if (this.focused) return;
    this.focused = true;
    this.uiFocusChange.emit(true);
  }

  /**
   * Focus left — the text's own blur and the whole field's focusout both
   * land here, and a move to another part of the field (a token, a row of
   * the dropdown) is no leaving. Each change is reported once.
   */
  protected focusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && this.host.nativeElement.contains(next)) return;
    if (!this.focused) return;
    this.focused = false;
    this.uiFocusChange.emit(false);
  }
}
