import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The kit's sheets as written. Two contracts live here because no rendered
 * spec can see them: a cross-fade's leaving shape drops on its
 * `animationend`, so its animation must exist under reduced motion too (the
 * global switch, reduced-motion.css, cuts it to 1 ms and the event still
 * fires); and every element draws its own look in its own sheet.
 */
const sheet = (path: string): string =>
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the library's own stylesheets, named by this spec.
  readFileSync(resolve(__dirname, path), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );

/** The body of the one rule whose selector list is exactly `selector`. */
const ruleBody = (css: string, selector: string): string => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
    (match) =>
      (match[1] ?? '')
        .split(',')
        .map((part) => part.trim())
        .join(', ') === selector,
  );
  if (found.length !== 1) {
    throw new Error(`expected one "${selector}" rule, found ${found.length}`);
  }
  return (found[0]?.[2] ?? '').replace(/\s+/g, ' ').trim();
};

const CROSS_FADES = [
  {
    sheet: 'line-chart/line-chart.css',
    leave:
      '.ui-line-chart[data-settled] .ui-line-chart__path[data-leave], .ui-line-chart[data-settled] .ui-line-chart__area[data-leave]',
  },
  {
    sheet: 'radar/radar.css',
    leave: '.ui-radar[data-settled] .ui-radar__polygon[data-leave]',
  },
  {
    sheet: 'spark-bars/spark-bars.css',
    leave: '.ui-spark-bars[data-settled] .ui-spark-bars__bars[data-leave]',
  },
  {
    sheet: 'ring-chart/ring-chart.css',
    leave: '.ui-ring-chart[data-settled] .ui-ring-chart__segments[data-leave]',
  },
] as const;

describe('the cross-fades under reduced motion', () => {
  for (const fade of CROSS_FADES) {
    it(`${fade.sheet} declares its leave fade whatever the motion preference`, () => {
      const css = sheet(fade.sheet);
      // No media query gates the fade: under reduce the global switch cuts
      // it to 1 ms, and its animationend drops the leaving node.
      expect(css).not.toMatch(/prefers-reduced-motion/);
      expect(ruleBody(css, fade.leave)).toMatch(/forwards;$/);
    });
  }

  it('charts.css nulls no motion of its own (the global switch does)', () => {
    expect(sheet('charts.css')).not.toMatch(/prefers-reduced-motion/);
  });
});

describe('the heatmap ramp', () => {
  it('lives in heatmap.css, on its own cell part', () => {
    expect(
      ruleBody(sheet('heatmap/heatmap.css'), '.ui-heatmap__cell[data-cell]'),
    ).toBe(
      'background: color-mix( in srgb, var(--sys-color-accent) calc(10% + var(--ui-cell-strength, 0) * 90%), transparent );',
    );
    expect(sheet('charts.css')).not.toMatch(/ui-heatmap/);
  });
});
