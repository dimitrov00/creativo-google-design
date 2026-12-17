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
import { CatalogEdit, type CatalogCall, LocalizedText } from '@core/components';
import type { ServiceCategory } from '@core/entities';
import { Locale, Tag } from '@core/primitives';
import {
  DEFAULT_LOCALE,
  loadedLanguage,
  localeFor,
  translateCodedError,
  wordServerRefusal,
} from '@creativo/infrastructure/i18n';
import { UiButton } from '@creativo/ui/button';
import {
  UiModalSheet,
  UiSegmentedControl,
  UiTextField,
  type UiSegment,
} from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import {
  UiListGroup,
  UiListRow,
  UiNotice,
  UiSectionFooter,
  UiSheetActionBar,
} from '@creativo/ui/patterns';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiHeaderProminenceDirective } from '@creativo/ui/environment';
import { AdminServicesStore } from '../admin-services.store';
import { ENDONYM, inputValue } from '../catalogue-form';

/**
 * THE CATEGORY SHEET — a category added or renamed in the house form
 * sheet: its name one language at a time and «Запази» in the dock. A
 * stored category also offers «Изтрий категорията», which the callable
 * refuses while any service — archived ones too — is filed under it
 * (`CATALOG_CATEGORY_IN_USE`): the sheet then says to move them first.
 */
@Component({
  selector: 'lib-category-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiHeaderProminenceDirective,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiNotice,
    UiSectionFooter,
    UiSegmentedControl,
    UiSheetActionBar,
    UiStack,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './category-sheet.html',
  styleUrl: '../catalogue-sheet.css',
})
export class CategorySheet {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  /** The category renamed, or `null` for a new one. */
  readonly category = input.required<ServiceCategory | null>();
  /** The sheet finished closing: the page lets it go. */
  readonly closed = output<void>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly pageLocale = computed(() => localeFor(this.lang()));

  protected readonly closing = signal(false);
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly language = signal<Locale>(DEFAULT_LOCALE);
  protected readonly name = linkedSignal(
    () => this.category()?.name ?? LocalizedText.blank(),
  );
  protected readonly manyLanguages = Tag.values(Locale).length > 1;
  protected readonly languageSegments = computed((): readonly UiSegment[] =>
    Tag.values(Locale).map((entry) => ({
      id: entry,
      label: ENDONYM[entry],
      testId: `services-category-language-${entry}`,
    })),
  );
  protected readonly title = computed(() => {
    const category = this.category();
    return category === null ? null : category.name[this.pageLocale()];
  });

  protected pickLanguage(id: string): void {
    const next = Tag.values(Locale).find((entry) => entry === id);
    if (next !== undefined) this.language.set(next);
  }

  protected typeName(event: Event): void {
    const language = this.language();
    const text = inputValue(event);
    this.name.update((name) => ({ ...name, [language]: text }));
  }

  protected async save(): Promise<void> {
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
      this.closing.set(true);
      return;
    }
    this.refusal.set(
      wordServerRefusal(answer.error, (code, params) =>
        translateCodedError(this.transloco, { ...params, errorCode: code }),
      ) ?? this.transloco.translate('admin.services.saveFailed'),
    );
  }

  protected dismiss(): void {
    if (this.saving()) return;
    this.closing.set(true);
  }

  protected finished(): void {
    this.closed.emit();
  }
}
