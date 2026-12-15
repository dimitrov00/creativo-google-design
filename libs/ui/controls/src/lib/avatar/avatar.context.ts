import type {
  UiContext,
  UiControlSize,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE AVATAR'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.10):
 * the size a face takes where it stands when its caller names none. Total
 * over `UiContext`, so a context the environment gains does not compile
 * until the avatar has decided.
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint read the same table the element does
 * (`tools/lint-rules/ui-contexts.mjs`).
 */

/**
 * The avatar's display tiers, past the control scale and its own alone
 * (§ 8, Q6): `tile` (64, the face of a person tile in a grid —
 * `--control-size-tile`, the rung the action and choice tiles stand on) and
 * `extraLarge` (112, the portrait ≙ `.controlSize(.extraLarge)`). Always
 * written, on `uiDisplaySize`; no context picks one.
 */
export type UiAvatarDisplaySize = 'tile' | 'extraLarge';

/** Every size an avatar draws: the control scale and its display tiers. */
export type UiAvatarSize = UiControlSize | UiAvatarDisplaySize;

/** How an avatar looks in one context. */
export type AvatarLook = {
  /** The disc's size on the control scale. */
  readonly controlSize: UiControlSize;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    avatar: AvatarLook;
  }
}

const REGULAR: AvatarLook = { controlSize: 'regular' };

/**
 * The avatar's look in each context: the regular disc, which fills a bar
 * button's box and a row's leading column. A menu's leading column is the
 * small one, the size of a menu item's glyph.
 */
export const AVATAR_LOOKS = {
  content: REGULAR,
  topBar: REGULAR,
  bottomBar: REGULAR,
  floatingBar: REGULAR,
  sectionHeader: REGULAR,
  card: REGULAR,
  list: REGULAR,
  listRow: REGULAR,
  form: REGULAR,
  notice: REGULAR,
  menu: { controlSize: 'small' },
  alert: REGULAR,
  tabBar: REGULAR,
} as const satisfies Record<UiContext, AvatarLook>;

/** What a caller wrote on one avatar: undefined asks. */
export type AvatarInputs = {
  readonly controlSize: UiControlSize | undefined;
  readonly displaySize: UiAvatarDisplaySize | undefined;
};

/** The look an avatar draws, stamped on its `data-*` attributes. */
export type ResolvedAvatarLook = {
  readonly size: UiAvatarSize;
  /** What is behind it is a photograph or a video. */
  readonly onMedia: boolean;
};

/**
 * The size an avatar takes (docs/designs/contextual-styling.md § 3.4): a
 * display tier wins over everything (§ 8, Q6), then its own control size,
 * then a size a caller set on an ancestor (`[uiControlSize]`, the button it
 * sits in), then `look`, the theme's entry over the table at the context it
 * stands in.
 */
export function resolveAvatarLook(
  inputs: AvatarInputs,
  environment: UiEnvironment,
  look: AvatarLook,
): ResolvedAvatarLook {
  return {
    size:
      inputs.displaySize ??
      inputs.controlSize ??
      environment.controlSize ??
      look.controlSize,
    onMedia: environment.backdrop === 'media',
  };
}
