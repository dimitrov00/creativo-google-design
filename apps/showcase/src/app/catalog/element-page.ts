import type { Type } from '@angular/core';
import type { ElementPageDocs } from '@creativo/ui/docs';

/**
 * One page written from a docs file, as the navigation needs it: where it
 * is, what it is called and the `libs/ui` elements it documents. Generated
 * into `element-pages.index.generated.ts` by `pnpm ui:docs`.
 */
export interface ElementPageEntry {
  /** The route, with its leading slash. */
  readonly path: string;
  readonly title: string;
  readonly elements: readonly string[];
}

/**
 * One page in full: the record its docs file exports, and the component of
 * every example that record names, by example id. Generated into
 * `pages/<slug>.page.generated.ts` and loaded with the page's route.
 */
export interface ElementPageContent {
  readonly docs: ElementPageDocs;
  readonly examples: Readonly<Record<string, Type<unknown>>>;
}
