import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  ContactMethod,
  EnrollmentStatus,
  PositionStatus,
  type ProgramContact,
  WorkplaceMode,
} from '@core/components';
import type { Course, Position, ShopEvent } from '@core/entities';
import { Locale, Tag } from '@core/primitives';
import { ProgramsSystem } from '@core/systems';
import { CONTACT_ICON } from '@creativo/features/shared/catalog';
import { SiteHeaderComponent } from '@creativo/features/shared/shell';
import { AUTH_DEPLOYMENT_PORTS } from '@creativo/infrastructure/port-tokens';
import {
  DEFAULT_LOCALE,
  loadedLanguage,
  localeFor,
} from '@creativo/infrastructure/i18n';
import { UiButton } from '@creativo/ui/button';
import {
  UiChoiceMenu,
  UiModalSheet,
  UiPhoneField,
  UiSegmentedControl,
  UiSwitch,
  UiTextField,
} from '@creativo/ui/controls';
import { UiIcon, UiLabel } from '@creativo/ui/icons';
import { UiTextEditor } from '@creativo/ui/controls/text-editor';
import { UiStack } from '@creativo/ui/layout';
import {
  UiCheckList,
  UiEmptyState,
  UiListGroup,
  UiListRow,
  UiMenu,
  UiMenuItem,
  UiMenuTrigger,
  UiNotice,
  UiPageActionBar,
  UiSectionHeader,
  UiSheetActionBar,
  UiSwipeAction,
  UiSwipeActions,
} from '@creativo/ui/patterns';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiPaddingDirective,
  UiReorderHandle,
  UiReorderList,
  type UiReorderMove,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/modifiers';
import { UiHeaderProminenceDirective } from '@creativo/ui/environment';
import { AdminProgramsStore, ProgramsTab } from '../admin-programs.store';
import { createAdminProgramsForm } from './admin-programs-form';
import {
  CONTACT_INPUT,
  ProgramEditing,
  ProgramPlace,
  type ProgramRow,
  type TranslatedInput,
  buildProgramRows,
  emptyTabWords,
  destinationIndexForPlace,
  readInputValue,
} from './admin-programs.helpers';

/**
 * `/admin/programs` — the one place staff manage Positions/Courses/Events.
 * One page, one tab switcher (not three routes) since the three entities
 * share so much shape; list body is `ui-list-group`, status pickers are
 * segmented controls, and the create/edit surface is the house form sheet
 * (`ui-modal-sheet`, owner 2026-11-27): a large title, the shop's own
 * language first with the translation as a section, and the one answer —
 * «Запази» — in the dock. ✕ leaves without saving. Every word is the
 * catalogue's (`admin.programs.*`, OR-37).
 *
 * ORDER is not a field of the form: it is arranged in the list, as the
 * public pages show it (≙ `List` in edit mode with `.onMove`). «Подреди»
 * gives every row a handle — dragged, moved a place with the arrow keys,
 * or tapped for «Най-горе · Нагоре · Надолу · Най-долу» — and each move is
 * saved at once (`reorderPositions`, `reorderCourses`); «Готово» leaves.
 * A new position or course goes to the end of its list
 * (`ProgramsSystem.nextSortOrder`); an edit keeps the place it has. An
 * event's place is its date, so the events list is never arranged.
 *
 * The shops (OR-37, OR-42): an event is at one of the ACTIVE shops or at
 * none (`ui-choice-menu`, «Без конкретен салон» first), a role is open at
 * the shops its chips name or at every shop (none chosen). Both pickers
 * draw only on a known list with shops to tell apart
 * (`LocationScopeSystem.isMultiShop`) — or when the edited program holds a
 * stored shop the list does not: that id stays, as an extra option worded
 * hidden («Център (скрит)») or deleted («Изтрит салон») from one read of
 * it, and is never dropped silently. A hidden picker leaves the stored
 * value as it was.
 */
@Component({
  selector: 'lib-admin-programs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    UiHeaderProminenceDirective,
    UiPhoneField,
    UiTextEditor,
    SiteHeaderComponent,
    TranslocoDirective,
    UiButton,
    UiCheckList,
    UiChoiceMenu,
    UiEmptyState,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiMenu,
    UiMenuItem,
    UiMenuTrigger,
    UiModalSheet,
    UiNotice,
    UiPaddingDirective,
    UiPageActionBar,
    UiReorderHandle,
    UiReorderList,
    UiSectionHeader,
    UiSegmentedControl,
    UiSheetActionBar,
    UiStack,
    UiSwipeAction,
    UiSwipeActions,
    UiSwitch,
    UiTextDirective,
    UiTextField,
    UiVisuallyHiddenDirective,
  ],
  providers: [AdminProgramsStore],
  templateUrl: './admin-programs.html',
  styleUrl: './admin-programs.css',
  host: { class: 'lib-admin-programs', 'data-testid': 'admin-programs-page' },
})
export class AdminPrograms {
  protected readonly store = inject(AdminProgramsStore);
  private readonly title = inject(Title);
  private readonly transloco = inject(TranslocoService);
  private readonly reorderList = viewChild(UiReorderList);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The status dictionaries, for the segments — the template never spells a stored tag. */
  protected readonly PositionStatus = PositionStatus;
  protected readonly WorkplaceMode = WorkplaceMode;
  protected readonly EnrollmentStatus = EnrollmentStatus;
  /** The edit form's program kinds, for the template. */
  protected readonly ProgramEditing = ProgramEditing;
  /** The tabs, for the template's segments and `@case`s (never bare literals). */
  protected readonly ProgramsTab = ProgramsTab;
  protected readonly ProgramPlace = ProgramPlace;
  protected readonly ContactMethod = ContactMethod;
  /** How each method's field is typed. */
  protected readonly contactInput = CONTACT_INPUT;
  /** The glyph each method leads with — the public pages' own table. */
  protected readonly contactIcon = CONTACT_ICON;
  protected readonly defaultLanguage = DEFAULT_LOCALE;
  /** More than one language to switch between: with one there is no switcher. */
  protected readonly manyLanguages = Tag.values(Locale).length > 1;
  /** The country a phone number is read in until one is picked. */
  protected readonly defaultCountry = inject(AUTH_DEPLOYMENT_PORTS)
    .authDeployment.defaultCountry;

  protected readonly tab = signal<ProgramsTab>(ProgramsTab.Positions);
  /** The list is being arranged: rows show handles and do not open. */
  protected readonly arranging = signal(false);
  /** The row whose handle menu is open, by id. */
  protected readonly orderMenu = signal<string | null>(null);
  /** A row's quick change was refused: said under the list's tabs. */
  protected readonly quickFailed = signal(false);
  /** The last move could not be saved. */
  protected readonly orderFailed = signal(false);
  /** The last move in words, for a screen reader: «„Бръснар“ — място 2 от 5». */
  protected readonly orderAnnouncement = signal('');

  /** A move just made and still being saved: the order as arranged, ahead of the stored one. */
  private readonly positionOrder = signal<readonly Position[] | null>(null);
  private readonly courseOrder = signal<readonly Course[] | null>(null);

  /**
   * The language the catalogue has loaded, once it has: every word below is
   * built with `translate(…, lang)`, so no lookup inside a `computed` starts
   * a load.
   */
  private readonly loadedLang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  /** The data language a shop's name is read in — `bg` for every language but `en`. */
  private readonly locale = computed(() => localeFor(this.loadedLang()));
  /** The language the phone field names its countries in. */
  protected readonly phoneLocale = computed(
    () => this.loadedLang() ?? DEFAULT_LOCALE,
  );

  /** The lists the page draws: the arranged order while a move is saved, the stored one otherwise. */
  protected readonly positions = computed(
    () => this.positionOrder() ?? this.store.positions(),
  );
  protected readonly courses = computed(
    () => this.courseOrder() ?? this.store.courses(),
  );

  /** The list in view, as rows: each thing's title in the shop's language and its status. */
  protected readonly rows = computed((): readonly ProgramRow[] =>
    buildProgramRows(
      this.tab(),
      this.locale(),
      this.positions(),
      this.courses(),
      this.store.events(),
    ),
  );

  /** The list's test id, by tab — written out, never built from a stored tag. */
  protected readonly listTestId = computed(() => {
    const tab = this.tab();
    return tab === ProgramsTab.Positions
      ? 'admin-positions-list'
      : tab === ProgramsTab.Courses
        ? 'admin-courses-list'
        : 'admin-events-list';
  });

  /** The words for a tab whose list answered empty (`emptyTabWords`); `null` while there is a list to show. */
  protected readonly emptyWords = computed(() =>
    this.rows().length > 0
      ? null
      : emptyTabWords(this.tab(), {
          positions: this.store.positionsListed(),
          courses: this.store.coursesListed(),
          events: this.store.eventsListed(),
        }),
  );

  /**
   * The tab in view could not read its list: said, with «Опитай пак», in
   * place of a tab that would stand blank (neither a list nor its empty
   * state — the read never answered with one).
   */
  protected readonly readFailed = computed(() => {
    switch (this.tab()) {
      case ProgramsTab.Positions:
        return this.store.positionsFailed();
      case ProgramsTab.Courses:
        return this.store.coursesFailed();
      case ProgramsTab.Events:
        return this.store.eventsFailed();
    }
  });

  /** Is there an order to arrange: two or more positions or courses (an event's place is its date). */
  protected readonly canArrange = computed(() => {
    const tab = this.tab();
    if (tab === ProgramsTab.Positions) return this.positions().length > 1;
    if (tab === ProgramsTab.Courses) return this.courses().length > 1;
    return false;
  });

  private readonly form = createAdminProgramsForm({
    store: this.store,
    transloco: this.transloco,
    host: this.host,
    injector: this.injector,
    loadedLang: this.loadedLang,
    locale: this.locale,
    tab: this.tab,
    positions: this.positions,
    courses: this.courses,
  });

  // ── Sheet & form bindings ───────────────────────────────────────────────

  protected readonly editing = this.form.editing;
  protected readonly closing = this.form.closing;
  protected readonly saving = this.form.saving;
  protected readonly saveRefusals = this.form.saveRefusals;
  protected readonly language = this.form.language;
  protected readonly owedShown = this.form.owedShown;
  protected readonly programBody = this.form.programBody;
  protected readonly bodyReady = this.form.bodyReady;
  protected readonly positionTitle = this.form.positionTitle;
  protected readonly positionSummary = this.form.positionSummary;
  protected readonly positionStatus = this.form.positionStatus;
  protected readonly positionWorkplace = this.form.positionWorkplace;
  protected readonly positionShopsShown = this.form.positionShopsShown;
  protected readonly shopsLimited = this.form.shopsLimited;
  protected readonly shopsOwedShown = this.form.shopsOwedShown;
  protected readonly positionShopIds = this.form.positionShopIds;
  protected readonly contacts = this.form.contacts;
  protected readonly contactsLeft = this.form.contactsLeft;
  protected readonly contactMenu = this.form.contactMenu;
  protected readonly contactsOwedShown = this.form.contactsOwedShown;
  protected readonly courseTitle = this.form.courseTitle;
  protected readonly courseDescription = this.form.courseDescription;
  protected readonly courseEnrollmentStatus = this.form.courseEnrollmentStatus;
  protected readonly courseStartsLabel = this.form.courseStartsLabel;
  protected readonly eventTitle = this.form.eventTitle;
  protected readonly eventDescription = this.form.eventDescription;
  protected readonly eventStartsAt = this.form.eventStartsAt;
  protected readonly eventLocationId = this.form.eventLocationId;
  protected readonly eventShopMenu = this.form.eventShopMenu;
  protected readonly shopsShown = this.form.shopsShown;
  protected readonly shopChoices = this.form.shopChoices;
  protected readonly eventShopOptions = this.form.eventShopOptions;
  protected readonly eventShopLabel = this.form.eventShopLabel;
  protected readonly saveError = this.form.saveError;
  protected readonly sheetTitle = this.form.sheetTitle;
  protected readonly shopOptions = this.form.shopOptions;
  protected readonly shopsSelected = this.form.shopsSelected;
  protected readonly shopsSummary = this.form.shopsSummary;
  protected readonly translatedInputs = this.form.translatedInputs;
  protected readonly owedLanguages = this.form.owedLanguages;
  protected readonly languageSegments = this.form.languageSegments;
  protected readonly bodyHintKey = this.form.bodyHintKey;
  protected readonly editorWords = this.form.editorWords;
  protected readonly owedNotice = this.form.owedNotice;
  protected readonly uploadImage = this.form.uploadImage;

  constructor() {
    this.transloco
      .selectTranslate('admin.programs.documentTitle')
      .pipe(takeUntilDestroyed())
      .subscribe((title: string) => this.title.setTitle(title));
  }

  protected setTab(next: ProgramsTab): void {
    this.tab.set(next);
    this.closed();
    this.stopArranging();
  }

  protected startArranging(): void {
    this.arranging.set(true);
    this.orderFailed.set(false);
  }

  protected stopArranging(): void {
    this.arranging.set(false);
    this.orderMenu.set(null);
    this.orderAnnouncement.set('');
  }

  /** The handle's menu: a place by name, turned into the move it means. */
  protected placeRow(from: number, place: ProgramPlace, count: number): void {
    // Through the list, so a pick from the menu glides as a drag does.
    this.reorderList()?.move(
      from,
      destinationIndexForPlace(from, place, count),
    );
  }

  /**
   * A row's quick action, by the list in view. A role's status or a
   * course's enrolment is turned over and saved at once — the live list
   * shows the new word when the store answers, and a refused save says so
   * with nothing changed. An event opens the editor on a COPY of itself:
   * nothing is written until that sheet's «Запази», which saves a new one.
   */
  protected async runQuick(id: string): Promise<void> {
    const tab = this.tab();
    this.quickFailed.set(false);
    if (tab === ProgramsTab.Positions) {
      const position = this.positions().find((entry) => entry.id === id);
      if (position === undefined) return;
      const saved = await this.store.togglePositionStatus(position);
      if (!saved.ok) this.quickFailed.set(true);
    } else if (tab === ProgramsTab.Courses) {
      const course = this.courses().find((entry) => entry.id === id);
      if (course === undefined) return;
      const saved = await this.store.toggleCourseEnrollment(course);
      if (!saved.ok) this.quickFailed.set(true);
    } else {
      const event = this.store.events().find((entry) => entry.id === id);
      if (event === undefined) return;
      this.startEditEvent(event);
      // The same fields, no source: the sheet is a new event's.
      this.editing.set({ programEditing: ProgramEditing.Event, source: null });
    }
  }

  /**
   * One move, however it was made: the list shows it at once, the changed
   * places are saved, and a refused save puts the stored order back and
   * says so.
   */
  protected async moveRow(move: UiReorderMove): Promise<void> {
    this.orderMenu.set(null);
    this.orderFailed.set(false);
    if (this.tab() === ProgramsTab.Positions) {
      const next = ProgramsSystem.moved(this.positions(), move.from, move.to);
      this.positionOrder.set(next);
      this.announceMove(next[move.to]?.title[this.locale()], move.to, next);
      const saved = await this.store.reorderPositions(next);
      if (this.positionOrder() === next) this.positionOrder.set(null);
      if (!saved.ok) this.orderFailed.set(true);
    } else if (this.tab() === ProgramsTab.Courses) {
      const next = ProgramsSystem.moved(this.courses(), move.from, move.to);
      this.courseOrder.set(next);
      this.announceMove(next[move.to]?.title[this.locale()], move.to, next);
      const saved = await this.store.reorderCourses(next);
      if (this.courseOrder() === next) this.courseOrder.set(null);
      if (!saved.ok) this.orderFailed.set(true);
    }
  }

  private announceMove(
    name: string | undefined,
    to: number,
    list: readonly unknown[],
  ): void {
    const lang = this.loadedLang();
    if (name === undefined || lang === null) return;
    this.orderAnnouncement.set(
      this.transloco.translate(
        'admin.programs.order.moved',
        { name, place: to + 1, count: list.length },
        lang,
      ),
    );
  }

  /**
   * A segmented control answers with the id it was handed; each is matched
   * back to its dictionary, so a stored tag is never a cast string.
   */
  protected pickTab(id: string): void {
    const next = Object.values(ProgramsTab).find((tab) => tab === id);
    if (next !== undefined) this.setTab(next);
  }

  protected setPositionOpen(open: boolean): void {
    this.form.setPositionOpen(open);
  }

  protected pickWorkplace(id: string): void {
    this.form.pickWorkplace(id);
  }

  protected pickEnrollmentStatus(id: string): void {
    this.form.pickEnrollmentStatus(id);
  }

  protected startCreate(): void {
    this.form.startCreate();
  }

  protected addContact(method: ContactMethod): void {
    this.form.addContact(method);
  }

  protected setContact(method: ContactMethod, contactValue: string): void {
    this.form.setContact(method, contactValue);
  }

  protected removeContact(method: ContactMethod): void {
    this.form.removeContact(method);
  }

  protected owesContact(contact: ProgramContact): boolean {
    return this.form.owesContact(contact);
  }

  protected openRow(id: string): void {
    this.form.openRow(id);
  }

  protected startEditPosition(position: Position): void {
    this.form.startEditPosition(position);
  }

  protected startEditCourse(course: Course): void {
    this.form.startEditCourse(course);
  }

  protected startEditEvent(event: ShopEvent): void {
    this.form.startEditEvent(event);
  }

  protected cancelEdit(): void {
    this.form.cancelEdit();
  }

  protected closed(): void {
    this.form.closed();
  }

  protected pickShops(ids: readonly string[]): void {
    this.form.pickShops(ids);
  }

  protected pickLanguage(id: string): void {
    this.form.pickLanguage(id);
  }

  protected typeText(input: TranslatedInput, event: Event): void {
    this.form.typeText(input, event);
  }

  protected typeRich(input: TranslatedInput, markdown: string): void {
    this.form.typeRich(input, markdown);
  }

  protected owes(input: TranslatedInput): boolean {
    return this.form.owes(input);
  }

  protected copyFromDefault(): void {
    this.form.copyFromDefault();
  }

  protected save(): Promise<void> {
    return this.form.save();
  }

  protected inputValue(event: Event): string {
    return readInputValue(event);
  }
}
