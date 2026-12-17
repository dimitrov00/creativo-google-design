import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  afterEveryRender,
  booleanAttribute,
  computed,
  inject,
  input,
  isDevMode,
} from '@angular/core';
import {
  injectUiEnvironment,
  injectUiLooks,
  provideUiEnvironment,
  uiEnvironment,
  uiLookAt,
  type UiEnvironmentSource,
  type UiHeaderProminence,
} from '@creativo/ui/environment';
import { UiIcon, type UiIconName } from '@creativo/ui/icons';
import {
  SECTION_HEADER_LOOKS,
  resolveSectionHeaderLook,
} from './section-header.context';

export type UiSectionHeaderAlign = 'leading' | 'center';

/**
 * Eyebrow tone. `accent` (default) is the marketing brand-moment eyebrow
 * (category labels over landing sections): the words in primary ink, led
 * by a dot in the accent (the accent law, 2026-09-29: colour is a shape,
 * words are ink — an 11 px word is never tinted). `secondary` is for
 * STATUS qualifiers — e.g. onboarding's "Optional" — quiet secondary ink
 * and no dot, where a mark would hand the least important word on the
 * screen the loudest shape (HIG: color signals importance/interactivity;
 * status metadata reads in secondary label).
 */
export type UiSectionHeaderEyebrowTone = 'accent' | 'secondary';

/**
 * Section-opening header trio — the ONE sanctioned eyebrow/title/lede
 * recipe (UI/UX case study §2.4: six hand-rolled eyebrow copies and three
 * title scales collapsed into this pattern).
 *
 * Markup contract (attribute-marked slots, any heading level):
 * ```html
 * <ui-section-header>
 *   <p uiEyebrow>{{ eyebrow }}</p>
 *   <h2 uiTitle id="...">{{ title }}</h2>
 *   <p uiLede>{{ lede }}</p>
 * </ui-section-header>
 * ```
 * Every slot is optional. Over a photograph or a video (`uiBackdrop="media"`
 * on it or around it) the ink rides the media-overlay ramp.
 *
 * INSIDE A SHEET the trio is the wrong size — an 11 px uppercase eyebrow
 * and a display title are a landing's voice. `uiHeaderProminence`
 * (≙ `.headerProminence(_:)`, `UiHeaderProminence`) gives the sheet its own
 * two headings (the house's hand-rolled footnote labels and the client
 * card's module heads, said once), with their own slots:
 * - `increased` — a module heading, always the small rung (36) tall: an
 *   optional leading glyph, the title in the title3 role (20/600), an
 *   optional detail, and at most one hugged trailing action («24 ›»,
 *   «Всички ›») that names where it goes and stays inside the column.
 * - `standard` — a list-section label: a quiet footnote line, title and
 *   detail, flush with the group's outer edge; it may pin under the bar.
 *   A long title wraps onto more lines (≙ a Section header's Text, which
 *   has no line limit), never an ellipsis; the detail keeps its line.
 * ```html
 * <ui-section-header uiHeaderProminence="increased">
 *   <h3 uiTitle>Посещения</h3>
 *   <button uiSectionAction uiButton …>
 *     24 <ui-icon uiTrailing uiName="nav.disclosure" />
 *   </button>
 * </ui-section-header>
 *
 * <ui-section-header uiHeaderProminence="standard" [uiPinned]="true">
 *   <h3 uiTitle id="year-2026">2026</h3>
 *   <span uiSectionDetail>9 посещения</span>
 * </ui-section-header>
 * ```
 * Never uppercase, never tracked. The glyph is `increased`'s alone (a list
 * label carries none); the action is projected, so it names its own
 * destination; one action at most.
 *
 * WHERE IT STANDS (docs/designs/contextual-styling.md § 5.9). Unset, the
 * heading speaks as a container above it says: a sheet's body says
 * `standard` for every heading in it, so a sheet's list labels need nothing
 * written, and `[uiHeaderProminence]` says either on any container. With
 * nothing set around it, it keeps the trio wherever it stands
 * (`section-header.context.ts`). Its own input wins, then what a container
 * set, then the theme's looks, then the table. `data-ui-context` says
 * where it stands.
 *
 * THE ACTION'S CONTRACT (2026-09-29): a plain action is
 * `uiControlSize="small"`. Its 36 box is the row's height and the whole of
 * what hover, press and the focus ring paint, inside the column; the 44
 * target is a slop that paints nothing. The heading provides the
 * `sectionHeader` context, so a `uiButton` in the slot takes `plain` and
 * `small` with nothing written (`button.context.ts`); the target, the
 * column and the face are the button's own for that context. The mark
 * after its words (a disclosure ›) is marked `uiTrailing`, the button's
 * accessory slot: its own side bearing is then the action's trailing edge,
 * so the glyph's ink lines up with the column's. A `regular`
 * or `large` plain action, asked for by hand, still renders inside the
 * column, grows its row, and warns in development.
 *
 * @uiPurpose Opens a section: an eyebrow, title and lede on a landing, or
 *   inside a sheet a heading with one trailing action or detail.
 * @uiSwiftUI a `Section` header (`Section { … } header: { … }`)
 * @uiAliases section header, heading, eyebrow, subheader, list header,
 *   section title
 * @uiNotThis The large title that heads a whole sheet page is
 *   `ui-sheet-headline`.
 * @uiCssVar --ui-section-header-inset A `standard` label's inline inset, in place of none (flush with the group's outer edge): a heading over a group on another edge says so on its own element (≙ the `.listRowInsets` its Section header takes).
 */
@Component({
  selector: 'ui-section-header',
  imports: [UiIcon],
  template: `
    @if (glyph(); as glyph) {
      <ui-icon
        class="ui-section-header__glyph"
        [uiName]="glyph"
        uiImageScale="medium"
      />
    }
    <ng-content />
  `,
  styleUrl: './section-header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiSectionHeader)],
  host: {
    class: 'ui-section-header',
    '[attr.data-ui-context]': 'standsIn().context',
    '[attr.data-ui-provides]': 'environment().context',
    '[attr.data-alignment]': 'uiAlignment()',
    '[attr.data-on-media]': "look().onMedia ? '' : null",
    '[attr.data-eyebrow-tone]': 'uiEyebrowTone()',
    '[attr.data-header-prominence]': 'look().headerProminence',
    '[attr.data-pinned]': "pinned() ? '' : null",
  },
})
export class UiSectionHeader implements UiEnvironmentSource {
  readonly uiAlignment = input<UiSectionHeaderAlign>('leading');
  readonly uiEyebrowTone = input<UiSectionHeaderEyebrowTone>('accent');
  /** ≙ `.headerProminence(_:)`. Unset, what a container set above it (a
   *  sheet: `standard`), else what the place asks for: the landing trio on
   *  a page. */
  readonly uiHeaderProminence = input<UiHeaderProminence | undefined>(
    undefined,
  );
  /** Leading glyph, `increased` only (secondary ink, 20 px). */
  readonly uiIcon = input<UiIconName | null>(null);
  /**
   * `standard` only: sticks under the sheet's bar (≙ a plain `List`'s
   * pinned section header), on the sheet's surface.
   *
   * THE BOX IT STICKS IN CLIPS ITS OWN TOP EDGE. The heading lays a cover
   * of the sheet's surface under its band, so what scrolled up under it
   * does not show through; it is meant to hide only the heading's own
   * section. The heading's parent (the section, the box it sticks inside)
   * clips its top edge and lets the other three sides reach far out:
   * `clip-path: inset(0 -100vmax -100vmax)`, in the caller's own sheet, on
   * its own section. In flow, with the previous section's last row right
   * above the head, the cover then lies wholly outside the clip and hides
   * nothing; pinned, it shows exactly the section's part that scrolled
   * above the band, while the rows' bleed and focus rings keep painting.
   */
  readonly uiPinned = input(false, { transform: booleanAttribute });

  /** Where the heading itself stands: its parent's environment. */
  protected readonly standsIn = injectUiEnvironment();
  private readonly looks = injectUiLooks();

  /** How it speaks (docs/designs/contextual-styling.md § 3.4). */
  protected readonly look = computed(() => {
    const environment = this.standsIn();
    return resolveSectionHeaderLook(
      { headerProminence: this.uiHeaderProminence() },
      environment,
      uiLookAt(
        SECTION_HEADER_LOOKS,
        this.looks().sectionHeader,
        environment.context,
      ),
    );
  });

  protected readonly glyph = computed(() =>
    this.look().headerProminence === 'increased' ? this.uiIcon() : null,
  );
  protected readonly pinned = computed(
    () => this.look().headerProminence === 'standard' && this.uiPinned(),
  );

  /** What the heading gives its action and its detail (stamped as
   *  `data-ui-provides`); what is behind them is inherited. */
  readonly environment = uiEnvironment(() => ({ context: 'sectionHeader' }));

  constructor() {
    if (isDevMode()) {
      // The action is a projected attribute-marked element, not an imported
      // directive, so a content query cannot see it (and it may arrive
      // late, behind a placeholder): the heading reads its own content
      // after a render, until it has spoken once.
      const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
      let warned = false;
      afterEveryRender({
        read: () => {
          if (warned || this.look().headerProminence === null) return;
          const action = host.querySelector(OVERSIZED_PLAIN_ACTION);
          if (!action) return;
          warned = true;
          console.warn(
            '[ui-section-header] a plain [uiSectionAction] is ' +
              'uiControlSize="small": its 36 box is the heading\'s row, and ' +
              `a "${action.getAttribute('data-control-size')}" one grows ` +
              'the row past the rhythm of the headings beside it.',
          );
        },
      });
    }
  }
}

/** A plain button in the action slot on any rung but the small one. */
const OVERSIZED_PLAIN_ACTION =
  ":scope > [uisectionaction].ui-button[data-button-style='plain']:not([data-control-size='small'])";
