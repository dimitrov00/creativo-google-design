import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  provideUiEnvironment,
  provideUiEnvironmentModifier,
  uiEnvironment,
  type UiEnvironment,
  type UiEnvironmentModifier,
  type UiEnvironmentSource,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { UiSheetActionBar } from '../sheet-action-bar/sheet-action-bar';
import { UiStack } from '@creativo/ui/layout-and-organization';

import { UiModalSheet } from '../modal-sheet/modal-sheet';

/**
 * The ONE detail-sheet anatomy (extracted from the landing service-detail
 * sheet so every "tap a thing, read about it, act on it" moment across the
 * app shares a single recipe instead of parallel reimplementations):
 * `ui-modal-sheet` shell with the open-next-frame entrance and the
 * two-signal close dance, the condensed toolbar title, the
 * `uiSheetLargeTitle` large-title intro with its scroll-collapse, the
 * summary (description + projected facts), and the docked
 * `ui-sheet-action-bar` whose CONTENT the consumer projects — the
 * "override the toolbar actions" point.
 *
 * ### Slot contract (attribute-marked, all optional)
 * - `[sheet-badge]` — rides the intro under the large title (e.g. bundle).
 * - `[sheet-facts]` — the quick-facts row inside the summary (duration ·
 *   price…).
 * - `[sheet-media]` — gallery/cover between intro and details; full-bleed
 *   (pad it with `.ui-detail-sheet__story` if it should sit in the
 *   gutters).
 * - `[sheet-sections]` — everything after the media (variants, performers,
 *   …), on the sheet's gutters: the sheet pads each block it is given
 *   there itself (2026-12-16; ≙ a `ScrollView`'s content under the
 *   sheet's own `.padding(.horizontal)`), so a consumer stamps no class of
 *   the sheet's on it. Several blocks stand a spacious step apart.
 * - `[sheet-actions]` — the docked action bar's controls (a book CTA, a
 *   select toggle…). Always rendered; the sheet without an action is a
 *   different pattern.
 *
 * Mount it conditionally (`@if (thing)`) — it enters on mount and the
 * consumer removes it on `uiClosed`. Programmatic close via a template
 * ref: `<ui-detail-sheet #sheet …>` → `(click)="…; sheet.close()"`.
 *
 * ```html
 * @if (selected(); as service) {
 *   <ui-detail-sheet
 *     #sheet
 *     uiSheetId="service-detail-sheet"
 *     [uiTitle]="service.name"
 *     [uiDescription]="service.description"
 *     [uiCloseLabel]="t('close')"
 *     (uiClosed)="selected.set(null)"
 *   >
 *     <button sheet-actions uiButton uiPrimaryAction>…</button>
 *   </ui-detail-sheet>
 * }
 * ```
 *
 * WHERE ITS CONTENT STANDS (docs/designs/contextual-styling.md § 3.5, § 4):
 * what a consumer projects is declared under this element, so this element
 * gives it the sheet's body, `content` on the sheet's surface (stamped as
 * `data-ui-provides`). The actions are drawn in the docked bar, which DI
 * cannot see from the consumer's side; the slot marker
 * `UiDetailSheetActions` (import it beside the sheet) stands them in the
 * bar's `floatingBar` instead.
 *
 * @uiPurpose The ready-made sheet for reading about one thing and acting on
 *   it: large title, summary, media, sections and a docked action bar.
 * @uiSwiftUI `.sheet` holding a `ScrollView` with `.safeAreaInset(edge:
 *   .bottom)`
 * @uiAliases detail sheet, bottom sheet, product sheet, drawer, quick view
 * @uiNotThis A sheet with content of its own shape (a form, a picker) is
 *   `ui-modal-sheet`; a yes/no question is `ui-alert`.
 * @uiSlot [sheet-badge] Rides the intro under the large title: a bundle's badge.
 * @uiSlot [sheet-facts] The quick facts in the summary, under the description: a duration and a price.
 * @uiSlot [sheet-media] A gallery or a cover between the summary and the sections, from edge to edge.
 * @uiSlot [sheet-sections] Everything after the media: variants, the members of a bundle, who performs it. The sheet stands each block on its gutters itself.
 * @uiSlot [sheet-actions] The docked bar's controls: the primary action docks at the trailing edge.
 */
@Component({
  selector: 'ui-detail-sheet',
  imports: [UiModalSheet, UiSheetActionBar, UiStack, UiTextDirective],
  template: `
    <ui-modal-sheet
      #modalSheet
      uiPresentationSizing="page"
      [sheetId]="uiSheetId()"
      [labelledBy]="titleId()"
      [closeLabel]="uiCloseLabel()"
      [open]="sheetOpen()"
      [closing]="sheetClosing()"
      (dismissed)="close()"
      (closeFinished)="finishClose()"
    >
      <!-- Bare text — the bar owns the HIG nav-title typography; revealed
           by ui-sheet-header once the large title scrolls under it. -->
      <p sheet-title>{{ uiTitle() }}</p>

      <ui-stack uiSpacing="spacious" class="ui-detail-sheet__body">
        <ui-stack
          uiSpacing="loose"
          class="ui-detail-sheet__story ui-detail-sheet__intro"
        >
          <ui-stack uiSpacing="regular" uiAlignment="leading">
            <h2 [id]="titleId()" uiSheetLargeTitle uiText uiFont="largeTitle">
              {{ uiTitle() }}
            </h2>
            <ng-content select="[sheet-badge]" />
          </ui-stack>

          <ui-stack uiSpacing="comfortable" class="ui-detail-sheet__summary">
            @if (uiDescription(); as description) {
              <p uiText uiFont="body" uiForegroundStyle="secondary">
                {{ description }}
              </p>
            }
            <ng-content select="[sheet-facts]" />
          </ui-stack>
        </ui-stack>

        <ng-content select="[sheet-media]" />
        <ng-content select="[sheet-sections]" />
      </ui-stack>

      <!-- Docked for the sheet's whole life; the consumer's projected
           controls ARE the toolbar actions. -->
      <ui-sheet-action-bar
        sheet-overlay
        class="ui-detail-sheet__actions"
        [uiVisible]="true"
      >
        <ng-content select="[sheet-actions]" />
      </ui-sheet-action-bar>
    </ui-modal-sheet>
  `,
  styleUrl: './detail-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Unscoped: bare `.ui-*`/`[data-*]` selectors never match a component's
  // own HOST element under emulated encapsulation (see avatar.ts) — and
  // global `.ui-*` classes are this system's actual styling contract (§3.1).
  encapsulation: ViewEncapsulation.None,
  providers: [provideUiEnvironment(UiDetailSheet)],
  host: {
    class: 'ui-detail-sheet',
    '[attr.data-ui-provides]': 'environment().context',
  },
})
export class UiDetailSheet implements UiEnvironmentSource {
  /** What the sheet gives what a consumer projects into its body: plain
   *  content on the sheet's surface, its section headers at the `standard`
   *  prominence (as `ui-modal-sheet` gives its own). */
  readonly environment = uiEnvironment(() => ({
    context: 'content',
    backdrop: 'surface',
    backgroundProminence: 'standard',
    headerProminence: 'standard',
  }));

  private readonly actionBar = viewChild(UiSheetActionBar);

  /** What the docked bar gives its controls, for what a consumer projects
   *  as `[sheet-actions]` (`UiDetailSheetActions`). */
  readonly actionsEnvironment = computed<Partial<UiEnvironment>>(
    () => this.actionBar()?.environment() ?? { context: 'floatingBar' },
  );

  readonly uiSheetId = input.required<string>();
  readonly uiTitle = input.required<string>();
  readonly uiDescription = input<string | undefined>(undefined);
  readonly uiCloseLabel = input.required<string>();

  /** The exit transition finished — remove the sheet from the view now. */
  readonly uiClosed = output<void>();

  protected readonly titleId = computed(() => `${this.uiSheetId()}-title`);

  /** Mounts shut, opens next frame so the sheet animates in. */
  protected readonly sheetOpen = signal(false);
  protected readonly sheetClosing = signal(false);

  constructor() {
    afterNextRender(() => this.sheetOpen.set(true));
  }

  private readonly modalSheet = viewChild.required<UiModalSheet>('modalSheet');

  /**
   * Returns the sheet's scroller to the top. For owners that swap the
   * sheet's SUBJECT while it stays open (following a reference inside it)
   * — the new subject starts at its own top rather than inheriting the
   * previous one's scroll.
   */
  scrollToTop(): void {
    this.modalSheet().scrollToTop();
  }

  /** Begins the exit — `open` outranks `closing` in the shell's state expression, so BOTH flip. Public: projected actions close via a template ref. */
  close(): void {
    if (!this.sheetOpen() || this.sheetClosing()) return;
    this.sheetOpen.set(false);
    this.sheetClosing.set(true);
  }

  protected finishClose(): void {
    if (!this.sheetClosing()) return;
    this.sheetClosing.set(false);
    this.uiClosed.emit();
  }
}

/**
 * The detail sheet's actions slot, `[sheet-actions]`: what a consumer
 * projects there is drawn in the docked action bar, so it stands where the
 * bar's controls stand (`floatingBar`), not in the sheet's body, which is
 * where DI would put it (it follows the declaration:
 * docs/designs/contextual-styling.md § 3.5). Import it beside
 * `UiDetailSheet` wherever a template fills the slot — a composite that
 * passes the slot on (`ngProjectAs`) as well as its host, which cannot reach
 * the sheet through DI and stands in a floating bar all the same.
 *
 * @uiPartOf ui-detail-sheet
 * @uiPurpose Stands what fills the sheet's actions slot in the docked bar's
 *   context rather than the body's.
 */
@Directive({
  // eslint-disable-next-line @angular-eslint/directive-selector -- the slot's own attribute, `<ng-content select="[sheet-actions]">`: the marker matches what consumers already write.
  selector: '[sheet-actions]',
  providers: [provideUiEnvironmentModifier(UiDetailSheetActions)],
})
export class UiDetailSheetActions implements UiEnvironmentModifier {
  private readonly sheet = inject(UiDetailSheet, { optional: true });
  readonly environmentValues = computed<Partial<UiEnvironment>>(
    () => this.sheet?.actionsEnvironment() ?? { context: 'floatingBar' },
  );
}
