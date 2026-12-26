import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { Currency } from '@creativo/domains/foundation/primitives';
import { DEFAULT_LOCALE, intlLocaleOf } from '@creativo/infrastructure/i18n';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import {
  UiAmountField,
  UiUnitField,
  parseAmountFigure,
} from '@creativo/ui/selection-and-input';
import {
  UiStack,
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { UiForegroundStyleDirective } from '@creativo/ui/foundations';
import { formatCurrencyUnit } from '@creativo/ui/foundations/formatting';
import { chairTimeValue } from '../chair-time.presenter';

/** A time the terms hold, by its field. */
export type CatalogueMinutes = {
  readonly field: 'duration' | 'setup' | 'cleanup';
  readonly minutes: number;
};

/**
 * THE TERMS A BOOKING IS QUOTED — one piece for the service and for each of
 * its variants (owner, 2026-12-18: «why the variant looks different than
 * the service sheet … why is it handrolled and not reused?»). The price,
 * written large and stepped a euro at a time with − / + (the visit sheet's
 * amount field); then the time it takes and — folded, because few ever set
 * them — the chair held before and after (≙ a DisclosureGroup in a Form
 * section, its value what the fold comes to). Each time a typed figure in
 * its row (owner, 2026-09-04: a duration is a quantity one knows).
 *
 * The sheet holds the figures; this draws them and says what was typed.
 */
@Component({
  selector: 'lib-catalogue-terms',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiAmountField,
    UiDisclosureGroup,
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiSectionFooter,
    UiSectionHeader,
    UiStack,
    UiUnitField,
  ],
  templateUrl: './catalogue-terms.html',
  styleUrl: '../catalogue-sheet.css',
  host: { class: 'lib-catalogue-terms' },
})
export class CatalogueTerms {
  private readonly transloco = inject(TranslocoService);

  /** The ids' and test ids' stem: `services-service`. */
  readonly testIdPrefix = input.required<string>();
  readonly priceCents = input.required<number>();
  readonly currency = input.required<Currency>();
  readonly durationMinutes = input.required<number>();
  readonly setupMinutes = input.required<number>();
  readonly cleanupMinutes = input.required<number>();
  /** Who is quoted the price, worded by the sheet: it differs by place. */
  readonly priceFooter = input.required<string>();
  /** A save is on its way: the figures hold still. */
  readonly disabled = input(false);

  /** A typed or stepped price, in cents. */
  readonly priceChange = output<number>();
  /** A typed time, in whole minutes. */
  readonly minutesChange = output<CatalogueMinutes>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly figureLang = computed(() =>
    intlLocaleOf(this.lang() ?? DEFAULT_LOCALE),
  );
  protected readonly priceUnit = computed(() =>
    formatCurrencyUnit(this.currency(), this.figureLang()),
  );

  /** The preparation and clean-up fold: closed until the owner opens it. */
  protected readonly chairOpen = signal(false);
  /** What the closed fold says the chair is held for. */
  protected readonly chairValue = computed(() =>
    chairTimeValue(this.setupMinutes(), this.cleanupMinutes(), {
      none: this.word('admin.services.service.chairNone'),
      before: (minutes) =>
        this.word('admin.services.service.chairBefore', { minutes }),
      after: (minutes) =>
        this.word('admin.services.service.chairAfter', { minutes }),
      both: (before, after) =>
        this.word('admin.services.service.chairBoth', { before, after }),
    }),
  );

  /** A cleared price keeps the last one. */
  protected setPrice(cents: number | null): void {
    if (cents !== null) this.priceChange.emit(cents);
  }

  /** A time kept when it is whole minutes, else the field springs back. */
  protected setMinutes(field: CatalogueMinutes['field'], typed: string): void {
    const minutes = parseAmountFigure(typed, 0);
    if (minutes !== null) this.minutesChange.emit({ field, minutes });
  }

  /** A word in the page's language, read again when the language loads. */
  private word(key: string, params?: Record<string, unknown>): string {
    this.lang();
    return this.transloco.translate(key, params);
  }
}
