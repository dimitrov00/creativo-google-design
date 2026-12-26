/**
 * One exported element of `libs/ui` as the showcase reads it. The records
 * are generated (`ui-elements.generated.ts`, `pnpm ui:index`) from the
 * element's own docblock tags and its signal API.
 */
export interface UiElementDoc {
  /** The name people write: `ui-menu`, or `uiButton` for `button[uiButton]`. */
  readonly name: string;
  /** Every name the selector answers to; the first is `name`. */
  readonly names: readonly string[];
  readonly selector: string;
  /** The sub-library it lives in (`libs/ui/<library>`). */
  readonly library: string;
  /**
   * What it is imported from: the sub-library's barrel,
   * `@creativo/ui/<library>`, or an entry of its own beside it
   * (`@creativo/ui/selection-and-input/text-editor`).
   */
  readonly importFrom: string;
  readonly className: string;
  /** The source file, relative to the workspace root. */
  readonly file: string;
  readonly purpose: string;
  /** The SwiftUI counterpart, or «App pattern»; empty for a part. */
  readonly swiftUI: string;
  readonly aliases: readonly string[];
  readonly notThis: string;
  /** The parent's name when this is a piece of another element. */
  readonly partOf: string | null;
  readonly api: readonly UiElementApi[];
  /** What can be projected into it, in the order its template takes it. */
  readonly slots: readonly UiElementSlot[];
  /** The custom properties it offers: its styling hooks. */
  readonly cssVars: readonly UiElementCssVar[];
  /** The `data-*` attributes it stamps on its own host. */
  readonly hostAttrs: readonly UiElementHostAttr[];
}

/** One `<ng-content>` of an element's template. */
export interface UiElementSlot {
  /** The slot's `select`; empty for the default slot. */
  readonly select: string;
  /** From the element's `@uiSlot` line, or the purpose of the part it takes. */
  readonly doc: string;
}

/** How a custom property reaches whoever uses the element. */
export const CssVarAccess = {
  /** The consumer sets it; the element reads it with a fallback. */
  Set: 'SET',
  /** The element publishes it on `:root`; the consumer reads it. */
  Read: 'READ',
} as const;
export type CssVarAccess = (typeof CssVarAccess)[keyof typeof CssVarAccess];

/**
 * One custom property an element offers. Its stylesheet names many more:
 * the ones it sets for its own rules are not a contract and are left out.
 */
export interface UiElementCssVar {
  readonly name: string;
  readonly cssVarAccess: CssVarAccess;
  /** What holds when nobody sets it, or the value it is published with. */
  readonly value: string;
  /** From the element's `@uiCssVar` line. */
  readonly doc: string;
}

/** One `data-*` attribute an element stamps on its host. */
export interface UiElementHostAttr {
  readonly name: string;
  /** The values it takes, as a union; empty for a bare flag. */
  readonly values: string;
  /** The public inputs it follows; none when it carries the element's own state. */
  readonly inputs: readonly string[];
  /** From the element's `@uiState` line. */
  readonly doc: string;
}

/** Which signal call declared a member: `input()`, `model()` or `output()`. */
export const ApiKind = {
  Input: 'INPUT',
  Model: 'MODEL',
  Output: 'OUTPUT',
} as const;
export type ApiKind = (typeof ApiKind)[keyof typeof ApiKind];

export interface UiElementApi {
  readonly name: string;
  readonly apiKind: ApiKind;
  /** As written in the source; empty when the call does not spell it out. */
  readonly valueType: string;
  /** What a named type stands for, when the element's file declares it. */
  readonly values: string;
  readonly default: string | null;
  readonly required: boolean;
  readonly doc: string;
}

/** One commit that touched an element's folder: a line of its change log. */
export interface UiChange {
  /** `YYYY-MM-DD`, as git dates it. */
  readonly date: string;
  readonly subject: string;
}
