import type {
  UiBadgeProminence,
  UiContext,
  UiEnvironment,
} from '@creativo/ui/environment';

/*
 * THE BADGE'S CONTEXT TABLE (docs/designs/contextual-styling.md § 5.3): the
 * prominence and the tone a badge takes where it stands when its caller
 * names neither. Total over `UiContext`, so a context the environment gains
 * does not compile until the badge has decided how it looks there.
 *
 * This file imports types only, so the template census and the
 * `creativo/contextual-defaults` lint read the same table the element does
 * (`tools/lint-rules/ui-contexts.mjs`).
 */

/** What a badge means: the colour. A status is the caller's to say. */
export type UiBadgeTone =
  'neutral' | 'accent' | 'success' | 'warning' | 'destructive';

/** The tones a context may pick: never one that means something (a status
 *  stays the caller's: success, warning, destructive). */
export type BadgeContextTone = Extract<UiBadgeTone, 'neutral' | 'accent'>;

/**
 * How a badge looks in one context: any badge that stands there, and the
 * count on a control's corner (`uiCorner`, drawn by `uiBadgeCount` on a
 * `uiButton` or a `uiTab`). Flat, so a theme (`provideUiLooks`) overrides one
 * field and keeps the rest.
 */
export type BadgeLook = {
  /** How loudly any badge here speaks. */
  readonly prominence: UiBadgeProminence;
  /** Its tone, when the caller names none. */
  readonly tone: BadgeContextTone;
  /** How loudly a corner count on a control here speaks. */
  readonly cornerProminence: UiBadgeProminence;
  /** Its tone. */
  readonly cornerTone: BadgeContextTone;
};

declare module '@creativo/ui/environment' {
  interface UiLooks {
    badge: BadgeLook;
  }
}

/** A static capsule in plain content keeps the house default: the neutral
 *  tinted capsule, the caller's tone when it names one. The count on a
 *  control's corner is the iOS notification badge everywhere: solid, in the
 *  primary fill (the accent tone's solid face). */
const STANDARD: BadgeLook = {
  prominence: 'standard',
  tone: 'neutral',
  cornerProminence: 'increased',
  cornerTone: 'accent',
};

/**
 * The badge's look in each context. A list row's count is the accent's
 * tinted capsule (≙ a row's `.badge`, supplementary and tinted), whatever the
 * row: the three ways the product drew it end here. A menu's is quiet words
 * beside the row's title (≙ `.badgeProminence(.decreased)`).
 */
export const BADGE_LOOKS = {
  content: STANDARD,
  topBar: STANDARD,
  bottomBar: STANDARD,
  floatingBar: STANDARD,
  sectionHeader: STANDARD,
  card: STANDARD,
  list: STANDARD,
  listRow: { ...STANDARD, tone: 'accent' },
  form: STANDARD,
  notice: STANDARD,
  menu: { ...STANDARD, prominence: 'decreased' },
  alert: STANDARD,
  tabBar: STANDARD,
} as const satisfies Record<UiContext, BadgeLook>;

/** What a caller wrote on one badge: undefined asks. */
export type BadgeInputs = {
  readonly prominence: UiBadgeProminence | undefined;
  readonly tone: UiBadgeTone | undefined;
  /** `uiCorner`: the count on a control's top-trailing corner. */
  readonly corner: boolean;
};

/** The look a badge draws, stamped on its `data-*` attributes. */
export type ResolvedBadgeLook = {
  readonly prominence: UiBadgeProminence;
  readonly tone: UiBadgeTone;
  /** What is behind it is a photograph or a video: the white capsule. */
  readonly onMedia: boolean;
};

/**
 * The look a badge takes (docs/designs/contextual-styling.md § 3.4): its own
 * input, then what a caller set on an ancestor (`uiBadgeProminence`), then
 * `look`, the theme's entry over the table at the context it stands in. The
 * tone has no environment value: a caller names it on the badge or the
 * context picks it. A corner count keeps the corner's look, whatever a
 * container set for the badges inside it (≙ a toolbar item's count, which
 * `badgeProminence` does not reach).
 */
export function resolveBadgeLook(
  inputs: BadgeInputs,
  environment: UiEnvironment,
  look: BadgeLook,
): ResolvedBadgeLook {
  return {
    prominence:
      inputs.prominence ??
      (inputs.corner
        ? look.cornerProminence
        : (environment.badgeProminence ?? look.prominence)),
    tone: inputs.tone ?? (inputs.corner ? look.cornerTone : look.tone),
    onMedia: environment.backdrop === 'media',
  };
}
