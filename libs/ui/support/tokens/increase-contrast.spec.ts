import { describe, expect, it } from 'vitest';
import {
  THEMES,
  groundsOf,
  lookup,
  opaque,
  over,
  paint,
  percentage,
  themeTokens,
} from './accent-spec-support';
import { WCAG_AA_LARGE_TEXT, contrastRatio } from './contrast';
import type { UiTheme } from './theme';

/**
 * INCREASE CONTRAST (≙ the system's own setting, `prefers-contrast: more`).
 *
 * The hairline and the quietest ink are quiet by ruling. When someone turns
 * Increase Contrast on, the separator becomes a boundary — 3:1 on every
 * ground it crosses (SC 1.4.11) — and the tertiary ink steps up to the
 * secondary one. These cases resolve both tokens the way `<html>` computes
 * them, in each theme, with the setting and without it.
 *
 * Until 2026-12-03 the dark half changed nothing. It sat in theme-light.css,
 * where its tertiary rule (`:root`) lost to the dark theme's
 * `:root[data-theme='dark']` on specificity, and its separator rule lost to
 * that same selector in theme-dark.css, imported later, on source order. It
 * now ends theme-dark.css. `themeTokens` resolves the cascade as the page
 * does — selector, then import order, `@media` honoured — which a flat read
 * of the files would not: it took the last declaration it met.
 */

/**
 * Each theme, and the separator's strength in it under Increase Contrast:
 * the least that holds 3:1 on every ground, on white and on black.
 */
const CASES: [theme: UiTheme, boundary: string][] = [
  ['light', '46%'],
  ['dark', '38%'],
];

it('covers every theme', () => {
  expect(CASES.map(([theme]) => theme)).toEqual(THEMES);
});

describe.each(CASES)('Increase Contrast, %s theme', (theme, boundary) => {
  const quiet = themeTokens(theme);
  const more = themeTokens(theme, 'more');
  const strength = (tokens: Map<string, string>): number =>
    percentage(lookup('--sys-separator-strength', tokens), tokens);

  it(`raises the separator to ${boundary}`, () => {
    expect(lookup('--sys-separator-strength', more)).toBe(boundary);
  });

  it('draws the separator at 3:1 or more on every ground it crosses', () => {
    const separator = paint(lookup('--sys-color-separator', more), more);
    for (const [name, ground] of Object.entries(groundsOf(theme, 'more'))) {
      expect(
        contrastRatio(over(separator, ground), ground),
        `the separator on the ${name}`,
      ).toBeGreaterThanOrEqual(WCAG_AA_LARGE_TEXT);
    }
  });

  it('steps the tertiary ink up to the secondary ink', () => {
    expect(opaque('--sys-color-tertiary-label', more)).toEqual(
      opaque('--sys-color-secondary-label', more),
    );
  });

  it('leaves both quiet without the setting', () => {
    expect(strength(quiet)).toBeLessThan(strength(more));
    expect(opaque('--sys-color-tertiary-label', quiet)).not.toEqual(
      opaque('--sys-color-secondary-label', quiet),
    );
  });
});
