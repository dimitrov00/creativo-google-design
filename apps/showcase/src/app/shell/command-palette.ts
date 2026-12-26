import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { UiSearchField } from '@creativo/ui/navigation-and-search';
import {
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';
import {
  CATALOG,
  CHAPTERS,
  type CatalogEntry,
  chapterPath,
  pageOfElement,
} from '@creativo/showcase/catalog/navigation';
import { ElementDocs } from '@creativo/showcase/catalog/element-docs.service';

interface Hit {
  readonly title: string;
  readonly detail: string;
  readonly path: string;
  /** What the row is: a page of the showcase, or an element with none. */
  readonly tag: string;
  /** The word that matched, when it is not the title itself. */
  readonly matched: string | null;
  readonly score: number;
}

const LIMIT = 9;

/** How well `term` answers `words`: 0 is no match, higher is closer. */
function closeness(term: string, words: string): number {
  const text = term.toLowerCase();
  if (text === words) return 100;
  if (text.startsWith(words)) return 80;
  if (text.includes(` ${words}`) || text.includes(`-${words}`)) return 60;
  if (text.includes(words)) return 40;
  return 0;
}

/**
 * The site search, on ⌘K or «/»: one field over every page and every
 * exported element, answering to the words people search by (the
 * `@uiAliases` of each element) and not only to names. An element with a
 * page opens that page; one without opens its reference entry.
 */
@Component({
  selector: 'sc-command-palette',
  imports: [UiSearchField, UiTextDirective, UiVisuallyHiddenDirective],
  template: `
    <dialog
      #dialog
      class="sc-palette"
      aria-label="Search the design system"
      (close)="reset()"
    >
      <div class="sc-palette__body">
        <ui-search-field
          uiPlaceholder="Search pages, elements and the words you would use"
          uiLabel="Search the design system"
          uiClearLabel="Clear the search"
          [uiValue]="query()"
          (uiInput)="type($event)"
        />
        <ul
          class="sc-palette__hits"
          role="listbox"
          aria-label="Results"
          [id]="listId"
        >
          @for (hit of hits(); track hit.path + hit.title; let index = $index) {
            <li role="none">
              <button
                type="button"
                tabindex="-1"
                role="option"
                class="sc-palette__hit"
                [id]="listId + '-' + index"
                [attr.aria-selected]="index === cursor()"
                [attr.data-active]="index === cursor() ? '' : null"
                (mousemove)="cursor.set(index)"
                (click)="go(hit)"
              >
                <span class="sc-palette__words">
                  <span uiText uiFont="callout" uiWeight="semibold">{{
                    hit.title
                  }}</span>
                  <span
                    uiText
                    uiFont="footnote"
                    uiForegroundStyle="secondary"
                    class="sc-palette__detail"
                    >{{ hit.detail }}</span
                  >
                </span>
                @if (hit.matched) {
                  <span
                    uiText
                    uiFont="caption"
                    uiForegroundStyle="secondary"
                    class="sc-palette__matched"
                    >{{ hit.matched }}</span
                  >
                }
                <span
                  uiText
                  uiFont="caption"
                  uiForegroundStyle="secondary"
                  class="sc-palette__tag"
                  >{{ hit.tag }}</span
                >
              </button>
            </li>
          } @empty {
            <li
              role="none"
              class="sc-palette__none"
              uiText
              uiFont="callout"
              uiForegroundStyle="secondary"
            >
              Nothing answers to «{{ query() }}».
            </li>
          }
        </ul>
        <p uiVisuallyHidden role="status">{{ said() }}</p>
        <p
          uiText
          uiFont="caption"
          uiForegroundStyle="secondary"
          class="sc-palette__keys"
        >
          <kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>↵</kbd> to open ·
          <kbd>esc</kbd> to close
        </p>
      </div>
    </dialog>
  `,
  styles: `
    .sc-palette {
      inline-size: min(40rem, calc(100vw - 2rem));
      max-block-size: min(34rem, calc(100dvh - 6rem));
      /* The reset zeroes a dialog's own centring margins. */
      margin: 12vh auto auto;
      padding: 0;
      border: 1px solid var(--sys-color-separator);
      border-radius: var(--control-radius-hero, 1.5rem);
      corner-shape: var(--sys-corner-shape);
      background: var(--sys-color-surface-elevated);
      color: var(--sys-color-foreground);
      box-shadow: 0 1.5rem 4rem rgb(0 0 0 / 0.28);
      overflow: hidden;
    }
    .sc-palette::backdrop {
      background: var(--sys-color-scrim);
    }
    .sc-palette__body {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr) auto;
      gap: var(--sys-space-compact);
      max-block-size: inherit;
      padding: var(--sys-space-regular);
    }
    .sc-palette__hits {
      display: grid;
      align-content: start;
      gap: 2px;
      margin: 0;
      padding: 0;
      list-style: none;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .sc-palette__hit {
      display: flex;
      align-items: center;
      gap: var(--sys-space-regular);
      inline-size: 100%;
      padding: var(--sys-space-compact) var(--sys-space-regular);
      border: 0;
      border-radius: var(--control-radius-regular);
      corner-shape: var(--sys-corner-shape);
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .sc-palette__hit[data-active] {
      background: var(--sys-color-fill);
    }
    .sc-palette__words {
      display: grid;
      flex: 1;
      min-inline-size: 0;
    }
    .sc-palette__detail {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .sc-palette__matched,
    .sc-palette__tag {
      flex: none;
      font-family: var(--sys-font-family-mono);
    }
    .sc-palette__matched {
      padding: 0.0625rem 0.375rem;
      border-radius: var(--control-radius-capsule);
      corner-shape: round;
      background: color-mix(in srgb, var(--sys-color-accent) 18%, transparent);
    }
    .sc-palette__none {
      padding: var(--sys-space-loose) var(--sys-space-regular);
      text-align: center;
    }
    .sc-palette__keys {
      padding-inline: var(--sys-space-compact);
    }
    kbd {
      display: inline-block;
      min-inline-size: 1.25rem;
      margin-inline: 0.125rem;
      padding: 0 0.25rem;
      border: 1px solid var(--sys-color-separator);
      border-radius: 0.3125rem;
      font: inherit;
      font-family: var(--sys-font-family-mono);
      text-align: center;
    }
  `,
  // The dialog's own keys and its scrim are heard on the host: the events
  // bubble here from the dialog, and the field keeps the focus throughout.
  host: {
    '(document:keydown)': 'shortcut($event)',
    '(keydown)': 'steer($event)',
    '(click)': 'dismiss($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScCommandPalette {
  protected readonly query = signal('');
  protected readonly cursor = signal(0);
  protected readonly listId = 'sc-palette-hits';

  private readonly dialog =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly field = viewChild.required(UiSearchField);
  private readonly router = inject(Router);
  private readonly docs = inject(ElementDocs);

  protected readonly hits = computed<readonly Hit[]>(() => {
    const words = this.query().trim().toLowerCase();
    if (words === '') return this.suggestions();
    const hits: Hit[] = [];

    for (const group of CATALOG) {
      for (const entry of group.entries) {
        const hit = this.pageHit(entry, group.title, words);
        if (hit !== null) hits.push(hit);
      }
    }
    for (const chapter of CHAPTERS) {
      const [score] = best([chapter.title, chapter.eyebrow], words);
      if (score === 0) continue;
      hits.push({
        title: chapter.title,
        detail: chapter.lede,
        path: chapterPath(chapter.id),
        tag: 'chapter',
        matched: null,
        score: score - 1,
      });
    }
    for (const element of this.docs.elements()) {
      if (pageOfElement(element.name) !== null) continue;
      if (element.partOf !== null && pageOfElement(element.partOf) !== null) {
        continue;
      }
      const [score, matched] = best(
        [element.name, element.className, ...element.aliases],
        words,
      );
      if (score === 0) continue;
      hits.push({
        title: element.name,
        detail: element.purpose,
        path: `/reference/${element.partOf ?? element.name}`,
        tag: 'element',
        matched: matched === element.name ? null : matched,
        score: score - 1,
      });
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, LIMIT);
  });

  /** What the list holds, for someone who cannot see it change. */
  protected readonly said = computed(() => {
    if (this.query().trim() === '') return '';
    const count = this.hits().length;
    if (count === 0) return 'No results';
    return count === 1 ? '1 result' : `${count} results`;
  });

  constructor() {
    // The field keeps the focus and the list is steered from it: a
    // combobox. The field is the design system's; the roles that tie it to
    // this list are the palette's to add, on the native input it holds.
    effect(() => {
      const dialog = this.dialog().nativeElement;
      const input = dialog.querySelector('input');
      if (input === null) return;
      const active = this.hits().length === 0 ? null : this.cursor();
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-controls', this.listId);
      if (active === null) input.removeAttribute('aria-activedescendant');
      else {
        const id = `${this.listId}-${active}`;
        input.setAttribute('aria-activedescendant', id);
        // An arrow past the fold brings the row into the list's own view.
        dialog.querySelector(`#${id}`)?.scrollIntoView?.({ block: 'nearest' });
      }
    });
  }

  open(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open || typeof dialog.showModal !== 'function') return;
    dialog.showModal();
    this.field().focus();
  }

  protected go(hit: Hit): void {
    this.dialog().nativeElement.close();
    void this.router.navigateByUrl(hit.path);
  }

  protected type(value: string): void {
    this.query.set(value);
    this.cursor.set(0);
  }

  protected reset(): void {
    this.query.set('');
    this.cursor.set(0);
  }

  /** A press on the scrim (the dialog's own box) closes it. */
  protected dismiss(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) {
      this.dialog().nativeElement.close();
    }
  }

  protected steer(event: KeyboardEvent): void {
    const count = this.hits().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.cursor.update((index) => (index + step + count) % count);
    } else if (event.key === 'Enter') {
      const hit = this.hits()[this.cursor()];
      if (hit === undefined) return;
      event.preventDefault();
      this.go(hit);
    }
  }

  /** ⌘K or Ctrl+K anywhere; «/» when nothing is being typed into. */
  protected shortcut(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    const chord = (event.metaKey || event.ctrlKey) && key === 'k';
    const target = event.target;
    const typing =
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
    if (!chord && (key !== '/' || typing)) return;
    event.preventDefault();
    this.open();
  }

  /** With nothing typed: the first pages of each group, as places to start. */
  private suggestions(): readonly Hit[] {
    return CATALOG.flatMap((group) =>
      group.entries.slice(0, 2).map((entry) => ({
        title: entry.name,
        detail: this.detailOf(entry, group.title),
        path: entry.path,
        tag: 'page',
        matched: null,
        score: 0,
      })),
    ).slice(0, LIMIT);
  }

  private pageHit(
    entry: CatalogEntry,
    group: string,
    words: string,
  ): Hit | null {
    const aliases = entry.elements.flatMap(
      (name) => this.docs.find(name)?.aliases ?? [],
    );
    const [named, matched] = best(
      [entry.name, ...entry.elements, ...aliases, ...(entry.keywords ?? [])],
      words,
    );
    // A word that is only in the page's one-line summary still finds it,
    // behind everything that is named for it.
    const described =
      (entry.summary ?? '').toLowerCase().includes(words) && words.length > 2
        ? 20
        : 0;
    const score = Math.max(named, described);
    if (score === 0) return null;
    return {
      title: entry.name,
      detail: this.detailOf(entry, group),
      path: entry.path,
      tag: 'page',
      matched: named === 0 || matched === entry.name ? null : matched,
      score,
    };
  }

  private detailOf(entry: CatalogEntry, group: string): string {
    const [first] = entry.elements;
    const purpose = first === undefined ? null : this.docs.find(first)?.purpose;
    return purpose ?? entry.summary ?? group;
  }
}

/** The closest of `terms` to `words`, with the term that won. */
function best(
  terms: readonly string[],
  words: string,
): readonly [number, string] {
  let score = 0;
  let matched = '';
  for (const term of terms) {
    const candidate = closeness(term, words);
    if (candidate > score) {
      score = candidate;
      matched = term;
    }
  }
  return [score, matched];
}
