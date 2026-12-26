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
  const TILE = '.analytics-bento__card:not(.analytics-bento__card--wide)';
  const TILE_VALUE = `${TILE} .analytics-bento__value`;

  it('grows the square for a wrapped figure instead of squashing its word', () => {
    // At 375px the wrapped «43 ч / 55 мин» shrank the clipped «Работно
    // време» row from 18.2px to 14.7px (its descenders cut), at 360px to
    // 7.2px (half the word behind the figure): an `auto` row's floor is
    // zero for an item that clips. Min-content rows keep the word whole;
    // the square grows, stretched in its cell so the row partner matches.
    const rule = ruleOf(TILE);
    expect(rule).toContain(
      'grid-template-rows: min-content min-content 1fr auto auto;',
    );
    expect(rule).toContain('place-self: stretch;');
    expect(rule).toContain('aspect-ratio: 1;');
  });

  it('stands a ring above its line on a narrow card, the line taking the card’s width with two lines’ room', () => {
    // At 320px «55% от 239 ч по график» stood a word a line in the 48px
    // left beside the 52px ring (≙ ViewThatFits: beside, else stacked).
    const RINGED = `${TILE}:has( .analytics-bento__ring )`;
    expect(ruleOf(RINGED)).toContain(
      "grid-template-areas: 'title title' 'value value' '. ring' 'detail detail' 'graph graph';",
    );
    const line = ruleOf(`${RINGED} .analytics-bento__detail`);
    expect(line).toContain('overflow: visible;');
    expect(line).toContain('min-block-size: 2lh;');
  });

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
