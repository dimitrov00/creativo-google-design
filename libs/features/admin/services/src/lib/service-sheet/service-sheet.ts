import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CatalogEdit,
  type CatalogCall,
  LocalizedText,
  ServiceStatus,
} from '@core/components';
import type { Service, ServiceCategory } from '@core/entities';
import { CatalogErrorCode } from '@core/errors';
import {
  Currency,
  Locale,
  PriceCents,
  type ServiceCategoryId,
  Tag,
} from '@core/primitives';
import {
  DEFAULT_LOCALE,
  intlLocaleOf,
  loadedLanguage,
  localeFor,
  translateCodedError,
  wordServerRefusal,
} from '@creativo/infrastructure/i18n';
import { UiButton } from '@creativo/ui/button';
import {
  UiChoiceMenu,
  UiModalSheet,
  UiSegmentedControl,
  UiSwitch,
  UiTextField,
  UiUnitField,
  parseAmountFigure,
  type UiSegment,
} from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import {
  UiListGroup,
  UiListRow,
  UiNotice,
  UiSectionFooter,
  UiSectionHeader,
  UiSheetActionBar,
} from '@creativo/ui/patterns';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiHeaderProminenceDirective } from '@creativo/ui/environment';
import { formatCentsFigure, formatCurrencyUnit } from '@creativo/ui/wall-clock';
import { AdminServicesStore } from '../admin-services.store';
import { ENDONYM, inputValue } from '../catalogue-form';
import { ServiceVariants } from '../service-variants/service-variants';

/** A new service starts at these terms; the owner types the real ones. */
const NEW_TERMS = {
  priceCents: 0,
  durationMinutes: 30,
  setupMinutes: 0,
  cleanupMinutes: 0,
} as const;

/**
 * THE SERVICE SHEET — a service added or changed in the house form sheet
 * (`ui-modal-sheet`, as the programs and team sheets): a large title, the
 * words one language at a time, the terms as a settings list (category,
 * price, the three times, «Популярна»), and ONE answer, «Запази», in the
 * dock. ✕ leaves without saving.
 *
 * A stored service also offers «Архивирай» — off the booking page, kept
 * for its history and its place — or, archived, «Върни в каталога». Each
 * is saved at once and closes the sheet. Nothing is judged here: the
 * callable's `CatalogEditSystem` refuses what it refuses, and the sheet
 * words the refusal (`errors.<errorCode>`).
 */
@Component({
  selector: 'lib-service-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiButton,
    UiChoiceMenu,
    UiForegroundStyleDirective,
    UiHeaderProminenceDirective,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiNotice,
    UiSectionFooter,
    UiSectionHeader,
    UiSegmentedControl,
    UiSheetActionBar,
    UiStack,
    UiSwitch,
    UiTextDirective,
    UiTextField,
    UiUnitField,
    ServiceVariants,
  ],
  templateUrl: './service-sheet.html',
  styleUrl: '../catalogue-sheet.css',
})
export class ServiceSheet {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  /** The service changed, or `null` for a new one. */
  readonly service = input.required<Service | null>();
  /** Every category, by `sortOrder` — what the category menu offers. */
  readonly categories = input.required<readonly ServiceCategory[]>();
  /** The category a NEW service starts in (the section it was added from). */
  readonly categoryId = input<ServiceCategoryId | null>(null);
  /** The sheet finished closing: the page lets it go. */
  readonly closed = output<void>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  /** The `Intl` locale figures are written in. */
  protected readonly figureLang = computed(() =>
    intlLocaleOf(this.lang() ?? DEFAULT_LOCALE),
  );
  /** The language of the page, which names the title and the menu. */
  private readonly pageLocale = computed(() => localeFor(this.lang()));

  protected readonly closing = signal(false);
  protected readonly saving = signal(false);
  /** Why the last save was refused, worded; `null` while none was. */
  protected readonly refusal = signal<string | null>(null);
  protected readonly categoryMenu = signal(false);

  // ── The form, seeded from the service (or a new one's defaults) ──
  protected readonly language = signal<Locale>(DEFAULT_LOCALE);
  protected readonly name = linkedSignal(
    () => this.service()?.name ?? LocalizedText.blank(),
  );
  protected readonly description = linkedSignal(
    () => this.service()?.description ?? LocalizedText.blank(),
  );
  protected readonly category = linkedSignal(
    (): string | null =>
      this.service()?.categoryId ??
      this.categoryId() ??
      this.categories()[0]?.id ??
      null,
  );
  protected readonly priceCents = linkedSignal(
    (): number => this.service()?.priceCents ?? NEW_TERMS.priceCents,
  );
  protected readonly durationMinutes = linkedSignal(
    (): number => this.service()?.durationMinutes ?? NEW_TERMS.durationMinutes,
  );
  protected readonly setupMinutes = linkedSignal(
    (): number => this.service()?.setupMinutes ?? NEW_TERMS.setupMinutes,
  );
  protected readonly cleanupMinutes = linkedSignal(
    (): number => this.service()?.cleanupMinutes ?? NEW_TERMS.cleanupMinutes,
  );
  protected readonly popular = linkedSignal(
    () => this.service()?.popular ?? false,
  );
  private readonly currency = computed(
    (): Currency => this.service()?.currency ?? Currency.EUR,
  );

  protected readonly languageSegments = computed((): readonly UiSegment[] =>
    Tag.values(Locale).map((entry) => ({
      id: entry,
      label: ENDONYM[entry],
      testId: `services-language-${entry}`,
    })),
  );
  protected readonly manyLanguages = Tag.values(Locale).length > 1;

  protected readonly title = computed(() => {
    const service = this.service();
    return service === null ? null : service.name[this.pageLocale()];
  });
  /**
   * The stored service as it stands NOW — the live list's copy — so its
   * variants, saved one at a time from their own sheet, show at once.
   */
  protected readonly stored = computed((): Service | null => {
    const service = this.service();
    if (service === null) return null;
    return (
      this.store.services().find((entry) => entry.id === service.id) ?? service
    );
  });
  protected readonly archived = computed(
    () => this.service()?.serviceStatus === ServiceStatus.Archived,
  );

  protected readonly categoryOptions = computed(() =>
    this.categories().map((category) => ({
      id: category.id,
      label: category.name[this.pageLocale()],
    })),
  );

  /** The figures as the fields show them: «30,00», «40». */
  protected readonly priceText = computed(() => {
    const cents = PriceCents.of(this.priceCents());
    return cents.ok
      ? formatCentsFigure(cents.value, this.currency(), this.figureLang())
      : '';
  });
  protected readonly priceUnit = computed(() =>
    formatCurrencyUnit(this.currency(), this.figureLang()),
  );

  protected pickLanguage(id: string): void {
    const next = Tag.values(Locale).find((entry) => entry === id);
    if (next !== undefined) this.language.set(next);
  }

  protected typeName(event: Event): void {
    const language = this.language();
    const text = inputValue(event);
    this.name.update((name) => ({ ...name, [language]: text }));
  }

  protected typeDescription(event: Event): void {
    const language = this.language();
    const text = inputValue(event);
    this.description.update((description) => ({
      ...description,
      [language]: text,
    }));
  }

  /** A typed price: kept when it reads as money, else the field springs back. */
  protected setPrice(typed: string): void {
    const cents = parseAmountFigure(typed, 2);
    if (cents !== null) this.priceCents.set(cents);
  }

  /** A typed time: kept when it is whole minutes, else the field springs back. */
  protected setMinutes(
    field: 'duration' | 'setup' | 'cleanup',
    typed: string,
  ): void {
    const minutes = parseAmountFigure(typed, 0);
    if (minutes === null) return;
    if (field === 'duration') this.durationMinutes.set(minutes);
    else if (field === 'setup') this.setupMinutes.set(minutes);
    else this.cleanupMinutes.set(minutes);
  }

  protected pickCategory(id: string): void {
    this.category.set(id);
  }

  protected async save(): Promise<void> {
    const categoryId = this.categories().find(
      (category) => category.id === this.category(),
    )?.id;
    if (categoryId === undefined) {
      this.refusal.set(this.words(CatalogErrorCode.CategoryNotFound));
      return;
    }
    const draft = {
      name: this.name(),
      description: this.description(),
      categoryId,
      popular: this.popular(),
      priceCents: this.priceCents(),
      currency: this.currency(),
      durationMinutes: this.durationMinutes(),
      setupMinutes: this.setupMinutes(),
      cleanupMinutes: this.cleanupMinutes(),
    };
    const service = this.service();
    await this.send(
      service === null
        ? { catalogEdit: CatalogEdit.AddService, ...draft }
        : {
            catalogEdit: CatalogEdit.ChangeService,
            serviceId: service.id,
            ...draft,
          },
    );
  }

  /** «Архивирай» / «Върни в каталога» — saved at once. */
  protected async turnStatus(): Promise<void> {
    const service = this.service();
    if (service === null) return;
    await this.send({
      catalogEdit: CatalogEdit.SetServiceStatus,
      serviceId: service.id,
      serviceStatus: this.archived()
        ? ServiceStatus.Active
        : ServiceStatus.Archived,
    });
  }

  private async send(request: CatalogCall.Request): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.refusal.set(null);
    const answer = await this.store.edit(request);
    this.saving.set(false);
    if (answer.ok) {
      this.closing.set(true);
      return;
    }
    this.refusal.set(
      wordServerRefusal(answer.error, (code, params) =>
        translateCodedError(this.transloco, { ...params, errorCode: code }),
      ) ?? this.transloco.translate('admin.services.saveFailed'),
    );
  }

  private words(code: string): string {
    return translateCodedError(this.transloco, { errorCode: code });
  }

  protected dismiss(): void {
    if (this.saving()) return;
    this.closing.set(true);
  }

  protected finished(): void {
    this.closed.emit();
  }
}
