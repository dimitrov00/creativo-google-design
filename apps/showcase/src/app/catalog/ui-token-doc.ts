/**
 * One custom property of `libs/ui/support/tokens` as the showcase reads it. The
 * records are generated (`tokens.generated.ts`, `pnpm showcase:tokens`)
 * from the token stylesheets themselves.
 */
export interface UiTokenDoc {
  /** The property as written: `--sys-space-regular`. */
  readonly name: string;
  /** Its family: `color`, `font`, `space`, `size`, `radius`, `motion` … */
  readonly group: string;
  /** What `:root` declares: the light theme, the regular density. */
  readonly value: string;
  /** What the dark theme declares instead, when it declares the token. */
  readonly dark: string | null;
  /** What each density declares instead, when it declares the token. */
  readonly compact: string | null;
  readonly spacious: string | null;
  /** The comment on the token's own line, when there is one. */
  readonly note: string;
}
