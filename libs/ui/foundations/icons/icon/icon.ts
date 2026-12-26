import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  inject,
  input,
  isDevMode,
} from '@angular/core';
import {
  injectUiEnvironment,
  type UiImageScale,
  type UiSymbolVariant,
} from '../../environment/environment';
import { injectUiLooks, uiLookAt } from '../../environment/looks';
import { symbolVariantOf, type UiIconName } from '../manifest/icon-vocabulary';
import {
  UI_ICON_OVERRIDES,
  UiIconRegistry,
} from '../registry/icon-registry.service';
import { ICON_LOOKS, resolveIconLook } from './icon.context';

/**
 * The design system's one icon surface — SwiftUI `Image(systemName:)`.
 *
 * `uiName` takes a semantic key (`UiIconName`), never artwork: the registry
 * resolves it through DI overrides → the remote manifest → the bundled
 * vocabulary, and hands back inert path data that this component draws as
 * an inline `<svg>` sized to the em box. Rendering is synchronous — there
 * is no font to load, so nothing flashes and nothing shifts.
 *
 * Sizing (≙ `.imageScale(_:)`) — two regimes, chosen by whether a step
 * resolves:
 *
 * 1. UNSCALED (default, no `data-scale`): the glyph is `1em`, inheriting the
 *    current font like an SF Symbol inline in text — or `--ui-icon-size`,
 *    an INHERITED knob a control that holds glyphs sets on itself so every
 *    unscaled glyph inside takes its tier (a button sets the medium step,
 *    the large one at its large size).
 * 2. A STEP (`uiImageScale` on the glyph, else `[uiImageScale]` on an
 *    ancestor, else the theme, else the context table): the glyph SNAPS to
 *    the FIXED ladder — the owner's ruled break from SwiftUI's font-relative
 *    scale, because font-relative math produced odd in-between glyph sizes
 *    (17.5px beside 20px beside 24px) that read as badly designed. The three
 *    steps live as custom properties in icon.css so the controls' tiers
 *    (button.css, list rows) reference the same values:
 *
 *    | step       | glyph box                         |
 *    |------------|-----------------------------------|
 *    | `'small'`  | `--ui-icon-small`  1rem (16px)    |
 *    | `'medium'` | `--ui-icon-medium` 1.25rem (20px) |
 *    | `'large'`  | `--ui-icon-large`  1.5rem (24px)  |
 *
 * Variant (≙ `.symbolVariant(_:)`): `uiSymbolVariant` on the glyph, else
 * `[uiSymbolVariant]` on an ancestor, else the theme, else the table. `fill`
 * draws `<intent>.fill` where the vocabulary has one and the intent itself
 * otherwise (`symbolVariantOf`).
 *
 * Ink: `currentColor`, the words' ink, unless `--ui-icon-ink` says otherwise
 * — the knob for a glyph whose ink differs from its words, set on the
 * element that holds it. A disclosure chevron (`nav.disclosure`) reads
 * `--ui-disclosure-ink` before either (≙ a cell's disclosure indicator,
 * which the cell tints, `UICellAccessory.DisclosureIndicatorOptions
 * .tintColor`): a list row says the tertiary ink there (R2), so the row
 * names no glyph. A `uiForegroundStyle` on the glyph wins over both.
 *
 * Bounds: the glyph's box is the Material square, whose padding leaves a
 * trailing accessory's ink (`nav.disclosure`, `list.checkmark`,
 * `field.popUp`) short of the box's end. Those three give that bearing
 * back wherever they stand, the
 * glyph's own trait (≙ an SF Symbol, whose bounds hug its ink): in a row
 * they end on its margin with a switch, in a button the button's padding
 * is the only room after them.
 *
 * Accessibility — decorative by default (`aria-hidden`), which is right for
 * a glyph beside a label. A glyph that IS the information takes `uiLabel`
 * and becomes `role="img"` with that name. A glyph that names the action
 * leads its words (SwiftUI's `Label`) in buttons and rows; accessory glyphs
 * trail: `field.popUp`, `field.expand`, `nav.disclosure`, `list.checkmark`,
 * `link.external`, and a call to action's `appointment.launch`.
 *
 * Where it stands (contextual styling § 5.2, § 5.12, `icon.context.ts`): a
 * glyph in a tab bar draws its intent's FILLED variant (`<intent>.fill`,
 * when the vocabulary has one) on the large step, as SwiftUI's tab bar does;
 * everywhere else it takes nothing from its place. A value written on the
 * glyph or on an ancestor still wins.
 * `data-ui-context` says where it stands, `data-scale` the step it took and
 * `data-symbol-variant` the variant it was asked for; `data-name` stays the
 * intent the caller wrote.
 *
 * Failure — a key that cannot resolve renders an empty em box stamped
 * `data-missing` (dashed in development) and is reported once through
 * `UI_ICON_REPORTER`; it never throws.
 *
 *   <ui-icon uiName="link.external" />                         <!-- rides the text -->
 *   <ui-icon uiName="appointment.launch" uiImageScale="large" />    <!-- fixed 24px -->
 *   <ui-icon uiName="visit.noShow" uiLabel="Не дойде" />       <!-- announced -->
 *
 * @uiPurpose Draws one icon from the registry by its semantic name, as an
 *   inline SVG sized to the text.
 * @uiSwiftUI `Image(systemName:)`
 * @uiAliases icon, glyph, svg icon, symbol, material icon
 * @uiNotThis The brand mark is `ui-logo`.
 * @uiCssVar --ui-icon-size The glyph box of an icon with no step, in place of the surrounding font (`1em`). Inherited, so the nearest setting wins: a control or a row slot sets its glyph tier on itself (a button by its size, a list row's slots, a swipe action, a gauge's centre), and a chip, a badge, a count stepper and a choice menu set it to their own font (`1em`) on their host, so inside one of those the control's own size holds. A caller sets it on its own class for a one-off size of a glyph no such control holds.
 * @uiCssVar --ui-icon-ink The glyph's ink, in place of the words' (`currentColor`). Set on the element that holds the glyph, for a glyph whose ink differs from its words (a bordered button's glyph beside its label, an accent chip's leading glyph).
 * @uiCssVar --ui-disclosure-ink A disclosure chevron's ink (`nav.disclosure`), in place of the glyph's: a list row sets the tertiary ink on its trailing slot and on its own disclosure, so a › that is the slot or stands directly in it reads it (≙ a cell's disclosure indicator). Inherited; other glyphs never read it, and a `uiForegroundStyle` on the chevron wins.
 */
@Component({
  selector: 'ui-icon',
  template: `
    @if (asset(); as glyph) {
      <svg
        class="ui-icon__glyph"
        [attr.viewBox]="glyph.viewBox"
        fill="currentColor"
        focusable="false"
        aria-hidden="true"
      >
        @for (path of glyph.paths; track $index) {
          <svg:path
            [attr.d]="path.d"
            [attr.fill]="path.fill ?? null"
            [attr.stroke]="path.stroke ?? null"
            [attr.stroke-width]="path.strokeWidth ?? null"
            [attr.stroke-linecap]="path.strokeLinecap ?? null"
            [attr.stroke-linejoin]="path.strokeLinejoin ?? null"
          />
        }
      </svg>
    }
  `,
  styleUrl: './icon.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation — and global `.ui-*`
  // classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  host: {
    class: 'ui-icon',
    '[attr.aria-hidden]': 'uiLabel() ? null : "true"',
    '[attr.role]': 'uiLabel() ? "img" : null',
    '[attr.aria-label]': 'uiLabel() || null',
    '[attr.data-ui-context]': 'environment().context',
    '[attr.data-scale]': 'look().scale',
    '[attr.data-symbol-variant]':
      "look().symbolVariant === 'none' ? null : look().symbolVariant",
    /*
     * The INTENT, stamped so CSS can reach it. A rule written against the
     * intent (`[data-name='field.expand']` rotates when its trigger opens)
     * keeps meaning what it meant when the artwork changes underneath.
     */
    '[attr.data-name]': 'uiName()',
    '[attr.data-missing]': 'asset() ? null : missingMark',
  },
})
export class UiIcon {
  /** Semantic intent key — a raw glyph name is a type error. */
  readonly uiName = input.required<UiIconName>();
  /** ≙ `.imageScale(_:)` on this glyph: its step on the fixed ladder.
   *  Unset, it takes a step an ancestor set (`[uiImageScale]`) or where it
   *  stands gives it (the tab bar's large), or rides the glyph tier or the
   *  current font. Named as the modifier is, so a static attribute binds it
   *  where the modifier is not imported. */
  readonly uiImageScale = input<UiImageScale | undefined>(undefined);
  /** ≙ `.symbolVariant(_:)` on this glyph: `fill` draws `<intent>.fill`
   *  where the vocabulary has one. Unset, it takes the cut an ancestor set
   *  (`[uiSymbolVariant]`) or where it stands gives it (the tab bar's
   *  fill). */
  readonly uiSymbolVariant = input<UiSymbolVariant | undefined>(undefined);
  /** Accessible name. Set it only when the glyph carries the meaning alone. */
  readonly uiLabel = input<string | null>(null);

  private readonly registry = inject(UiIconRegistry);
  private readonly overrides = inject(UI_ICON_OVERRIDES, { optional: true });

  /** `'loud'` draws the dashed placeholder; production stamps a bare flag. */
  protected readonly missingMark = isDevMode() ? 'loud' : '';

  /** Where the glyph stands: the nearest container's environment. */
  protected readonly environment = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** The look it draws (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() =>
    resolveIconLook(
      { scale: this.uiImageScale(), symbolVariant: this.uiSymbolVariant() },
      this.environment(),
      uiLookAt(ICON_LOOKS, this.looks().icon, this.environment().context),
    ),
  );

  /** The intent, or its filled variant where that is asked for and exists. */
  protected readonly asset = computed(() =>
    this.registry.resolve(
      symbolVariantOf(this.uiName(), this.look().symbolVariant),
      this.overrides,
    ),
  );
}
