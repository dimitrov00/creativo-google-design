/**
 * The documentation of one page of the design system, as its author writes
 * it: a plain record in a `<slug>.docs.ts` file beside the element it is
 * first about.
 *
 * ```ts
 * import type { ElementPageDocs } from '@creativo/ui/docs';
 *
 * export const DOCS: ElementPageDocs = {
 *   path: '/controls/button',
 *   title: 'Button',
 *   elements: ['uiButton'],
 *   practices: [{ rule: 'Ask for a size, never a height.', reason: '…' }],
 *   examples: [{ id: 'usage', title: 'Usage', about: '…' }],
 * };
 * ```
 *
 * The record holds only what nothing else knows. The page's purpose, its
 * SwiftUI counterpart, «reach for something else when», the import line and
 * every table of the reference (API, slots, custom properties, state
 * attributes) are read from the element's own source; the showcase lays the
 * page out, in one order, for every element. There is no field for free
 * markup and none will be added: a page that does not fit gains a named
 * field by decision.
 *
 * Prose is plain text in which a span between backticks is code
 * (`uiLoading`, `ui-alert`), as in an element's docblock.
 *
 * `pnpm ui:docs` (`tools/ui-index/build-element-docs.mjs`) reads every docs
 * file, refuses one that is incomplete and writes the showcase's page from
 * it. `creativo/docs-data-only` keeps the file to data.
 */
export interface ElementPageDocs {
  /**
   * The page's route, with its leading slash: `/controls/button`. Its last
   * segment is the page's slug, and the file is named after it
   * (`button.docs.ts`).
   */
  readonly path: string;
  /** The page's title, as the navigation and the heading print it. */
  readonly title: string;
  /**
   * The elements the page documents, by their index names (`uiButton`,
   * `ui-menu`), the one the page is first about first. The file lives in
   * that element's folder. A piece of an element (`@uiPartOf`) is not
   * listed: it is documented under its parent.
   */
  readonly elements: readonly string[];
  /**
   * The page in one sentence, for a page about a family of elements
   * (charts, modifiers). A page about one element prints that element's
   * `@uiPurpose` and leaves this out.
   */
  readonly abstract?: string;
  /**
   * The opening paragraph: what a reader needs before the first example
   * and no tag already says. Left out when there is nothing to add.
   */
  readonly overview?: string;
  /** The element drawn large with its pieces numbered. */
  readonly anatomy?: AnatomyDocs;
  /** What to do and why, most important first. */
  readonly practices: readonly PracticeDocs[];
  /** One right use beside one wrong one, under the practices. */
  readonly doDont?: DoDontDocs;
  /** The live examples, in reading order. */
  readonly examples: readonly ExampleDocs[];
  /** The keys the element answers to. */
  readonly keyboard?: KeyboardDocs;
  /**
   * The «In context» section, after the examples, for an element that takes
   * its look from where it stands (docs/designs/contextual-styling.md
   * § 7.2): a live strip of the element in its contexts, then the table its
   * `<slug>.context.ts` holds — context, look, size — with the knobs the
   * context sheet (`theme-contexts.css`) sets there. The table is read from
   * the element's own files, never written here.
   */
  readonly contexts?: ContextsDocs;
}

/** The «In context» section: its live strip and what to notice in it. */
export interface ContextsDocs {
  /**
   * The strip: `<id>.example.ts`, as for `examples`, drawing one piece of
   * markup in each of the element's contexts.
   */
  readonly example: string;
  /** What the strip and the table show, and what to notice in them. */
  readonly about: string;
  /**
   * For a container (§ 7.2, «Containers get the inverse table»): the
   * section is «What it gives its content», and the strip draws it with the
   * showcase's `sc-gives-table`, which reads what the container gives from
   * DI and each element's look there from the element's own table. A
   * container has no context table of its own, so nothing is printed
   * beside it.
   */
  readonly gives?: true;
}

/** One rule of use: the rule as a sentence, then the reason for it. */
export interface PracticeDocs {
  /** What to do, as one sentence that ends in a full stop. */
  readonly rule: string;
  /** Why, in a sentence or two. */
  readonly reason: string;
}

/**
 * One live example. Its markup is the component in the showcase's examples
 * tree whose file is named after `id`:
 * `apps/showcase/src/app/examples/<library>/<slug>/<id>.example.ts`.
 */
export interface ExampleDocs {
  /**
   * The example's name in kebab case. It is the file's name and the
   * section's URL fragment, so it does not change once published.
   */
  readonly id: string;
  /** The section's heading. */
  readonly title: string;
  /** What the example shows, and what to notice in it. */
  readonly about: string;
  /** Draws the example on the dark media canvas (glass, on-media ink). */
  readonly onMedia?: boolean;
  /**
   * Lets the example escape its canvas instead of scrolling inside it: for
   * an anchored surface the canvas would clip.
   */
  readonly unclipped?: boolean;
  /**
   * The markup a reader should copy, when it is not the example's own (an
   * example whose template is mostly scaffolding).
   */
  readonly code?: string;
}

/**
 * The anatomy diagram: the example named here is drawn at a magnification,
 * and each part is found on it by CSS selector and numbered.
 */
export interface AnatomyDocs {
  /** The id of the example to draw: `<id>.example.ts`, as for `examples`. */
  readonly example: string;
  readonly parts: readonly AnatomyPartDocs[];
  /** CSS selectors of the pieces whose height is drawn with its figure. */
  readonly heightOf?: readonly string[];
  /** CSS selectors of the pieces whose width is drawn with its figure. */
  readonly widthOf?: readonly string[];
  /** The magnification. Two by default. */
  readonly zoom?: number;
  /** A CSS width for the element, when it has none of its own. */
  readonly width?: string;
  /** Draws the diagram on the dark media canvas. */
  readonly onMedia?: boolean;
}

/** One numbered piece of the anatomy diagram. */
export interface AnatomyPartDocs {
  /** A CSS selector for the piece, inside the example. */
  readonly target: string;
  /** The piece's name in the legend. */
  readonly label: string;
  /** One sentence about the piece. */
  readonly note?: string;
  /** Stands the number below the element instead of above it. */
  readonly below?: boolean;
  /** Where along the piece the leader lands, 0 (start) to 1 (end). */
  readonly at?: number;
}

/**
 * One right use and one wrong use, each a live example of its own
 * (`<id>.example.ts`, as for `examples`) over one sentence.
 */
export interface DoDontDocs {
  /** What the right example does. */
  readonly do: string;
  readonly doExample: string;
  /** What the wrong example does. */
  readonly dont: string;
  readonly dontExample: string;
}

/** The keyboard section: a paragraph, then the table of keys. */
export interface KeyboardDocs {
  /** The model the keys follow, and what the table does not say. */
  readonly about: string;
  readonly keys: readonly KeyDocs[];
}

/** One row of the key table. */
export interface KeyDocs {
  /** The key caps, as printed: `['↓', '↑']`, `['Esc']`. */
  readonly keys: readonly string[];
  /** What they do, as one sentence. */
  readonly does: string;
}
