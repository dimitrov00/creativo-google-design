import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The bento's sheet as a contract: jsdom lays nothing out, so where a case
 * pins how a figure fits its tile, the stylesheet is what it checks. The
 * declarations of the ONE rule whose selector is exactly `selector`.
 */
function ruleOf(selector: string): string {
  const sheet = readFileSync(
    resolve(__dirname, 'analytics-bento.css'),
    'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
    ([, head]) => head?.replace(/\s+/g, ' ').trim() === selector,
  );
  expect(rules).toHaveLength(1);
  return (rules[0]?.[2] ?? '').replace(/\s+/g, ' ');
}

describe('AnalyticsBento — a square tile’s figure', () => {
  const TILE_VALUE =
    '.analytics-bento__card:not(.analytics-bento__card--wide) .analytics-bento__value';

  it('wraps a figure wider than its square, balanced, and never cuts it', () => {
    // «Работно време» drew «43 ч 55 м…»: a 144px figure in a 143px column,
    // ellipsized. A cut figure is a wrong figure; a SwiftUI `Text` with no
    // `lineLimit` wraps («43 ч / 55 мин»), and the square has room.
    const rule = ruleOf(TILE_VALUE);
    expect(rule).toContain('white-space: normal;');
    expect(rule).toContain('text-wrap: balance;');
    expect(rule).not.toContain('text-overflow');
    expect(rule).not.toContain('overflow: hidden');
  });
});
