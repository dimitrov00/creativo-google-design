import { NgComponentOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { UiStack } from '@creativo/ui/layout-and-organization';
import type { ElementPageContent } from '@creativo/showcase/catalog/element-page';
import {
  ScAnatomy,
  type ScAnatomyMeasure,
  type ScAnatomyPart,
} from '@creativo/showcase/shared/anatomy';
import { ScDemo } from '@creativo/showcase/shared/demo';
import { ScDoDont } from '@creativo/showcase/shared/do-dont';
import { ScInline } from '@creativo/showcase/shared/inline';
import { ScKeys } from '@creativo/showcase/shared/keys';
import { ScPage } from '@creativo/showcase/shared/page';
import { ScPractice } from '@creativo/showcase/shared/practice';
import { ScReferenceTable } from '@creativo/showcase/shared/reference-table';
import { ScSection } from '@creativo/showcase/shared/section';

/**
 * The page of every element whose documentation is a docs file beside it
 * (`<slug>.docs.ts`, `@creativo/ui/docs`). One layout for all of them, in
 * one order: the overview, the anatomy, the practices with their do and
 * don't, the examples, «In context», the keys — then what `sc-page` prints from the
 * element's own source (API, slots, custom properties, state attributes,
 * resources, change log).
 *
 * The page writes nothing of its own. Its route resolves the content
 * `pnpm ui:docs` generated (`catalog/pages/<slug>.page.generated.ts`) before
 * the page is made, so it renders whole in its first pass and its sections
 * list themselves in the rail in reading order.
 */
@Component({
  selector: 'cr-element-docs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgComponentOutlet,
    ScAnatomy,
    ScDemo,
    ScDoDont,
    ScInline,
    ScKeys,
    ScPage,
    ScPractice,
    ScReferenceTable,
    ScSection,
    UiStack,
  ],
  templateUrl: './element-docs.page.html',
})
export class ElementDocsPage {
  private readonly content = inject(ActivatedRoute).snapshot.data[
    'elementPage'
  ] as ElementPageContent;

  protected readonly docs = this.content.docs;

  /** The diagram, as `sc-anatomy` takes it, with the example it draws. */
  protected readonly anatomy = this.anatomyOf();

  protected readonly doDont =
    this.docs.doDont === undefined
      ? null
      : {
          do: this.docs.doDont.do,
          dont: this.docs.doDont.dont,
          doComponent: this.componentOf(this.docs.doDont.doExample),
          dontComponent: this.componentOf(this.docs.doDont.dontExample),
        };

  protected readonly examples = this.docs.examples.map((example) => ({
    ...example,
    component: this.componentOf(example.id),
  }));

  /**
   * «In context»: the strip, then the table `pnpm ui:docs` read from the
   * element's context file and the context sheet.
   */
  protected readonly inContext = this.inContextOf();

  /**
   * A container's section (`gives`) is «What it gives its content», and its
   * strip draws the table itself, read at run time; an element's is «In
   * context», with the table `pnpm ui:docs` printed under the strip.
   */
  private inContextOf() {
    const docs = this.docs.contexts;
    if (docs === undefined) return null;
    const table = this.content.contexts;
    if (docs.gives !== true && table === undefined) return null;
    return {
      title: docs.gives === true ? 'What it gives its content' : 'In context',
      about: docs.about,
      component: this.componentOf(docs.example),
      table:
        docs.gives === true || table === undefined
          ? null
          : {
              columns: table.columns,
              rows: table.rows.map((row) => ({
                name: row.context,
                cells: row.cells.map((cell) =>
                  cell === '' ? {} : { code: cell },
                ),
              })),
            },
    };
  }

  private componentOf(id: string) {
    return this.content.examples[id] ?? null;
  }

  private anatomyOf() {
    const anatomy = this.docs.anatomy;
    if (anatomy === undefined) return null;
    const parts: readonly ScAnatomyPart[] = anatomy.parts.map((part) => ({
      target: part.target,
      label: part.label,
      note: part.note,
      side: part.below === true ? 'bottom' : undefined,
      at: part.at,
    }));
    const measures: readonly ScAnatomyMeasure[] = [
      ...(anatomy.heightOf ?? []).map((target): ScAnatomyMeasure => ({
        target,
        axis: 'block',
      })),
      ...(anatomy.widthOf ?? []).map((target): ScAnatomyMeasure => ({
        target,
        axis: 'inline',
      })),
    ];
    return {
      component: this.componentOf(anatomy.example),
      parts,
      measures,
      zoom: anatomy.zoom ?? 2,
      tone:
        anatomy.onMedia === true ? ('media' as const) : ('default' as const),
      width: anatomy.width ?? null,
    };
  }
}
