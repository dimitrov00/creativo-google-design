import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CatalogEdit,
  type CatalogCall,
  LocalizedText,
  ServiceAddOn,
  type ServiceDraft,
  ServiceLifecycle,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  Currency,
  type Result,
  type ServiceCategoryId,
  type ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  AddOnSystem,
  CatalogPricingSystem,
  CatalogSystem,
} from '@creativo/domains/catalog/systems';
import {
  DEFAULT_LOCALE,
  intlLocaleOf,
  localeFor,
  pluralForm,
} from '@creativo/infrastructure/i18n';
import {
  loadedLanguage,
  translateCodedError,
} from '@creativo/infrastructure/i18n/angular';
import { wordServerRefusal } from '@creativo/features/wording';
import {
  UiButton,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import {
  UiChoiceMenu,
  UiSwitch,
  type UiCheckOption,
  UiCheckList,
} from '@creativo/ui/selection-and-input';
import { UiMediaCard } from '@creativo/ui/content';
import {
  UiModalSheet,
  UiSheetLeading,
  UiAlert,
  type UiAlertAction,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiRadiusDirective,
  UiTextDirective,
  UiControlSizeDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/foundations';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import { AdminServicesStore } from '../admin-services.store';
import { CatalogueText } from '../catalogue-text/catalogue-text';
import { languageNames } from '../catalogue-text/catalogue-text.presenter';
import type {
  CatalogueTextField,
  CatalogueTextTyped,
} from '../catalogue-text/catalogue-text.vm';
import { CategorySheet } from '../category-sheet/category-sheet';
import { ServiceGallery } from '../service-gallery/service-gallery';
import { ScheduleSheet } from '../schedule-sheet/schedule-sheet';
import {
  ServiceVariants,
  type VariantOpened,
} from '../service-variants/service-variants';
import { VariantPage } from '../variant-page/variant-page';
import {
  CatalogueTerms,
  type CatalogueMinutes,
} from '../catalogue-terms/catalogue-terms';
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
 * one group per kind of fact: the words, one language at a time, a dot on
 * each language that still owes them and a save stopped until none does;
 * the category,
 * with «Нова категория» in its menu (the category sheet stacks on this
 * one, and the service takes the category it adds); the price, written large; the time, with the chair held before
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
 * once.
 *
 * AN ADD-ON (`docs/designs/catalogue-editor.md` «Add-ons») — styling,
 * a face massage — is a service with «Само като добавка» on: never booked
 * on its own, only beside a service it is offered with, from the same
 * barber, right after it. Its «Предлага се с» row pushes a page of every
 * service sold on its own, headed by «Всички услуги» (all of them, those
 * added later too — stored as none named). The link is written only by
 * «Запази»: booking offers add-ons before a day is picked, so it is never
 * drafted or scheduled, and while it differs from the stored one the two
 * ways to save for later wait. Nothing is judged here: the
 * callable's `CatalogEditSystem` refuses what it refuses, and the sheet
 * words the refusal (`errors.<errorCode>`).
 */
@Component({
  selector: 'lib-service-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSheetLeading,
    NgTemplateOutlet,
    TranslocoDirective,
    UiAlert,
    UiButton,
    UiCheckList,
    UiChoiceMenu,
    UiControlSizeDirective,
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
    UiSheetActionBar,
    UiSheetHeadline,
    UiSwitch,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
    CatalogueTerms,
    CatalogueText,
    CategorySheet,
    ServiceGallery,
    ScheduleSheet,
    ServiceVariants,
    VariantPage,
  ],
  templateUrl: './service-sheet.html',
  styleUrl: '../catalogue-sheet.css',
})
export class ServiceSheet {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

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
  /** The language of the page, which names the title and the menu, and
   *  the one its words are written in (the others are translations). */
  protected readonly pageLocale = computed(() => localeFor(this.lang()));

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
  protected readonly currency = computed(
    (): Currency => this.service()?.currency ?? Currency.EUR,
  );

  /** The words in every language: the name, owed in each; the description, in all or none. */
  protected readonly wordFields = computed(
    (): readonly CatalogueTextField[] => [
      {
        id: 'name',
        label: this.translate('admin.services.service.name'),
        add: null,
        multiline: false,
        required: true,
        text: this.name(),
      },
      {
        id: 'description',
        label: this.translate('admin.services.service.description'),
        add: this.translate('admin.services.service.addDescription'),
        multiline: true,
        required: false,
        text: this.description(),
      },
    ],
  );
  /** The languages a save would still be refused for (`LocalizedText.owedLocales`). */
  protected readonly owed = computed(() =>
    LocalizedText.owedLocales(this.wordFields()),
  );
  /** A save was stopped for what is owed: the notice and the fields say so. */
  protected readonly owedRefused = signal(false);
  /** What a stopped save is still owed, worded; `null` once nothing is. */
  protected readonly owedNotice = computed((): string | null => {
    const owed = this.owed();
    if (!this.owedRefused() || owed.length === 0) return null;
    return this.translate('admin.services.translation.owed', {
      languages: languageNames(owed),
    });
  });
  /** The words' component: its translations' page, drawn in place of the
   *  form while `translating` holds, and its way back. */
  protected readonly text = viewChild(CatalogueText);
  /** The translations' page is up, in place of the form. */
  protected readonly translating = signal(false);

  /** A variant's page, pushed from the variants section; `null` at the form. */
  protected readonly variantOpen = signal<VariantOpened | null>(null);
  /** The variant's page as drawn: its act, its name, its translations. */
  protected readonly variantPage = viewChild(VariantPage);
  /** Where the form was scrolled when the variant was pushed: ‹ lands there. */
  private variantReturnTop = 0;
  /** How many pages stand over the form: the bar's ‹ while any does. */
  protected readonly depth = computed(
    () =>
      (this.translating() ? 1 : 0) +
      (this.offering() ? 1 : 0) +
      (this.variantOpen() === null ? 0 : 1) +
      (this.variantPage()?.translating() ? 1 : 0),
  );
  /** The bar names the page on top (≙ the visit sheet's `pageTitle`). */
  protected readonly barTitle = computed(() => {
    const variant = this.variantPage();
    if (this.translating() || variant?.translating()) {
      return this.translate('admin.services.translation.title');
    }
    if (this.offering()) {
      return this.translate('admin.services.addOn.offeredWith');
    }
    if (this.variantOpen() !== null) {
      return variant?.heading() ?? this.translate('admin.services.variant.new');
    }
    return this.translate(
      this.service() === null
        ? 'admin.services.service.new'
        : 'admin.services.service.edit',
    );
  });

  /** The category sheet stacked on this one, from the menu's «Нова категория». */
  protected readonly addingCategory = signal(false);
  /** It saved: the category it added is the service's, once it is listed. */
  protected readonly categorySaved = signal(false);
  /** The categories before the stacked sheet opened; `null` while none waits. */
  private readonly categoriesBefore = signal<ReadonlySet<string> | null>(null);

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

  // ── The add-on: written now, by «Запази», never drafted or scheduled ──
  protected readonly upsellOnly = linkedSignal(
    (): boolean => this.service()?.upsellOnly ?? false,
  );
  protected readonly offeredWith = linkedSignal(
    (): readonly ServiceId[] => this.service()?.offeredWith ?? [],
  );
  /** The add-on as «Запази» sends it: a service's own is none. */
  protected readonly addOn = computed((): ServiceAddOn =>
    this.upsellOnly()
      ? ServiceAddOn.with(this.offeredWith())
      : ServiceAddOn.none(),
  );
  /**
   * The add-on differs from the stored one on a published service: the
   * ways to save for later wait, for they keep only its own fields.
   */
  protected readonly addOnUnsaved = computed(() => {
    const stored = this.service();
    return (
      stored !== null &&
      this.published() &&
      !ServiceAddOn.equals(this.addOn(), stored)
    );
  });
  /** The services it may be offered with — the «Предлага се с» page's
   *  rows, in the order the Services page lists them. */
  private readonly mains = computed(() =>
    AddOnSystem.mainServices(
      this.service()?.id ?? null,
      CatalogSystem.byCategory(
        this.categories(),
        this.store.services(),
      ).flatMap((group) => group.services),
    ),
  );
  protected readonly mainOptions = computed((): readonly UiCheckOption[] =>
    this.mains().map((main) => ({
      id: main.id,
      label: main.name[this.pageLocale()],
      testId: `services-offering-${main.id}`,
    })),
  );
  /** «Всички услуги», or how many it is offered with. */
  protected readonly offeredWithValue = computed((): string => {
    const named = this.offeredWith();
    if (AddOnSystem.withEveryMain(named, this.mains())) {
      return this.translate('admin.services.addOn.every');
    }
    return this.translate(
      `admin.services.addOn.count.${pluralForm(named.length, this.figureLang())}`,
      { count: named.length },
    );
  });
  /** The «Предлага се с» page is up, in place of the form. */
  protected readonly offering = signal(false);
  /** What is ticked on the page, until its ✓ hands it to the form. */
  protected readonly offeringTicks = signal<readonly string[]>([]);
  /** The ✓ was pressed with nothing ticked: the list says so in red. */
  protected readonly offeringOwed = signal(false);
  private offeringReturnTop = 0;

  constructor() {
    // The category the stacked sheet added: picked as soon as it is listed.
    effect(() => {
      const before = this.categoriesBefore();
      if (before === null) return;
      const added = this.categories().find(
        (category) => !before.has(category.id),
      );
      if (added === undefined) return;
      untracked(() => {
        this.category.set(added.id);
        this.categoriesBefore.set(null);
      });
    });
  }

  /** The bar's ‹: one page back — a variant's translations, the variant,
   *  else the service's translations. */
  protected back(): void {
    const variant = this.variantPage();
    if (variant?.translating()) variant.closeTranslations();
    else if (this.variantOpen() !== null) this.popVariant();
    else if (this.offering()) this.popOffering();
    else this.text()?.closeTranslations();
  }

  /** A variant's page, pushed in the form's place (≙ the visit sheet's
   *  «Добави услуга»): at its top, the focus on the page itself. */
  protected pushVariant(opened: VariantOpened): void {
    if (this.busy() || this.variantOpen() !== null) return;
    this.variantReturnTop = this.scroller()?.scrollTop ?? 0;
    this.variantOpen.set(opened);
    afterNextRender(
      () => {
        const scroller = this.scroller();
        if (scroller !== null) scroller.scrollTop = 0;
        this.host.nativeElement
          .querySelector<HTMLElement>('#services-variant-page')
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** «Само като добавка» — on, offered with every service until the page
   *  narrows it; off, offered with none. */
  protected turnAddOn(on: boolean): void {
    this.upsellOnly.set(on);
    this.offeredWith.set([]);
  }

  /** «Предлага се с» — its page, pushed in the form's place, every
   *  service ticked while it is offered with all of them. */
  protected pushOffering(): void {
    if (this.busy() || this.depth() > 0) return;
    const named = this.offeredWith();
    this.offeringTicks.set(
      named.length === 0 ? this.mains().map((main) => main.id) : named,
    );
    this.offeringOwed.set(false);
    this.offeringReturnTop = this.scroller()?.scrollTop ?? 0;
    this.offering.set(true);
    afterNextRender(
      () => {
        const scroller = this.scroller();
        if (scroller !== null) scroller.scrollTop = 0;
        this.host.nativeElement
          .querySelector<HTMLElement>('#services-offering-page')
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  protected tickOffering(ids: readonly string[]): void {
    this.offeringTicks.set(ids);
    if (ids.length > 0) this.offeringOwed.set(false);
  }

  /** The page's ✓: what is ticked becomes the form's — all of it stored as
   *  none named, so a service added later is offered it too. */
  protected applyOffering(): void {
    const mains = this.mains();
    const ticked = mains
      .filter((main) => this.offeringTicks().includes(main.id))
      .map((main) => main.id);
    if (ticked.length === 0) {
      this.offeringOwed.set(true);
      return;
    }
    this.offeredWith.set(
      AddOnSystem.withEveryMain(ticked, mains) ? [] : ticked,
    );
    this.popOffering();
  }

  /** Back to the form where it was left, the focus on «Предлага се с». */
  protected popOffering(): void {
    this.offering.set(false);
    afterNextRender(
      () => {
        const scroller = this.scroller();
        if (scroller !== null) scroller.scrollTop = this.offeringReturnTop;
        this.host.nativeElement
          .querySelector<HTMLElement>(
            '[data-testid="services-service-offered-with"]',
          )
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** Back to the form where it was left, the focus on the row that pushed
   *  the page — after a save, the variant as it now stands. */
  protected popVariant(): void {
    const opened = this.variantOpen();
    if (opened === null) return;
    this.variantOpen.set(null);
    afterNextRender(
      () => {
        const scroller = this.scroller();
        if (scroller !== null) scroller.scrollTop = this.variantReturnTop;
        this.host.nativeElement
          .querySelector<HTMLElement>(`[data-testid="${opened.originTestId}"]`)
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** The sheet's scroller, which the form and its pages share. */
  private scroller(): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(
      '.modal-sheet__scroll',
    );
  }

  /** A field typed in one language. */
  protected typeWords({ field, locale, text }: CatalogueTextTyped): void {
    const words = field === 'name' ? this.name : this.description;
    words.update((typed) => LocalizedText.with(typed, locale, text));
  }

  /** «Нова категория» in the category menu: the category sheet stacks on this one. */
  protected newCategory(): void {
    this.categoryMenu.set(false);
    if (this.busy()) return;
    this.categoriesBefore.set(
      new Set(this.categories().map((category) => category.id)),
    );
    this.categorySaved.set(false);
    this.addingCategory.set(true);
  }

  /** The stacked category sheet is gone; left unsaved, nothing waits for it. */
  protected categorySheetClosed(): void {
    this.addingCategory.set(false);
    if (!this.categorySaved()) this.categoriesBefore.set(null);
  }

  /** A time typed in its row. */
  protected setMinutes({ field, minutes }: CatalogueMinutes): void {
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
    // A translation is owed: nothing is sent. The sheet says which, and
    // the words take the caret to the first one missing — in their fields,
    // or in the translations' sheet, opened at it.
    if (this.owed().length > 0) {
      this.owedRefused.set(true);
      this.refusal.set(null);
      this.text()?.showOwed();
      return null;
    }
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
        ...this.addOn(),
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
      ...this.addOn(),
    });
  }

  /**
   * «Запази като чернова» — kept private: a new service added as a draft,
   * a draft saved again, and a published one's changes kept in its draft
   * while clients still see the service as stored.
   */
  protected async saveDraft(): Promise<void> {
    this.laterMenu.set(false);
    if (this.addOnUnsaved()) return;
    const service = this.service();
    const draft = this.fields();
    if (draft === null) return;
    if (service === null) {
      await this.send({
        catalogEdit: CatalogEdit.AddService,
        ...draft,
        ...this.addOn(),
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
            ...this.addOn(),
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
      ...this.addOn(),
      ...ServiceLifecycle.active(),
    });
  }

  /** «Насрочи…» — the stacked sheet asks from which day: a change's, or a launch's. */
  protected openSchedule(): void {
    this.laterMenu.set(false);
    if (this.busy() || this.addOnUnsaved()) return;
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
