import type {
  UiContext,
  UiEnvironment,
  UiHeaderProminence,
} from '@creativo/ui/environment';

/*
 * THE SECTION HEADER'S CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.9): how a heading speaks where it stands when neither its caller nor a
 * container above it (a sheet's body sets `standard`) says. Total over
 * `UiContext`, so a context the environment gains does not compile until
 * the header has decided.
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint read the same table the element does
 * (`tools/lint-rules/ui-contexts.mjs`).
 */

/** How a section header looks in one context. */
export type SectionHeaderLook = {
  /** ≙ `.headerProminence`: the list label (`standard`), the module heading
   *  (`increased`), or `null`, the landing's eyebrow, title and lede trio. */
  readonly headerProminence: UiHeaderProminence | null;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    sectionHeader: SectionHeaderLook;
  }
}

/**
 * A heading opens with the trio wherever it stands, except in a form: the
 * other places never ask for a voice of their own. A sheet's body says
 * `standard` through the environment, and `[uiHeaderProminence]` says
 * either on any container; no container draws a heading among its rows (a
 * list group lays out rows only).
 */
const TRIO: SectionHeaderLook = { headerProminence: null };

/**
 * ≙ a `Section` header in a grouped `Form`: the list label over its rows,
 * the one place whose headings are a list's by construction.
 */
const LIST_LABEL: SectionHeaderLook = { headerProminence: 'standard' };

/** The section header's look in each context. */
export const SECTION_HEADER_LOOKS = {
  content: TRIO,
  topBar: TRIO,
  bottomBar: TRIO,
  floatingBar: TRIO,
  sectionHeader: TRIO,
  card: TRIO,
  list: TRIO,
  listRow: TRIO,
  form: LIST_LABEL,
  notice: TRIO,
  menu: TRIO,
  alert: TRIO,
  tabBar: TRIO,
} as const satisfies Record<UiContext, SectionHeaderLook>;

/** What a caller wrote on one section header: undefined asks. */
export type SectionHeaderInputs = {
  readonly headerProminence: UiHeaderProminence | undefined;
};

/** The look a section header draws, stamped on its `data-*` attributes. */
export type ResolvedSectionHeaderLook = {
  readonly headerProminence: UiHeaderProminence | null;
  /** What is behind it is a photograph or a video: the on-media words. */
  readonly onMedia: boolean;
};

/**
 * How a section header speaks (docs/designs/contextual-styling.md § 3.4):
 * its own input, then what a container set above it (a sheet's body,
 * `[uiHeaderProminence]`), then `look`, the theme's entry over the table at
 * the context it stands in.
 */
export function resolveSectionHeaderLook(
  inputs: SectionHeaderInputs,
  environment: UiEnvironment,
  look: SectionHeaderLook,
): ResolvedSectionHeaderLook {
  return {
    headerProminence:
      inputs.headerProminence ??
      environment.headerProminence ??
      look.headerProminence,
    onMedia: environment.backdrop === 'media',
  };
}
