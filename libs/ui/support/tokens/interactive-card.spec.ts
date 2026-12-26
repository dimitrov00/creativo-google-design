import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REPO_ROOT,
  THEMES,
  aliasOf,
  declared,
  lawRules,
  lookup,
  percentage,
  readStylesheet,
  rulesOf,
  themeTokens,
  type CssRule,
} from './accent-spec-support';
import type { UiTheme } from './theme';

/**
 * AN INTERACTIVE CARD, IN EACH THEME (owner, 2026-12-11 for dark and
 * 2026-12-02 for light; `docs/design-research/decisions.md`, «In dark an
 * interactive card has no shadow», and the «One hover/press grammar» bullet
 * of `docs/styling-conventions.md`).
 *
 *   In dark an interactive card carries no shadow — at rest, hovered or
 *   pressed — and says hover and press with the state layer's two alphas.
 *   In light a lifting card (`plain`, `elevated`) rests on the raised
 *   shadow, lifts to the overlay one, and hovers by that lift alone.
 *
 * The theme files decide, and `card.css` names no theme:
 *
 * 1. Each theme declares the three interactive-card tokens with the values
 *    its half of the ruling asks for.
 * 2. Each theme's ladder gives hover and press two strengths, the press the
 *    stronger. In dark they are all an interactive card has.
 * 3. `card.css` draws every shadow of an interactive card from the two
 *    elevation tokens and its hover wash from the third, keeps the press
 *    mirror outside the hover gate, and keys no rule on the theme.
 * 4. Nothing but `card.css` reads the three tokens.
 *
 * Its words under the state layer are the shared grammar's business, for a
 * card as for a row or a tile: `highlighted-ink.spec.ts` holds them on
 * every tone's fill.
 *
 * These cases read the sheets as they are written, through the readers of
 * `accent-spec-support.ts`, comments stripped.
 */

const REST = '--sys-elevation-interactive';
const LIFTED = '--sys-elevation-interactive-lifted';
const HOVER_WASH = '--sys-state-layer-hover-lifted';

const CARD = 'libs/ui/components/layout-and-organization/cards/card.css';
const cardRules = rulesOf(readStylesheet(resolve(REPO_ROOT, CARD)), CARD);

/** The one rule of card.css with this folded selector; else it throws. */
function cardRule(selector: string): CssRule {
  const found = cardRules.filter((rule) => rule.selector === selector);
  if (found.length !== 1) {
    throw new Error(`card.css has ${found.length} «${selector}» rules`);
  }
  return found[0] as CssRule;
}

const HOVER_GATE = '@media (hover: hover)';

/** A card that can be pressed and whose tone sits on elevation. */
const LIFTING =
  ".ui-card[data-interactive]:not([data-tone='muted'], [data-tone='accent'])";
/** …and that answers: not disabled either. */
const LIVE =
  ".ui-card[data-interactive]:not([data-tone='muted'], [data-tone='accent'], [data-disabled], [aria-disabled='true'])";

// ── 1. The themes ─────────────────────────────────────────────────────

interface InteractiveCard {
  readonly rest: string;
  readonly lifted: string;
  readonly hoverWash: string;
}

const RULED: Record<UiTheme, InteractiveCard> = {
  // Owner, 2026-12-02: the lift is the one hover signal, so no wash.
  light: {
    rest: 'var(--sys-elevation-raised)',
    lifted: 'var(--sys-elevation-overlay)',
    hoverWash: 'transparent',
  },
  // Owner, 2026-12-11: no shadow, and the shared wash says the hover.
  dark: {
    rest: 'none',
    lifted: 'none',
    hoverWash: 'var(--sys-state-layer-hover)',
  },
};

it('covers every theme', () => {
  expect(Object.keys(RULED)).toEqual(THEMES);
});

describe.each(THEMES)('an interactive card, %s theme', (theme) => {
  const tokens = themeTokens(theme);
  // eslint-disable-next-line security/detect-object-injection -- a theme name from the house list.
  const ruled = RULED[theme];

  it('takes its resting lift, its lift and its hover wash from the theme', () => {
    expect(lookup(REST, tokens)).toBe(ruled.rest);
    expect(lookup(LIFTED, tokens)).toBe(ruled.lifted);
    expect(lookup(HOVER_WASH, tokens)).toBe(ruled.hoverWash);
  });

  it('names only tokens that are declared', () => {
    for (const value of Object.values(ruled)) {
      const alias = aliasOf(value);
      if (alias !== undefined)
        expect(() => lookup(alias, tokens)).not.toThrow();
    }
  });

  it('says hover and press at two strengths of the ink, the press the stronger', () => {
    const hover = percentage(lookup('--sys-alpha-fill-hover', tokens), tokens);
    const press = percentage(lookup('--sys-alpha-press', tokens), tokens);
    expect(hover).toBeGreaterThan(0);
    expect(press).toBeGreaterThan(hover);
    // The two state layers are those two alphas of the surface's own ink.
    expect(lookup('--sys-state-layer-hover', tokens)).toMatch(
      /^color-mix\(\s*in srgb,\s*currentColor var\(--sys-alpha-fill-hover\),\s*transparent\s*\)$/,
    );
    expect(lookup('--sys-state-layer-press', tokens)).toMatch(
      /^color-mix\(\s*in srgb,\s*currentColor var\(--sys-alpha-press\),\s*transparent\s*\)$/,
    );
  });
});

it('gives the dark theme no shadow for an interactive card in any state', () => {
  const dark = themeTokens('dark');
  expect([lookup(REST, dark), lookup(LIFTED, dark)]).toEqual(['none', 'none']);
});

// ── 3. card.css ───────────────────────────────────────────────────────

describe('card.css · an interactive card reads the theme', () => {
  it('rests on the theme’s resting lift, live or disabled', () => {
    const rest = cardRule(LIFTING);
    expect(declared(rest.body, 'box-shadow')).toBe(`var(${REST})`);
    expect(rest.within).toEqual(['@layer sys-components']);
  });

  it('lifts under the pointer to the theme’s lift, behind the hover gate', () => {
    const hover = cardRule(`${LIVE}:hover`);
    expect(declared(hover.body, 'box-shadow')).toBe(`var(${LIFTED})`);
    expect(hover.within).toContain(HOVER_GATE);
  });

  it('paints the theme’s hover wash while hovered and not pressed', () => {
    const wash = cardRule(`${LIVE}:hover:not(:active)::after`);
    expect(declared(wash.body, 'background')).toBe(`var(${HOVER_WASH})`);
    expect(wash.within).toContain(HOVER_GATE);
  });

  it('mirrors the lift on press outside the hover gate, so a tap shows it', () => {
    const press = cardRule(`${LIVE}:active`);
    expect(declared(press.body, 'box-shadow')).toBe(`var(${LIFTED})`);
    expect(press.within).toEqual(['@layer sys-components']);
  });

  it('draws no other shadow on an interactive card', () => {
    const shadows = cardRules
      .filter((rule) => rule.selector.includes('[data-interactive]'))
      .map((rule) => declared(rule.body, 'box-shadow'))
      .filter((value) => value !== undefined);
    expect([...new Set(shadows)].sort()).toEqual(
      [`var(${LIFTED})`, `var(${REST})`].sort(),
    );
  });

  it('leaves out of the lift only the tones with no elevation to lose: muted has no shadow, accent draws a ring', () => {
    expect(
      declared(cardRule(".ui-card[data-tone='muted']").body, 'box-shadow'),
    ).toBe('none');
    // An inset ring of no blur and no offset is a stroke, not a shadow: it
    // stays in dark.
    expect(
      declared(cardRule(".ui-card[data-tone='accent']").body, 'box-shadow'),
    ).toMatch(/^inset 0 0 0 1px /);
  });

  it('keys no rule on the theme: the theme files decide', () => {
    const themed = cardRules.filter(
      (rule) =>
        rule.selector.includes('data-theme') ||
        rule.within.some((atRule) => atRule.includes('prefers-color-scheme')),
    );
    expect(themed.map((rule) => rule.selector)).toEqual([]);
  });
});

// ── 4. The readers ────────────────────────────────────────────────────

it('is read by card.css alone', () => {
  const reads =
    /--sys-(?:elevation-interactive(?:-lifted)?|state-layer-hover-lifted)(?![\w-])/;
  const readers = lawRules()
    .filter((rule) => reads.test(rule.body))
    .map((rule) => rule.file);
  expect([...new Set(readers)]).toEqual([CARD]);
});
