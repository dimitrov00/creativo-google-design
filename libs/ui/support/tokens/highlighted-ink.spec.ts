import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REPO_ROOT,
  THEMES,
  aliasOf,
  declared,
  foldSelector,
  groundsOf,
  lawRules,
  lawSources,
  literalsOf,
  lookup,
  opaque,
  openingTags,
  over,
  paint,
  readStylesheet,
  ruleBody,
  rulesOf,
  themeTokens,
  type ContrastPreference,
  type CssRule,
  type Paint,
} from './accent-spec-support';
import { WCAG_AA_TEXT, contrastRatio, type Srgb } from './contrast';
import type { UiTheme } from './theme';

/**
 * THE INKS UNDER THE STATE LAYER (2026-12-11; ≙ UIKit's
 * `highlightedTextColor`, the ink a label takes while its cell is
 * highlighted). Owner: «Just ensure its Apple HIG compliant» for the card,
 * then «Yes, rows and tiles», then «Yes, capsules too», then «Yes, tone
 * words too», then «Yes, solid capsules», then «Yes, tone words» for a
 * tone word on a fill, then «Yes, menu rows» for a quiet line on a
 * popover's row, then «Yes, fix the hints» for a quiet word on a menu's
 * command
 * (`docs/design-research/decisions.md`, «In dark an interactive card has no
 * shadow»; the «One hover/press grammar» bullet of
 * `docs/styling-conventions.md`).
 *
 *   The shared grammar paints its hover and press layer over a surface's
 *   words as well as over its fill. On a dark ground that lifts the fill
 *   far more than the ink, and a quiet word fell under the 4.5:1 Apple's
 *   guidelines and WCAG ask of text: 3.80:1 on a hovered list segment. So
 *   while a card, a row or a tile wears the layer, its quiet inks read the
 *   ones the theme gives a highlighted label, a status capsule's word
 *   keeps as much of its tone as the theme gives a highlighted one, and a
 *   word drawn in a tone's own ink reads that ink's highlighted twin. A
 *   solid capsule in a tone has no ink left to step: it stands above the
 *   layer instead. A tone word on a fill, short before any layer was
 *   painted, reads its tone's ink for a fill. A quiet line on a row of a
 *   popover's list, which is a fill as well, reads the secondary ink for
 *   one. And a menu's command, which paints its layer behind its words and
 *   is no surface of the grammar's, steps its quiet inks where it paints
 *   it.
 *
 * 1. Each theme says what each quiet ink reads under the layer: itself in
 *    light, the next rung in dark.
 * 2. Hovered and pressed, with and without Increase Contrast: a quiet word
 *    holds the house floor (4.6:1) and a mark 3:1 on every ground a surface
 *    is painted on; a quiet word on a fill holds 4.6:1 on every lift over
 *    every ground; and the inks keep their order.
 * 3. The dark theme's resting inks did not hold them; the light theme's do.
 * 4. The grammar re-points the quiet inks, the tone inks and a capsule's
 *    strength on exactly the selectors it paints the layer on, behind the
 *    same gates, and nothing else steps them (a chosen row re-points the
 *    tone inks for its wash: case 9; a menu's command the quiet inks on
 *    the layer it paints itself: case 11).
 * 5. A card, a row and a tile paint the grounds measured here and draw
 *    their quiet words in the inks the grammar steps.
 * 6. A status capsule (green, amber, red) mixes its own ink, the tone at a
 *    strength. Each theme says the strength under the layer; with it the
 *    word holds 4.6:1 on its wash over every ground; the dark theme's
 *    resting strength did not; and the capsule's sheet reads the token and
 *    names no state.
 * 7. A tone word (a destructive row, a green, amber or red status word)
 *    reads one of the three `-label` inks. Each theme says its highlighted
 *    twin; with it the word holds 4.6:1 on every ground, inside a surface
 *    and as a destructive surface's own ink; the dark theme's resting inks
 *    did not; and the rows, stamps and indicators read the inks stepped.
 * 8. A solid capsule in a tone (green, amber, red at
 *    `uiProminence="increased"`) fell under the floor under the layer in
 *    both themes, and where its ink is already white or black no ink could
 *    win it back. The grammar gives it one level over the layer, inside a
 *    surface that is its own stacking context; there it reads as it does
 *    at rest, 4.6:1 or more. The neutral and the accent capsule hold under
 *    the layer and stay there.
 * 9. A tone word on a fill (a status word or a destructive row on the
 *    selection wash, the control fill, a value pill) fell under the floor
 *    at rest in dark, and under the layer in light. Each theme says a
 *    tone's ink for a fill and what that reads under the layer; with them
 *    the word holds 4.6:1 on every lift over every ground; a chosen row
 *    re-points the three inks and their highlighted twins to them, and the
 *    grammar still does the stepping.
 * 10. A row of a list on a popover (a menu's, the search field's card)
 *    lies on the control fill over the popover's material. A quiet line on
 *    it read the ink cut for a bare ground, under 4.5:1 at rest in dark.
 *    The recipe that paints the fill gives the line the secondary ink for
 *    a fill, on the rows the fill is painted on and never on a disabled
 *    one; with it the line holds 4.6:1 at rest and under the layer, the
 *    popover over every ground. A chosen row there holds with the inks it
 *    reads everywhere. A tone word in a row that is not chosen is not
 *    re-pointed, and what that leaves is measured.
 * 11. A menu's command (`[uiMenuItem]`, no list row) is no surface of the
 *    grammar's: it paints its hover, its lit option and its press as its
 *    own background, behind its words, so the layer lifts the ground and
 *    not the word. In dark the secondary ink read under 4.5:1 there: the
 *    rich text editor's «/» menu's shortcuts. The three rules that paint
 *    the layer re-point the grammar's three quiet inks to their twins, and
 *    no tone ink; with them a quiet word holds 4.6:1 lit and pressed, the
 *    menu over every ground, on its own material or a list's. What a tone
 *    word or a mark would leave there is measured.
 *
 * These cases read the sheets as they are written, through the readers of
 * `accent-spec-support.ts`, comments stripped.
 */

const PRIMARY = '--sys-color-foreground';
/** A quiet word on a bare ground. */
const WORD = '--sys-color-secondary-label';
/** A mark: a glyph, a ring, a dash. */
const MARK = '--sys-color-tertiary-label';
/** A quiet word on a fill: a chosen row's quiet line, a tile's detail. */
const FILL_WORD = '--sys-color-secondary-label-on-fill';

const QUIET: readonly string[] = [WORD, MARK, FILL_WORD];
/**
 * A word drawn straight in a tone's ink, the `-label` lift: a destructive
 * row, a green, an amber or a red status word.
 */
const TONE_WORD = {
  success: '--sys-color-success-label',
  warning: '--sys-color-warning-label',
  destructive: '--sys-color-destructive-label',
} as const;
/**
 * How much of its tone a status capsule's word keeps on its wash; the rest
 * is the primary ink. A share, not an ink: the capsule mixes its own.
 */
const STRENGTH = '--sys-tone-ink-strength';
/** Everything the grammar re-points while a surface wears the layer. */
const STEPPED: readonly string[] = [
  ...QUIET,
  ...Object.values(TONE_WORD),
  STRENGTH,
];
const highlightedOf = (token: string): string => `${token}-highlighted`;

const CARD = 'libs/ui/components/layout-and-organization/cards/card.css';
const LIST_ROW =
  'libs/ui/components/layout-and-organization/lists/list-row/list-row.css';
/** The row's second sheet: what its slots hold (list-row.ts `styleUrls`). */
const LIST_ROW_SLOTS =
  'libs/ui/components/layout-and-organization/lists/list-row/list-row.slots.css';
const LIST_GROUP =
  'libs/ui/components/layout-and-organization/lists/list-group/list-group.css';
const THEME_CONTEXTS = 'libs/ui/support/tokens/theme-contexts.css';
/**
 * The quiet channel (contextual styling, Phase 7): the ink a quiet line
 * reads, which a row that paints a fill under it writes — a chosen row, a
 * glass segment — with its highlighted twin, and the grammar steps.
 */
const QUIET_CHANNEL = '--ui-quiet-ink';
const CHOICE_TILES =
  'libs/ui/components/selection-and-input/pickers/choice-tiles/choice-tiles.css';
const MEDAL = 'libs/ui/extensions/loyalty/medal/medal.css';
const BADGE = 'libs/ui/components/status/badges/badge.css';
const STATUS_INDICATOR =
  'libs/ui/components/status/status-indicators/status-indicator.css';
// An alert's answers are the one button (contextual styling, Phase 3): its
// destructive answer is the button's destructive ink.
const BUTTON = 'libs/ui/components/menus-and-actions/buttons/button.css';
const MODIFIERS = 'libs/ui/foundations/styles/modifiers.css';

/**
 * One declaration of one rule, as its sheet says it. Prettier breaks a
 * long value after `(`, so it is folded the way a selector is. A missing
 * rule throws, and a missing declaration reads as the empty string.
 */
function said(file: string, selector: string, property: string): string {
  return foldSelector(
    declared(ruleBody(resolve(REPO_ROOT, file), selector), property) ?? '',
  );
}

// ── 1. The themes ─────────────────────────────────────────────────────

/** What each quiet ink reads while a surface wears the layer. */
const RULED: Record<UiTheme, Readonly<Record<string, string>>> = {
  // The layer costs a light ground little: every ink stays itself.
  light: {
    [WORD]: `var(${WORD})`,
    [MARK]: `var(${MARK})`,
    [FILL_WORD]: `var(${FILL_WORD})`,
  },
  // A rung up each: a word takes the ink made for a lifted ground, a mark
  // the secondary ink, and a word on a fill a mix nearer the primary ink.
  dark: {
    [WORD]: `var(${FILL_WORD})`,
    [MARK]: `var(${WORD})`,
    [FILL_WORD]: `color-mix(in srgb, var(${WORD}) 30%, var(${PRIMARY}))`,
  },
};

it('says the highlighted inks for every theme', () => {
  expect(Object.keys(RULED)).toEqual(THEMES);
});

describe.each(THEMES)('the quiet inks under the layer, %s theme', (theme) => {
  const tokens = themeTokens(theme);
  // eslint-disable-next-line security/detect-object-injection -- a theme name from the house list.
  const ruled = RULED[theme];

  it.each(QUIET)('%s takes the rung the theme names', (ink) => {
    expect(foldSelector(lookup(highlightedOf(ink), tokens))).toBe(
      // eslint-disable-next-line security/detect-object-injection -- one of the three inks above.
      ruled[ink],
    );
  });

  it('names only inks that are declared', () => {
    for (const value of Object.values(ruled)) {
      for (const [, name] of value.matchAll(/var\((--[\w-]+)\)/g)) {
        expect(() => lookup(name as string, tokens)).not.toThrow();
      }
    }
  });
});

// ── 2. The numbers ────────────────────────────────────────────────────

/** The house floor for words: a margin over the 4.5:1 of Apple and WCAG. */
const WORD_FLOOR = 4.6;
/** What a mark holds (a glyph, a ring, a dash): WCAG 1.4.11. */
const MARK_FLOOR = 3;

/** The two states that paint the layer, and the token each paints. */
const LAYERS: Readonly<Record<string, string>> = {
  hovered: '--sys-state-layer-hover',
  pressed: '--sys-state-layer-press',
};
const STATES = Object.keys(LAYERS);

/**
 * The state layer as a surface paints it. The token mixes `currentColor`,
 * which on a card, a row and a tile is the primary ink (case 5 holds that).
 * It is the strongest the layer gets: a surface in a quieter ink of its own
 * wears a weaker one.
 */
function layerOf(state: string, tokens: Map<string, string>): Paint {
  return layerIn(PRIMARY, state, tokens);
}

/**
 * The state layer of a surface that is itself drawn in an ink: a
 * destructive row, an alert's destructive action. The token mixes
 * `currentColor`, which there is that ink.
 */
function layerIn(
  ink: string,
  state: string,
  tokens: Map<string, string>,
): Paint {
  // eslint-disable-next-line security/detect-object-injection -- a state of the table above.
  const token = LAYERS[state] as string;
  return paint(
    lookup(token, tokens).replace('currentColor', `var(${ink})`),
    tokens,
  );
}

/** An opaque colour a rule paints; a translucent one throws. */
function solid(value: string, tokens: Map<string, string>): Srgb {
  const painted = paint(value, tokens);
  if (painted.alpha !== 1) throw new Error(`not opaque: ${value}`);
  return painted.rgb;
}

/**
 * Every opaque ground a surface is painted on: the page (a row or a medal
 * tile standing on it), a card or a sheet, a grouped segment and the muted
 * card (one token), an elevated card, and the accent card's own fill.
 */
function bareGrounds(
  theme: UiTheme,
  contrast: ContrastPreference,
): Readonly<Record<string, Srgb>> {
  const { page, surface, segment, elevated } = groundsOf(theme, contrast);
  return {
    'the page': page,
    'a card or sheet surface': surface,
    'a grouped segment': segment,
    'an elevated card': elevated,
    'an accent card': solid(
      said(CARD, ".ui-card[data-tone='accent']", 'background'),
      themeTokens(theme, contrast),
    ),
  };
}

/**
 * What lifts a ground under a quiet word: the control fill (a choice tile,
 * a segment on a popover), a value pill (the bordered button's rest fill),
 * and the selection wash of a chosen row or tile.
 */
function lifts(tokens: Map<string, string>): Readonly<Record<string, Paint>> {
  return {
    'the control fill': paint(lookup('--sys-color-fill', tokens), tokens),
    'a value pill': paint(
      `color-mix(in srgb, var(${PRIMARY}) var(--sys-alpha-interactive), transparent)`,
      tokens,
    ),
    'the selection wash': paint(
      said(LIST_ROW, '.ui-list-row[data-selected]', 'background'),
      tokens,
    ),
  };
}

const GROUND_NAMES = Object.keys(bareGrounds('light', 'no-preference'));
const LIFT_NAMES = Object.keys(lifts(themeTokens('light')));

/**
 * What an ink reads on a ground under a layer: the layer is painted over
 * the ground AND over the ink, so both are composited.
 */
function under(layer: Paint, ink: Srgb, ground: Srgb): number {
  return contrastRatio(over(layer, ink), over(layer, ground));
}

interface Inks {
  readonly word: string;
  readonly mark: string;
  readonly fillWord: string;
}

const RESTING: Inks = { word: WORD, mark: MARK, fillWord: FILL_WORD };
const HIGHLIGHTED: Inks = {
  word: highlightedOf(WORD),
  mark: highlightedOf(MARK),
  fillWord: highlightedOf(FILL_WORD),
};

/** One theme under one contrast preference, ready to be measured. */
function measure(theme: UiTheme, contrast: ContrastPreference) {
  const tokens = themeTokens(theme, contrast);
  const grounds = bareGrounds(theme, contrast);
  const lifting = lifts(tokens);
  const ground = (name: string): Srgb => {
    // eslint-disable-next-line security/detect-object-injection -- a ground of the table above.
    const found = grounds[name];
    if (found === undefined) throw new Error(`no ground «${name}»`);
    return found;
  };
  return {
    /** A token's ink on a bare ground, under a state's layer. */
    onGround: (token: string, name: string, state: string): number =>
      under(layerOf(state, tokens), opaque(token, tokens), ground(name)),
    /** A token's ink on a lift over a ground, under a state's layer. */
    onLift: (
      token: string,
      lift: string,
      name: string,
      state: string,
    ): number => {
      // eslint-disable-next-line security/detect-object-injection -- a lift of the table above.
      const top = lifting[lift];
      if (top === undefined) throw new Error(`no lift «${lift}»`);
      return under(
        layerOf(state, tokens),
        opaque(token, tokens),
        over(top, ground(name)),
      );
    },
  };
}

const CONTRASTS: readonly ContrastPreference[] = ['no-preference', 'more'];

const ON_GROUND = GROUND_NAMES.flatMap((ground) =>
  STATES.map((state) => ({ ground, state })),
);
const ON_LIFT = LIFT_NAMES.flatMap((lift) =>
  GROUND_NAMES.flatMap((ground) =>
    STATES.map((state) => ({ lift, ground, state })),
  ),
);

it('measures every ground the system names, and every card tone', () => {
  const tokens = themeTokens('light');
  // The three card tones that are a ground of the system, by its token.
  expect(said(CARD, '.ui-card', 'background')).toBe('var(--sys-color-surface)');
  expect(said(CARD, ".ui-card[data-tone='elevated']", 'background')).toBe(
    'var(--sys-color-surface-elevated)',
  );
  expect(said(CARD, ".ui-card[data-tone='muted']", 'background')).toBe(
    'var(--sys-color-surface-secondary)',
  );
  // …and the fourth is measured from its own rule, an opaque mix.
  expect(() =>
    solid(said(CARD, ".ui-card[data-tone='accent']", 'background'), tokens),
  ).not.toThrow();
});

describe.each(THEMES)('a surface under the state layer, %s theme', (theme) => {
  describe.each(CONTRASTS)('prefers-contrast: %s', (contrast) => {
    const { onGround, onLift } = measure(theme, contrast);

    it.each(ON_GROUND)(
      `a quiet word holds ${WORD_FLOOR}:1 on $ground, $state`,
      ({ ground, state }) => {
        expect(
          onGround(HIGHLIGHTED.word, ground, state),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(ON_GROUND)(
      `a mark holds ${MARK_FLOOR}:1 on $ground, $state`,
      ({ ground, state }) => {
        expect(
          onGround(HIGHLIGHTED.mark, ground, state),
        ).toBeGreaterThanOrEqual(MARK_FLOOR);
      },
    );

    it.each(ON_GROUND)(
      'keeps the inks in order on $ground, $state: mark, word, primary',
      ({ ground, state }) => {
        const mark = onGround(HIGHLIGHTED.mark, ground, state);
        const word = onGround(HIGHLIGHTED.word, ground, state);
        // Under Increase Contrast a mark is drawn in the word's ink.
        expect(mark).toBeLessThanOrEqual(word);
        expect(word).toBeLessThan(onGround(PRIMARY, ground, state));
      },
    );

    it.each(ON_LIFT)(
      `a quiet word on a fill holds ${WORD_FLOOR}:1 on $lift over $ground, $state`,
      ({ lift, ground, state }) => {
        expect(
          onLift(HIGHLIGHTED.fillWord, lift, ground, state),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(ON_LIFT)(
      'a quiet word on a fill stays a step under the primary ink, and never dims, on $lift over $ground, $state',
      ({ lift, ground, state }) => {
        const highlighted = onLift(HIGHLIGHTED.fillWord, lift, ground, state);
        expect(highlighted).toBeLessThan(onLift(PRIMARY, lift, ground, state));
        expect(highlighted).toBeGreaterThanOrEqual(
          onLift(RESTING.fillWord, lift, ground, state),
        );
      },
    );
  });
});

// ── 3. Why ────────────────────────────────────────────────────────────

describe('why the dark theme steps the quiet inks', () => {
  const { onGround, onLift } = measure('dark', 'no-preference');

  it('a quiet word fell under 4.5:1 the moment a surface was hovered or pressed', () => {
    // A row on a grouped segment, hovered: 3.80:1.
    expect(onGround(RESTING.word, 'a grouped segment', 'hovered')).toBeLessThan(
      WCAG_AA_TEXT,
    );
    // An elevated card, hovered: 3.70:1.
    expect(onGround(RESTING.word, 'an elevated card', 'hovered')).toBeLessThan(
      WCAG_AA_TEXT,
    );
    // A plain card held Apple's number on hover and lost it on press.
    expect(
      onGround(RESTING.word, 'a card or sheet surface', 'pressed'),
    ).toBeLessThan(WCAG_AA_TEXT);
  });

  it('a mark fell under 3:1', () => {
    // An elevated card, pressed: 2.62:1.
    expect(onGround(RESTING.mark, 'an elevated card', 'pressed')).toBeLessThan(
      MARK_FLOOR,
    );
    // A row on a grouped segment, pressed: 2.69:1.
    expect(onGround(RESTING.mark, 'a grouped segment', 'pressed')).toBeLessThan(
      MARK_FLOOR,
    );
  });

  it('a quiet word on a fill fell under 4.5:1 on a chosen row and on a tile', () => {
    // A chosen row in a group, hovered: 4.30:1; pressed 3.94.
    expect(
      onLift(
        RESTING.fillWord,
        'the selection wash',
        'a grouped segment',
        'hovered',
      ),
    ).toBeLessThan(WCAG_AA_TEXT);
    // A choice tile on an elevated card, pressed: 4.04:1.
    expect(
      onLift(
        RESTING.fillWord,
        'the control fill',
        'an elevated card',
        'pressed',
      ),
    ).toBeLessThan(WCAG_AA_TEXT);
  });

  it('35% of the secondary ink, the next round share, does not hold a pressed pill on an elevated card', () => {
    const tokens = themeTokens('dark');
    const ink = solid(
      `color-mix(in srgb, var(${WORD}) 35%, var(${PRIMARY}))`,
      tokens,
    );
    const pill = lifts(tokens)['a value pill'] as Paint;
    const ground = over(pill, groundsOf('dark').elevated);
    expect(under(layerOf('pressed', tokens), ink, ground)).toBeLessThan(
      WORD_FLOOR,
    );
  });
});

describe('why the light theme keeps its inks', () => {
  const { onGround, onLift } = measure('light', 'no-preference');

  it.each(ON_GROUND)(
    'the resting word and mark hold their floors on $ground, $state',
    ({ ground, state }) => {
      expect(onGround(RESTING.word, ground, state)).toBeGreaterThanOrEqual(
        WORD_FLOOR,
      );
      expect(onGround(RESTING.mark, ground, state)).toBeGreaterThanOrEqual(
        MARK_FLOOR,
      );
    },
  );

  it.each(ON_LIFT)(
    'the resting word on a fill holds its floor on $lift over $ground, $state',
    ({ lift, ground, state }) => {
      expect(
        onLift(RESTING.fillWord, lift, ground, state),
      ).toBeGreaterThanOrEqual(WORD_FLOOR);
    },
  );
});

// ── 4. The grammar re-points the inks where it paints the layer ───────

const HOVER_GATE = '@media (hover: hover)';
const grammar = rulesOf(
  readStylesheet(resolve(REPO_ROOT, MODIFIERS)),
  MODIFIERS,
);

/** The grammar's two rules that paint the layer on a live surface. */
const layerRules = grammar.filter(
  (rule) =>
    rule.selector.startsWith('[data-interactive]') &&
    rule.selector.endsWith('::after') &&
    /--sys-state-layer-(?:hover|press)\b/.test(
      declared(rule.body, 'background') ?? '',
    ),
);

/** A rule that sets a quiet ink, a tone ink or a capsule's strength as a custom property. */
const repoints = (rule: CssRule): boolean =>
  STEPPED.some((token) => declared(rule.body, token) !== undefined);

/** Every custom property a rule's body declares. */
const declaredNames = (body: string): string[] =>
  [...body.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)].map(
    ([, name]) => name as string,
  );

interface Placed {
  readonly selector: string;
  readonly hoverGated: boolean;
}

const placed = (rules: readonly CssRule[]): Placed[] =>
  rules
    .map((rule) => ({
      selector: rule.selector.replace(/::after$/, ''),
      hoverGated: rule.within.includes(HOVER_GATE),
    }))
    .sort((a, b) => a.selector.localeCompare(b.selector));

describe('modifiers.css · the inks step where the layer is painted', () => {
  it('finds the grammar’s hover and press layers', () => {
    expect(
      layerRules.map((rule) => declared(rule.body, 'background')).sort(),
    ).toEqual(
      Object.values(LAYERS)
        .map((token) => `var(${token})`)
        .sort(),
    );
  });

  it('re-points the inks on the layer’s own selectors, behind the same gates', () => {
    const found = placed(grammar.filter(repoints));
    expect(found).toEqual(placed(layerRules));
    // One of the two is the hover, behind the gate; the other the press.
    expect(found.map((rule) => rule.hoverGated).sort()).toEqual([false, true]);
  });

  it('gives each quiet ink, each tone ink and a capsule’s strength the theme’s highlighted one, and sets nothing else', () => {
    const rules = grammar.filter(repoints);
    expect(rules).toHaveLength(2);
    for (const rule of rules) {
      expect(declaredNames(rule.body).sort()).toEqual(
        [...STEPPED, QUIET_CHANNEL].sort(),
      );
      for (const token of STEPPED) {
        expect(foldSelector(declared(rule.body, token) ?? '')).toBe(
          `var(${highlightedOf(token)})`,
        );
      }
      // …and the quiet channel its twin, which only a fill writes: where
      // none did the channel goes unset and a line reads the stepped ink.
      expect(declared(rule.body, QUIET_CHANNEL)).toBe(
        `var(${highlightedOf(QUIET_CHANNEL)})`,
      );
      expect(declared(rule.body, 'color')).toBeUndefined();
      expect(rule.within).toContain('@layer sys-components');
    }
  });

  it('keys neither rule on a theme: the theme files decide', () => {
    for (const rule of grammar.filter(repoints)) {
      expect(rule.selector).not.toContain('data-theme');
      expect(
        rule.within.some((atRule) => atRule.includes('prefers-color-scheme')),
      ).toBe(false);
    }
  });
});

/** A chosen row: the one surface that is a fill under whatever it holds. */
const CHOSEN_ROW = '.ui-list-row[data-selected]';
/** The gate the grammar paints its layer behind: a surface that is not disabled. */
const LIVE = ":not(:disabled, [aria-disabled='true'], [data-disabled])";
/**
 * A glass segment (a list's row on a menu's material) that is not chosen
 * nor disabled: a fill under a quiet line, which writes the quiet channel.
 */
const GLASS_ROW = `.ui-list-row[data-row-background='glass']:not([data-selected])${LIVE}`;
/** The quiet stamp (`uiForegroundStyle="secondary"`), as modifiers.css keys it. */
const QUIET_STAMP =
  "[data-foreground-style='secondary'][data-foreground-style]";
const STATUS_DETAIL = '.ui-status-indicator > [uidetail]';
/**
 * A row's trailing detail, as list-row.css keys it: every slot of a row that
 * is not prominent, chosen or a figure, at the weight of one type selector,
 * so an element in the slot that draws its own ink keeps it.
 */
const TRAILING_DETAIL =
  ":where(.ui-list-row:not([data-variant='prominent'], [data-selected], [data-trailing-prominence='primary']) > [uitrailing]):not(svg)";
/**
 * A quiet capsule's words (`decreased`, no capsule drawn): the badge's own
 * foreground at that prominence is a quiet line, so it reads the channel a
 * row writes under it (badge.ts «ITS WORDS ARE ITS OWN FOREGROUND»).
 */
const QUIET_BADGE = ".ui-badge[data-prominence='decreased']";
/** The quiet lines: they read the quiet channel. */
const QUIET_READERS: readonly string[] = [
  QUIET_STAMP,
  STATUS_DETAIL,
  TRAILING_DETAIL,
  QUIET_BADGE,
];
/** The rows that paint a fill under a quiet line: they write the channel. */
const QUIET_WRITERS: readonly string[] = [CHOSEN_ROW, GLASS_ROW];
/**
 * A disabled row (≙ `.disabled(true)`): it points the channel at its own
 * tertiary words, so its quiet lines dim with its title. It paints no fill
 * and wears no layer, so it declares no highlighted twin.
 */
const DISABLED_ROW =
  ".ui-list-row:not([data-ui-context='menu'], [data-row-background='glass'], [data-variant='prominent']):is(:disabled, [aria-disabled='true'])";
const MEDIA_CARD = 'libs/ui/components/content/media/media-card/media-card.css';
/**
 * Over media: a media card's caption writes the muted on-media ink for its
 * quiet lines. It takes no pointer and the state layer belongs to the
 * button around the card, whose hover re-point its own value hides, so it
 * needs no highlighted twin.
 */
const OVER_MEDIA_WRITERS: readonly (readonly [string, string])[] = [
  [MEDIA_CARD, '.ui-media-card__caption'],
];
/**
 * A disabled picker's trigger (≙ `.disabled(true)` on a Picker): like the
 * disabled row it points the channel at its own tertiary words, so the
 * quiet ⌃⌄ of a label-position picker dims with them. It paints no fill
 * and wears no layer, so it declares no highlighted twin.
 */
const DISABLED_WRITERS: readonly (readonly [string, string])[] = [
  [
    'libs/ui/components/selection-and-input/pickers/choice-menu/choice-menu.css',
    '.ui-choice-menu__trigger:disabled',
  ],
];
/** A declaration that only resets the channel at a run's start. */
const resets = (body: string, name: string): boolean =>
  declared(body, name) === 'initial';

const MENU = 'libs/ui/components/menus-and-actions/menus/menu.css';
/**
 * The three rules of menu.css that paint a command's layer (case 11): a
 * command (`[uiMenuItem]` on a button, no list row) wears it as its own
 * background, behind its words. The hover is the fine pointer's; the
 * option the field holds is lit with the hover's layer on every device.
 */
const COMMAND_LAYERS = {
  hovered:
    ".ui-menu__item[data-menu-item-style='command']:not([role='option'], [disabled], [aria-disabled='true']):hover",
  lit: ".ui-menu__item[data-menu-item-style='command'][role='option'][aria-selected='true']",
  pressed:
    ".ui-menu__item[data-menu-item-style='command']:not([aria-selected='true'], [disabled], [aria-disabled='true']):active",
} as const;

it('no card, tile, capsule or indicator restates the rule: outside the grammar a chosen row re-points inks for its wash (case 9), and a command for the layer it paints itself (case 11)', () => {
  // The token sheets declare them; everything else only reads them.
  const restated = lawRules()
    .filter((rule) => !rule.file.startsWith('libs/ui/support/tokens/'))
    .filter(repoints)
    .filter((rule) => rule.file !== MODIFIERS)
    .map((rule) => `${rule.file} ${rule.selector}`)
    .sort();
  expect(restated).toEqual(
    [
      `${LIST_ROW} ${CHOSEN_ROW}`,
      ...Object.values(COMMAND_LAYERS).map((selector) => `${MENU} ${selector}`),
    ].sort(),
  );
});

it('the highlighted inks and the highlighted strength are read where a layer is painted: by the grammar, and by a command’s three layers (case 11)', () => {
  const reads =
    /var\(\s*--sys-(?:color-(?:secondary-label(?:-on-fill)?|tertiary-label|(?:success|warning|destructive)-label)|tone-ink-strength)-highlighted\s*\)/;
  const readers = lawRules()
    .filter((rule) => reads.test(rule.body))
    .map((rule) => `${rule.file} ${rule.selector}`);
  const grammarReaders = grammar
    .filter((rule) => reads.test(rule.body))
    .map((rule) => `${MODIFIERS} ${rule.selector}`);
  expect(readers.sort()).toEqual(
    [
      ...grammarReaders,
      ...Object.values(COMMAND_LAYERS).map((selector) => `${MENU} ${selector}`),
      // The rows that write the quiet channel name its twin for the grammar.
      `${LIST_ROW} ${CHOSEN_ROW}`,
      `${LIST_ROW} ${GLASS_ROW}`,
    ].sort(),
  );
});

// ── 5. The surfaces ───────────────────────────────────────────────────

/**
 * A grouped segment: a row that draws the segment where it stands (in a
 * list, a form), on a page or as glass on a menu's material — its own
 * stamp, no rule of the group's over its children.
 */
const SEGMENT =
  ".ui-list-row:is([data-row-background='segment'], [data-row-background='glass'])";
const CHOSEN_SEGMENT =
  ".ui-list-row[data-selected]:is([data-row-background='segment'], [data-row-background='glass'])";
/** The segment's fill knob, as the row reads it: the segment grey by default. */
const FILL_KNOB = /var\(--ui-list-row-fill, (var\(--[\w-]+\))\)/;
/** A segment's paint on a page: the knob unset, its default. */
const onPage = (value: string): string => value.replace(FILL_KNOB, '$1');
/** The list's context block that lays a glass segment on the control fill. */
const GLASS_BLOCK =
  ".ui-list-row[data-ui-context='list'][data-row-background='glass']";
/** A segment's paint on a menu's glass: the knob as the context block sets it. */
const onGlass = (value: string): string =>
  value.replace(
    FILL_KNOB,
    said(THEME_CONTEXTS, GLASS_BLOCK, '--ui-list-row-fill'),
  );

describe('a card, a row and a tile under the grammar', () => {
  it.each([
    ['a card', CARD, '.ui-card'],
    ['a row', LIST_ROW, '.ui-list-row'],
    ['a choice tile', CHOICE_TILES, '.ui-choice-tile'],
    ['a medal tile', MEDAL, '.ui-medal'],
  ] as const)(
    '%s wears the layer in the primary ink, its own colour',
    (_, file, selector) => {
      expect(said(file, selector, 'color')).toBe(`var(${PRIMARY})`);
    },
  );

  it('a row in a group and a neutral row stand on the segment grey', () => {
    expect(said(LIST_ROW, SEGMENT, 'background')).toBe(
      'var(--ui-list-row-fill, var(--sys-color-surface-secondary))',
    );
    expect(onPage(said(LIST_ROW, SEGMENT, 'background'))).toBe(
      'var(--sys-color-surface-secondary)',
    );
    expect(
      said(LIST_ROW, ".ui-list-row[data-variant='neutral']", 'background'),
    ).toBe('var(--sys-color-surface-secondary)');
  });

  it('a tile stands on the control fill, and a chosen tile on the chosen row’s wash', () => {
    expect(said(CHOICE_TILES, '.ui-choice-tile', 'background')).toBe(
      'var(--sys-color-fill)',
    );
    expect(
      said(CHOICE_TILES, '.ui-choice-tile[data-selected]', 'background'),
    ).toBe(said(LIST_ROW, '.ui-list-row[data-selected]', 'background'));
  });

  it.each(THEMES)(
    'a chosen segment paints the selection wash over the segment grey, %s theme',
    (theme) => {
      const tokens = themeTokens(theme);
      const painted = solid(
        onPage(said(LIST_ROW, CHOSEN_SEGMENT, 'background')),
        tokens,
      );
      const measured = over(
        lifts(tokens)['the selection wash'] as Paint,
        groundsOf(theme).segment,
      );
      for (const channel of [0, 1, 2] as const) {
        // eslint-disable-next-line security/detect-object-injection -- a channel index, 0 to 2.
        expect(painted[channel]).toBeCloseTo(measured[channel], 6);
      }
    },
  );

  it.each([
    ['a row’s trailing detail', LIST_ROW_SLOTS, TRAILING_DETAIL, WORD],
    [
      'a chosen row’s quiet line, through the channel the row writes',
      LIST_ROW,
      CHOSEN_ROW,
      FILL_WORD,
    ],
    [
      'a status line’s detail',
      STATUS_INDICATOR,
      '.ui-status-indicator > [uidetail]',
      WORD,
    ],
    [
      'a choice tile’s detail',
      CHOICE_TILES,
      '.ui-choice-tile__detail',
      FILL_WORD,
    ],
    ['a medal tile’s caption', MEDAL, '.ui-medal__caption', WORD],
    [
      'a quiet capsule’s words (no capsule drawn), through the channel',
      BADGE,
      QUIET_BADGE,
      WORD,
    ],
    [
      'the secondary stamp',
      MODIFIERS,
      "[data-foreground-style='secondary'][data-foreground-style]",
      WORD,
    ],
    [
      'a glass segment’s quiet line, through the channel the row writes',
      LIST_ROW,
      GLASS_ROW,
      FILL_WORD,
    ],
    [
      'the tertiary stamp',
      MODIFIERS,
      "[data-foreground-style='tertiary'][data-foreground-style]",
      MARK,
    ],
  ] as const)('%s reads an ink the grammar steps', (_, file, selector, ink) => {
    // A quiet line reads the channel, falling back to the plain ink; a row
    // that paints a fill under it writes the channel, and nothing else.
    const quiet = QUIET_READERS.includes(selector);
    const writes = QUIET_WRITERS.includes(selector);
    expect(
      writes
        ? said(file, selector, QUIET_CHANNEL)
        : said(file, selector, 'color'),
    ).toBe(quiet ? `var(${QUIET_CHANNEL}, var(${ink}))` : `var(${ink})`);
  });

  /**
   * A row's disclosure (R2) is a mark in the tertiary ink, said as the knob
   * a chevron reads (`--ui-disclosure-ink`, list-row.slots.css → icon.css).
   * The knob names the token, which the grammar re-points on the hovered or
   * pressed row above the slot that says it, so the chevron steps with every
   * tertiary mark.
   */
  it('a row’s disclosure reads the mark’s ink the grammar steps, through the knob its chevron reads', () => {
    expect(
      said(
        LIST_ROW_SLOTS,
        ":where(.ui-list-row:not([data-variant='prominent'])) > .ui-list-row__disclosure, :where(.ui-list-row:not([data-variant='prominent']) > [uitrailing])",
        '--ui-disclosure-ink',
      ),
    ).toBe(`var(${MARK})`);
    expect(
      said(
        'libs/ui/foundations/icons/icon/icon.css',
        "ui-icon:where([data-name='nav.disclosure']):not(svg)",
        'color',
      ),
    ).toBe('var(--ui-disclosure-ink, var(--ui-icon-ink, currentColor))');
    expect(STEPPED).toContain(MARK);
  });

  /**
   * A status line's detail carries no stamp, so it reads the quiet channel
   * the chosen row writes, as the stamp does. Without it the detail stood
   * on the wash in the ink cut for a bare ground.
   */
  describe('why a chosen row names a status line’s detail', () => {
    const WASH = 'the selection wash';
    const SEGMENT_GROUND = 'a grouped segment';
    const atRest = (theme: UiTheme, token: string, ground: string): number => {
      const tokens = themeTokens(theme);
      // eslint-disable-next-line security/detect-object-injection -- a ground of the table above.
      const below = bareGrounds(theme, 'no-preference')[ground];
      if (below === undefined) throw new Error(`no ground «${ground}»`);
      const wash = lifts(tokens)['the selection wash'] as Paint;
      return contrastRatio(opaque(token, tokens), over(wash, below));
    };

    it('in dark the plain ink is under 4.5:1 at rest on a chosen segment, and under the layer', () => {
      expect(atRest('dark', WORD, SEGMENT_GROUND)).toBeLessThan(WCAG_AA_TEXT);
      const on = measure('dark', 'no-preference');
      for (const state of STATES) {
        expect(
          on.onLift(highlightedOf(WORD), WASH, SEGMENT_GROUND, state),
        ).toBeLessThan(WCAG_AA_TEXT);
      }
    });

    it('in light it holds at rest there, and falls under 4.5:1 under the layer', () => {
      expect(atRest('light', WORD, SEGMENT_GROUND)).toBeGreaterThanOrEqual(
        WORD_FLOOR,
      );
      const on = measure('light', 'no-preference');
      for (const state of STATES) {
        expect(
          on.onLift(highlightedOf(WORD), WASH, SEGMENT_GROUND, state),
        ).toBeLessThan(WCAG_AA_TEXT);
      }
    });

    it.each(
      THEMES.flatMap((theme) =>
        GROUND_NAMES.map((ground) => ({ theme, ground })),
      ),
    )(
      'the ink for a fill holds 4.6:1 at rest on the wash over $ground, $theme theme',
      ({ theme, ground }) => {
        expect(atRest(theme, FILL_WORD, ground)).toBeGreaterThanOrEqual(
          WORD_FLOOR,
        );
      },
    );
  });
});

// ── 6. The status capsule ─────────────────────────────────────────────

/**
 * The tones whose capsule mixes its own ink from the tone. The accent
 * capsule's words and the neutral's are the primary ink, which needs no
 * step, and a quiet capsule's are the secondary ink, stepped above.
 */
const TONES = ['success', 'warning', 'destructive'] as const;
type Tone = (typeof TONES)[number];

interface CapsuleFace {
  /** The ink of the word, as badge.css mixes it. */
  readonly ink: string;
  /** The wash behind the word. */
  readonly wash: string;
}

const CAPSULE = new Map<Tone, CapsuleFace>(
  TONES.map((tone) => {
    const face = `.ui-badge[data-tone='${tone}']`;
    return [
      tone,
      {
        ink: said(BADGE, face, '--ui-badge-ink'),
        wash: said(BADGE, face, '--ui-badge-tint'),
      },
    ];
  }),
);

function faceOf(tone: Tone): CapsuleFace {
  const face = CAPSULE.get(tone);
  if (face === undefined) throw new Error(`no capsule «${tone}»`);
  return face;
}

/** A token's literal value, through its aliases: what <html> settles. */
function settled(name: string, tokens: Map<string, string>): string {
  const value = lookup(name, tokens);
  const alias = aliasOf(value);
  return alias === undefined ? value : settled(alias, tokens);
}

/** How much of its tone a capsule's word keeps while its surface wears the layer. */
const RULED_STRENGTH: Record<UiTheme, string> = {
  // The layer darkens the wash and the word together: the strength stays.
  light: `var(${STRENGTH})`,
  // Less of the tone and more of the primary ink.
  dark: '35%',
};

it('says the highlighted strength for every theme', () => {
  expect(Object.keys(RULED_STRENGTH)).toEqual(THEMES);
});

describe.each(THEMES)('a status capsule’s strength, %s theme', (theme) => {
  const tokens = themeTokens(theme);

  it('is 60% at rest, the same in both themes', () => {
    expect(lookup(STRENGTH, tokens)).toBe('60%');
  });

  it('takes the share the theme names under the layer', () => {
    expect(foldSelector(lookup(highlightedOf(STRENGTH), tokens))).toBe(
      // eslint-disable-next-line security/detect-object-injection -- a theme name from the house list.
      RULED_STRENGTH[theme],
    );
  });
});

/** One theme under one contrast preference: a capsule, ready to be measured. */
function measureCapsule(theme: UiTheme, contrast: ContrastPreference) {
  const tokens = themeTokens(theme, contrast);
  const grounds = bareGrounds(theme, contrast);
  /**
   * The word's ink at a strength. The grammar re-points the strength on
   * the surface and the capsule's own rule mixes its ink from what it
   * inherits, so the capsule's rule is read against the stepped token.
   */
  const inkAt = (tone: Tone, strength: string): Srgb =>
    solid(faceOf(tone).ink, new Map(tokens).set(STRENGTH, strength));
  /** The capsule's wash over a ground: what the word stands on. */
  const washed = (tone: Tone, name: string): Srgb => {
    // eslint-disable-next-line security/detect-object-injection -- a ground of the table above.
    const ground = grounds[name];
    if (ground === undefined) throw new Error(`no ground «${name}»`);
    return over(paint(faceOf(tone).wash, tokens), ground);
  };
  return {
    /** The strength at rest, and the one the theme gives under the layer. */
    resting: settled(STRENGTH, tokens),
    highlighted: settled(highlightedOf(STRENGTH), tokens),
    /** The word at a strength on its wash over a ground, under no layer. */
    atRest: (tone: Tone, name: string, strength: string): number =>
      contrastRatio(inkAt(tone, strength), washed(tone, name)),
    /** The same under a state's layer. */
    word: (tone: Tone, name: string, state: string, strength: string): number =>
      under(layerOf(state, tokens), inkAt(tone, strength), washed(tone, name)),
    /** The primary ink on the same wash, under a state's layer. */
    primary: (tone: Tone, name: string, state: string): number =>
      under(
        layerOf(state, tokens),
        opaque(PRIMARY, tokens),
        washed(tone, name),
      ),
  };
}

const ON_CAPSULE = TONES.flatMap((tone) =>
  GROUND_NAMES.flatMap((ground) =>
    STATES.map((state) => ({ tone, ground, state })),
  ),
);
const CAPSULE_AT_REST = TONES.flatMap((tone) =>
  GROUND_NAMES.map((ground) => ({ tone, ground })),
);

describe.each(THEMES)(
  'a status capsule under the state layer, %s theme',
  (theme) => {
    describe.each(CONTRASTS)('prefers-contrast: %s', (contrast) => {
      const capsule = measureCapsule(theme, contrast);

      it.each(ON_CAPSULE)(
        `a $tone capsule’s word holds ${WORD_FLOOR}:1 on its wash over $ground, $state`,
        ({ tone, ground, state }) => {
          expect(
            capsule.word(tone, ground, state, capsule.highlighted),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        },
      );

      it.each(ON_CAPSULE)(
        'a $tone capsule’s word stays a step under the primary ink, and never dims, over $ground, $state',
        ({ tone, ground, state }) => {
          const highlighted = capsule.word(
            tone,
            ground,
            state,
            capsule.highlighted,
          );
          expect(highlighted).toBeLessThan(
            capsule.primary(tone, ground, state),
          );
          expect(highlighted).toBeGreaterThanOrEqual(
            capsule.word(tone, ground, state, capsule.resting),
          );
        },
      );

      it.each(CAPSULE_AT_REST)(
        `a $tone capsule’s word holds ${WORD_FLOOR}:1 at rest over $ground`,
        ({ tone, ground }) => {
          expect(
            capsule.atRest(tone, ground, capsule.resting),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        },
      );
    });
  },
);

describe('why the dark theme lowers a capsule’s strength', () => {
  const capsule = measureCapsule('dark', 'no-preference');

  it('at its resting strength every tone fell under 4.5:1 under the layer', () => {
    // A red capsule on an elevated card, hovered: 3.75:1 (4.71 at rest).
    expect(
      capsule.word(
        'destructive',
        'an elevated card',
        'hovered',
        capsule.resting,
      ),
    ).toBeLessThan(WCAG_AA_TEXT);
    // A green one on a grouped segment, pressed: 4.27:1.
    expect(
      capsule.word('success', 'a grouped segment', 'pressed', capsule.resting),
    ).toBeLessThan(WCAG_AA_TEXT);
    // An amber one on an elevated card, pressed: 4.27:1.
    expect(
      capsule.word('warning', 'an elevated card', 'pressed', capsule.resting),
    ).toBeLessThan(WCAG_AA_TEXT);
  });

  it('40%, the next round share, does not hold a pressed red capsule on an elevated card', () => {
    // 4.49:1 there, where 35% reads 4.80.
    expect(
      capsule.word('destructive', 'an elevated card', 'pressed', '40%'),
    ).toBeLessThan(WORD_FLOOR);
  });
});

describe('why the light theme keeps a capsule’s strength', () => {
  const capsule = measureCapsule('light', 'no-preference');

  it.each(ON_CAPSULE)(
    'the resting strength holds the floor for a $tone capsule over $ground, $state',
    ({ tone, ground, state }) => {
      expect(
        capsule.word(tone, ground, state, capsule.resting),
      ).toBeGreaterThanOrEqual(WORD_FLOOR);
    },
  );
});

describe('badge.css · a capsule’s word reads the strength', () => {
  it('a capsule draws its word in its ink, on its wash', () => {
    expect(said(BADGE, '.ui-badge', 'color')).toBe('var(--ui-badge-ink)');
    expect(said(BADGE, '.ui-badge', 'background')).toBe('var(--ui-badge-tint)');
  });

  it.each(TONES)(
    'the %s capsule mixes its ink from the tone at the strength, on the tone’s wash',
    (tone) => {
      expect(faceOf(tone).ink).toBe(
        `color-mix(in srgb, var(--sys-color-${tone}) var(${STRENGTH}), var(${PRIMARY}))`,
      );
      expect(faceOf(tone).wash).toBe(
        `color-mix(in srgb, var(--sys-color-${tone}) var(--sys-alpha-tint), transparent)`,
      );
    },
  );

  it('names no state, no pressable surface and no theme: the grammar and the theme files decide', () => {
    const rules = rulesOf(readStylesheet(resolve(REPO_ROOT, BADGE)), BADGE);
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      expect(rule.selector).not.toMatch(
        /:hover|:active|data-interactive|data-theme/,
      );
      expect(
        rule.within.some(
          (atRule) =>
            atRule.includes('prefers-color-scheme') || atRule.includes('hover'),
        ),
      ).toBe(false);
    }
  });

  it('the strength is read by the capsule alone', () => {
    const reads = /var\(\s*--sys-tone-ink-strength\s*\)/;
    const readers = lawRules()
      .filter((rule) => !rule.file.startsWith('libs/ui/support/tokens/'))
      .filter((rule) => reads.test(rule.body))
      .map((rule) => rule.file);
    expect([...new Set(readers)]).toEqual([BADGE]);
  });
});

// ── 7. The tone words ─────────────────────────────────────────────────

/** A tone's ink, the one its words are drawn in. */
// eslint-disable-next-line security/detect-object-injection -- a tone of the list above.
const toneWordOf = (tone: Tone): string => TONE_WORD[tone];

/** What a tone's ink reads while a surface wears the layer. */
const RULED_TONE_WORD: Record<UiTheme, (ink: string) => string> = {
  // The layer darkens the ground and the word together: the ink stays.
  light: (ink) => `var(${ink})`,
  // Less of the tone and more of the primary ink: one share for the three.
  dark: (ink) => `color-mix(in srgb, var(${ink}) 70%, var(${PRIMARY}))`,
};

it('says the highlighted tone inks for every theme', () => {
  expect(Object.keys(RULED_TONE_WORD)).toEqual(THEMES);
});

describe.each(THEMES)('the tone inks under the layer, %s theme', (theme) => {
  const tokens = themeTokens(theme);

  it.each(TONES)('the %s word takes the ink the theme names', (tone) => {
    const ink = toneWordOf(tone);
    expect(foldSelector(lookup(highlightedOf(ink), tokens))).toBe(
      // eslint-disable-next-line security/detect-object-injection -- a theme name from the house list.
      RULED_TONE_WORD[theme](ink),
    );
  });
});

/** One theme under one contrast preference: a tone word, ready to be measured. */
function measureToneWord(theme: UiTheme, contrast: ContrastPreference) {
  const tokens = themeTokens(theme, contrast);
  const grounds = bareGrounds(theme, contrast);
  const ground = (name: string): Srgb => {
    // eslint-disable-next-line security/detect-object-injection -- a ground of the table above.
    const found = grounds[name];
    if (found === undefined) throw new Error(`no ground «${name}»`);
    return found;
  };
  return {
    /** An ink on a bare ground, under no layer. */
    atRest: (ink: string, name: string): number =>
      contrastRatio(opaque(ink, tokens), ground(name)),
    /**
     * A word inside a surface that is in the primary ink (a status word in
     * a row, a card or a tile): the layer is mixed from the primary ink.
     */
    inside: (ink: string, name: string, state: string): number =>
      under(layerOf(state, tokens), opaque(ink, tokens), ground(name)),
    /**
     * A surface that is itself drawn in the ink (a destructive row, an
     * alert's destructive action): its layer is mixed from that ink.
     */
    itself: (ink: string, name: string, state: string): number =>
      under(layerIn(ink, state, tokens), opaque(ink, tokens), ground(name)),
  };
}

const TONE_ON_GROUND = TONES.flatMap((tone) =>
  GROUND_NAMES.flatMap((ground) =>
    STATES.map((state) => ({ tone, ground, state })),
  ),
);
const TONE_AT_REST = TONES.flatMap((tone) =>
  GROUND_NAMES.map((ground) => ({ tone, ground })),
);

describe.each(THEMES)(
  'a tone word under the state layer, %s theme',
  (theme) => {
    describe.each(CONTRASTS)('prefers-contrast: %s', (contrast) => {
      const word = measureToneWord(theme, contrast);

      it.each(TONE_ON_GROUND)(
        `a $tone word holds ${WORD_FLOOR}:1 on $ground, $state`,
        ({ tone, ground, state }) => {
          expect(
            word.inside(highlightedOf(toneWordOf(tone)), ground, state),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        },
      );

      it.each(TONE_ON_GROUND)(
        'a $tone word stays a step under the primary ink, and never dims, on $ground, $state',
        ({ tone, ground, state }) => {
          const ink = toneWordOf(tone);
          const highlighted = word.inside(highlightedOf(ink), ground, state);
          expect(highlighted).toBeLessThan(word.inside(PRIMARY, ground, state));
          expect(highlighted).toBeGreaterThanOrEqual(
            word.inside(ink, ground, state),
          );
        },
      );

      it.each(TONE_AT_REST)(
        `a $tone word holds ${WORD_FLOOR}:1 at rest on $ground`,
        ({ tone, ground }) => {
          expect(word.atRest(toneWordOf(tone), ground)).toBeGreaterThanOrEqual(
            WORD_FLOOR,
          );
        },
      );

      // The one tone a surface is itself drawn in: `data-role='destructive'`.
      it.each(ON_GROUND)(
        `a destructive row holds ${WORD_FLOOR}:1 under a layer mixed from its own ink, on $ground, $state`,
        ({ ground, state }) => {
          expect(
            word.itself(highlightedOf(TONE_WORD.destructive), ground, state),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        },
      );
    });
  },
);

describe('why the dark theme steps the tone inks', () => {
  const word = measureToneWord('dark', 'no-preference');

  it('every resting tone ink fell under 4.5:1 under the layer', () => {
    // A green word on an elevated card, hovered: 3.93:1 (4.92 at rest).
    expect(
      word.inside(TONE_WORD.success, 'an elevated card', 'hovered'),
    ).toBeLessThan(WCAG_AA_TEXT);
    // An amber one on a grouped segment, pressed: 3.95:1.
    expect(
      word.inside(TONE_WORD.warning, 'a grouped segment', 'pressed'),
    ).toBeLessThan(WCAG_AA_TEXT);
    // A red one on an elevated card, hovered: 4.38:1.
    expect(
      word.inside(TONE_WORD.destructive, 'an elevated card', 'hovered'),
    ).toBeLessThan(WCAG_AA_TEXT);
  });

  it('a destructive row fell under it when pressed, under a layer mixed from its own red', () => {
    // On a grouped segment: 4.47:1; on an elevated card 4.36.
    expect(
      word.itself(TONE_WORD.destructive, 'a grouped segment', 'pressed'),
    ).toBeLessThan(WCAG_AA_TEXT);
    expect(
      word.itself(TONE_WORD.destructive, 'an elevated card', 'pressed'),
    ).toBeLessThan(WCAG_AA_TEXT);
  });

  it('75%, the next round share, does not hold a pressed green word on an elevated card', () => {
    // 4.46:1 there, where 70% reads 4.65.
    const tokens = themeTokens('dark');
    const ink = solid(
      `color-mix(in srgb, var(${TONE_WORD.success}) 75%, var(${PRIMARY}))`,
      tokens,
    );
    expect(
      under(layerOf('pressed', tokens), ink, groundsOf('dark').elevated),
    ).toBeLessThan(WORD_FLOOR);
  });
});

describe('why the light theme keeps the tone inks', () => {
  const word = measureToneWord('light', 'no-preference');

  it.each(TONE_ON_GROUND)(
    'the resting $tone ink holds the floor on $ground, $state',
    ({ tone, ground, state }) => {
      expect(
        word.inside(toneWordOf(tone), ground, state),
      ).toBeGreaterThanOrEqual(WORD_FLOOR);
    },
  );

  it.each(ON_GROUND)(
    'a destructive row holds it under its own layer on $ground, $state',
    ({ ground, state }) => {
      expect(
        word.itself(TONE_WORD.destructive, ground, state),
      ).toBeGreaterThanOrEqual(WORD_FLOOR);
    },
  );
});

describe('a tone word reads an ink the grammar steps', () => {
  it.each([
    [
      'a destructive row',
      LIST_ROW,
      ".ui-list-row[data-role='destructive']",
      'destructive',
    ],
    [
      'an alert’s destructive answer, the button’s destructive ink',
      BUTTON,
      ".ui-button[data-role='destructive']",
      'destructive',
    ],
    [
      'the destructive stamp',
      MODIFIERS,
      "[data-foreground-style='destructive'][data-foreground-style]",
      'destructive',
    ],
    [
      'the success stamp',
      MODIFIERS,
      "[data-foreground-style='success'][data-foreground-style]",
      'success',
    ],
    [
      'the warning stamp',
      MODIFIERS,
      "[data-foreground-style='warning'][data-foreground-style]",
      'warning',
    ],
    [
      'a red status indicator',
      STATUS_INDICATOR,
      ".ui-status-indicator[data-tone='destructive']",
      'destructive',
    ],
    [
      'a green status indicator',
      STATUS_INDICATOR,
      ".ui-status-indicator[data-tone='success']",
      'success',
    ],
    [
      'an amber status indicator',
      STATUS_INDICATOR,
      ".ui-status-indicator[data-tone='warning']",
      'warning',
    ],
  ] as const)('%s', (_, file, selector, tone) => {
    expect(said(file, selector, 'color')).toBe(`var(${toneWordOf(tone)})`);
  });
});

// ── 8. The solid capsule ──────────────────────────────────────────────

/** Every tone a capsule takes (`UiBadgeTone`). */
const CAPSULE_TONES = ['neutral', 'accent', ...TONES] as const;
type CapsuleTone = (typeof CAPSULE_TONES)[number];

interface SolidFace {
  /** The fill of the capsule at `uiProminence="increased"`. */
  readonly fill: string;
  /** The ink of its word. */
  readonly ink: string;
}

/** The solid face badge.css gives each tone; the neutral one is the base rule's. */
const SOLID = new Map<CapsuleTone, SolidFace>(
  CAPSULE_TONES.map((tone) => {
    const face =
      tone === 'neutral' ? '.ui-badge' : `.ui-badge[data-tone='${tone}']`;
    return [
      tone,
      {
        fill: said(BADGE, face, '--ui-badge-solid'),
        ink: said(BADGE, face, '--ui-badge-on-solid'),
      },
    ];
  }),
);

function solidOf(tone: CapsuleTone): SolidFace {
  const face = SOLID.get(tone);
  if (face === undefined) throw new Error(`no solid capsule «${tone}»`);
  return face;
}

/**
 * The neutral capsule's other face: on the secondary surface (a muted card,
 * a list group's row, which give it `surfaceSecondary`) its fill is the
 * translucent control fill, laid over the card's own. The badge stamps the
 * backdrop it reads (`data-backdrop`); over media it is `media`, so the
 * capsule keeps its white face.
 */
const MUTED_CARD = ".ui-card[data-tone='muted']";
const NEUTRAL_ON_MUTED =
  ".ui-badge[data-backdrop='surfaceSecondary'][data-tone='neutral']";

const BLACK: Srgb = [0, 0, 0];
const WHITE: Srgb = [255, 255, 255];

/**
 * The inks a surface's layer is mixed from: the primary ink (a card, a
 * row, a tile), and a destructive row's own, stepped as case 7 holds.
 */
const LAYER_INKS: readonly string[] = [
  PRIMARY,
  highlightedOf(TONE_WORD.destructive),
];

/** One theme under one contrast preference: a solid capsule, ready to be measured. */
function measureSolid(theme: UiTheme, contrast: ContrastPreference) {
  const tokens = themeTokens(theme, contrast);
  const fillOf = (tone: CapsuleTone): Paint =>
    paint(solidOf(tone).fill, tokens);
  const inkOf = (tone: CapsuleTone): Srgb => solid(solidOf(tone).ink, tokens);
  const onMuted = over(
    paint(said(BADGE, NEUTRAL_ON_MUTED, '--ui-badge-solid'), tokens),
    solid(said(CARD, MUTED_CARD, 'background'), tokens),
  );
  return {
    fill: fillOf,
    ink: inkOf,
    /** The word on its fill with no layer over it: a capsule above the layer. */
    standing: (tone: CapsuleTone): number =>
      contrastRatio(inkOf(tone), fillOf(tone).rgb),
    /** The same with a surface's layer painted over both. */
    washed: (tone: CapsuleTone, state: string, layerInk = PRIMARY): number =>
      under(layerIn(layerInk, state, tokens), inkOf(tone), fillOf(tone).rgb),
    /** The neutral capsule on a muted card, under the card's layer. */
    washedOnMuted: (state: string, layerInk = PRIMARY): number =>
      under(layerIn(layerInk, state, tokens), inkOf('neutral'), onMuted),
    /** The most any ink could read on the fill under the layer: black or white. */
    bestInk: (tone: CapsuleTone, state: string): number =>
      Math.max(
        ...[BLACK, WHITE].map((ink) =>
          under(layerOf(state, tokens), ink, fillOf(tone).rgb),
        ),
      ),
  };
}

/** The least a solid capsule reads under any layer, in any theme, at any contrast preference. */
function leastWashed(tone: CapsuleTone): number {
  return Math.min(
    ...THEMES.flatMap((theme) =>
      CONTRASTS.flatMap((contrast) => {
        const capsule = measureSolid(theme, contrast);
        return STATES.flatMap((state) =>
          LAYER_INKS.flatMap((ink) => [
            capsule.washed(tone, state, ink),
            ...(tone === 'neutral' ? [capsule.washedOnMuted(state, ink)] : []),
          ]),
        );
      }),
    ),
  );
}

const SOLID_UNDER_LAYER = STATES.flatMap((state) =>
  LAYER_INKS.map((layerInk) => ({ state, layerInk })),
);

describe('badge.css · a solid capsule', () => {
  it('is its tone’s fill under the ink made for that fill', () => {
    expect(solidOf('neutral')).toEqual({
      fill: 'var(--sys-color-surface-secondary)',
      ink: `var(${PRIMARY})`,
    });
    expect(solidOf('accent')).toEqual({
      fill: 'var(--sys-color-primary)',
      ink: 'var(--sys-color-on-primary)',
    });
    for (const tone of TONES) {
      expect(solidOf(tone)).toEqual({
        fill: `var(--sys-color-${tone})`,
        ink: `var(--sys-color-on-${tone})`,
      });
    }
  });

  it('on a muted card the neutral one is the control fill, under the same ink', () => {
    expect(said(BADGE, NEUTRAL_ON_MUTED, '--ui-badge-solid')).toBe(
      'var(--sys-color-fill)',
    );
    expect(said(BADGE, NEUTRAL_ON_MUTED, '--ui-badge-on-solid')).toBe('');
  });

  it('paints that pair at `uiProminence="increased"`', () => {
    const solidFace = ".ui-badge[data-prominence='increased']";
    expect(said(BADGE, solidFace, 'background')).toBe('var(--ui-badge-solid)');
    expect(said(BADGE, solidFace, 'color')).toBe('var(--ui-badge-on-solid)');
  });
});

describe.each(THEMES)('a solid capsule, %s theme', (theme) => {
  describe.each(CONTRASTS)('prefers-contrast: %s', (contrast) => {
    const capsule = measureSolid(theme, contrast);

    it.each(TONES)(
      'a solid %s capsule’s fill is opaque: above the layer, no ground and no layer reaches its word',
      (tone) => {
        expect(capsule.fill(tone).alpha).toBe(1);
      },
    );

    it.each(TONES)(
      `a solid %s capsule holds ${WORD_FLOOR}:1 as it stands above the layer`,
      (tone) => {
        expect(capsule.standing(tone)).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(SOLID_UNDER_LAYER)(
      `the neutral capsule (on a muted card too) and the accent one hold ${WORD_FLOOR}:1 under the layer, $state, mixed from $layerInk`,
      ({ state, layerInk }) => {
        expect(
          capsule.washed('neutral', state, layerInk),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
        expect(
          capsule.washed('accent', state, layerInk),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
        expect(capsule.washedOnMuted(state, layerInk)).toBeGreaterThanOrEqual(
          WORD_FLOOR,
        );
      },
    );
  });
});

describe('why a solid tone capsule stands above the layer', () => {
  const dark = measureSolid('dark', 'no-preference');
  const light = measureSolid('light', 'no-preference');

  it('in dark the layer drew its word and its fill together', () => {
    // The red: 4.98:1 at rest, 4.28 hovered, 4.04 pressed.
    expect(dark.washed('destructive', 'hovered')).toBeLessThan(WCAG_AA_TEXT);
    // The green: 5.65 at rest, 4.23 pressed.
    expect(dark.washed('success', 'pressed')).toBeLessThan(WCAG_AA_TEXT);
    // The amber: 6.09 at rest, 4.50 pressed, under the house floor.
    expect(dark.washed('warning', 'pressed')).toBeLessThan(WORD_FLOOR);
  });

  it('in light as well: the first words the light theme lost under the layer', () => {
    // The green: 4.86:1 at rest, 4.38 hovered, 4.20 pressed.
    expect(light.washed('success', 'hovered')).toBeLessThan(WCAG_AA_TEXT);
    // The amber: 4.95 at rest, 4.46 hovered, 4.28 pressed.
    expect(light.washed('warning', 'hovered')).toBeLessThan(WCAG_AA_TEXT);
  });

  it('where the ink is already white or black, no ink could win it back', () => {
    expect(dark.ink('destructive')).toEqual(WHITE);
    expect(light.ink('success')).toEqual(BLACK);
    expect(light.ink('warning')).toEqual(BLACK);
    // The best of black and white, pressed: 4.04, 4.20 and 4.28.
    expect(dark.bestInk('destructive', 'pressed')).toBeLessThan(WORD_FLOOR);
    expect(light.bestInk('success', 'pressed')).toBeLessThan(WORD_FLOOR);
    expect(light.bestInk('warning', 'pressed')).toBeLessThan(WORD_FLOOR);
  });

  it('the three tones are the capsules the layer takes under the floor, and the only ones', () => {
    // The accent keeps 11.14:1 at the least and the neutral 8.30, or 6.71
    // on a muted card, where its face is the control fill.
    expect(
      CAPSULE_TONES.filter((tone) => leastWashed(tone) < WORD_FLOOR),
    ).toEqual([...TONES]);
  });
});

/**
 * What the grammar stands above its layer: any element that stamps the
 * attribute on itself. The solid tone capsule does (badge.ts, for an
 * `increased` success, warning or destructive tone; badge.spec.ts holds
 * which capsules stamp it), and the grammar names no element.
 */
const LIFTED = '[data-over-state-layer]';

/** Every property a rule's body declares, custom ones included. */
const propertiesOf = (body: string): string[] =>
  body
    .split(';')
    .map((declaration) => declaration.split(':')[0]?.trim() ?? '')
    .filter((name) => name !== '');

const namesCapsule = (rule: CssRule): boolean => rule.selector.includes(LIFTED);

describe('modifiers.css · a solid tone capsule stands above the layer', () => {
  const levels = grammar.filter(
    (rule) =>
      namesCapsule(rule) && declared(rule.body, 'z-index') !== undefined,
  );
  const contexts = grammar.filter(
    (rule) =>
      namesCapsule(rule) && declared(rule.body, 'isolation') !== undefined,
  );

  it('gives the capsule one level inside a pressable surface, and nothing else', () => {
    expect(levels.map((rule) => rule.selector)).toEqual([
      `:where([data-interactive] ${LIFTED})`,
    ]);
    const [level] = levels as [CssRule];
    expect(propertiesOf(level.body).sort()).toEqual(['position', 'z-index']);
    expect(declared(level.body, 'position')).toBe('relative');
    expect(declared(level.body, 'z-index')).toBe('1');
  });

  it('the layer itself takes no level, so one level stands above it', () => {
    const layers = grammar.filter(
      (rule) =>
        rule.selector.startsWith('[data-interactive]') &&
        rule.selector.endsWith('::after'),
    );
    expect(layers.length).toBeGreaterThanOrEqual(3);
    for (const layer of layers) {
      expect(declared(layer.body, 'z-index')).toBeUndefined();
    }
    expect(said(MODIFIERS, '[data-interactive]::after', 'position')).toBe(
      'absolute',
    );
  });

  it('makes the surface that holds it its own stacking context: the level orders the capsule over the layer and nowhere else', () => {
    expect(contexts.map((rule) => rule.selector)).toEqual([
      `[data-interactive]:has(${LIFTED})`,
    ]);
    const [context] = contexts as [CssRule];
    expect(propertiesOf(context.body)).toEqual(['isolation']);
    expect(declared(context.body, 'isolation')).toBe('isolate');
  });

  it('on no state and behind no gate: the capsule is over the layer while it fades as well', () => {
    for (const rule of [...levels, ...contexts]) {
      expect(rule.selector).not.toMatch(/:hover|:active|:focus/);
      expect(rule.within).toEqual(['@layer sys-components']);
    }
  });

  it('keys on the attribute alone: no capsule, tone or prominence is named, so which capsule lifts is the badge’s to say', () => {
    for (const rule of grammar.filter(namesCapsule)) {
      expect(rule.selector).not.toMatch(/\.ui-badge|data-tone|data-prominence/);
    }
    expect(grammar.filter(namesCapsule)).toHaveLength(2);
  });
});

it('the grammar alone gives a capsule a level or its surface a stacking context', () => {
  const others = lawRules()
    .filter((rule) => !rule.file.startsWith('libs/ui/support/tokens/'))
    .filter(namesCapsule)
    .filter(
      (rule) =>
        declared(rule.body, 'z-index') !== undefined ||
        declared(rule.body, 'isolation') !== undefined,
    )
    .map((rule) => rule.file);
  expect([...new Set(others)]).toEqual([MODIFIERS]);
});

// ── 9. A tone word on a fill ──────────────────────────────────────────

/** The ink a tone word reads on a fill. */
const onFillOf = (ink: string): string => `${ink}-on-fill`;

/**
 * How much of its tone a word keeps on a fill, at rest and under the
 * layer; the rest is the primary ink. One share for the three tones.
 */
const RULED_ON_FILL: Record<
  UiTheme,
  { readonly resting: number; readonly highlighted: number }
> = {
  // A fill darkens a light ground a little, and the green had no margin.
  light: { resting: 95, highlighted: 90 },
  // A fill lifts a dark ground under an ink cut for a bare one.
  dark: { resting: 70, highlighted: 30 },
};

/** A tone's ink at a share, the rest the primary ink, as a theme writes it. */
const shareOf = (ink: string, share: number): string =>
  `color-mix(in srgb, var(${ink}) ${share}%, var(${PRIMARY}))`;

it('says the tone inks for a fill for every theme', () => {
  expect(Object.keys(RULED_ON_FILL)).toEqual(THEMES);
});

describe.each(THEMES)('the tone inks for a fill, %s theme', (theme) => {
  const tokens = themeTokens(theme);
  // eslint-disable-next-line security/detect-object-injection -- a theme name from the house list.
  const ruled = RULED_ON_FILL[theme];

  it.each(TONES)('the %s word keeps the share the theme names', (tone) => {
    const ink = toneWordOf(tone);
    expect(foldSelector(lookup(onFillOf(ink), tokens))).toBe(
      shareOf(ink, ruled.resting),
    );
  });

  it.each(TONES)(
    'the %s word keeps the share the theme names under the layer',
    (tone) => {
      const ink = toneWordOf(tone);
      expect(foldSelector(lookup(highlightedOf(onFillOf(ink)), tokens))).toBe(
        shareOf(ink, ruled.highlighted),
      );
    },
  );
});

/** One theme under one contrast preference: a tone word on a fill, ready to be measured. */
function measureToneOnFill(theme: UiTheme, contrast: ContrastPreference) {
  const tokens = themeTokens(theme, contrast);
  const grounds = bareGrounds(theme, contrast);
  const lifting = lifts(tokens);
  /** A lift over a bare ground, as one opaque colour. */
  const lifted = (lift: string, name: string): Srgb => {
    // eslint-disable-next-line security/detect-object-injection -- a lift of the table above.
    const top = lifting[lift];
    // eslint-disable-next-line security/detect-object-injection -- a ground of the table above.
    const ground = grounds[name];
    if (top === undefined || ground === undefined) {
      throw new Error(`no «${lift}» over «${name}»`);
    }
    return over(top, ground);
  };
  return {
    lifted,
    /** An ink on a lift over a ground, under no layer. */
    atRest: (ink: string, lift: string, name: string): number =>
      contrastRatio(opaque(ink, tokens), lifted(lift, name)),
    /**
     * A word inside a surface that is in the primary ink (a status word in
     * a chosen row): the layer is mixed from the primary ink.
     */
    inside: (ink: string, lift: string, name: string, state: string): number =>
      under(layerOf(state, tokens), opaque(ink, tokens), lifted(lift, name)),
    /**
     * A surface on a fill that is itself drawn in the ink (a chosen row
     * that is destructive): its layer is mixed from that ink.
     */
    itself: (ink: string, lift: string, name: string, state: string): number =>
      under(
        layerIn(ink, state, tokens),
        opaque(ink, tokens),
        lifted(lift, name),
      ),
  };
}

const TONE_ON_LIFT = TONES.flatMap((tone) =>
  LIFT_NAMES.flatMap((lift) =>
    GROUND_NAMES.map((ground) => ({ tone, lift, ground })),
  ),
);
const TONE_ON_LIFT_UNDER = TONE_ON_LIFT.flatMap((placed) =>
  STATES.map((state) => ({ ...placed, state })),
);

describe.each(THEMES)('a tone word on a fill, %s theme', (theme) => {
  describe.each(CONTRASTS)('prefers-contrast: %s', (contrast) => {
    const word = measureToneOnFill(theme, contrast);

    it.each(TONE_ON_LIFT)(
      `a $tone word holds ${WORD_FLOOR}:1 at rest on $lift over $ground`,
      ({ tone, lift, ground }) => {
        expect(
          word.atRest(onFillOf(toneWordOf(tone)), lift, ground),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(TONE_ON_LIFT_UNDER)(
      `a $tone word holds ${WORD_FLOOR}:1 on $lift over $ground, $state`,
      ({ tone, lift, ground, state }) => {
        expect(
          word.inside(
            highlightedOf(onFillOf(toneWordOf(tone))),
            lift,
            ground,
            state,
          ),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(TONE_ON_LIFT)(
      'a $tone word stays a step under the primary ink, and never dims, on $lift over $ground: at rest and under the layer',
      ({ tone, lift, ground }) => {
        const ink = toneWordOf(tone);
        const resting = word.atRest(onFillOf(ink), lift, ground);
        expect(resting).toBeLessThan(word.atRest(PRIMARY, lift, ground));
        expect(resting).toBeGreaterThanOrEqual(word.atRest(ink, lift, ground));
        for (const state of STATES) {
          const highlighted = word.inside(
            highlightedOf(onFillOf(ink)),
            lift,
            ground,
            state,
          );
          expect(highlighted).toBeLessThan(
            word.inside(PRIMARY, lift, ground, state),
          );
          expect(highlighted).toBeGreaterThanOrEqual(
            word.inside(onFillOf(ink), lift, ground, state),
          );
        }
      },
    );

    // The one tone a surface is itself drawn in: `data-role='destructive'`.
    it.each(ON_LIFT)(
      `a destructive row holds ${WORD_FLOOR}:1 under a layer mixed from its own ink, on $lift over $ground, $state`,
      ({ lift, ground, state }) => {
        expect(
          word.itself(
            highlightedOf(onFillOf(TONE_WORD.destructive)),
            lift,
            ground,
            state,
          ),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );
  });
});

describe('why the dark theme gives a tone word an ink for a fill', () => {
  const word = measureToneOnFill('dark', 'no-preference');
  const tokens = themeTokens('dark');

  it.each(TONES)(
    'the resting %s ink fell under 4.5:1 on a chosen segment, before any layer',
    (tone) => {
      // The selection wash over a grouped segment: green 3.78:1, amber
      // 4.08, red 4.33.
      expect(
        word.atRest(
          toneWordOf(tone),
          'the selection wash',
          'a grouped segment',
        ),
      ).toBeLessThan(WCAG_AA_TEXT);
    },
  );

  it('and on the control fill and a value pill', () => {
    // The control fill over a grouped segment: green 4.04, amber 4.35 (the
    // red keeps 4.63 there, and reads 4.50 over an elevated card).
    for (const tone of ['success', 'warning'] as const) {
      expect(
        word.atRest(toneWordOf(tone), 'the control fill', 'a grouped segment'),
      ).toBeLessThan(WCAG_AA_TEXT);
    }
    // A value pill over an elevated card, the worst: 3.48, 3.75 and 3.99.
    for (const tone of TONES) {
      expect(
        word.atRest(toneWordOf(tone), 'a value pill', 'an elevated card'),
      ).toBeLessThan(WCAG_AA_TEXT);
    }
  });

  it('the twin for a bare ground did not hold on a fill under the layer', () => {
    // A green word in a chosen segment: 4.00 hovered, 3.68 pressed.
    for (const state of STATES) {
      expect(
        word.inside(
          highlightedOf(TONE_WORD.success),
          'the selection wash',
          'a grouped segment',
          state,
        ),
      ).toBeLessThan(WCAG_AA_TEXT);
    }
    // A red one: 4.25 and 3.89.
    for (const state of STATES) {
      expect(
        word.inside(
          highlightedOf(TONE_WORD.destructive),
          'the selection wash',
          'a grouped segment',
          state,
        ),
      ).toBeLessThan(WCAG_AA_TEXT);
    }
  });

  it('75% at rest and 35% under the layer, the next round shares, do not hold a green word on a pill over an elevated card', () => {
    const ground = word.lifted('a value pill', 'an elevated card');
    // 4.48:1 at rest there, where 70% reads 4.71.
    expect(
      contrastRatio(solid(shareOf(TONE_WORD.success, 75), tokens), ground),
    ).toBeLessThan(WORD_FLOOR);
    // 4.51 pressed, where 30% reads 4.70.
    expect(
      under(
        layerOf('pressed', tokens),
        solid(shareOf(TONE_WORD.success, 35), tokens),
        ground,
      ),
    ).toBeLessThan(WORD_FLOOR);
  });
});

describe('why the light theme gives one too', () => {
  const word = measureToneOnFill('light', 'no-preference');
  const tokens = themeTokens('light');

  it('the green ink lost its margin on a chosen segment: over 4.5:1 at rest, under the house floor', () => {
    // 4.58:1 on the selection wash over a grouped segment.
    const resting = word.atRest(
      TONE_WORD.success,
      'the selection wash',
      'a grouped segment',
    );
    expect(resting).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
    expect(resting).toBeLessThan(WORD_FLOOR);
  });

  it('and fell under 4.5:1 there under the layer', () => {
    // 4.38 hovered, 4.29 pressed.
    for (const state of STATES) {
      expect(
        word.inside(
          TONE_WORD.success,
          'the selection wash',
          'a grouped segment',
          state,
        ),
      ).toBeLessThan(WCAG_AA_TEXT);
    }
  });

  it('a destructive row on a fill fell under the floor pressed, under a layer mixed from its own red', () => {
    // 4.53 on a value pill over the accent card, 4.55 on the wash there.
    for (const lift of ['a value pill', 'the selection wash']) {
      expect(
        word.itself(TONE_WORD.destructive, lift, 'an accent card', 'pressed'),
      ).toBeLessThan(WORD_FLOOR);
    }
  });

  it('the amber and the red hold at rest on every fill: the share at rest is the green’s', () => {
    // 5.08 and 5.23 at the least, a pill over the accent card.
    for (const tone of ['warning', 'destructive'] as const) {
      for (const lift of LIFT_NAMES) {
        for (const ground of GROUND_NAMES) {
          expect(
            word.atRest(toneWordOf(tone), lift, ground),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        }
      }
    }
  });

  it('the ink itself at rest and 95% under the layer, the next round shares, do not hold a green word on a pill over the accent card', () => {
    // 4.51:1 at rest there, where 95% reads 4.81.
    expect(
      word.atRest(TONE_WORD.success, 'a value pill', 'an accent card'),
    ).toBeLessThan(WORD_FLOOR);
    // 4.49 pressed, where 90% reads 4.78.
    expect(
      under(
        layerOf('pressed', tokens),
        solid(shareOf(TONE_WORD.success, 95), tokens),
        word.lifted('a value pill', 'an accent card'),
      ),
    ).toBeLessThan(WORD_FLOOR);
  });
});

describe('list-row.css · a chosen row gives a tone word its ink for a fill', () => {
  const chosen = rulesOf(
    readStylesheet(resolve(REPO_ROOT, LIST_ROW)),
    LIST_ROW,
  ).filter((rule) => rule.selector === CHOSEN_ROW);
  /** The six tokens the row re-points: each tone's ink and its highlighted twin. */
  const REPOINTED = TONES.flatMap((tone) => [
    toneWordOf(tone),
    highlightedOf(toneWordOf(tone)),
  ]);

  it('in one rule, the one that paints the wash', () => {
    expect(chosen).toHaveLength(1);
    expect(said(LIST_ROW, CHOSEN_ROW, 'background')).toBe(
      'color-mix(in srgb, var(--sys-color-accent) var(--sys-alpha-segment-selected), transparent)',
    );
  });

  it.each(TONES)('the %s ink reads the one for a fill', (tone) => {
    const ink = toneWordOf(tone);
    expect(said(LIST_ROW, CHOSEN_ROW, ink)).toBe(`var(${onFillOf(ink)})`);
  });

  it.each(TONES)(
    'the %s ink’s highlighted twin reads the one for a fill, so the grammar steps to it',
    (tone) => {
      const ink = toneWordOf(tone);
      expect(said(LIST_ROW, CHOSEN_ROW, highlightedOf(ink))).toBe(
        `var(${highlightedOf(onFillOf(ink))})`,
      );
    },
  );

  it('re-points those six tokens and no other, and writes the quiet channel: a quiet line reads it', () => {
    const [rule] = chosen as [CssRule];
    expect(declaredNames(rule.body).sort()).toEqual(
      [...REPOINTED, QUIET_CHANNEL, highlightedOf(QUIET_CHANNEL)].sort(),
    );
    expect(said(LIST_ROW, CHOSEN_ROW, QUIET_CHANNEL)).toBe(`var(${FILL_WORD})`);
    expect(said(LIST_ROW, CHOSEN_ROW, highlightedOf(QUIET_CHANNEL))).toBe(
      `var(${highlightedOf(FILL_WORD)})`,
    );
  });

  it('on no state and behind no gate, in the grammar’s own cascade layer', () => {
    const [rule] = chosen as [CssRule];
    expect(rule.within).toEqual(['@layer sys-components']);
  });

  it('the grammar outranks it while the layer is painted: a state and its gate over a class and an attribute', () => {
    // (0,3,0) over (0,2,0) in one layer: the row's ink at rest, the
    // grammar's twin under the layer, read from the row's own re-pointing.
    const gate = ":not(:disabled, [aria-disabled='true'], [data-disabled])";
    expect(
      grammar
        .filter(repoints)
        .map((rule) => rule.selector)
        .sort(),
    ).toEqual([
      `[data-interactive]${gate}:active`,
      `[data-interactive]${gate}:hover`,
    ]);
    for (const rule of grammar.filter(repoints)) {
      expect(rule.within).toContain('@layer sys-components');
      for (const tone of TONES) {
        const ink = toneWordOf(tone);
        expect(foldSelector(declared(rule.body, ink) ?? '')).toBe(
          `var(${highlightedOf(ink)})`,
        );
      }
    }
  });
});

it('a tone’s inks for a fill are read by a chosen row alone, and declared by the themes alone', () => {
  const family =
    /--sys-color-(?:success|warning|destructive)-label-on-fill(?:-highlighted)?(?![\w-])/;
  const named = lawRules()
    .filter((rule) => family.test(rule.body))
    .map((rule) => `${rule.file} ${rule.selector}`);
  expect(named).toEqual([`${LIST_ROW} ${CHOSEN_ROW}`]);
  const [rule] = lawRules().filter((candidate) => family.test(candidate.body));
  // Read, never declared: the row names them inside `var()` only.
  expect(
    declaredNames((rule as CssRule).body).filter((name) => family.test(name)),
  ).toEqual([]);
});

it('outside the themes a highlighted twin is declared by the rows that paint a fill under a word alone: a chosen row, a glass segment', () => {
  // A run's start resets the channel and its twin (`initial`, list-group.css)
  // so a row's ink never leaks into a run nested under it: a reset, no twin.
  const declares = lawRules()
    .filter((rule) =>
      declaredNames(rule.body).some(
        (name) => name.endsWith('-highlighted') && !resets(rule.body, name),
      ),
    )
    .map((rule) => `${rule.file} ${rule.selector}`);
  expect(declares.sort()).toEqual(
    [`${LIST_ROW} ${CHOSEN_ROW}`, `${LIST_ROW} ${GLASS_ROW}`].sort(),
  );
});

// ── 10. A popover's rows ──────────────────────────────────────────────

const MENU_SOURCE = 'libs/ui/components/menus-and-actions/menus/menu.ts';
const SEARCH_FIELD =
  'libs/ui/components/navigation-and-search/search-fields/search-field.css';
const SEARCH_FIELD_SOURCE =
  'libs/ui/components/navigation-and-search/search-fields/search-field.ts';
const CHOICE_MENU_SOURCE =
  'libs/ui/components/selection-and-input/pickers/choice-menu/choice-menu.ts';
const RICH_TEXT_EDITOR =
  'libs/ui/components/selection-and-input/text-editors/text-editor.css';

/** The mark of a floating surface: a menu's, the search field's card. */
const POPOVER = 'data-popover-surface';
/**
 * A popover that holds a list as its own child: the surface stamps it on
 * its own part (`data-holds-list`, told by the run it holds) and draws the
 * recipe in its own sheet, the menu's and the search field's alike.
 */
const HOLDS_A_LIST = '.ui-menu__surface[data-holds-list]';
const CARD_HOLDS_A_LIST = '.ui-search-field__dropdown[data-holds-list]';

/** One rule of one sheet, by its exact selector; a missing rule throws. */
function ruleOf(file: string, selector: string): CssRule {
  const rule = rulesOf(readStylesheet(resolve(REPO_ROOT, file)), file).find(
    (candidate) => candidate.selector === foldSelector(selector),
  );
  if (rule === undefined) throw new Error(`${file} has no "${selector}" rule`);
  return rule;
}

/** The opening tags of one source file that carry exactly one class. */
function tagsOf(file: string, className: string) {
  const source = lawSources().find((candidate) => candidate.file === file);
  if (source === undefined) throw new Error(`no source «${file}»`);
  return openingTags(source.text, file).filter(
    (tag) => tag.attributes.get('class') === className,
  );
}

/** One theme under one contrast preference: the rows of a popover's list, ready to be measured. */
function measurePopover(theme: UiTheme, contrast: ContrastPreference) {
  const tokens = themeTokens(theme, contrast);
  const grounds = bareGrounds(theme, contrast);
  const rowFill = paint(onGlass(said(LIST_ROW, SEGMENT, 'background')), tokens);
  const chosenFill = paint(
    onGlass(said(LIST_ROW, CHOSEN_SEGMENT, 'background')),
    tokens,
  );
  /** What a popover that holds a list paints: the regular material. */
  const material = paint(said(MENU, HOLDS_A_LIST, 'background-color'), tokens);
  /** What a menu that holds no list of its own keeps: its thick material. */
  const ownMaterial = paint(
    said(MENU, '.ui-menu__surface', 'background-color'),
    tokens,
  );
  /** What the search field's card keeps where its list is wrapped. */
  const card = solid(
    said(SEARCH_FIELD, '.ui-search-field__dropdown', 'background-color'),
    tokens,
  );
  const ground = (name: string): Srgb => {
    // eslint-disable-next-line security/detect-object-injection -- a ground of the table above.
    const found = grounds[name];
    if (found === undefined) throw new Error(`no ground «${name}»`);
    return found;
  };
  return {
    /**
     * A row that is not chosen, the popover over a flat ground: the
     * material's blur is not measured.
     */
    row: (name: string): Srgb => over(rowFill, over(material, ground(name))),
    /** The chosen row, the popover over a ground. */
    chosen: (name: string): Srgb =>
      over(chosenFill, over(material, ground(name))),
    /** A command row at rest: no fill, the menu's own material. */
    command: (name: string): Srgb => over(ownMaterial, ground(name)),
    /**
     * A command row in a menu that holds a list of its own beside its
     * commands: the list's material.
     */
    commandInList: (name: string): Srgb => over(material, ground(name)),
    /**
     * A row of a list a menu wraps in another element: the menu keeps its
     * own material, the popover over a ground.
     */
    wrapped: (name: string): Srgb =>
      over(rowFill, over(ownMaterial, ground(name))),
    wrappedChosen: (name: string): Srgb =>
      over(chosenFill, over(ownMaterial, ground(name))),
    /** A row of a list that is wrapped, on the search field's card. */
    wrappedOnCard: over(rowFill, card),
    wrappedChosenOnCard: over(chosenFill, card),
    atRest: (ink: string, row: Srgb): number =>
      contrastRatio(opaque(ink, tokens), row),
    inside: (ink: string, row: Srgb, state: string): number =>
      under(layerOf(state, tokens), opaque(ink, tokens), row),
    itself: (ink: string, row: Srgb, state: string): number =>
      under(layerIn(ink, state, tokens), opaque(ink, tokens), row),
    /**
     * A word on a command row that wears its layer: the layer is the
     * row's background there, so it lifts the ground and not the word. It
     * mixes the row's own ink: the primary one, or a destructive
     * command's red.
     */
    lit: (ink: string, row: Srgb, state: string, rowInk = PRIMARY): number =>
      contrastRatio(
        opaque(ink, tokens),
        over(layerIn(rowInk, state, tokens), row),
      ),
  };
}

const TONE_OVER_GROUND = TONES.flatMap((tone) =>
  GROUND_NAMES.map((ground) => ({ tone, ground })),
);

describe('a popover’s rows are fills as well', () => {
  it('a row stands on the control fill, and a chosen one on the wash mixed into it', () => {
    // The list's context block sets the glass segment's fill on the row.
    expect(said(THEME_CONTEXTS, GLASS_BLOCK, '--ui-list-row-fill')).toBe(
      'var(--sys-color-fill)',
    );
    expect(onGlass(said(LIST_ROW, SEGMENT, 'background'))).toBe(
      'var(--sys-color-fill)',
    );
    expect(onGlass(said(LIST_ROW, CHOSEN_SEGMENT, 'background'))).toBe(
      'color-mix(in srgb, var(--sys-color-accent) var(--sys-alpha-segment-selected), var(--sys-color-fill))',
    );
  });

  it('a popover that holds a list paints the opaque surface, whatever fill its surface names', () => {
    expect(said(MENU, HOLDS_A_LIST, 'background-color')).toBe(
      'var(--sys-color-surface)',
    );
    // The search field's card draws the same recipe in its own sheet.
    expect(ruleOf(SEARCH_FIELD, CARD_HOLDS_A_LIST).body).toBe(
      ruleOf(MENU, HOLDS_A_LIST).body,
    );
    // A menu's surface and the search field's card each name a fill of
    // their own, on one class…
    expect(said(MENU, '.ui-menu__surface', 'background-color')).toBe(
      'var(--sys-color-surface)',
    );
    expect(
      said(SEARCH_FIELD, '.ui-search-field__dropdown', 'background-color'),
    ).toBe('var(--sys-color-surface-elevated)');
    // …and the recipe outranks both in the one cascade layer: the stamp
    // over the bare class.
    for (const [file, selector] of [
      [MENU, HOLDS_A_LIST],
      [MENU, '.ui-menu__surface'],
      [SEARCH_FIELD, CARD_HOLDS_A_LIST],
      [SEARCH_FIELD, '.ui-search-field__dropdown'],
    ] as const) {
      expect(ruleOf(file, selector).within).toEqual(['@layer sys-components']);
    }
  });

  it('a menu’s surface and the search field’s card carry the mark the recipe keys on', () => {
    for (const [file, className] of [
      [MENU_SOURCE, 'ui-menu__surface'],
      [SEARCH_FIELD_SOURCE, 'ui-search-field__dropdown'],
    ] as const) {
      const tags = tagsOf(file, className);
      expect(tags).toHaveLength(1);
      expect(tags[0]?.attributes.has(POPOVER)).toBe(true);
      expect(tags[0]?.attributes.has('[attr.data-holds-list]')).toBe(true);
    }
    // The run names no surface: it tells the one it stands on instead.
    expect(
      rulesOf(readStylesheet(resolve(REPO_ROOT, LIST_GROUP)), LIST_GROUP)
        .map((rule) => rule.selector)
        .filter((selector) => selector.includes(`[${POPOVER}]`)),
    ).toEqual([]);
  });
});

describe.each(THEMES)('a quiet line in a popover’s rows, %s theme', (theme) => {
  describe.each(CONTRASTS)('prefers-contrast: %s', (contrast) => {
    const popover = measurePopover(theme, contrast);

    it.each(GROUND_NAMES)(
      `in a row that is not chosen it holds ${WORD_FLOOR}:1 at rest, the popover over %s`,
      (ground) => {
        expect(
          popover.atRest(FILL_WORD, popover.row(ground)),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(ON_GROUND)(
      `in a row that is not chosen it holds ${WORD_FLOOR}:1 under the layer, the popover over $ground, $state`,
      ({ ground, state }) => {
        expect(
          popover.inside(highlightedOf(FILL_WORD), popover.row(ground), state),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(GROUND_NAMES)(
      'it stays a step under the primary ink, and reads no less than it did, the popover over %s: at rest and under the layer',
      (ground) => {
        const row = popover.row(ground);
        const resting = popover.atRest(FILL_WORD, row);
        expect(resting).toBeLessThan(popover.atRest(PRIMARY, row));
        // What it read before: the ink cut for a bare ground…
        expect(resting).toBeGreaterThan(popover.atRest(WORD, row));
        for (const state of STATES) {
          const highlighted = popover.inside(
            highlightedOf(FILL_WORD),
            row,
            state,
          );
          expect(highlighted).toBeLessThan(popover.inside(PRIMARY, row, state));
          // …and under the layer that ink's twin.
          expect(highlighted).toBeGreaterThan(
            popover.inside(highlightedOf(WORD), row, state),
          );
        }
      },
    );

    // The chosen row's own rule (list-row.css), on a popover's wash.
    it.each(GROUND_NAMES)(
      `in the chosen row it holds ${WORD_FLOOR}:1 at rest and under the layer, the popover over %s`,
      (ground) => {
        const row = popover.chosen(ground);
        expect(popover.atRest(FILL_WORD, row)).toBeGreaterThanOrEqual(
          WORD_FLOOR,
        );
        for (const state of STATES) {
          expect(
            popover.inside(highlightedOf(FILL_WORD), row, state),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        }
      },
    );

    // The rule's second selector: a list the popover wraps, which keeps
    // the ground the popover's surface names. No screen writes one.
    it.each(GROUND_NAMES)(
      `in a list a menu wraps, on its own material, it holds ${WORD_FLOOR}:1 at rest and under the layer, chosen or not, the popover over %s`,
      (ground) => {
        for (const row of [
          popover.wrapped(ground),
          popover.wrappedChosen(ground),
        ]) {
          expect(popover.atRest(FILL_WORD, row)).toBeGreaterThanOrEqual(
            WORD_FLOOR,
          );
          for (const state of STATES) {
            expect(
              popover.inside(highlightedOf(FILL_WORD), row, state),
            ).toBeGreaterThanOrEqual(WORD_FLOOR);
          }
        }
      },
    );

    it(`in a list the search field’s card wraps, on the card, a row that is not chosen holds ${WORD_FLOOR}:1 at rest and under the layer`, () => {
      const row = popover.wrappedOnCard;
      expect(popover.atRest(FILL_WORD, row)).toBeGreaterThanOrEqual(WORD_FLOOR);
      for (const state of STATES) {
        expect(
          popover.inside(highlightedOf(FILL_WORD), row, state),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      }
    });
  });
});

describe('why a popover’s row names its quiet lines', () => {
  const dark = measurePopover('dark', 'no-preference');
  const light = measurePopover('light', 'no-preference');

  it('in dark the plain ink fell under 4.5:1 at rest over every ground', () => {
    // 4.38:1 on the opaque surface over any ground.
    for (const ground of GROUND_NAMES) {
      expect(dark.atRest(WORD, dark.row(ground))).toBeLessThan(WCAG_AA_TEXT);
    }
  });

  it('under the layer it held already: the grammar gave it the twin for a bare ground', () => {
    // 5.13 hovered and 4.66 pressed at the least. It was short at rest.
    for (const { ground, state } of ON_GROUND) {
      expect(
        dark.inside(highlightedOf(WORD), dark.row(ground), state),
      ).toBeGreaterThanOrEqual(WORD_FLOOR);
    }
  });

  it('in light the plain ink held, at rest and under the layer: the ink for a fill is one rule for both themes', () => {
    // 5.19 at rest, 4.94 hovered and 4.84 pressed at the least.
    for (const ground of GROUND_NAMES) {
      const row = light.row(ground);
      expect(light.atRest(WORD, row)).toBeGreaterThanOrEqual(WORD_FLOOR);
      for (const state of STATES) {
        expect(
          light.inside(highlightedOf(WORD), row, state),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      }
    }
  });
});

describe('list-row.css · a glass segment gives a quiet line the ink for a fill', () => {
  const QUIET_LINES = [
    ['a quiet line, the secondary stamp', MODIFIERS, QUIET_STAMP],
    ['a status line’s detail', STATUS_INDICATOR, STATUS_DETAIL],
  ] as const;

  it.each(QUIET_LINES)(
    '%s reads the quiet channel, and the plain secondary ink where no fill writes it',
    (_, file, held) => {
      expect(said(file, held, 'color')).toBe(
        `var(${QUIET_CHANNEL}, var(${WORD}))`,
      );
    },
  );

  it('a glass segment writes the channel: the secondary ink for a fill, and its twin for the grammar', () => {
    expect(said(LIST_ROW, GLASS_ROW, QUIET_CHANNEL)).toBe(`var(${FILL_WORD})`);
    expect(said(LIST_ROW, GLASS_ROW, highlightedOf(QUIET_CHANNEL))).toBe(
      `var(${highlightedOf(FILL_WORD)})`,
    );
  });

  it('the grammar steps that ink under the layer, so the line steps with its row', () => {
    for (const rule of grammar.filter(repoints)) {
      expect(foldSelector(declared(rule.body, FILL_WORD) ?? '')).toBe(
        `var(${highlightedOf(FILL_WORD)})`,
      );
      expect(declared(rule.body, QUIET_CHANNEL)).toBe(
        `var(${highlightedOf(QUIET_CHANNEL)})`,
      );
    }
  });

  it('only the rows that paint a fill under a line write the channel, and nothing on a popover names an ink', () => {
    const writers = lawRules()
      .filter((rule) => rule.file !== MODIFIERS)
      .filter((rule) => declared(rule.body, QUIET_CHANNEL) !== undefined)
      .filter((rule) => !resets(rule.body, QUIET_CHANNEL))
      .map((rule) => `${rule.file} ${rule.selector}`);
    expect(writers.sort()).toEqual(
      [
        ...[...QUIET_WRITERS, DISABLED_ROW].map(
          (selector) => `${LIST_ROW} ${foldSelector(selector)}`,
        ),
        ...[...OVER_MEDIA_WRITERS, ...DISABLED_WRITERS].map(
          ([file, selector]) => `${file} ${selector}`,
        ),
      ].sort(),
    );
    const inks = lawRules()
      .filter((rule) => rule.selector.includes(`[${POPOVER}]`))
      .filter((rule) => declared(rule.body, 'color') !== undefined)
      .map((rule) => `${rule.file} ${rule.selector}`);
    expect(inks).toEqual([]);
  });

  it('behind the gate the grammar paints its layer behind: never on a disabled row', () => {
    expect(layerRules.map((rule) => rule.selector).sort()).toEqual([
      `[data-interactive]${LIVE}:active::after`,
      `[data-interactive]${LIVE}:hover::after`,
    ]);
    expect(GLASS_ROW.endsWith(LIVE)).toBe(true);
  });

  it('a disabled command is drawn whole in the plain ink at the disabled opacity: a line lifted there would stand out over its own label', () => {
    expect(said(MENU, '.ui-menu__item[disabled]', 'color')).toBe(
      `var(${WORD})`,
    );
    expect(said(MENU, '.ui-menu__item[disabled]', 'opacity')).toBe(
      'var(--sys-opacity-disabled)',
    );
  });

  it('the channel and nothing else, on no state, in the grammar’s cascade layer', () => {
    const rule = ruleOf(LIST_ROW, GLASS_ROW);
    expect(rule.within).toEqual(['@layer sys-components']);
    // No token is re-pointed: a glyph and a tick box's edge keep theirs.
    expect(propertiesOf(rule.body).sort()).toEqual(
      [QUIET_CHANNEL, highlightedOf(QUIET_CHANNEL)].sort(),
    );
  });

  it('a choice menu draws its second line, its value and its figure with the stamp', () => {
    for (const className of [
      'ui-choice-menu__description',
      'ui-choice-menu__value',
      'ui-choice-menu__detail',
    ]) {
      const tags = tagsOf(CHOICE_MENU_SOURCE, className);
      expect(tags.length).toBeGreaterThan(0);
      for (const tag of tags) {
        expect(literalsOf(tag, 'uiForegroundStyle')).toEqual(['secondary']);
      }
    }
  });
});

describe.each(THEMES)('a tone word in a popover’s rows, %s theme', (theme) => {
  describe.each(CONTRASTS)('prefers-contrast: %s', (contrast) => {
    const popover = measurePopover(theme, contrast);

    // A chosen row is a chosen row here too: it reads the inks for a fill.
    it.each(TONE_OVER_GROUND)(
      `in the chosen row a $tone word holds ${WORD_FLOOR}:1 at rest and under the layer, the popover over $ground`,
      ({ tone, ground }) => {
        const ink = onFillOf(toneWordOf(tone));
        const row = popover.chosen(ground);
        expect(popover.atRest(ink, row)).toBeGreaterThanOrEqual(WORD_FLOOR);
        for (const state of STATES) {
          expect(
            popover.inside(highlightedOf(ink), row, state),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        }
      },
    );

    it.each(ON_GROUND)(
      `a chosen row that is destructive holds ${WORD_FLOOR}:1 under a layer mixed from its own ink, the popover over $ground, $state`,
      ({ ground, state }) => {
        expect(
          popover.itself(
            highlightedOf(onFillOf(TONE_WORD.destructive)),
            popover.chosen(ground),
            state,
          ),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    // A row that is not chosen is not re-pointed: a tone word there reads
    // the ink cut for a bare ground. It holds what Apple and WCAG ask at
    // rest; the dark green does not keep the house margin (below).
    it.each(TONE_OVER_GROUND)(
      `in a row that is not chosen the $tone ink holds ${WCAG_AA_TEXT}:1 at rest as it is, the popover over $ground`,
      ({ tone, ground }) => {
        expect(
          popover.atRest(toneWordOf(tone), popover.row(ground)),
        ).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      },
    );

    // The destructive command of a picker's menu (the booking's seat menu).
    it.each(GROUND_NAMES)(
      `a destructive row that is not chosen holds ${WORD_FLOOR}:1 at rest, the popover over %s`,
      (ground) => {
        expect(
          popover.atRest(TONE_WORD.destructive, popover.row(ground)),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );

    it.each(ON_GROUND)(
      `a destructive row that is not chosen holds ${WORD_FLOOR}:1 under a layer mixed from its own ink, the popover over $ground, $state`,
      ({ ground, state }) => {
        expect(
          popover.itself(
            highlightedOf(TONE_WORD.destructive),
            popover.row(ground),
            state,
          ),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      },
    );
  });
});

describe('what a popover still leaves, dark theme', () => {
  const popover = measurePopover('dark', 'no-preference');
  const ELEVATED = 'an elevated card';

  it('a green word in a row that is not chosen holds the house floor at rest and hovered, and stays above WCAG AA pressed', () => {
    const row = popover.row(ELEVATED);
    // 4.78:1 at rest on the opaque surface.
    const resting = popover.atRest(TONE_WORD.success, row);
    expect(resting).toBeGreaterThanOrEqual(WORD_FLOOR);
    // Above 4.6 hovered, 4.52 pressed (above 4.5 WCAG AA, just under 4.6 house floor).
    expect(
      popover.inside(highlightedOf(TONE_WORD.success), row, 'hovered'),
    ).toBeGreaterThanOrEqual(WORD_FLOOR);
    const pressed = popover.inside(
      highlightedOf(TONE_WORD.success),
      row,
      'pressed',
    );
    expect(pressed).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
    expect(pressed).toBeLessThan(WORD_FLOOR);
  });

  it('an amber word there holds the house floor pressed on the opaque surface', () => {
    // 4.71:1.
    const pressed = popover.inside(
      highlightedOf(TONE_WORD.warning),
      popover.row(ELEVATED),
      'pressed',
    );
    expect(pressed).toBeGreaterThanOrEqual(WORD_FLOOR);
  });

  it.each(TONE_OVER_GROUND)(
    `the inks for a fill would hold a $tone word there, the popover over $ground: no row that is not chosen reads them`,
    ({ tone, ground }) => {
      // The green, the least: 6.21:1 at rest and 6.01 pressed.
      const ink = onFillOf(toneWordOf(tone));
      const row = popover.row(ground);
      expect(popover.atRest(ink, row)).toBeGreaterThanOrEqual(WORD_FLOOR);
      for (const state of STATES) {
        expect(
          popover.inside(highlightedOf(ink), row, state),
        ).toBeGreaterThanOrEqual(WORD_FLOOR);
      }
    },
  );

  it('a list wrapped in another element is not the popover’s own: on the search field’s card it lies on the elevated ground, too light for a chosen row’s inks', () => {
    // No screen wraps a list there. A row that is not chosen holds: the
    // quiet ink for a fill reads 5.76:1 at rest.
    expect(
      popover.atRest(FILL_WORD, popover.wrappedOnCard),
    ).toBeGreaterThanOrEqual(WORD_FLOOR);
    // The chosen one does not: 4.46 for the quiet ink, 4.12 for the green.
    expect(popover.atRest(FILL_WORD, popover.wrappedChosenOnCard)).toBeLessThan(
      WORD_FLOOR,
    );
    expect(
      popover.atRest(onFillOf(TONE_WORD.success), popover.wrappedChosenOnCard),
    ).toBeLessThan(WCAG_AA_TEXT);
  });
});

// ── 11. A menu's command ──────────────────────────────────────────────

/** The layer each of a command's three rules paints. */
const COMMAND_STATE: Readonly<Record<keyof typeof COMMAND_LAYERS, string>> = {
  hovered: 'hovered',
  lit: 'hovered',
  pressed: 'pressed',
};
const FINE_POINTER = '@media (hover: hover) and (pointer: fine)';
/**
 * The «/» menu's Markdown shortcut beside a command, and its «esc» beside
 * the closing one.
 */
const SLASH_HINT = '.ui-text-editor__slash-markdown';
/** The menu's one destructive rule: a command's words, which its glyph inherits. */
const DESTRUCTIVE_COMMAND = ".ui-menu__item[data-role='destructive']";

describe('menu.css · a command steps its quiet inks where it paints its layer', () => {
  const layers = (
    Object.keys(COMMAND_LAYERS) as (keyof typeof COMMAND_LAYERS)[]
  ).map((name) => ({
    name,
    // eslint-disable-next-line security/detect-object-injection -- a name of the table above.
    rule: ruleOf(MENU, COMMAND_LAYERS[name]),
  }));

  it('paints the hover’s layer on a hovered command and on the option the field holds, and the press’s on a pressed one', () => {
    for (const { name, rule } of layers) {
      // eslint-disable-next-line security/detect-object-injection -- a name of the table above.
      const state = COMMAND_STATE[name];
      // eslint-disable-next-line security/detect-object-injection -- a state of the layer table.
      expect(declared(rule.body, 'background')).toBe(`var(${LAYERS[state]})`);
    }
  });

  it('gives each quiet ink the theme’s highlighted one on all three, and no tone ink nor a capsule’s strength', () => {
    for (const { rule } of layers) {
      expect(declaredNames(rule.body).sort()).toEqual([...QUIET].sort());
      for (const token of QUIET) {
        expect(foldSelector(declared(rule.body, token) ?? '')).toBe(
          `var(${highlightedOf(token)})`,
        );
      }
      expect(declared(rule.body, 'color')).toBeUndefined();
    }
  });

  it('paints a layer and steps an ink nowhere else in the sheet', () => {
    const sheet = rulesOf(readStylesheet(resolve(REPO_ROOT, MENU)), MENU);
    const selectors = Object.values(COMMAND_LAYERS).map(foldSelector).sort();
    expect(
      sheet
        .filter((rule) =>
          /--sys-state-layer-/.test(declared(rule.body, 'background') ?? ''),
        )
        .map((rule) => rule.selector)
        .sort(),
    ).toEqual(selectors);
    expect(
      sheet
        .filter(repoints)
        .map((rule) => rule.selector)
        .sort(),
    ).toEqual(selectors);
  });

  it('keeps the hover behind the fine pointer, the lit option and the press for every pointer, in the components layer and on no theme', () => {
    for (const { name, rule } of layers) {
      expect(rule.within).toContain('@layer sys-components');
      expect(rule.within.includes(FINE_POINTER)).toBe(name === 'hovered');
      expect(rule.selector).not.toContain('data-theme');
      expect(
        rule.within.some((atRule) => atRule.includes('prefers-color-scheme')),
      ).toBe(false);
    }
  });

  it('leaves a destructive command its red, which its layer mixes', () => {
    expect(said(MENU, DESTRUCTIVE_COMMAND, 'color')).toBe(
      `var(${TONE_WORD.destructive})`,
    );
    for (const theme of THEMES) {
      for (const token of Object.values(LAYERS)) {
        expect(lookup(token, themeTokens(theme))).toContain('currentColor');
      }
    }
  });

  it('the «/» menu’s shortcut reads the plain quiet ink, so it steps with its command', () => {
    expect(said(RICH_TEXT_EDITOR, SLASH_HINT, 'color')).toBe(`var(${WORD})`);
  });
});

describe.each(THEMES)('a quiet word on a command, %s theme', (theme) => {
  describe.each(CONTRASTS)('contrast: %s', (contrast) => {
    const popover = measurePopover(theme, contrast);
    /** A command lies on its menu's own material, or on a list's where the menu holds one. */
    const rows = (ground: string): readonly Srgb[] => [
      popover.command(ground),
      popover.commandInList(ground),
    ];

    it.each(GROUND_NAMES)(
      'the plain ink holds at rest, the menu over %s',
      (ground) => {
        // 5.27:1 at the least in dark, 5.70 in light.
        for (const row of rows(ground)) {
          expect(popover.atRest(WORD, row)).toBeGreaterThanOrEqual(WORD_FLOOR);
        }
      },
    );

    it.each(ON_GROUND)(
      'its highlighted one holds $state, the menu over $ground, and so does the ink for a fill’s',
      ({ ground, state }) => {
        // In dark 6.12:1 lit and 5.39 pressed at the least on a menu's
        // own material, 5.96 and 5.25 on a list's; in light 4.99 and 4.73,
        // 4.93 and 4.67.
        for (const row of rows(ground)) {
          expect(
            popover.lit(highlightedOf(WORD), row, state),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
          expect(
            popover.lit(highlightedOf(FILL_WORD), row, state),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        }
      },
    );

    it.each(ON_GROUND)(
      'it stays under the label and never under the plain ink, $state over $ground',
      ({ ground, state }) => {
        for (const row of rows(ground)) {
          const stepped = popover.lit(highlightedOf(WORD), row, state);
          expect(stepped).toBeLessThan(popover.lit(PRIMARY, row, state));
          expect(stepped).toBeGreaterThanOrEqual(popover.lit(WORD, row, state));
        }
      },
    );

    it.each(ON_GROUND)(
      'a destructive command holds at rest and on the layer its red paints, $state over $ground',
      ({ ground, state }) => {
        // In dark 5.53:1 hovered and 5.15 pressed on a menu's own material.
        for (const row of rows(ground)) {
          expect(
            popover.atRest(TONE_WORD.destructive, row),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
          expect(
            popover.lit(
              TONE_WORD.destructive,
              row,
              state,
              TONE_WORD.destructive,
            ),
          ).toBeGreaterThanOrEqual(WORD_FLOOR);
        }
      },
    );
  });
});

describe.each(CONTRASTS)(
  'a mark on a command, dark theme, contrast: %s',
  (contrast) => {
    const popover = measurePopover('dark', contrast);

    it.each(ON_GROUND)(
      'the tertiary ink’s highlighted one holds 3:1 $state, the menu over $ground',
      ({ ground, state }) => {
        // 3.83:1 lit and 3.37 pressed at the least on a menu's own material.
        for (const row of [
          popover.command(ground),
          popover.commandInList(ground),
        ]) {
          expect(
            popover.lit(highlightedOf(MARK), row, state),
          ).toBeGreaterThanOrEqual(MARK_FLOOR);
        }
      },
    );
  },
);

describe('what a command still leaves', () => {
  it('why a command steps its quiet ink: in dark the plain one was under 4.5:1 on a lit command over every ground', () => {
    const popover = measurePopover('dark', 'no-preference');
    for (const ground of GROUND_NAMES) {
      // 3.83 to 3.98:1 lit, as the «/» menu's shortcuts read until the
      // owner's «Yes, fix the hints» (its options stay lit while pressed),
      // and 3.37 to 3.50 on a pressed command.
      for (const state of STATES) {
        expect(popover.lit(WORD, popover.command(ground), state)).toBeLessThan(
          WCAG_AA_TEXT,
        );
      }
    }
  });

  it('in dark a tone word on a lit command would be under 4.5:1: no command holds one, and its layers step the quiet inks alone', () => {
    const popover = measurePopover('dark', 'no-preference');
    for (const ground of GROUND_NAMES) {
      // The green, the least: 4.18 to 4.34:1 lit, 3.68 to 3.82 pressed.
      for (const state of STATES) {
        expect(
          popover.lit(TONE_WORD.success, popover.command(ground), state),
        ).toBeLessThan(WCAG_AA_TEXT);
      }
    }
  });

  it('in light a mark in the tertiary ink is under 3:1 on a pressed command: its highlighted one is itself, and no command draws one', () => {
    const popover = measurePopover('light', 'no-preference');
    for (const ground of GROUND_NAMES) {
      // 2.84 to 2.86:1. Under Increase Contrast the ink is the secondary
      // one, and it holds.
      expect(
        popover.lit(highlightedOf(MARK), popover.command(ground), 'pressed'),
      ).toBeLessThan(MARK_FLOOR);
    }
  });
});
