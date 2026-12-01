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
  /** The sub-library the element belongs to: `controls`, `patterns`. */
  readonly library: string;
  /**
   * What it is imported from, after `@creativo/ui/`: the library's barrel
   * (`controls`), or an entry of its own for an element kept out of the
   * barrel (`controls/rich-text-editor`).
   */
  readonly entry: string;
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
