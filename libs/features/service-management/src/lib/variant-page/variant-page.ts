import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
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
  ServiceVariant,
  type VariantDraft,
} from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ServiceVariantId } from '@creativo/domains/foundation/primitives';
import { CatalogEditSystem } from '@creativo/domains/catalog/systems';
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
  UiMenuTrigger,
} from '@creativo/ui/menus-and-actions';
import { UiChoiceTiles } from '@creativo/ui/selection-and-input';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
} from '@creativo/ui/layout-and-organization';

import {
  UiAlert,
  UiNotice,
  UiSheetHeadline,
  type UiAlertAction,
} from '@creativo/ui/presentation';
import {
  UiTextDirective,
  UiControlSizeDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/foundations';

import { AdminServicesStore } from '../admin-services.store';
import {
  CatalogueTerms,
  type CatalogueMinutes,
} from '../catalogue-terms/catalogue-terms';
import { CatalogueText } from '../catalogue-text/catalogue-text';
import { languageNames } from '../catalogue-text/catalogue-text.presenter';
import type {
  CatalogueTextField,
  CatalogueTextTyped,
} from '../catalogue-text/catalogue-text.vm';
import {
  NO_VARIANT_ICON,
  pickedVariantIcon,
  variantIconTile,
  variantIconTiles,
} from './variant-icon.presenter';

/** The removal question's answers — the field `id` of its actions. */
const RemoveAnswer = {
  Remove: 'REMOVE',
  Keep: 'KEEP',
} as const;

/**
 * THE VARIANT PAGE — one variant of a service added or changed, pushed
 * inside the service sheet (owner, 2026-12-18: «adding a variant also should
 * be in a page in the sheet … like it is in appointment details sheet for
 * adding service»): its name one language at a time, its translations a
 * page further in; its icon or none, a tile beside the name that opens a
 * grid of icons, the way Microsoft Calendar gives an event one (owner,
 * 2026-12-18); then its terms — the
 * SAME price, time and chair fold as the service's (`lib-catalogue-terms`),
 * in the service's currency.
 *
 * The sheet draws the page's way back in its bar and its one act in its
 * dock: `save()` writes the variant on its own (ADD_VARIANT /
 * CHANGE_VARIANT) and says `done`, and the sheet pops back to the service.
 * A stored variant also offers «Премахни варианта», asked first: the
 * question says how many barbers lose their own price for it, and that
 * booked visits keep it. Nothing is judged here: the callable's
 * `CatalogEditSystem` refuses what it refuses, and the page words it.
 */
@Component({
  selector: 'lib-variant-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslocoDirective,
    UiAlert,
    UiButton,
    UiChoiceTiles,
    UiControlSizeDirective,
    UiHeaderProminenceDirective,
    UiListGroup,
    UiLabel,
    UiListRow,
    UiMenu,
    UiMenuTrigger,
    UiNotice,
    UiSectionFooter,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
    CatalogueTerms,
    CatalogueText,
  ],
  templateUrl: './variant-page.html',
  styleUrl: '../catalogue-sheet.css',
  host: { class: 'lib-variant-page' },
})
export class VariantPage {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  /** The stored service the variant belongs to, as it stands now. */
  readonly service = input.required<Service>();
  /** The variant changed, or `null` for a new one. */
  readonly variantId = input.required<ServiceVariantId | null>();
  /** Saved or removed: the sheet goes back to the service. */
  readonly done = output<void>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly figureLang = computed(() =>
    intlLocaleOf(this.lang() ?? DEFAULT_LOCALE),
  );
  private readonly pageLocale = computed(() => localeFor(this.lang()));

  private readonly saving = signal(false);
  /** A write on its way: the dock's act waits, the figures hold still. */
  readonly busy = this.saving.asReadonly();
  /** Why the last save was refused, worded; `null` while none was. */
  protected readonly refusal = signal<string | null>(null);
  /** The removal question is up. */
  protected readonly asking = signal(false);
  /** A save was stopped for what is owed: the notice and the field say so. */
  protected readonly owedRefused = signal(false);
  /** The words' component: its translations' page, pushed further in. */
  protected readonly text = viewChild(CatalogueText);
  /** The icon tile, which the keyboard returns to once a pick closes the grid. */
  private readonly iconTrigger = viewChild('iconTrigger', { read: ElementRef });
  private readonly injector = inject(Injector);
  /** The name's translations are pushed, in place of this page. */
  readonly translating = signal(false);
  /** The grid of icons hangs from the tile. */
  protected readonly iconMenu = signal(false);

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

  /** The name in every language: owed in each. */
  protected readonly wordFields = computed(
    (): readonly CatalogueTextField[] => [
      {
        id: 'name',
        label: this.translate('admin.services.service.name'),
        add: null,
        multiline: false,
        required: true,
        text: this.draft().variantName,
      },
    ],
  );
  /** The grid of icons: «Без икона», then the set, each its glyph and word. */
  protected readonly iconTiles = computed(() =>
    variantIconTiles((key) => this.translate(key)),
  );
  /** The tile beside the name: the icon's glyph, or the plus, and its name. */
  protected readonly iconTile = computed(() =>
    variantIconTile(this.draft().variantIcon, (key) => this.translate(key)),
  );
  /** The tile the grid reads chosen: the draft's icon, or «Без икона». */
  protected readonly iconChoice = computed(
    () => this.draft().variantIcon ?? NO_VARIANT_ICON,
  );

  /** The languages a save would still be refused for. */
  protected readonly owed = computed(() =>
    LocalizedText.owedLocales(this.wordFields()),
  );

  /** What a stopped save is still owed, worded; `null` once nothing is. */
  protected readonly owedNotice = computed((): string | null => {
    const owed = this.owed();
    if (!this.owedRefused() || owed.length === 0) return null;
    return this.translate('admin.services.translation.owed', {
      languages: languageNames(owed),
    });
  });

  /** The page's name: the variant's, else «Нов вариант» — the bar's too. */
  readonly heading = computed(() => {
    const variant = this.variant();
    return variant === null
      ? this.translate('admin.services.variant.new')
      : variant.name[this.pageLocale()];
  });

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

  /** The name typed in one language. */
  protected typeName({ locale, text }: CatalogueTextTyped): void {
    this.draft.update((draft) => ({
      ...draft,
      variantName: LocalizedText.with(draft.variantName, locale, text),
    }));
  }

  /**
   * An icon chosen, or «Без икона» — by a press, or by the arrow keys,
   * which move the choice through the grid as through any radio group.
   */
  protected pickIcon(id: string): void {
    this.draft.update((draft) => ({
      ...draft,
      variantIcon: pickedVariantIcon(id),
    }));
  }

  /**
   * A tile PRESSED (a pointer, or Return or Space on it) closes the grid on
   * its choice, and the keyboard returns to the tile beside the name once
   * the grid is gone (the date pill's way: a tile is no menu item, so the
   * menu does not hand it back itself). The arrows only move the choice,
   * and the grid stays up for the next.
   */
  protected closeIconsOnPress(event: Event): void {
    const pressed =
      event.target instanceof Element &&
      event.target.closest('[role="radio"]') !== null;
    if (!pressed) return;
    this.iconMenu.set(false);
    afterNextRender(
      () =>
        (this.iconTrigger()?.nativeElement as HTMLElement | undefined)?.focus({
          preventScroll: true,
        }),
      { injector: this.injector },
    );
  }

  protected setPrice(cents: number): void {
    this.draft.update((draft) => ({ ...draft, priceCents: cents }));
  }

  protected setMinutes({ field, minutes }: CatalogueMinutes): void {
    this.draft.update((draft) =>
      field === 'duration'
        ? { ...draft, durationMinutes: minutes }
        : field === 'setup'
          ? { ...draft, setupMinutes: minutes }
          : { ...draft, cleanupMinutes: minutes },
    );
  }

  /** The bar's ‹ while the translations are pushed. */
  closeTranslations(): void {
    this.text()?.closeTranslations();
  }

  /** The dock's ✓ while the translations are pushed. */
  applyTranslations(): void {
    this.text()?.applyTranslations();
  }

  /** The dock's act: the variant written on its own. */
  async save(): Promise<void> {
    // A translation is owed: nothing is sent; the page turns to it.
    if (this.owed().length > 0) {
      this.owedRefused.set(true);
      this.refusal.set(null);
      this.text()?.showOwed();
      return;
    }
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
      this.done.emit();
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
}
