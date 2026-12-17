import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  contentChild,
  inject,
  input,
  viewChild,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  injectUiWords,
  provideUiEnvironment,
  uiEnvironment,
  uiLookAt,
  type UiButtonStyle,
  type UiButtonTint,
  type UiControlSize,
} from '@creativo/ui/environment';
import {
  UI_LABEL_STANDARD_ICON,
  UiLabel,
  type UiIconName,
} from '@creativo/ui/icons';
import { UiPaddingDirective } from '@creativo/ui/modifiers';
import { UiBadge } from '../badge/badge';
import { UiProgressView } from '../progress-view/progress-view';
import { BUTTON_LOOKS, resolveButtonLook } from './button.context';

/**
 * ≙ SwiftUI `ButtonRole` (iOS 26's four) — what the button MEANS, said by its
 * caller; a context never gives one (docs/designs/contextual-styling.md § 4).
 *
 * - `destructive` recolors any style, exactly like `Button(role:)`.
 * - `confirm` is the action that completes what the place is for (a bar's
 *   Done): where it stands asks for it, it takes the place's primary look,
 *   as `uiPrimaryAction` does (a top bar draws it prominent).
 * - `cancel` and `close` back out and dismiss: they take the place's look
 *   and say what they are to assistive technology and to the platform's
 *   ordering (an alert leads with `cancel`).
 *
 * `close` and `confirm` also bring their STANDARD LABEL (≙ iOS 26's
 * `Button(role:action:)`, «a button that displays a default label»): the ✕
 * or the ✓, and the name the app's words give it (`provideUiWords`:
 * «Затвори», «Готово»). Written with no content at all, the button draws
 * that label, which shows its glyph alone in a bar, as any label does; a
 * `ui-label` the caller writes with words and no glyph takes the role's
 * glyph. Words written alone stay words.
 *
 * There is deliberately no `warning` tier. HIG does not tint primary buttons
 * by severity — a filled prominent button is the tint colour, and even a
 * genuinely destructive confirmation is red TEXT inside an alert, not an
 * amber CTA. An action that trades one thing for another says so in its
 * LABEL ("Replace"), which is the rule about never relying on colour alone.
 */
export type UiButtonRole = 'destructive' | 'confirm' | 'cancel' | 'close';

/** The standard glyph of each role: `close` and `confirm` have one. */
const ROLE_ICONS = {
  destructive: null,
  confirm: 'role.confirm',
  cancel: null,
  close: 'role.close',
} as const satisfies Record<UiButtonRole, UiIconName | null>;
/**
 * ≙ SwiftUI `.buttonBorderShape(_:)`.
 *
 * **`capsule` is the default (owner ruling, 2026-07-30): capsules and circles
 * everywhere.** It was `roundedRectangle`, and the audit that prompted this
 * found the split was never a decision — 57 call sites asked for `capsule`
 * explicitly and NOT ONE ever asked for `roundedRectangle`. Every rounded
 * rectangle in the app was somewhere a developer forgot the attribute, which
 * is why the booking flow had capsule CTAs on three steps and rectangles on
 * three others.
 *
 * `roundedRectangle` stays available for a button that genuinely wants to read
 * as a panel rather than a control; it now has to be asked for.
 */
export type UiButtonBorderShape = 'roundedRectangle' | 'capsule';

/**
 * ≙ SwiftUI `.sharedBackgroundVisibility(_:)` (`Visibility`, iOS 26): whether
 * a bar item draws the chrome it would share. `hidden` drops it.
 */
export type UiButtonSharedBackground = 'automatic' | 'hidden';

/** Native `<button>`/`<a>` element — free a11y semantics, zero ARIA
 * hand-rolling. The `span[uiButton]` form is the DECORATIVE affordance:
 * button chrome on a non-interactive element inside a larger tappable
 * surface (a card that IS the button), where nesting a real control would
 * be invalid HTML. It takes no role, so its word reads as part of the
 * surface's name: leave it readable when the surface is named by the words
 * it prints (WCAG 2.5.3), and hide it with `aria-hidden` only inside a
 * cluster a reader is told about in other words.
 *
 * THE FILE PICKER (≙ `PhotosPicker`, or a `Button` presenting
 * `.fileImporter`): inside a `<label>`, a `span[uiButton]` may hold the
 * `<input type="file">` it opens, as its first child. The label opens the
 * picker from a press on the pill or on anything else it wraps (a
 * portrait), with no script; the button hides the input, draws its own
 * focus ring while the input has keyboard focus and its disabled look
 * while the input is disabled (never while `uiLoading`), when it takes no
 * pointer and lights no hover. A busy pill refuses the label's click like
 * any busy button. Small, it answers 44 like any small button.
 *
 *   <label>
 *     <span uiButton uiButtonStyle="plain" uiControlSize="small">
 *       <input type="file" accept="image/*" (change)="picked($event)" />
 *       Добави снимка
 *     </span>
 *   </label>
 *
 * WHERE IT STANDS (≙ `PrimitiveButtonStyle.automatic`,
 * docs/designs/contextual-styling.md § 5.1). The style, tint and size
 * default to `automatic`: the button takes the look the container it stands
 * in asks for (`button.context.ts`), so a bar button, an action bar's
 * primary and a row's accessory need no input written (a notice writes its
 * action's style once inside itself, as a custom SwiftUI view would).
 * For each, the button's own input wins, then what a caller set on an
 * ancestor (`[uiButtonStyle]`, `[uiControlSize]`, `[uiTint]`), then the
 * theme's looks (`provideUiLooks`), then the table. Plain content keeps the
 * filled capsule. The resolved look lands on the `data-*` attributes the
 * stylesheet reads, and `data-ui-context` says where it stands.
 * `uiPrimaryAction` marks the action a place is for; what is behind the button
 * (`uiBackdrop="media"` on it or around it) gives it its on-media look.
 * In a bar that content scrolls under, the `bordered` style's translucent
 * fill frosts from the bar's `--ui-control-backdrop`
 * (control-backdrop.ts, `@creativo/ui/environment`); none elsewhere.
 * The page and sheet action bars (`floatingBar`) stand their buttons on
 * glass at the large rung (≙ iOS 26: the controls of a bar that floats over
 * content, `.safeAreaInset(edge: .bottom)`, drawn `.buttonStyle(.glass)`),
 * the primary filled and trailing (≙ a toolbar's `.confirmationAction`), so
 * a bar's secondary names no style. Only these bars: a top or bottom bar
 * (`topBar`, `bottomBar`) keeps its frosted gray chip.
 *
 * ITS TARGET (≙ HIG: a control answers at least 44 × 44 pt). A small button
 * shows 36 and answers 44: a transparent box past its edges, on the block
 * axis for a labelled pill, on both for an icon. In a section header the
 * box stays inside the column (owner, 2026-09-29): a labelled action grows
 * on the block axis only, and an icon-only one grows its width on the
 * LEADING side only, into the heading's row, so its trailing edge stays on
 * the column's edge.
 *
 * ITS LABEL (≙ a `Button` whose label is a `Label`): a `ui-label` inside
 * says what the button does in words and a glyph, and shows what its place
 * asks for. Where the label shows its glyph alone (a bar, or
 * `uiLabelStyle="iconOnly"`) the button is the square glyph box at its size
 * tier, a circle as a capsule, and the label's title is its name: no
 * `aria-label` is written. A button of words alone needs no label.
 *
 * NO SHARED CHROME (`uiSharedBackgroundVisibility="hidden"`, 2026-12-16;
 * ≙ `ToolbarItem.sharedBackgroundVisibility(.hidden)`): a bar item whose
 * content is its own surface — a signed-in face that IS the button — drops
 * the button's chrome in every state: no fill, no edge, no frost, hovered,
 * pressed or selected alike. What stays is the button's: its box and target,
 * its press scale and its focus ring. `automatic` (the default) draws the
 * chrome its look asks for.
 *
 * KNOBS (set by `libs/ui/tokens/theme-contexts.css` on the button by its
 * `data-ui-context`, or by a caller on the button itself; each falls back to
 * today's token): `--ui-button-radius` (the corner radius) and
 * `--ui-button-corner-shape` (its shape, where corners mix round and squircle),
 * `--ui-button-font` and `--ui-button-font-weight` (the label's type),
 * `--ui-button-ink` (the label's ink in the `plain` style),
 * `--ui-button-padding-block` and `--ui-button-padding-inline`,
 * `--ui-button-prominent-fill` and `--ui-button-prominent-ink` (the
 * `borderedProminent` fill and its ink).
 *
 * @uiPurpose The button: a press that does something or goes somewhere, in the
 *   plain, bordered, prominent or glass style, with its own busy spinner.
 * @uiSwiftUI `Button` with `.buttonStyle(_:)`, `.controlSize(_:)` and
 *   `.buttonBorderShape(_:)`
 * @uiAliases button, cta, link button, icon button, submit, action
 * @uiNotThis A pill that stays on or off is `uiChip`; an on/off setting is
 *   `uiSwitch`.
 * @uiSlot default The label: a short verb phrase, with a `ui-icon` before it when a glyph helps, or a `ui-label` whose glyph shows alone where the button stands in a bar. Left empty on a `close` or `confirm` button, the role's standard label: its glyph, and the app's word for it as the name. On a `span[uiButton]` in a `<label>`, the `<input type="file">` it opens comes first (the file picker).
 * @uiSlot [uiTrailing] An accessory glyph after the words (a disclosure ›, a pop-up ⌃⌄, an external link ↗); in a section header the button takes no trailing padding after it, so its ink ends on the column's edge (its bounds hug its ink, as an SF Symbol's do).
 * @uiState data-icon-only Its label shows the glyph alone: the square glyph box at the size tier.
 * @uiState data-label-title Its `ui-label` shows its title: one line unless `uiMultiline`, cut with «…» when squeezed, the glyph whole.
 * @uiState data-shared-background `hidden`: the button draws none of its chrome in any state (`uiSharedBackgroundVisibility`).
 * @uiCssVar --ui-button-radius The corner radius, in place of the shape's own (the capsule's, or the large rounded rectangle's). A context block sets it; an alert's answers are square cells.
 * @uiCssVar --ui-button-corner-shape The corner shape, in place of the shape's own (round for the capsule, the house squircle otherwise), set with `--ui-button-radius` where corners mix the two: a toolbar group's round ends and squircle seams. One to four values, as `corner-shape` takes them.
 * @uiCssVar --ui-button-font The label's type, in place of the size's own (callout; subheadline when small).
 * @uiCssVar --ui-button-font-weight The label's weight, in place of semibold.
 * @uiCssVar --ui-button-ink The label's ink in the `plain` style, in place of the secondary label: a section header's link, an alert's answer.
 * @uiCssVar --ui-button-padding-block The room above and below the label, in place of none: the height is the size's own.
 * @uiCssVar --ui-button-padding-inline The room beside the label, in place of the size's own (compact, regular or comfortable). The `padding-inline` shorthand: one value, or the start and the end (a capsule leading with a face).
 * @uiCssVar --ui-button-prominent-fill The `borderedProminent` fill, in place of the primary; its hover and press mix it too. A caller's one-off, set on the button (≙ `.tint(_:)` on one item).
 * @uiCssVar --ui-button-prominent-ink The ink on that fill, in place of the on-primary: set it with the fill, to the ink made for it.
 */
@Component({
  selector: 'button[uiButton], a[uiButton], span[uiButton]',
  // BUSY (owner, 2026-09-17: "when saving or performing an async operation
  // in any button add a spinner so you instantly know what is happening"):
  // the button draws its OWN ring while `uiLoading` — no consumer composes
  // a progress view into a label. The label keeps the box's width and goes
  // clear (button.css); the ring turns at the centre in the button's ink.
  // Hidden from assistive tech: `aria-busy` on the button already says it.
  // A busy button answers nothing: the stylesheet takes the pointer away and
  // the class refuses the click itself (the constructor says why).
  //
  // A TRAILING ACCESSORY (`[uiTrailing]`: the › of «Всички ›», a ⌃⌄, a ↗)
  // is projected after the words, whatever the order it was written in, so
  // the button's own structure can key on the slot instead of on a glyph.
  //
  // A COUNT (`uiBadgeCount`, SwiftUI `.badge(_:)` with a number): the DS's
  // corner count (`uiCorner`), the part `uiTab` draws too — never a
  // feature's hand-placed copy. Hidden from assistive tech like the dot: the count
  // belongs in the button's accessible name.
  template: `<ng-content>
      @if (standardName(); as name) {
        <ui-label>{{ name }}</ui-label>
      }
    </ng-content>
    <ng-content select="[uiTrailing]" />
    @if (uiBadgeCount(); as count) {
      <span uiBadge uiCorner aria-hidden="true">{{ count }}</span>
    }
    @if (uiLoading()) {
      <span class="ui-button__progress" aria-hidden="true">
        <ui-progress-view [uiControlSize]="ringSize()" />
      </span>
    }`,
  imports: [UiBadge, UiLabel, UiProgressView],
  // A label inside with no glyph of its own takes the role's (`close` ✕,
  // `confirm` ✓): the caller writes the words, the role brings the glyph.
  // And what it holds takes its size, as SwiftUI's `.controlSize` reaches
  // a button's label: a face in it is the button's size, unless it says
  // its own.
  providers: [
    {
      provide: UI_LABEL_STANDARD_ICON,
      useFactory: () => inject(UiButton).roleIcon,
    },
    provideUiEnvironment(UiButton),
  ],
  // Three sheets, in cascade order (Angular appends them as listed): the
  // button's look and states, then where it stands (a bar's frost, a
  // section header, an alert, a group's shared chrome), then the file
  // picker. Split because each component sheet meets the 10 kB
  // `anyComponentStyle` budget on its own (button.placement.css).
  styleUrls: [
    './button.css',
    './button.placement.css',
    './button.file-picker.css',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-button',
    '[attr.data-ui-context]': 'place().context',
    '[attr.data-button-style]': 'look().buttonStyle',
    '[attr.data-role]': 'uiRole() ?? null',
    '[attr.data-tint]': "look().tint === 'neutral' ? 'neutral' : null",
    '[attr.data-control-size]': 'look().controlSize',
    '[attr.data-primary-action]': "primaryAction() ? '' : null",
    '[attr.data-border-shape]': 'uiButtonBorderShape()',
    '[attr.data-shared-background]':
      "uiSharedBackgroundVisibility() === 'hidden' ? 'hidden' : null",
    '[attr.data-state]': 'uiLoading() ? "loading" : null',
    '[attr.data-on-media]': "look().onMedia ? '' : null",
    '[attr.data-icon-only]': "iconOnly() ? '' : null",
    '[attr.data-label-title]': "labelTitle() ? '' : null",
    '[attr.data-multiline]': "uiMultiline() ? '' : null",
    '[attr.data-selected]': "uiSelected() ? '' : null",
    '[attr.data-dot-badge]': "uiDotBadge() ? '' : null",
    '[attr.data-badge-count]': 'uiBadgeCount() || null',
    '[attr.aria-pressed]': 'uiSelected() ?? null',
    '[attr.aria-busy]': 'uiLoading() || null',
  },
  hostDirectives: [{ directive: UiPaddingDirective, inputs: ['uiPadding'] }],
})
export class UiButton {
  /** `.buttonStyle(_:)` — how loudly the button asks: `plain` words, a
   *  tinted or stroked box, the filled `borderedProminent`, or `glass`
   *  chrome over media. `automatic` (the default) takes the look where it
   *  stands asks for. */
  readonly uiButtonStyle = input<UiButtonStyle>('automatic');
  /** `Button(role:)` — `destructive` recolors any style; `confirm` takes
   *  the place's primary look; `cancel` and `close` say what they do. */
  readonly uiRole = input<UiButtonRole | undefined>(undefined);
  /** `.tint(_:)` — `accent` or `neutral` (the gray utility chip). Unset,
   *  the tint goes with the style: the one where it stands asks for, or the
   *  accent for a style written here. */
  readonly uiTint = input<UiButtonTint | undefined>(undefined);
  /** `.controlSize(_:)` — the 36 / 44 / 52 height tier every control
   *  shares. Unset, the size where it stands asks for (`regular` in plain
   *  content). */
  readonly uiControlSize = input<UiControlSize | undefined>(undefined);
  /** ≙ `.primaryAction` / `.confirmationAction`: the one action this place
   *  is for. Meaning, said by the caller: an action bar docks it trailing
   *  and draws it filled, a bar draws it prominent. */
  readonly uiPrimaryAction = input(false, { transform: booleanAttribute });
  /** `.buttonBorderShape(_:)` — a capsule unless `roundedRectangle` is
   *  asked for. */
  readonly uiButtonBorderShape = input<UiButtonBorderShape>('capsule');
  /** ≙ `.sharedBackgroundVisibility(_:)` on a bar item: `hidden` draws
   *  none of the button's chrome (fill, edge, frost) in any state, for an
   *  item whose content is its own surface (a face); `automatic` draws what
   *  its look asks for. Box, target, press scale and focus ring stay. */
  readonly uiSharedBackgroundVisibility =
    input<UiButtonSharedBackground>('automatic');
  /** Busy: the button's own ring turns in the label's place, a press does
   *  nothing and `aria-busy` says so. */
  readonly uiLoading = input(false);
  /** Toggle-style `isOn` state for triggers/toggles. Unset (undefined)
   *  omits BOTH attributes — a plain button must never announce as an
   *  unpressed toggle; bind it (even to `false`) only on real toggles,
   *  which then get `aria-pressed` for free (chip precedent). */
  readonly uiSelected = input<boolean | undefined>(undefined);
  /** Wrapping label (`.lineLimit(nil)`): height GROWS from the size
   *  tier's min-block-size — the one sanctioned block padding. */
  readonly uiMultiline = input(false);
  /** SwiftUI `.badge()` as a mark, not a number: an accent DOT on the
   *  glyph's top-trailing corner — "something here is on" (a filter that
   *  hides rows). The control keeps its own tint; colour is the shape
   *  (the accent law). Say the state in the accessible name too: the dot
   *  is decoration. */
  readonly uiDotBadge = input(false);
  /** SwiftUI `.badge(_:)` with a number: the solid count on the control's
   *  top-trailing corner — how many things wait behind it (the iOS app
   *  icon's badge, a toolbar item's count). Nothing at 0 or `null`: "0" is
   *  noise. Decoration, like the dot: say the count in the accessible name
   *  too. */
  readonly uiBadgeCount = input<number | null>(null);

  /** Where the button stands: the nearest container's environment. */
  protected readonly place = injectUiEnvironment();

  /** What it gives what it holds: its own size (≙ `.controlSize`, which
   *  reaches a SwiftUI button's label), so a face in it is the button's
   *  size unless the face says its own. */
  readonly environment = uiEnvironment(() => ({
    controlSize: this.look().controlSize,
  }));
  private readonly looks = injectUiLooks();

  private readonly words = injectUiWords();

  /** The button's label, when it says what it does with a `ui-label`. */
  private readonly label = contentChild(UiLabel);
  /** The role's standard label, drawn when the caller wrote nothing. */
  private readonly standardLabel = viewChild(UiLabel);

  /** Its label shows the glyph alone (≙ `.labelStyle(.iconOnly)`): the
   *  square glyph box at the size tier, the circle as a capsule. */
  protected readonly iconOnly = computed(
    () => (this.label() ?? this.standardLabel())?.labelStyle() === 'iconOnly',
  );

  /** Its `ui-label` shows its title: one line, which a squeeze cuts at its
   *  tail (unless `uiMultiline`), as a `Label` in a `Button` is. */
  protected readonly labelTitle = computed(() => {
    const label = this.label() ?? this.standardLabel();
    return label !== undefined && label.labelStyle() !== 'iconOnly';
  });

  /** The glyph its role gives a label that names none: the ✕ of `close`,
   *  the ✓ of `confirm`; null for the other roles. */
  readonly roleIcon = computed<UiIconName | null>(() => {
    const role = this.uiRole();
    return role === undefined ? null : ROLE_ICONS[role];
  });

  /** The name of the role's standard label, in the app's words; null for a
   *  role with none. */
  protected readonly standardName = computed<string | null>(() => {
    const role = this.uiRole();
    if (role === 'close') return this.words().close;
    if (role === 'confirm') return this.words().confirm;
    return null;
  });

  /** The action its place is for: marked `uiPrimaryAction`, or `confirm`. */
  protected readonly primaryAction = computed(
    () => this.uiPrimaryAction() || this.uiRole() === 'confirm',
  );

  /** The look the button draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.place();
    return resolveButtonLook(
      {
        buttonStyle: this.uiButtonStyle(),
        controlSize: this.uiControlSize(),
        tint: this.uiTint(),
        primaryAction: this.primaryAction(),
      },
      environment,
      uiLookAt(BUTTON_LOOKS, this.looks().button, environment.context),
    );
  });

  /** The busy ring: the button's resolved size, a step down for `large`. */
  protected readonly ringSize = computed<UiControlSize>(() =>
    this.look().controlSize === 'large' ? 'regular' : 'small',
  );

  constructor() {
    // BUSY REFUSES THE CLICK, NOT ONLY THE POINTER. `aria-busy` blocks
    // nothing by itself (WAI-ARIA APG) and `pointer-events: none` stops a
    // finger, never a key: Return or Space on a focused busy button, and a
    // form's implicit submit, each fire `click` again — a second save while
    // the first is still on its way. So the host swallows the click while
    // `uiLoading` is on. Capture phase, on the button itself: at the target
    // a capturing listener runs before every bubbling one, whenever each
    // was added, so the consumer's `(click)` never hears it; and the
    // default goes with it, so a busy submit sends no form and a busy
    // anchor follows no link.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const refuseWhileBusy = (event: Event): void => {
      if (!this.uiLoading()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    host.addEventListener('click', refuseWhileBusy, { capture: true });
    inject(DestroyRef).onDestroy(() =>
      host.removeEventListener('click', refuseWhileBusy, { capture: true }),
    );
  }
}
