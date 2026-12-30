import {
  type ElementRef,
  type Injector,
  type Signal,
  afterNextRender,
  computed,
  resource,
  signal,
} from '@angular/core';
import type { TranslocoService } from '@jsverse/transloco';
import {
  ContactMethod,
  type CourseInput,
  EnrollmentStatus,
  type PositionInput,
  PositionStatus,
  type ProgramContact,
  type ProgramId,
  ProgramInput,
  type ShopEventInput,
  WorkplaceMode,
} from '@creativo/domains/marketing/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import { WallTime } from '@creativo/domains/foundation/components';
import type {
  Course,
  Position,
  ShopEvent,
} from '@creativo/domains/marketing/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { ProgramSaveError } from '@creativo/domains/loyalty/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import {
  Locale,
  type LocationId,
  type Result,
  Tag,
} from '@creativo/domains/foundation/primitives';
import { LocationScopeSystem } from '@creativo/domains/foundation/systems';
import {
  ProgramImageSystem,
  ProgramsSystem,
} from '@creativo/domains/marketing/systems';
import { shopNameOf } from '@creativo/features/catalog-browser';
import { sameLocationIds } from '@creativo/features/shop-time';
import { DEFAULT_LOCALE } from '@creativo/infrastructure/i18n';
import { translateCodedError } from '@creativo/infrastructure/i18n/angular';
import type {
  UiChoiceOption,
  UiSegment,
  UiCheckOption,
} from '@creativo/ui/selection-and-input';
import type { UiRichImageUpload } from '@creativo/ui/selection-and-input/text-editor';

import { type AdminProgramsStore, ProgramsTab } from '../admin-programs.store';
import {
  ENDONYM,
  type Editing,
  NO_SHOP,
  ProgramEditing,
  type ShopChip,
  type TranslatedInput,
  buildEditorWords,
  buildTranslatedInputs,
  readInputValue,
  refusalsOf,
} from './admin-programs.helpers';

export interface AdminProgramsFormDeps {
  readonly store: AdminProgramsStore;
  readonly transloco: TranslocoService;
  readonly host: ElementRef<HTMLElement>;
  readonly injector: Injector;
  readonly loadedLang: Signal<string | null>;
  readonly locale: Signal<Locale>;
  readonly tab: Signal<ProgramsTab>;
  readonly positions: Signal<readonly Position[]>;
  readonly courses: Signal<readonly Course[]>;
}

/**
 * Sheet state, field signals, validation notices and save/upload orchestration
 * for `/admin/programs`. Held outside the component class so `AdminPrograms`
 * focuses on tab selection, list arrangement and template bindings.
 */
export function createAdminProgramsForm(deps: AdminProgramsFormDeps) {
  const { store, transloco, host, injector, loadedLang, locale } = deps;

  const editing = signal<Editing>(null);
  const closing = signal(false);
  const saving = signal(false);
  const saveRefusals = signal<readonly ProgramSaveError[] | null>(null);

  // ── The sheet's languages ───────────────────────────────────────────────

  const language = signal<Locale>(DEFAULT_LOCALE);
  const owedShown = signal(false);
  const programBody = signal(LocalizedText.blank());
  const bodyReady = signal(false);

  // Position fields
  const positionTitle = signal(LocalizedText.blank());
  const positionSummary = signal(LocalizedText.blank());
  const positionStatus = signal<PositionStatus>(PositionStatus.Open);
  const positionWorkplace = signal<WorkplaceMode>(WorkplaceMode.OnSite);
  const shopsLimited = signal(false);
  const shopsOwedShown = signal(false);
  const positionShopIds = signal<readonly LocationId[]>([]);

  // Contacts
  const contacts = signal<readonly ProgramContact[]>([]);
  const contactsLeft = computed((): readonly ContactMethod[] => {
    const added = contacts();
    return Tag.values(ContactMethod).filter(
      (method) => !added.some((contact) => contact.contactMethod === method),
    );
  });
  const contactMenu = signal(false);
  const contactsOwedShown = signal(false);

  // Course fields
  const courseTitle = signal(LocalizedText.blank());
  const courseDescription = signal(LocalizedText.blank());
  const courseEnrollmentStatus = signal<EnrollmentStatus>(
    EnrollmentStatus.Open,
  );
  const courseStartsLabel = signal(LocalizedText.blank());

  // Event fields
  const eventTitle = signal(LocalizedText.blank());
  const eventDescription = signal(LocalizedText.blank());
  const eventStartsAt = signal('');
  const eventLocationId = signal<string>(NO_SHOP);
  const eventShopMenu = signal(false);

  // ── The shops (OR-37, OR-42) ────────────────────────────────────────────

  const activeShops = computed((): readonly ShopLocation[] => {
    const shops = store.shops();
    return shops?.ok ? shops.value : [];
  });

  const unlistedIds = computed(
    (): readonly LocationId[] => {
      if (store.shops()?.ok !== true) return [];
      const current = editing();
      if (current?.programEditing === ProgramEditing.Event) {
        if (current.source === null) return [];
        const id = ProgramsSystem.eventUnlistedShop(
          current.source,
          activeShops(),
        );
        return id === null ? [] : [id];
      }
      if (current?.programEditing === ProgramEditing.Position) {
        if (current.source === null) return [];
        return ProgramsSystem.positionUnlistedShops(
          current.source,
          activeShops(),
        );
      }
      return [];
    },
    { equal: sameLocationIds },
  );

  const unlistedShops = resource({
    params: () => {
      const ids = unlistedIds();
      return ids.length === 0 ? undefined : ids;
    },
    loader: ({ params }) => store.loadShops(params),
  });

  const shopsShown = computed(
    () =>
      store.shops()?.ok === true &&
      (LocationScopeSystem.isMultiShop(activeShops().length) ||
        unlistedIds().length > 0),
  );

  const positionShopsShown = computed(
    () => shopsShown() && positionWorkplace() !== WorkplaceMode.Remote,
  );

  const shopChoices = computed((): readonly ShopChip[] => {
    const lang = loadedLang();
    if (lang === null) return [];
    const currentLocale = locale();
    const chips: ShopChip[] = [];
    for (const shop of activeShops()) {
      chips.push({ id: shop.id, label: shopNameOf(shop, currentLocale) });
    }
    const read = unlistedShops.hasValue() ? unlistedShops.value() : null;
    for (const id of unlistedIds()) {
      const loaded = read?.get(id);
      chips.push({
        id,
        label:
          loaded === undefined
            ? id
            : loaded === null
              ? transloco.translate('admin.programs.shopMissing', {}, lang)
              : transloco.translate(
                  'admin.programs.shopHidden',
                  { name: shopNameOf(loaded, currentLocale) },
                  lang,
                ),
      });
    }
    return chips;
  });

  const eventShopOptions = computed((): readonly UiChoiceOption[] => {
    const lang = loadedLang();
    if (lang === null) return [];
    const options: UiChoiceOption[] = [
      {
        id: NO_SHOP,
        label: transloco.translate('admin.programs.event.shopNone', {}, lang),
        testId: 'admin-event-shop-none',
      },
    ];
    for (const choice of shopChoices()) {
      options.push({
        id: choice.id,
        label: choice.label,
        testId: `admin-event-shop-${choice.id}`,
      });
    }
    return options;
  });

  const eventShopLabel = computed(
    () =>
      eventShopOptions().find((option) => option.id === eventLocationId())
        ?.label ?? '',
  );

  const saveError = computed((): string | null => {
    const refusals = saveRefusals();
    const lang = loadedLang();
    if (refusals === null || lang === null) return null;
    const generic = transloco.translate('admin.programs.saveFailed', {}, lang);
    const [only] = refusals;
    if (refusals.length !== 1 || only === undefined) return generic;
    const worded = translateCodedError(transloco, only);
    return worded === only.errorCode ? generic : worded;
  });

  const sheetTitle = computed((): string => {
    const current = editing();
    const lang = loadedLang();
    if (current === null || lang === null) return '';
    if (current.source !== null) return current.source.title[locale()];
    const key =
      current.programEditing === ProgramEditing.Position
        ? 'admin.programs.editor.newPosition'
        : current.programEditing === ProgramEditing.Course
          ? 'admin.programs.editor.newCourse'
          : 'admin.programs.editor.newEvent';
    return transloco.translate(key, {}, lang);
  });

  const shopOptions = computed((): readonly UiCheckOption[] =>
    shopChoices().map((choice) => ({
      id: choice.id,
      label: choice.label,
      testId: `admin-position-shop-${choice.id}`,
    })),
  );

  const shopsSelected = computed((): readonly string[] =>
    shopsLimited()
      ? positionShopIds()
      : shopChoices().map((choice) => choice.id),
  );

  const shopsSummary = computed((): string | null => {
    const lang = loadedLang();
    const count = positionShopIds().length;
    if (!shopsLimited() || count === 0 || lang === null) return null;
    return transloco.translate(
      'admin.programs.position.shopsCount',
      { count, total: shopChoices().length },
      lang,
    );
  });

  const translatedInputs = computed((): readonly TranslatedInput[] =>
    buildTranslatedInputs(editing()?.programEditing, {
      positionTitle,
      positionSummary,
      courseTitle,
      courseDescription,
      courseStartsLabel,
      eventTitle,
      eventDescription,
      programBody,
    }),
  );

  const owedLanguages = computed((): readonly Locale[] =>
    LocalizedText.owedLocales(
      translatedInputs().map((input) => ({
        text: input.text(),
        required: input.required,
      })),
    ),
  );

  const languageSegments = computed((): readonly UiSegment[] => {
    const lang = loadedLang();
    const owed = owedShown() ? owedLanguages() : [];
    return Tag.values(Locale).map((entry) => ({
      id: entry,
      label: ENDONYM[entry],
      testId: `admin-language-${entry}`,
      ...(owed.includes(entry) && lang !== null
        ? {
            attention: transloco.translate(
              'admin.programs.language.owedMark',
              {},
              lang,
            ),
          }
        : {}),
    }));
  });

  const bodyHintKey = computed((): string => {
    switch (editing()?.programEditing) {
      case ProgramEditing.Course:
        return 'admin.programs.course.bodyHint';
      case ProgramEditing.Event:
        return 'admin.programs.event.bodyHint';
      default:
        return 'admin.programs.position.bodyHint';
    }
  });

  const editorWords = computed(() =>
    buildEditorWords(transloco, loadedLang() ?? undefined),
  );

  const owedNotice = computed((): string | null => {
    const lang = loadedLang();
    const owed = owedLanguages();
    if (!owedShown() || owed.length === 0 || lang === null) return null;
    const names = owed
      .map((entry) =>
        transloco.translate(`admin.programs.language.name.${entry}`, {}, lang),
      )
      .join(', ');
    return transloco.translate(
      'admin.programs.language.owed',
      { languages: names },
      lang,
    );
  });

  function focusIn(selector: string): void {
    afterNextRender(
      () =>
        host.nativeElement
          .querySelector<HTMLElement>(`.lib-admin-programs__form ${selector}`)
          ?.focus({ preventScroll: true }),
      { injector },
    );
  }

  function openOn(): void {
    language.set(DEFAULT_LOCALE);
    owedShown.set(false);
    // A blank description, in hand: a stored thing's is read over it.
    store.forgetDraft();
    programBody.set(LocalizedText.blank());
    bodyReady.set(true);
    shopsOwedShown.set(false);
    contactsOwedShown.set(false);
    contactMenu.set(false);
  }

  function fillPosition(input: PositionInput): void {
    openOn();
    positionTitle.set(input.title);
    positionSummary.set(input.summary);
    positionStatus.set(input.positionStatus);
    positionWorkplace.set(input.workplaceMode);
    contacts.set(input.contacts);
  }

  function fillCourse(input: CourseInput): void {
    openOn();
    courseTitle.set(input.title);
    courseDescription.set(input.description);
    courseEnrollmentStatus.set(input.enrollmentStatus);
    courseStartsLabel.set(input.startsLabel);
    contacts.set(input.contacts);
  }

  function fillEvent(input: ShopEventInput): void {
    openOn();
    eventTitle.set(input.title);
    eventDescription.set(input.description);
    eventStartsAt.set(input.startsAt);
    eventLocationId.set(input.locationId);
    contacts.set(input.contacts);
    eventShopMenu.set(false);
  }

  function readBody(
    id: ProgramId,
    reading: Promise<
      Result<{ readonly body: LocalizedText } | null, RepositoryError>
    >,
  ): void {
    bodyReady.set(false);
    void reading.then((body) => {
      if (!body.ok || editing()?.source?.id !== id) return;
      const stored = body.value?.body ?? null;
      programBody.set(stored ?? LocalizedText.blank());
      bodyReady.set(true);
      void store.resolveProgramImages(id, ProgramImageSystem.namedIn(stored));
    });
  }

  function draftIdOf(programEditing: ProgramEditing): ProgramId {
    switch (programEditing) {
      case ProgramEditing.Position:
        return store.draftPositionId();
      case ProgramEditing.Course:
        return store.draftCourseId();
      case ProgramEditing.Event:
        return store.draftEventId();
    }
  }

  function placeOf(list: readonly { readonly sortOrder: number }[]): number {
    return editing()?.source?.sortOrder ?? ProgramsSystem.nextSortOrder(list);
  }

  function positionInput(): PositionInput {
    return {
      title: positionTitle(),
      summary: positionSummary(),
      workplaceMode: positionWorkplace(),
      locationIds: positionShopIds(),
      positionStatus: positionStatus(),
      contacts: contacts(),
      sortOrder: placeOf(store.positions()),
    };
  }

  function courseInput(): CourseInput {
    return {
      title: courseTitle(),
      description: courseDescription(),
      enrollmentStatus: courseEnrollmentStatus(),
      startsLabel: courseStartsLabel(),
      contacts: contacts(),
      sortOrder: placeOf(store.courses()),
    };
  }

  function eventInput(): ShopEventInput {
    return {
      title: eventTitle(),
      description: eventDescription(),
      startsAt: eventStartsAt(),
      locationId: eventLocationId(),
      contacts: contacts(),
      sortOrder: editing()?.source?.sortOrder ?? 0,
    };
  }

  function startEditPosition(position: Position): void {
    fillPosition(position);
    readBody(position.id, store.loadPositionBody(position.id));
    // The stored scope, as stored — an edit never wipes it (OR-42).
    positionShopIds.set(position.locationIds);
    shopsLimited.set(position.locationIds.length > 0);
    editing.set({
      programEditing: ProgramEditing.Position,
      source: position,
    });
    saveRefusals.set(null);
  }

  function startEditCourse(course: Course): void {
    fillCourse({
      ...course,
      startsLabel: course.startsLabel ?? ProgramInput.blankCourse().startsLabel,
    });
    readBody(course.id, store.loadCourseBody(course.id));
    editing.set({ programEditing: ProgramEditing.Course, source: course });
    saveRefusals.set(null);
  }

  function startEditEvent(event: ShopEvent): void {
    fillEvent({
      ...event,
      // The shop wall clock as `<input type="datetime-local">` reads it
      // (`YYYY-MM-DDTHH:mm`) — the edit form's prefill (F4-11); parsing it
      // back is `ProgramsSystem`'s.
      startsAt: WallTime.toLocalIso(
        WallTime.of(event.localDate, event.startMinutes),
      ),
      locationId: event.locationId ?? NO_SHOP,
    });
    readBody(event.id, store.loadEventBody(event.id));
    editing.set({ programEditing: ProgramEditing.Event, source: event });
    saveRefusals.set(null);
  }

  function startCreate(): void {
    const currentTab = deps.tab();
    if (currentTab === ProgramsTab.Positions) {
      fillPosition(ProgramInput.blankPosition());
      positionShopIds.set([]);
      shopsLimited.set(false);
      editing.set({
        programEditing: ProgramEditing.Position,
        source: null,
      });
    } else if (currentTab === ProgramsTab.Courses) {
      fillCourse(ProgramInput.blankCourse());
      editing.set({ programEditing: ProgramEditing.Course, source: null });
    } else {
      fillEvent(ProgramInput.blankShopEvent());
      editing.set({ programEditing: ProgramEditing.Event, source: null });
    }
    saveRefusals.set(null);
  }

  function openRow(id: string): void {
    const currentTab = deps.tab();
    if (currentTab === ProgramsTab.Positions) {
      const position = deps.positions().find((entry) => entry.id === id);
      if (position !== undefined) startEditPosition(position);
    } else if (currentTab === ProgramsTab.Courses) {
      const course = deps.courses().find((entry) => entry.id === id);
      if (course !== undefined) startEditCourse(course);
    } else {
      const event = store.events().find((entry) => entry.id === id);
      if (event !== undefined) startEditEvent(event);
    }
  }

  function cancelEdit(): void {
    closing.set(true);
  }

  function closed(): void {
    editing.set(null);
    closing.set(false);
    saveRefusals.set(null);
  }

  function setPositionOpen(open: boolean): void {
    positionStatus.set(open ? PositionStatus.Open : PositionStatus.Closed);
  }

  function pickWorkplace(id: string): void {
    const next = Object.values(WorkplaceMode).find((tag) => tag === id);
    if (next === undefined) return;
    positionWorkplace.set(next);
    if (next === WorkplaceMode.Remote) shopsOwedShown.set(false);
  }

  function pickEnrollmentStatus(id: string): void {
    const next = Object.values(EnrollmentStatus).find((tag) => tag === id);
    if (next !== undefined) courseEnrollmentStatus.set(next);
  }

  function pickShops(ids: readonly string[]): void {
    const choices = shopChoices();
    const picked = choices
      .filter((choice) => ids.includes(choice.id))
      .map((choice) => choice.id);
    const every = picked.length === choices.length;
    shopsLimited.set(!every);
    positionShopIds.set(every ? [] : picked);
    if (picked.length > 0) shopsOwedShown.set(false);
  }

  function pickLanguage(id: string): void {
    const next = Tag.values(Locale).find((entry) => entry === id);
    if (next !== undefined) language.set(next);
  }

  function typeText(input: TranslatedInput, event: Event): void {
    const currentLanguage = language();
    const value = readInputValue(event);
    input.text.update((text) =>
      LocalizedText.with(text, currentLanguage, value),
    );
  }

  function typeRich(input: TranslatedInput, markdown: string): void {
    const currentLanguage = language();
    input.text.update((text) =>
      LocalizedText.with(text, currentLanguage, markdown),
    );
  }

  function owes(input: TranslatedInput): boolean {
    if (!owedShown()) return false;
    const text = input.text();
    if (text[language()].trim().length > 0) return false;
    return (
      input.required ||
      Tag.values(Locale).some((entry) => text[entry].trim().length > 0)
    );
  }

  function copyFromDefault(): void {
    const currentLanguage = language();
    for (const input of translatedInputs()) {
      const text = input.text();
      if (text[currentLanguage].trim().length > 0) continue;
      input.text.set(
        LocalizedText.with(text, currentLanguage, text[DEFAULT_LOCALE]),
      );
    }
  }

  const uploadImage = async (file: File): Promise<UiRichImageUpload> => {
    const current = editing();
    if (current === null) return { imageId: null, refusal: null };
    const answer = await store.uploadProgramImage(
      current.source?.id ?? draftIdOf(current.programEditing),
      file,
    );
    if (answer.ok) return { imageId: answer.value, refusal: null };
    const lang = loadedLang() ?? undefined;
    const generic = transloco.translate(
      'admin.programs.richText.imageFailed',
      {},
      lang,
    );
    const code = answer.error?.serverErrorCode ?? null;
    if (code === null) return { imageId: null, refusal: generic };
    const worded = translateCodedError(transloco, { errorCode: code });
    return { imageId: null, refusal: worded === code ? generic : worded };
  };

  function addContact(method: ContactMethod): void {
    contactMenu.set(false);
    contacts.update((entries) => [
      ...entries,
      { contactMethod: method, contactValue: '' },
    ]);
    focusContact(method);
  }

  function focusContact(method: ContactMethod | undefined): void {
    focusIn(
      method === undefined
        ? '[data-testid="admin-contact-add"]'
        : `[data-testid="admin-contact-${method}"] :is(input, [data-contact-field])`,
    );
  }

  function setContact(method: ContactMethod, contactValue: string): void {
    contacts.update((entries) =>
      entries.map((contact) =>
        contact.contactMethod === method
          ? { contactMethod: method, contactValue }
          : contact,
      ),
    );
  }

  function removeContact(method: ContactMethod): void {
    const entries = contacts();
    const index = entries.findIndex((entry) => entry.contactMethod === method);
    if (index < 0) return;
    const remaining = entries.filter((entry) => entry.contactMethod !== method);
    contacts.set(remaining);
    // Keep focus on an editable value, never on another remove button.
    focusContact((remaining.at(index) ?? remaining.at(-1))?.contactMethod);
  }

  function owesContact(contact: ProgramContact): boolean {
    return contactsOwedShown() && contact.contactValue.trim() === '';
  }

  async function save(): Promise<void> {
    const current = editing();
    if (!current) return;
    // A translation is owed: nothing is sent. The sheet turns to the first
    // language that owes one (staying put if this one does), marks what is
    // missing and puts the caret in it.
    const owed = owedLanguages();
    const [firstOwed] = owed;
    if (firstOwed !== undefined) {
      owedShown.set(true);
      saveRefusals.set(null);
      if (!owed.includes(language())) language.set(firstOwed);
      afterNextRender(
        () =>
          host.nativeElement.querySelector<HTMLElement>('[data-owed]')?.focus(),
        { injector },
      );
      return;
    }
    // A contact added and left blank: fill it or take it away. Nothing is
    // sent — a field the admin asked for is never dropped behind their back.
    if (contacts().some((contact) => contact.contactValue.trim() === '')) {
      contactsOwedShown.set(true);
      saveRefusals.set(null);
      focusIn('.lib-admin-programs__contact [aria-invalid="true"]');
      return;
    }
    // A role limited to no shop at all: nothing is sent, the list says so.
    if (
      current.programEditing === ProgramEditing.Position &&
      positionShopsShown() &&
      shopsLimited() &&
      positionShopIds().length === 0
    ) {
      shopsOwedShown.set(true);
      saveRefusals.set(null);
      afterNextRender(
        () =>
          host.nativeElement
            .querySelector<HTMLElement>('ui-check-list [role="checkbox"]')
            ?.focus(),
        { injector },
      );
      return;
    }
    // A description over the size limit: nothing is sent — the thing is
    // never saved with its description refused behind it.
    const typed = ProgramsSystem.body(programBody());
    const pictures = typed.ok
      ? ProgramImageSystem.admitBody(typed.value)
      : typed;
    if (!pictures.ok) {
      saveRefusals.set(pictures.error);
      return;
    }
    saving.set(true);
    saveRefusals.set(null);

    let refusals: readonly ProgramSaveError[] | null;
    if (current.programEditing === ProgramEditing.Position) {
      const saved = await store.submitPosition({
        id: current.source?.id ?? null,
        input: positionInput(),
      });
      if (!saved.ok) {
        refusals = saved.error;
      } else if (!bodyReady()) {
        refusals = null;
      } else {
        // The role is stored: its description goes beside it. Should that
        // write fail, the sheet now edits the stored role, so a second
        // «Запази» never creates it twice.
        editing.set({
          programEditing: ProgramEditing.Position,
          source: saved.value,
        });
        refusals = refusalsOf(
          await store.submitPositionBody({
            id: saved.value.id,
            body: programBody(),
          }),
        );
      }
    } else if (current.programEditing === ProgramEditing.Course) {
      const saved = await store.submitCourse({
        id: current.source?.id ?? null,
        input: courseInput(),
      });
      if (!saved.ok) {
        refusals = saved.error;
      } else if (!bodyReady()) {
        refusals = null;
      } else {
        editing.set({
          programEditing: ProgramEditing.Course,
          source: saved.value,
        });
        refusals = refusalsOf(
          await store.submitCourseBody({
            id: saved.value.id,
            body: programBody(),
          }),
        );
      }
    } else {
      const saved = await store.submitEvent({
        id: current.source?.id ?? null,
        input: eventInput(),
      });
      if (!saved.ok) {
        refusals = saved.error;
      } else if (!bodyReady()) {
        refusals = null;
      } else {
        editing.set({
          programEditing: ProgramEditing.Event,
          source: saved.value,
        });
        refusals = refusalsOf(
          await store.submitEventBody({
            id: saved.value.id,
            body: programBody(),
          }),
        );
      }
    }

    saving.set(false);
    if (refusals === null) {
      closing.set(true);
    } else {
      saveRefusals.set(refusals);
    }
  }

  return {
    editing,
    closing,
    saving,
    saveRefusals,
    language,
    owedShown,
    programBody,
    bodyReady,
    positionTitle,
    positionSummary,
    positionStatus,
    positionWorkplace,
    positionShopsShown,
    shopsLimited,
    shopsOwedShown,
    positionShopIds,
    contacts,
    contactsLeft,
    contactMenu,
    contactsOwedShown,
    courseTitle,
    courseDescription,
    courseEnrollmentStatus,
    courseStartsLabel,
    eventTitle,
    eventDescription,
    eventStartsAt,
    eventLocationId,
    eventShopMenu,
    shopsShown,
    shopChoices,
    eventShopOptions,
    eventShopLabel,
    saveError,
    sheetTitle,
    shopOptions,
    shopsSelected,
    shopsSummary,
    translatedInputs,
    owedLanguages,
    languageSegments,
    bodyHintKey,
    editorWords,
    owedNotice,
    startEditPosition,
    startEditCourse,
    startEditEvent,
    startCreate,
    openRow,
    cancelEdit,
    closed,
    setPositionOpen,
    pickWorkplace,
    pickEnrollmentStatus,
    pickShops,
    pickLanguage,
    typeText,
    typeRich,
    owes,
    copyFromDefault,
    uploadImage,
    addContact,
    setContact,
    removeContact,
    owesContact,
    save,
  };
}
