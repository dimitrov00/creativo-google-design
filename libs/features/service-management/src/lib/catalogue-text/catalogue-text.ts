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
  model,
  output,
  signal,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import { LocalizedText } from '@creativo/domains/catalog/components';
import { Locale, Tag } from '@creativo/domains/foundation/primitives';
import { loadedLanguage } from '@creativo/infrastructure/i18n/angular';
import { localeFor } from '@creativo/infrastructure/i18n';
import { UiTextField } from '@creativo/ui/selection-and-input';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiTextDirective,
  UiControlSizeDirective,
  UiHeaderProminenceDirective,
} from '@creativo/ui/foundations';
import {
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';
import { UiNotice, UiSheetHeadline } from '@creativo/ui/presentation';
import { UiStatusIndicator } from '@creativo/ui/status';

import { inputValue } from '../catalogue-form';
import { languageNames } from './catalogue-text.presenter';
import type {
  CatalogueTextField,
  CatalogueTextTyped,
} from './catalogue-text.vm';

/** A field, in a language. */
type FieldIn = { readonly id: string; readonly locale: Locale };

/**
 * THE CATALOGUE'S WORDS, IN THE LANGUAGE THE SHEET SPEAKS, AND THEIR
 * TRANSLATIONS A ROW AWAY (owner, 2026-12-18: «choose the main language …
 * based on the locale chosen for the user and then … under the regular name
 * and description … translations >», after a language switch, then a
 * language menu over the fields, both read as picking the language to use).
 *
 * The fields are written in the admin's own language (the page's), with
 * nothing to pick above them. Under them one row, «文A Преводи», names the
 * other languages — and, once anything is written, says in the warning tone
 * which of them still miss their words. It pushes the translations' PAGE
 * inside this sheet, as the visit sheet pushes «Добави услуга» and
 * «Отстъпка» (owner, 2026-12-18: «the same as in appointment details»):
 * every language alike under a heading with the 文A glyph, the sheet's own
 * first (the same words as the fields under the title, there to mend a
 * slip), each heading wearing the warning triangle while its language
 * misses its words. The page keeps what is typed on it to itself: the
 * dock's ✓ hands it to the sheet (`applyTranslations`) and the bar's ‹
 * leaves without it (`closeTranslations`) — the visit sheet's service
 * picks', the sheet's «Запази» still the one write.
 *
 * WHAT IS STILL OWED IS KEPT (owner, 2026-12-18: «form should not be
 * submitted when there is no translation»): the sheet asks
 * `LocalizedText.owedLocales`, stops a save that would be refused and asks
 * here (`showOwed`) to take the caret to the first word missing — in its own
 * fields, or on the translations' page, pushed at that field. The
 * fields that miss a word then say so (`uiInvalid`). Nothing is judged here.
 */
/** Words in some language: a field is no longer untouched. */
function written(field: CatalogueTextField): boolean {
  return Tag.values(Locale).some(
    (locale) => LocalizedText.pick(field.text, locale).trim().length > 0,
  );
}

@Component({
  selector: 'lib-catalogue-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    UiControlSizeDirective,
    UiForegroundStyleDirective,
    UiHeaderProminenceDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiNotice,
    UiSectionFooter,
    UiSectionHeader,
    UiSheetHeadline,
    UiStack,
    UiStatusIndicator,
    UiTextDirective,
    UiTextField,
  ],
  templateUrl: './catalogue-text.html',
  styleUrl: '../catalogue-sheet.css',
  host: { class: 'lib-catalogue-text' },
})
export class CatalogueText {
  private readonly transloco = inject(TranslocoService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** The fields, with what is typed in every language. */
  readonly fields = input.required<readonly CatalogueTextField[]>();
  /** The languages still owed something — the sheet's to decide. */
  readonly owed = input.required<readonly Locale[]>();
  /** A save was stopped for what is owed: the fields that owe it say so. */
  readonly refused = input(false);
  /** The ids' and test ids' stem: `services-service`. */
  readonly testIdPrefix = input.required<string>();
  /** A save is on its way: the fields hold still. */
  readonly readonly = input(false);
  /** The first field takes the focus as the sheet opens. */
  readonly autofocus = input(false);
  /**
   * What stands at the first field's leading edge, in the sheet's own
   * language — a variant's icon beside its name, as Microsoft Calendar
   * stands an event's beside its title. Lined up with the field, not its
   * caption; the translations' page draws the fields without it.
   */
  readonly leading = input<TemplateRef<unknown> | null>(null);
  /** A field typed in a language. */
  readonly typed = output<CatalogueTextTyped>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  /** The language the sheet speaks — the page's, the admin's own. */
  protected readonly main = computed(() => localeFor(this.lang()));
  /** Every other language, in the translations' sheet. */
  protected readonly others = computed(() =>
    Tag.values(Locale).filter((locale) => locale !== this.main()),
  );
  /** Every language the translations' sheet lists: its own first. */
  protected readonly languages = computed(() => [
    this.main(),
    ...this.others(),
  ]);

  /** The translations' page is pushed: the sheet draws `translationsPage`
   *  in place of its form, its ‹ in the bar and the page's ✓ in the dock. */
  readonly translating = model(false);
  /** The page itself, for the sheet to draw (`*ngTemplateOutlet`). */
  readonly translationsPage =
    viewChild.required<TemplateRef<unknown>>('translationsPage');
  /** Where the form was scrolled when the page was pushed: ‹ lands there. */
  private returnScrollTop = 0;

  /** What is typed on the page, by field and language, until its ✓ hands
   *  it to the sheet — only that, so nothing else is written back; `null`
   *  while the page is not pushed. */
  private readonly staged = signal<ReadonlyMap<
    string,
    ReadonlyMap<Locale, string>
  > | null>(null);
  /** The fields as they read where they are typed: the sheet's words with
   *  the page's over them while it is pushed. */
  private readonly current = computed((): readonly CatalogueTextField[] => {
    const staged = this.staged();
    if (staged === null) return this.fields();
    return this.fields().map((field) => {
      const typed = staged.get(field.id);
      if (typed === undefined) return field;
      let text = field.text;
      for (const [locale, value] of typed) {
        text = LocalizedText.with(text, locale, value);
      }
      return { ...field, text };
    });
  });
  /** The languages the words where they are typed still owe. */
  private readonly owedHere = computed(() =>
    this.staged() === null
      ? this.owed()
      : LocalizedText.owedLocales(this.current()),
  );

  /** The marks show once anything is written, or once a save was stopped. */
  private readonly marked = computed(
    () => this.refused() || this.current().some((field) => written(field)),
  );

  /** The optional fields «＋ Добави …» brought in, by id. */
  private readonly added = signal<ReadonlySet<string>>(new Set());
  /** The fields drawn, in every language: each one always drawn, an
   *  optional one once added, or once it holds words. */
  protected readonly shown = computed(() =>
    this.current().filter(
      (field) =>
        field.add === null || this.added().has(field.id) || written(field),
    ),
  );
  /** The optional fields still behind their «＋ Добави …» row. */
  protected readonly addable = computed(() => {
    const shown = new Set(this.shown().map((field) => field.id));
    return this.fields().filter((field) => !shown.has(field.id));
  });

  /** The other languages still owed their words. */
  private readonly owedOthers = computed(() =>
    this.owedHere().filter((locale) => locale !== this.main()),
  );

  /** The row's value while a translation misses its words: «Липсва: English». */
  protected readonly missing = computed((): string | null => {
    const owed = this.owed().filter((locale) => locale !== this.main());
    if (!this.marked() || owed.length === 0) return null;
    return this.word('admin.services.translation.missing', {
      languages: languageNames(owed),
    });
  });
  /** The row's value otherwise: the languages it holds, «English». */
  protected readonly otherNames = computed(() => languageNames(this.others()));

  /** A language that still misses its words, once anything is written. */
  protected misses(locale: Locale): boolean {
    return this.marked() && this.owedHere().includes(locale);
  }

  /** What a stopped save still misses in the translations, worded. */
  protected readonly owedNotice = computed((): string | null => {
    const owed = this.owedOthers();
    if (!this.refused() || owed.length === 0) return null;
    return this.word('admin.services.translation.owed', {
      languages: languageNames(owed),
    });
  });

  /** Each field that misses a word in a language, once a save was stopped. */
  private readonly owing = computed((): readonly FieldIn[] => {
    if (!this.refused()) return [];
    const missing: FieldIn[] = [];
    for (const locale of [this.main(), ...this.others()]) {
      for (const field of this.current()) {
        if (LocalizedText.owedLocales([field]).includes(locale)) {
          missing.push({ id: field.id, locale });
        }
      }
    }
    return missing;
  });
  /** The caret goes to the first word a stopped save misses: in the
   *  translations' page when it is up, else in these fields, else in the
   *  page, pushed at it. */
  showOwed(): void {
    const owed = this.owed();
    if (this.translating()) {
      this.focusOnPage(true);
      return;
    }
    if (owed.includes(this.main())) {
      afterNextRender(
        () =>
          this.host.nativeElement
            .querySelector<HTMLElement>('[data-owed]')
            ?.focus(),
        { injector: this.injector },
      );
      return;
    }
    if (owed.length > 0) this.push(true);
  }

  protected owes(id: string, locale: Locale): boolean {
    return this.owing().some(
      (owes) => owes.id === id && owes.locale === locale,
    );
  }

  /** A language under its own name: «English». */
  protected name(locale: Locale): string {
    return languageNames([locale]);
  }

  /** «＋ Добави описание»: the field comes in, in every language, with the
   *  caret in it in the sheet's own. */
  protected addField(field: CatalogueTextField): void {
    if (this.readonly()) return;
    this.added.update((added) => new Set(added).add(field.id));
    const id = `${this.testIdPrefix()}-${field.id}-${this.main()}`;
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(`[id="${id}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  /** «Преводи» pushes the page (≙ a NavigationLink in a sheet's stack),
   *  the visit sheet's way: at its top, the focus on the page itself — no
   *  control takes it (owner, 2026-07-23). */
  protected openTranslations(): void {
    this.push(false);
  }

  /** Pushes the page with the sheet's words to type on; a stopped save
   *  pushes it at the first word missing. */
  private push(atOwed: boolean): void {
    if (this.readonly()) return;
    this.returnScrollTop = this.scroller()?.scrollTop ?? 0;
    this.staged.set(new Map());
    this.translating.set(true);
    afterNextRender(
      () => {
        const scroller = this.scroller();
        if (scroller !== null) scroller.scrollTop = 0;
      },
      { injector: this.injector },
    );
    this.focusOnPage(atOwed);
  }

  /** The page takes the focus, or its first word missing. */
  private focusOnPage(atOwed: boolean): void {
    afterNextRender(
      () => {
        const page = this.page();
        const owed = atOwed
          ? page?.querySelector<HTMLElement>('[data-owed]')
          : null;
        if (owed) owed.focus();
        else page?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** The page's ✓ (the dock's): what was typed on it goes to the sheet,
   *  and back to the form. Nothing is saved yet: «Запази» does that. */
  applyTranslations(): void {
    for (const [field, typed] of this.staged() ?? []) {
      for (const [locale, text] of typed) {
        this.typed.emit({ field, locale, text });
      }
    }
    this.pop();
  }

  /** The bar's ‹: back to the form, without what was typed on the page. */
  closeTranslations(): void {
    this.pop();
  }

  /** Back to the form where it was left, the focus on «Преводи», which
   *  pushed the page. */
  private pop(): void {
    this.staged.set(null);
    this.translating.set(false);
    afterNextRender(
      () => {
        const scroller = this.scroller();
        if (scroller !== null) scroller.scrollTop = this.returnScrollTop;
        this.host.nativeElement
          .querySelector<HTMLElement>(
            `[data-testid="${this.testIdPrefix()}-translations"]`,
          )
          ?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** The page's words as they are typed. */
  protected stage(field: string, locale: Locale, event: Event): void {
    const value = inputValue(event);
    this.staged.update((staged) => {
      if (staged === null) return staged;
      const typed = new Map(staged.get(field)).set(locale, value);
      return new Map(staged).set(field, typed);
    });
  }

  /** The page as drawn in the sheet. */
  private page(): HTMLElement | null {
    return this.host.nativeElement.ownerDocument.getElementById(
      `${this.testIdPrefix()}-translations-page`,
    );
  }

  /** The sheet's scroller, which the form and the page share. */
  private scroller(): HTMLElement | null {
    return this.host.nativeElement.closest<HTMLElement>('.modal-sheet__scroll');
  }

  protected type(field: string, locale: Locale, event: Event): void {
    this.typed.emit({ field, locale, text: inputValue(event) });
  }

  /**
   * A word in the page's language, read again when the language loads —
   * `lang()` is read so a `computed` that words through here follows it.
   */
  protected word(key: string, params?: Record<string, unknown>): string {
    this.lang();
    return this.transloco.translate(key, params);
  }
}
