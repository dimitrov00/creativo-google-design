import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE PROGRESS VIEW'S CONTEXT TABLE (docs/designs/contextual-styling.md
 * § 5.11): the size a spinner turns at where it stands when its caller
 * names none. Total over `UiContext`, so a context the environment gains
 * does not compile until the progress view has decided. The size is the
 * spinner's: the determinate bar fills its container's width at its own
 * thickness in every context.
 *
 * Every entry is regular: SwiftUI's ProgressView changes size only with
 * `.controlSize`, never by where it stands, so a spinner beside a bar's
 * title or a row's words that should be small says so
 * (`uiControlSize="small"`, on itself or a container).
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint read the same table the element does
 * (`tools/lint-rules/ui-contexts.mjs`).
 */

/** How a progress view looks in one context. */
export type ProgressViewLook = {
  /** The spinner's size: 16 small, 24 regular, 40 large. */
  readonly controlSize: UiControlSize;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    progressView: ProgressViewLook;
  }
}

/** ≙ `ProgressView` with no `.controlSize`: the regular spinner. */
const REGULAR: ProgressViewLook = { controlSize: 'regular' };

/** The progress view's look in each context. A busy `uiButton` sizes its
 *  own ring from the size it resolved (`button.ts`). */
export const PROGRESS_VIEW_LOOKS = {
  content: REGULAR,
  topBar: REGULAR,
  bottomBar: REGULAR,
  floatingBar: REGULAR,
  sectionHeader: REGULAR,
  card: REGULAR,
  list: REGULAR,
  listRow: REGULAR,
  form: REGULAR,
  menu: REGULAR,
  alert: REGULAR,
  tabBar: REGULAR,
} as const satisfies Record<UiContext, ProgressViewLook>;

/** What a caller wrote on one progress view: undefined asks. */
export type ProgressViewInputs = {
  readonly controlSize: UiControlSize | undefined;
};

/** The look a progress view draws, stamped on its `data-*` attributes. */
export type ResolvedProgressViewLook = {
  readonly controlSize: UiControlSize;
};

/**
 * The size a spinner takes (docs/designs/contextual-styling.md § 3.4): its
 * own input, then a size a caller set on an ancestor (`[uiControlSize]`),
 * then `look`, the theme's entry over the table at the context it stands in.
 */
export function resolveProgressViewLook(
  inputs: ProgressViewInputs,
  environment: UiEnvironment,
  look: ProgressViewLook,
): ResolvedProgressViewLook {
  return {
    controlSize:
      inputs.controlSize ?? environment.controlSize ?? look.controlSize,
  };
}
