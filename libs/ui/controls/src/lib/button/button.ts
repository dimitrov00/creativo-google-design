import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  inject,
  input,
} from '@angular/core';
import { UiPaddingDirective } from '@creativo/ui/modifiers';
import { UiBadge } from '../badge/badge';
import { UiProgressView } from '../progress-view/progress-view';

/**
 * ≙ SwiftUI `.buttonStyle(_:)` — the exact SwiftUI vocabulary:
 * `borderedProminent` (filled primary), `bordered` (the soft tinted fill —
 * what iOS renders for `.bordered`), `plain` (quiet label), `glass`
 * (the translucent chrome for icon buttons on bars; its hover and press
 * tint mixes into the material. With `uiOnMedia` it is the white glass film
 * that a small icon button keeps over a photo or a video. That film is the
 * ruled exception to "solid over photos and maps", which governs surfaces
 * (owner, 2026-12-03)). `strokedBorder` is the one house extension (SwiftUI
 * has no outline style; named from `Shape.strokeBorder`). `strokedBorder`'s
 * outline is clearly visible: `currentColor` at 28%, never the separator
 * hairline.
 */
export type UiButtonStyle =
  'borderedProminent' | 'bordered' | 'strokedBorder' | 'plain' | 'glass';
/**
 * ≙ SwiftUI `ButtonRole` — recolors any style, exactly like `Button(role:)`.
 *
 * There is deliberately no `warning` tier. HIG does not tint primary buttons
 * by severity — a filled prominent button is the tint colour, and even a
 * genuinely destructive confirmation is red TEXT inside an alert, not an
 * amber CTA. An action that trades one thing for another says so in its
 * LABEL ("Replace"), which is the rule about never relying on colour alone.
 */
export type UiButtonRole = 'destructive';
/** ≙ SwiftUI `.tint(_:)` — `neutral` renders the gray `.bordered` chip
 *  (utility toggles, sheet chrome) instead of the accent-tinted fill. */
export type UiButtonTint = 'neutral';
/** ≙ SwiftUI `.controlSize(_:)` — small(36) · regular(44) · large(52); avatar adds extraLarge. */
export type UiControlSize = 'small' | 'regular' | 'large';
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

/** Native `<button>`/`<a>` element — free a11y semantics, zero ARIA
 * hand-rolling. The `span[uiButton]` form is the DECORATIVE affordance:
 * button chrome on a non-interactive element inside a larger tappable
 * surface (a card that IS the button), where nesting a real control would
 * be invalid HTML. It takes no role, so its word reads as part of the
 * surface's name: leave it readable when the surface is named by the words
 * it prints (WCAG 2.5.3), and hide it with `aria-hidden` only inside a
 * cluster a reader is told about in other words.
 *
 * @uiPurpose The button: a press that does something or goes somewhere, in the
 *   plain, bordered, prominent or glass style, with its own busy spinner.
 * @uiSwiftUI `Button` with `.buttonStyle(_:)`, `.controlSize(_:)` and
 *   `.buttonBorderShape(_:)`
 * @uiAliases button, cta, link button, icon button, submit, action
 * @uiNotThis A pill that stays on or off is `uiChip`; an on/off setting is
 *   `uiSwitch`.
 * @uiSlot default The label: a short verb phrase, with a `ui-icon` before or after it when a glyph helps.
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
  // A COUNT (`uiBadgeCount`, SwiftUI `.badge(_:)` with a number): the DS's
  // own solid badge, on the top-trailing corner — never a feature's
  // hand-placed copy. Hidden from assistive tech like the dot: the count
  // belongs in the button's accessible name.
  template: `<ng-content />
    @if (uiBadgeCount(); as count) {
      <span
        uiBadge
        uiTone="accent"
        uiProminence="increased"
        class="ui-button__badge"
        aria-hidden="true"
        >{{ count }}</span
      >
    }
    @if (uiLoading()) {
      <span class="ui-button__progress" aria-hidden="true">
        <ui-progress-view
          [uiControlSize]="uiControlSize() === 'large' ? 'regular' : 'small'"
        />
      </span>
    }`,
  imports: [UiBadge, UiProgressView],
  styleUrl: './button.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-button',
    '[attr.data-button-style]': 'uiButtonStyle()',
    '[attr.data-role]': 'uiRole() ?? null',
    '[attr.data-tint]': 'uiTint() ?? null',
    '[attr.data-control-size]': 'uiControlSize()',
    '[attr.data-border-shape]': 'uiButtonBorderShape()',
    '[attr.data-state]': 'uiLoading() ? "loading" : null',
    '[attr.data-spread]': "uiSpread() ? '' : null",
    '[attr.data-on-media]': "uiOnMedia() ? '' : null",
    '[attr.data-icon-only]': "uiIconOnly() ? '' : null",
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
   *  chrome over media. */
  readonly uiButtonStyle = input<UiButtonStyle>('borderedProminent');
  /** `Button(role: .destructive)` — composes with any uiButtonStyle. */
  readonly uiRole = input<UiButtonRole | undefined>(undefined);
  /** `.tint(_:)` — unset keeps the accent tint; `neutral` is the gray
   *  utility chip (sheet closes, layout toggles). */
  readonly uiTint = input<UiButtonTint | undefined>(undefined);
  /** `.controlSize(_:)` — the 36 / 44 / 52 height tier every control
   *  shares. */
  readonly uiControlSize = input<UiControlSize>('regular');
  /** `.buttonBorderShape(_:)` — a capsule unless `roundedRectangle` is
   *  asked for. */
  readonly uiButtonBorderShape = input<UiButtonBorderShape>('capsule');
  /** Busy: the button's own ring turns in the label's place, a press does
   *  nothing and `aria-busy` says so. */
  readonly uiLoading = input(false);
  /** Sheet-CTA ROW GRAMMAR: tall pill, leading content clustered, trailing
   *  glyph at the far edge. Width is NOT part of the grammar — like every
   *  button it hugs its content; compose with
   *  `uiFrame uiFrameMaxWidth="infinity"` (.frame(maxWidth: .infinity))
   *  when the row should fill. */
  readonly uiSpread = input(false);
  /** Over video/photography: prominent renders white-on-media in both
   *  themes (a theme-colored pill sinks into dark footage). */
  readonly uiOnMedia = input(false);
  /** SwiftUI `.labelStyle(.iconOnly)`: square glyph box at the exact
   *  size tier (36/44/52) — the circular icon button hand-rolled across
   *  the landing (header trigger, sheet closes, layout toggles…). */
  readonly uiIconOnly = input(false);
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
