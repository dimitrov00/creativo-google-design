import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CatalogEdit,
  type CatalogCall,
  ServiceVariant,
  type VariantDraft,
} from '@core/components';
import type { Service } from '@core/entities';
import {
  Locale,
  PriceCents,
  type ServiceVariantId,
  Tag,
} from '@core/primitives';
import { CatalogEditSystem } from '@core/systems';
import {
  DEFAULT_LOCALE,
  intlLocaleOf,
  loadedLanguage,
  localeFor,
  pluralForm,
  translateCodedError,
  wordServerRefusal,
} from '@creativo/infrastructure/i18n';
import { UiButton } from '@creativo/ui/button';
import {
  UiModalSheet,
  UiSegmentedControl,
  UiTextField,
  UiUnitField,
  parseAmountFigure,
  type UiSegment,
} from '@creativo/ui/controls';
import { UiStack } from '@creativo/ui/layout';
import {
  UiAlert,
  type UiAlertAction,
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

/** The removal question's answers — the field `id` of its actions. */
const RemoveAnswer = {
  Remove: 'REMOVE',
  Keep: 'KEEP',
} as const;

/**
 * THE VARIANT SHEET — one variant of a service added or changed, stacked
 * on the service sheet (`docs/designs/catalogue-editor.md` «Variants»): its
 * name one language at a time, its own terms as a settings list, and ONE
 * answer, «Запази», in the dock. The price is in the service's currency.
 *
 * A stored variant also offers «Премахни варианта», asked first: the
 * question says how many barbers lose their own price for it with it, and
 * that booked visits keep it. Nothing is judged here: the callable's
 * `CatalogEditSystem` refuses what it refuses, and the sheet words the
 * refusal (`errors.<errorCode>`).
 */
@Component({
  selector: 'lib-variant-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiAlert,
    UiButton,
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
    UiTextDirective,
    UiTextField,
    UiUnitField,
  ],
  templateUrl: './variant-sheet.html',
  styleUrl: '../catalogue-sheet.css',
})
export class VariantSheet {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  /** The stored service the variant belongs to, as it stands now. */
  readonly service = input.required<Service>();
  /** The variant changed, or `null` for a new one. */
  readonly variantId = input.required<ServiceVariantId | null>();
  /** The sheet finished closing: the section lets it go. */
  readonly closed = output<void>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  /** The `Intl` locale figures are written in. */
  protected readonly figureLang = computed(() =>
    intlLocaleOf(this.lang() ?? DEFAULT_LOCALE),
  );
  private readonly pageLocale = computed(() => localeFor(this.lang()));

  protected readonly closing = signal(false);
  protected readonly saving = signal(false);
  /** Why the last save was refused, worded; `null` while none was. */
  protected readonly refusal = signal<string | null>(null);
  /** The removal question is up. */
  protected readonly asking = signal(false);
  protected readonly language = signal<Locale>(DEFAULT_LOCALE);

  /** The variant as stored; `null` for a new one. */
  protected readonly variant = computed(() => {
    const id = this.variantId();
    return id === null
      ? null
      : ServiceVariant.find(this.service().variants, id);
  });

  /**
   * The form, seeded ONCE from the variant — or, for a new one, from the
   * service's own terms — so a live change to the service never resets
   * what is being typed.
   */
  protected readonly draft = linkedSignal((): VariantDraft => {
    const id = this.variantId();
    return untracked(() => {
      const service = this.service();
      const variant =
        id === null ? null : ServiceVariant.find(service.variants, id);
      return variant === null
        ? CatalogEditSystem.newVariantDraft(service)
        : CatalogEditSystem.variantDraftOf(variant);
    });
  });

  protected readonly languageSegments = computed((): readonly UiSegment[] =>
    Tag.values(Locale).map((entry) => ({
      id: entry,
      label: ENDONYM[entry],
      testId: `services-variant-language-${entry}`,
    })),
  );
  protected readonly manyLanguages = Tag.values(Locale).length > 1;

  protected readonly title = computed(() => {
    const variant = this.variant();
    return variant === null ? null : variant.name[this.pageLocale()];
  });

  /** The figures as the fields show them: «34,00», «45». */
  protected readonly priceText = computed(() => {
    const cents = PriceCents.of(this.draft().priceCents);
    return cents.ok
      ? formatCentsFigure(
          cents.value,
          this.service().currency,
          this.figureLang(),
        )
      : '';
  });
  protected readonly priceUnit = computed(() =>
    formatCurrencyUnit(this.service().currency, this.figureLang()),
  );

  /** How many barbers price this variant with an override of their own. */
  private readonly overrides = computed(() => {
    const id = this.variantId();
    return id === null ? 0 : CatalogEditSystem.overridesOf(this.service(), id);
  });
  /** What removing it takes with it, worded: the overrides, or none. */
  protected readonly removeMessage = computed(() => {
    const count = this.overrides();
    if (this.lang() === null) return '';
    return count === 0
      ? this.transloco.translate('admin.services.variant.removeBare')
      : this.transloco.translate(
          `admin.services.variant.removeLosing.${pluralForm(count, this.figureLang())}`,
          { count },
        );
  });
  /** The question's answers: the destructive one, and the safe one last, bold. */
  protected readonly removeActions = computed((): readonly UiAlertAction[] => {
    if (this.lang() === null) return [];
    return [
      {
        id: RemoveAnswer.Remove,
        label: this.transloco.translate('admin.services.variant.removeConfirm'),
        role: 'destructive',
        testId: 'services-variant-remove-confirm',
      },
      {
        id: RemoveAnswer.Keep,
        label: this.transloco.translate('admin.services.variant.keep'),
        role: 'cancel',
        defaultAction: true,
        testId: 'services-variant-remove-keep',
      },
    ];
  });

  protected pickLanguage(id: string): void {
    const next = Tag.values(Locale).find((entry) => entry === id);
    if (next !== undefined) this.language.set(next);
  }

  protected typeName(event: Event): void {
    const language = this.language();
    const text = inputValue(event);
    this.draft.update((draft) => ({
      ...draft,
      variantName: { ...draft.variantName, [language]: text },
    }));
  }

  /** A typed price: kept when it reads as money, else the field springs back. */
  protected setPrice(typed: string): void {
    const cents = parseAmountFigure(typed, 2);
    if (cents !== null) {
      this.draft.update((draft) => ({ ...draft, priceCents: cents }));
    }
  }

  /** A typed time: kept when it is whole minutes, else the field springs back. */
  protected setMinutes(
    field: 'durationMinutes' | 'setupMinutes' | 'cleanupMinutes',
    typed: string,
  ): void {
    const minutes = parseAmountFigure(typed, 0);
    if (minutes !== null) {
      this.draft.update((draft) => ({ ...draft, [field]: minutes }));
    }
  }

  protected async save(): Promise<void> {
    const service = this.service();
    const draft = { ...this.draft(), currency: service.currency };
    const variantId = this.variantId();
    await this.send(
      variantId === null
        ? {
            catalogEdit: CatalogEdit.AddVariant,
            serviceId: service.id,
            ...draft,
          }
        : {
            catalogEdit: CatalogEdit.ChangeVariant,
            serviceId: service.id,
            variantId,
            ...draft,
          },
    );
  }

  /** The removal question answered: removed only on «Премахни». */
  protected async answer(id: string): Promise<void> {
    this.asking.set(false);
    const variantId = this.variantId();
    if (id !== RemoveAnswer.Remove || variantId === null) return;
    await this.send({
      catalogEdit: CatalogEdit.RemoveVariant,
      serviceId: this.service().id,
      variantId,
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
