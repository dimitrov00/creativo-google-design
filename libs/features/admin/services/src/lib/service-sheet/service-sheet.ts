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
  type ServiceDraft,
  ServiceLifecycle,
  ServiceStatus,
  ServiceTerms,
} from '@core/components';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@core/entities';
import { CatalogErrorCode, type PipelineError } from '@core/errors';
import {
  Currency,
  Locale,
  type Result,
  type ServiceCategoryId,
  Tag,
} from '@core/primitives';
import { CatalogPricingSystem, type CatalogPriced } from '@core/systems';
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
  UiAmountField,
  UiChoiceMenu,
  UiMediaCard,
  UiModalSheet,
  UiSegmentedControl,
  UiTextField,
  UiUnitField,
  parseAmountFigure,
  type UiSegment,
} from '@creativo/ui/controls';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiAlert,
  type UiAlertAction,
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
  UiNotice,
  UiSectionFooter,
  UiSectionHeader,
  UiSheetActionBar,
} from '@creativo/ui/patterns';
import {
  UiForegroundStyleDirective,
  UiRadiusDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import {
  UiControlSizeDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/environment';
import { formatCurrencyUnit } from '@creativo/ui/wall-clock';
import { AdminServicesStore } from '../admin-services.store';
import { ENDONYM, inputValue } from '../catalogue-form';
import { ServiceGallery } from '../service-gallery/service-gallery';
import { ScheduleSheet } from '../schedule-sheet/schedule-sheet';
import { ServiceVariants } from '../service-variants/service-variants';
import { chairTimeValue, servicePreviewVm } from '../service-preview.presenter';
import {
  launchLine,
  scheduleWordsOf,
  scheduledChangeVm,
} from '../service-schedule.presenter';

/** The answers of the «Изтрий» question. */
const DiscardAnswer = {
  Discard: 'DISCARD',
  Keep: 'KEEP',
} as const;

/** A new service starts at these terms; the owner types the real ones. */
const NEW_TERMS = {
  priceCents: 0,
  durationMinutes: 30,
  setupMinutes: 0,
  cleanupMinutes: 0,
} as const;

/**
 * THE SERVICE SHEET — a service added or changed in the house form sheet
 * (`ui-modal-sheet`, as the programs and team sheets). Under a title that
 * names the task («Нова услуга», «Промяна на услугата»), the service AS
 * CLIENTS SEE IT — the booking card, redrawn as the fields change — then
 * one group per kind of fact: the words, one language at a time; the
 * category; the price, written large; the time, with the chair held before
 * and after folded away. ONE answer, «Запази», in the dock — beside it,
 * for a stored service, a menu of the two ways to save for later
 * («Drafts and scheduled changes»): «Запази като чернова», private to the
 * catalogue staff, and «Насрочи…», a short sheet stacked on this one that
 * asks from which day. A service with a draft opens on the draft, under a
 * notice that offers «Откажи черновата»; one with a change scheduled says
 * from when and what («От 1 март: 32,00 €»), with «Откажи промяната».
 * «Запази» publishes a draft. ✕ leaves without saving. Whether a service reads as popular is counted from
 * bookings, never set here (owner, 2026-12-17).
 *
 * A NEW service can wait too
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`):
 * the same menu keeps it as a draft (`DRAFT`), or «Насрочи…» asks the day
 * it launches (`UPCOMING`). A draft opens under a notice that only the team
 * sees it; its answer is «Публикувай», and the menu saves it again as a
 * draft or schedules it. An upcoming one says from when («Нова от 1
 * март»), with «Откажи пускането» (back to a draft); «Запази» keeps the
 * day, and the menu publishes it now or moves the day. Neither has a
 * gallery yet — a gallery photo is public — and neither is archived: it is
 * deleted («Изтрий черновата», «Изтрий услугата»), after a question.
 *
 * A stored service also offers «Архивирай» — off the booking page, kept
 * for its history and its place — or, archived, «Върни в каталога». Each
 * is saved at once and closes the sheet. So is its cover («Снимка»),
 * which keeps the sheet open: with none, the one action IS the picker;
 * with one, a menu offers another or none (the profile photo's grammar).
 * Under the card, a stored service's gallery («Галерия»,
 * `ServiceGallery`): the photos clients see under it, each act saved at
 * once. Nothing is judged here: the
 * callable's `CatalogEditSystem` refuses what it refuses, and the sheet
 * words the refusal (`errors.<errorCode>`).
 */
@Component({
  selector: 'lib-service-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiAlert,
    UiAmountField,
    UiButton,
    UiChoiceMenu,
    UiControlSizeDirective,
    UiDisclosureGroup,
    UiForegroundStyleDirective,
    UiHeaderProminenceDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMediaCard,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiModalSheet,
    UiNotice,
    UiSectionFooter,
    UiSectionHeader,
    UiSegmentedControl,
    UiSheetActionBar,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
    UiTextField,
    UiUnitField,
    ServiceGallery,
    ScheduleSheet,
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
  /** The service's private draft as the sheet opened — the form starts from it. */
  readonly draft = input<ServiceDraftRecord | null>(null);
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
  protected readonly coverMenu = signal(false);
  /** The dock's menu of ways to save for later. */
  protected readonly laterMenu = signal(false);
  /** The «Изтрий» question is asked. */
  protected readonly discarding = signal(false);
  /** The fields the stacked «Насрочи» sheet schedules; `null` while it is shut. */
  protected readonly scheduling = signal<ServiceDraft | null>(null);
  /** A cover act on its way: the picker shows it, and the sheet waits. */
  protected readonly coverPending = signal(false);
  /** Anything on its way — a save or a cover — holds every other act. */
  protected readonly busy = computed(
    () => this.saving() || this.coverPending(),
  );

  /**
   * The service as the live list holds it now — the form is seeded from
   * the snapshot it opened with, but the cover is shown as it lands, and
   * its variants, saved one at a time from their own sheet, at once.
   */
  protected readonly live = computed((): Service | null => {
    const opened = this.service();
    if (opened === null) return null;
    return (
      this.store.services().find((service) => service.id === opened.id) ??
      opened
    );
  });
  protected readonly hasCover = computed(
    () => (this.live()?.coverMediaPath ?? null) !== null,
  );
  protected readonly coverUrl = computed((): string | null => {
    const service = this.live();
    return service === null ? null : this.store.coverUrlOf(service);
  });

  // ── The form, seeded from the draft, else the service (or a new one's defaults) ──
  private readonly seed = computed(() => this.draft() ?? this.service());
  protected readonly language = signal<Locale>(DEFAULT_LOCALE);
  protected readonly name = linkedSignal(
    () => this.seed()?.name ?? LocalizedText.blank(),
  );
  protected readonly description = linkedSignal(
    () => this.seed()?.description ?? LocalizedText.blank(),
  );
  protected readonly category = linkedSignal(
    (): string | null =>
      this.seed()?.categoryId ??
      this.categoryId() ??
      this.categories()[0]?.id ??
      null,
  );
  protected readonly priceCents = linkedSignal(
    (): number => this.seed()?.priceCents ?? NEW_TERMS.priceCents,
  );
  protected readonly durationMinutes = linkedSignal(
    (): number => this.seed()?.durationMinutes ?? NEW_TERMS.durationMinutes,
  );
  protected readonly setupMinutes = linkedSignal(
    (): number => this.seed()?.setupMinutes ?? NEW_TERMS.setupMinutes,
  );
  protected readonly cleanupMinutes = linkedSignal(
    (): number => this.seed()?.cleanupMinutes ?? NEW_TERMS.cleanupMinutes,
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

  /** The preparation and clean-up fold: closed until the owner opens it. */
  protected readonly chairOpen = signal(false);

  /**
   * The terms as typed, over the stored variants and barbers' offerings —
   * what the booking card would quote now; `null` while a figure does not
   * parse (the card then keeps no price line).
   */
  private readonly priced = computed((): CatalogPriced | null => {
    const terms = ServiceTerms.parse({
      priceCents: this.priceCents(),
      currency: this.currency(),
      durationMinutes: this.durationMinutes(),
      setupMinutes: this.setupMinutes(),
      cleanupMinutes: this.cleanupMinutes(),
    });
    if (!terms.ok) return null;
    const stored = this.live();
    return {
      ...terms.value,
      variants: stored?.variants ?? [],
      offerings: stored?.offerings ?? [],
    };
  });

  /**
   * Whether clients are quoted the price typed here — only while no barber
   * performs the service (`CatalogPricingSystem.quotesOwnTerms`), and a new
   * one has nobody yet; else the card shows theirs, and the footer under the
   * price says so.
   */
  protected readonly ownPriceQuoted = computed(() => {
    const stored = this.live();
    return stored === null || CatalogPricingSystem.quotesOwnTerms(stored);
  });

  /** The booking card's two lines, as the sheet holds the service now. */
  protected readonly preview = computed(() =>
    servicePreviewVm({
      priced: this.priced(),
      name: this.name()[this.language()],
      words: {
        from: this.translate('landing.services.from'),
        untitled: this.translate('admin.services.service.new'),
      },
      lang: this.figureLang(),
    }),
  );

  /** What the closed fold says the chair is held for. */
  protected readonly chairValue = computed(() =>
    chairTimeValue(this.setupMinutes(), this.cleanupMinutes(), {
      none: this.translate('admin.services.service.chairNone'),
      before: (minutes) =>
        this.translate('admin.services.service.chairBefore', { minutes }),
      after: (minutes) =>
        this.translate('admin.services.service.chairAfter', { minutes }),
      both: (before, after) =>
        this.translate('admin.services.service.chairBoth', { before, after }),
    }),
  );
  /** The change scheduled on the service, worded: from when, and what. */
  protected readonly scheduledChange = computed(() => {
    const stored = this.live();
    return stored === null
      ? null
      : scheduledChangeVm({
          service: stored,
          categories: this.categories(),
          today: this.store.today(),
          locale: this.pageLocale(),
          lang: this.figureLang(),
          words: scheduleWordsOf((key, params) => this.translate(key, params)),
        });
  });
  protected readonly archived = computed(
    () => this.service()?.serviceStatus === ServiceStatus.Archived,
  );
  /** A stored service clients may have booked: `ACTIVE` or `ARCHIVED`. */
  protected readonly published = computed(() => {
    const service = this.service();
    return service !== null && ServiceLifecycle.isPublished(service);
  });
  /** A new service kept back: only the team sees it. */
  protected readonly kept = computed(
    () => this.service()?.serviceStatus === ServiceStatus.Draft,
  );
  /** «Нова от 1 март» — an upcoming service's launch day; `null` in every other state. */
  protected readonly launchNotice = computed((): string | null => {
    const service = this.service();
    const day = service === null ? null : ServiceLifecycle.launchOf(service);
    return day === null
      ? null
      : launchLine(day, {
          today: this.store.today(),
          lang: this.figureLang(),
          words: scheduleWordsOf((key, params) => this.translate(key, params)),
        });
  });
  /** The service as stored, once it is published — what its gallery hangs on. */
  protected readonly gallery = computed((): Service | null => {
    const stored = this.live();
    return stored !== null && ServiceLifecycle.isPublished(stored)
      ? stored
      : null;
  });
  /** The «Изтрий» question's two answers. */
  protected readonly discardActions = computed((): readonly UiAlertAction[] => [
    {
      id: DiscardAnswer.Keep,
      label: this.translate('admin.services.launch.discardKeep'),
      role: 'cancel',
      defaultAction: true,
      testId: 'services-discard-keep',
    },
    {
      id: DiscardAnswer.Discard,
      label: this.translate('admin.services.launch.discardConfirm'),
      role: 'destructive',
      testId: 'services-discard-confirm',
    },
  ]);
  /** «Да изтрия ли „Детско подстригване“?» */
  protected readonly discardTitle = computed(() =>
    this.translate('admin.services.launch.discardTitle', {
      name: this.service()?.name[this.pageLocale()] ?? '',
    }),
  );

  protected readonly categoryOptions = computed(() =>
    this.categories().map((category) => ({
      id: category.id,
      label: category.name[this.pageLocale()],
    })),
  );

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

  /** A typed or stepped price, in cents; a cleared field keeps the last one. */
  protected setPrice(cents: number | null): void {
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

  /**
   * The fields as the sheet holds them, as the callable takes them — `null`
   * (the refusal said) while the category picked is gone.
   */
  private fields(): ServiceDraft | null {
    const categoryId = this.categories().find(
      (category) => category.id === this.category(),
    )?.id;
    if (categoryId === undefined) {
      this.refusal.set(this.words(CatalogErrorCode.CategoryNotFound));
      return null;
    }
    return {
      name: this.name(),
      description: this.description(),
      categoryId,
      priceCents: this.priceCents(),
      currency: this.currency(),
      durationMinutes: this.durationMinutes(),
      setupMinutes: this.setupMinutes(),
      cleanupMinutes: this.cleanupMinutes(),
    };
  }

  /**
   * «Запази» — saved now: a new service published, a stored one changed (a
   * draft of a change published with it). On a new service kept as a
   * draft the answer is «Публикувай»: published now. An upcoming one keeps
   * its day.
   */
  protected async save(): Promise<void> {
    const draft = this.fields();
    if (draft === null) return;
    const service = this.service();
    if (service === null) {
      await this.send({
        catalogEdit: CatalogEdit.AddService,
        ...draft,
        ...ServiceLifecycle.active(),
      });
      return;
    }
    if (this.kept()) {
      await this.publishNow();
      return;
    }
    await this.send({
      catalogEdit: CatalogEdit.ChangeService,
      serviceId: service.id,
      ...draft,
    });
  }

  /**
   * «Запази като чернова» — kept private: a new service added as a draft,
   * a draft saved again, and a published one's changes kept in its draft
   * while clients still see the service as stored.
   */
  protected async saveDraft(): Promise<void> {
    this.laterMenu.set(false);
    const service = this.service();
    const draft = this.fields();
    if (draft === null) return;
    if (service === null) {
      await this.send({
        catalogEdit: CatalogEdit.AddService,
        ...draft,
        ...ServiceLifecycle.draft(),
      });
      return;
    }
    await this.send(
      this.kept()
        ? {
            catalogEdit: CatalogEdit.ChangeService,
            serviceId: service.id,
            ...draft,
          }
        : {
            catalogEdit: CatalogEdit.SaveServiceDraft,
            serviceId: service.id,
            ...draft,
          },
    );
  }

  /** «Публикувай» / «Публикувай сега» — a service not published yet, listed now. */
  protected async publishNow(): Promise<void> {
    this.laterMenu.set(false);
    const service = this.service();
    const draft = this.fields();
    if (service === null || draft === null) return;
    await this.send({
      catalogEdit: CatalogEdit.LaunchService,
      serviceId: service.id,
      ...draft,
      ...ServiceLifecycle.active(),
    });
  }

  /** «Насрочи…» — the stacked sheet asks from which day: a change's, or a launch's. */
  protected openSchedule(): void {
    this.laterMenu.set(false);
    if (this.busy()) return;
    const draft = this.fields();
    if (draft !== null) this.scheduling.set(draft);
  }

  /** «Откажи пускането» — an upcoming service kept back again, as a draft. */
  protected async cancelLaunch(): Promise<void> {
    const service = this.service();
    if (service === null) return;
    await this.send({
      catalogEdit: CatalogEdit.CancelServiceLaunch,
      serviceId: service.id,
    });
  }

  /** «Изтрий черновата» / «Изтрий услугата» — asked first. */
  protected askDiscard(): void {
    if (this.busy()) return;
    this.discarding.set(true);
  }

  /** The question's answer: deleted for good, or kept. */
  protected async answerDiscard(id: string): Promise<void> {
    this.discarding.set(false);
    const service = this.service();
    if (id !== DiscardAnswer.Discard || service === null) return;
    await this.send({
      catalogEdit: CatalogEdit.DiscardService,
      serviceId: service.id,
    });
  }

  /** «Откажи черновата» — the draft is thrown away; the service stays as stored. */
  protected async discardDraft(): Promise<void> {
    const service = this.service();
    if (service === null) return;
    await this.send({
      catalogEdit: CatalogEdit.DiscardServiceDraft,
      serviceId: service.id,
    });
  }

  /** «Откажи промяната» — the change scheduled is called off before its day. */
  protected async cancelChange(): Promise<void> {
    const service = this.service();
    if (service === null) return;
    await this.send({
      catalogEdit: CatalogEdit.CancelServiceChange,
      serviceId: service.id,
    });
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

  /** «Добави снимка» / «Избери снимка» — the picked picture becomes the cover. */
  protected async pickCover(event: Event): Promise<void> {
    const picker = event.target as HTMLInputElement;
    const file = picker.files?.[0];
    picker.value = '';
    this.coverMenu.set(false);
    const service = this.service();
    if (file === undefined || service === null || this.busy()) return;
    await this.coverAct(this.store.changeCover(service.id, file));
  }

  /** «Премахни снимката» — the booking page's placeholder again. */
  protected async removeCover(): Promise<void> {
    this.coverMenu.set(false);
    const service = this.service();
    if (service === null || this.busy()) return;
    await this.coverAct(this.store.removeCover(service.id));
  }

  /** A cover act: the sheet stays open, and only a refusal is worded. */
  private async coverAct(
    answer: Promise<Result<CatalogCall.Saved, PipelineError>>,
  ): Promise<void> {
    this.coverPending.set(true);
    this.refusal.set(null);
    const settled = await answer;
    this.coverPending.set(false);
    if (!settled.ok) this.refusal.set(this.refusalOf(settled.error));
  }

  private async send(request: CatalogCall.Request): Promise<void> {
    if (this.busy()) return;
    this.saving.set(true);
    this.refusal.set(null);
    const answer = await this.store.edit(request);
    this.saving.set(false);
    if (answer.ok) {
      this.closing.set(true);
      return;
    }
    this.refusal.set(this.refusalOf(answer.error));
  }

  private refusalOf(error: PipelineError): string {
    return (
      wordServerRefusal(error, (code, params) =>
        translateCodedError(this.transloco, { ...params, errorCode: code }),
      ) ?? this.transloco.translate('admin.services.saveFailed')
    );
  }

  /**
   * A word in the page's language, read again when the language loads —
   * `lang()` is read so a `computed` that words through here follows it.
   */
  private translate(key: string, params?: Record<string, unknown>): string {
    this.lang();
    return this.transloco.translate(key, params);
  }

  private words(code: string): string {
    return translateCodedError(this.transloco, { errorCode: code });
  }

  protected dismiss(): void {
    if (this.busy()) return;
    this.closing.set(true);
  }

  protected finished(): void {
    this.closed.emit();
  }
}
