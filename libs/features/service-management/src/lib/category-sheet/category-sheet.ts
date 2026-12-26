import { NgTemplateOutlet } from '@angular/common';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
} from '@creativo/ui/layout-and-organization';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CatalogEdit,
  type CatalogCall,
  LocalizedText,
} from '@creativo/domains/catalog/components';
import type { ServiceCategory } from '@creativo/domains/catalog/entities';
import {
  loadedLanguage,
  translateCodedError,
} from '@creativo/infrastructure/i18n/angular';
import { localeFor } from '@creativo/infrastructure/i18n';
import { wordServerRefusal } from '@creativo/features/wording';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiModalSheet,
  UiSheetLeading,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';

import {
  UiForegroundStyleDirective,
  UiTextDirective,
  UiControlSizeDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/foundations';

import { AdminServicesStore } from '../admin-services.store';
import { CatalogueText } from '../catalogue-text/catalogue-text';
import { languageNames } from '../catalogue-text/catalogue-text.presenter';
import type {
  CatalogueTextField,
  CatalogueTextTyped,
} from '../catalogue-text/catalogue-text.vm';

/**
 * THE CATEGORY SHEET — a category added or renamed in the house form
 * sheet: its name one language at a time, a dot on each that still owes
 * it and a save stopped until none does, and «Запази» in the dock — from the
 * page, or stacked on the service sheet from its category menu, which
 * takes the category it adds (`saved`). A
 * stored category also offers «Изтрий категорията», which the callable
 * refuses while any service — archived ones too — is filed under it
 * (`CATALOG_CATEGORY_IN_USE`): the sheet then says to move them first.
 */
@Component({
  selector: 'lib-category-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSheetHeadline,
    UiSheetLeading,
    UiLabel,
    NgTemplateOutlet,
    TranslocoDirective,
    UiButton,
    UiControlSizeDirective,
    UiForegroundStyleDirective,
    UiHeaderProminenceDirective,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiNotice,
    UiSectionFooter,
    UiSheetActionBar,
    UiStack,
    UiTextDirective,
    CatalogueText,
  ],
  templateUrl: './category-sheet.html',
  styleUrl: '../catalogue-sheet.css',
})
export class CategorySheet {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  /** The category renamed, or `null` for a new one. */
  readonly category = input.required<ServiceCategory | null>();
  /** A new category was saved: the sheet it was opened from may take it. */
  readonly saved = output<void>();
  /** The sheet finished closing: the page lets it go. */
  readonly closed = output<void>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly pageLocale = computed(() => localeFor(this.lang()));

  protected readonly closing = signal(false);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly name = linkedSignal(
    () => this.category()?.name ?? LocalizedText.blank(),
  );
  /** The name in every language: owed in each. */
  protected readonly wordFields = computed(
    (): readonly CatalogueTextField[] => [
      {
        id: 'name',
        label: this.translate('admin.services.category.name'),
        add: null,
        multiline: false,
        required: true,
        text: this.name(),
      },
    ],
  );
  /** The languages a save would still be refused for. */
  protected readonly owed = computed(() =>
    LocalizedText.owedLocales(this.wordFields()),
  );
  /** A save was stopped for what is owed: the notice and the field say so. */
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
  protected readonly title = computed(() => {
    const category = this.category();
    return category === null ? null : category.name[this.pageLocale()];
  });

  /** The name typed in one language. */
  protected typeName({ locale, text }: CatalogueTextTyped): void {
    this.name.update((name) => LocalizedText.with(name, locale, text));
  }

  protected async save(): Promise<void> {
    // A translation is owed: nothing is sent; the sheet turns to it.
    if (this.owed().length > 0) {
      this.owedRefused.set(true);
      this.refusal.set(null);
      this.text()?.showOwed();
      return;
    }
    const category = this.category();
    await this.send(
      category === null
        ? { catalogEdit: CatalogEdit.AddCategory, categoryName: this.name() }
        : {
            catalogEdit: CatalogEdit.RenameCategory,
            serviceCategoryId: category.id,
            categoryName: this.name(),
          },
    );
  }

  protected async remove(): Promise<void> {
    const category = this.category();
    if (category === null) return;
    await this.send({
      catalogEdit: CatalogEdit.RemoveCategory,
      serviceCategoryId: category.id,
    });
  }

  private async send(request: CatalogCall.Request): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.refusal.set(null);
    const answer = await this.store.edit(request);
    this.saving.set(false);
    if (answer.ok) {
      if (request.catalogEdit === CatalogEdit.AddCategory) this.saved.emit();
      this.closing.set(true);
      return;
    }
    this.refusal.set(
      wordServerRefusal(answer.error, (code, params) =>
        translateCodedError(this.transloco, { ...params, errorCode: code }),
      ) ?? this.transloco.translate('admin.services.saveFailed'),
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

  protected dismiss(): void {
    if (this.saving()) return;
    this.closing.set(true);
  }

  protected finished(): void {
    this.closed.emit();
  }
}
