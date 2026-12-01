import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiSearchField } from '@creativo/ui/controls';
import {
  UiInteractiveDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { pageOfElement, pathOfElement } from '@showcase/catalog/catalog';
import { ElementDocs } from '@showcase/catalog/element-docs.service';
import type { UiElementDoc } from '@showcase/catalog/ui-element-doc';
import { ScInline } from '@showcase/shared/inline';
import { ScPage } from '@showcase/shared/page';
import { ScSection } from '@showcase/shared/section';

interface Row {
  readonly element: UiElementDoc;
  readonly path: string;
  /** It has a page of examples, not only its generated entry. */
  readonly documented: boolean;
}

interface Library {
  readonly name: string;
  readonly rows: readonly Row[];
}

/**
 * Every element `libs/ui` exports, by entry point: the element index
 * (`docs/ui-elements.md`) as a page, filtered by name or by the words
 * people search with.
 */
@Component({
  selector: 'cr-reference-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    ScInline,
    ScPage,
    ScSection,
    UiInteractiveDirective,
    UiSearchField,
    UiTextDirective,
  ],
  templateUrl: './reference.page.html',
  styleUrl: './reference.page.css',
})
export class ReferencePage {
  private readonly docs = inject(ElementDocs);
  protected readonly query = signal('');

  protected readonly total = computed(
    () => this.docs.elements().filter((e) => e.partOf === null).length,
  );

  protected readonly libraries = computed<readonly Library[]>(() => {
    const words = this.query().trim().toLowerCase();
    const libraries = new Map<string, Row[]>();
    for (const element of this.docs.elements()) {
      if (element.partOf !== null) continue;
      const answers =
        words === '' ||
        element.name.toLowerCase().includes(words) ||
        element.aliases.some((alias) => alias.includes(words)) ||
        element.purpose.toLowerCase().includes(words);
      const rows = libraries.get(element.library) ?? [];
      libraries.set(element.library, rows);
      if (!answers) continue;
      rows.push({
        element,
        path: pathOfElement(element.name),
        documented: pageOfElement(element.name) !== null,
      });
    }
    return [...libraries].map(([name, rows]) => ({ name, rows }));
  });

  protected readonly found = computed(() =>
    this.libraries().reduce((sum, library) => sum + library.rows.length, 0),
  );
}
