import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REPO_ROOT,
  declared,
  foldSelector,
  lawRules,
  rulesOf,
  type CssRule,
} from './accent-spec-support';

/**
 * THE CORNER RULE (owner, 2026-12-02; widened from `libs/ui` to the
 * features and the showcase on 2026-12-03; design-skill D4 in
 * `docs/designs/creativo-design-skill.md`).
 *
 *   Every rounded rectangle is a squircle. Capsules and circles stay round.
 *
 * 1. A ladder radius (`--control-radius-subtle`, `-regular`, `-prominent`
 *    or `-hero`, written directly, inside `calc()`, `max()` or `min()`, or
 *    as a `var()` fallback) carries `corner-shape: var(--sys-corner-shape)`.
 * 2. `border-radius: inherit` pairs with `corner-shape: inherit`, and a
 *    longhand `inherit` with `corner-shape: inherit` or its own longhand
 *    (`border-start-start-radius` → `corner-start-start-shape`), so a child
 *    follows its parent.
 * 3. A capsule or a circle (`--control-radius-capsule`, `50%`, or half a
 *    control size) never takes the token, and declares `corner-shape:
 *    round` in a file that also holds a ladder radius, where a ladder rule
 *    on the same element could otherwise win.
 * 4. `tokens.css` declares `--sys-corner-shape` once, as `squircle` or
 *    `round` (`round` turns every squircle off).
 * 5. An element may read its shape through its own documented corner knob,
 *    `var(--ui-<element>-corner-shape, <the value above>)`, for a caller
 *    that reshapes its corners through its radius knob too, so corners that
 *    mix the two keep each its own shape (a toolbar group's round ends and
 *    squircle seams, 2026-12-16). The fallback is held to rules 1 and 3.
 *
 * These cases read the tree as it is written: every stylesheet and every
 * component's inline `styles` under the DS, the features and the two apps,
 * comments stripped, through the readers of `accent-spec-support.ts`.
 * `CORNER_ROUND_ALLOWED` is the rule's only exception: a ladder rule the
 * owner sends back to `round`, with a dated reason. Concentric nesting is
 * a review rule: a stylesheet cannot see the layout.
 */

const TOKENS = 'libs/ui/support/tokens/tokens.css';

/** Where an outlaw is: `file · selector (line n)`. */
const where = (rule: Pick<CssRule, 'file' | 'selector' | 'line'>): string =>
  `${rule.file} · ${rule.selector} (line ${rule.line})`;

// ── The readers ───────────────────────────────────────────────────────

interface Radius {
  readonly property: string;
  readonly value: string;
}

/**
 * Every radius a rule declares in its own body: the `border-radius`
 * shorthand and its eight longhands, physical and logical, each with its
 * value, in the order written.
 */
function radii(rule: Pick<CssRule, 'body'>): Radius[] {
  return [
    ...rule.body.matchAll(
      /(?<![\w-])(border(?:-(?:top|bottom)-(?:left|right)|-(?:start|end)-(?:start|end))?-radius)\s*:\s*([^;}]+)/g,
    ),
  ].map(([, property, value]) => ({
    property: property as string,
    value: (value as string).replace(/\s+/g, ' ').trim(),
  }));
}

const LADDER = /--control-radius-(?:subtle|regular|prominent|hero)(?![\w-])/;

/** A value that names a ladder rung anywhere: directly, in `calc()`, `max()`, `min()` or a fallback. */
const isLadder = (value: string): boolean => LADDER.test(value);

const ROUND_BY_NATURE =
  /--control-radius-capsule(?![\w-])|(?<![\w.-])50%|calc\(\s*var\(\s*--control-size-[\w-]+\s*\)\s*\/\s*2\s*\)/;

/** A capsule or a circle: the capsule rung, `50%`, or half a control size. */
const isRoundByNature = (value: string): boolean => ROUND_BY_NATURE.test(value);

const hasLadderRadius = (rule: CssRule): boolean =>
  radii(rule).some(({ value }) => isLadder(value));

/** The files that hold at least one ladder radius, a fallback included. */
const ladderFiles = (rules: readonly CssRule[]): ReadonlySet<string> =>
  new Set(rules.filter(hasLadderRadius).map(({ file }) => file));

// ── The allow-list ────────────────────────────────────────────────────

interface CornerRoundAllowed {
  readonly file: string;
  readonly selector: string;
  /** Who sent it back and when: "owner, 2026-12-10: …". */
  readonly reason: string;
}

/**
 * The ladder rules the owner sends back to `round`, each declaring
 * `corner-shape: round` in place of the token. Matched on the file and the
 * folded selector.
 */
const CORNER_ROUND_ALLOWED: readonly CornerRoundAllowed[] = [];

const allows =
  (table: readonly CornerRoundAllowed[]) =>
  (rule: CssRule): boolean =>
    table.some(
      (row) =>
        row.file === rule.file && foldSelector(row.selector) === rule.selector,
    );

// ── The rules ─────────────────────────────────────────────────────────

/** (a) A ladder radius carries the corner token, or `round` where the allow-list says so. */
function ladderOutlaws(
  rules: readonly CssRule[],
  table: readonly CornerRoundAllowed[] = CORNER_ROUND_ALLOWED,
): string[] {
  const allowed = allows(table);
  return rules
    .filter(hasLadderRadius)
    .filter(
      (rule) =>
        lawShape(declared(rule.body, 'corner-shape')) !==
        (allowed(rule) ? 'round' : 'var(--sys-corner-shape)'),
    )
    .map(where);
}

/**
 * A shape read through an element's own corner knob, `var(--ui-…-corner-shape,
 * <fallback>)`, is judged by its fallback (rule 5); any other value as it is.
 */
const CORNER_KNOB = /^var\(--ui-[a-z-]+-corner-shape, (.+)\)$/;
const lawShape = (shape: string | undefined): string | undefined =>
  shape === undefined ? undefined : (CORNER_KNOB.exec(shape)?.[1] ?? shape);

const shapeOf = (radiusProperty: string): string =>
  radiusProperty.replace(/^border-(.+)-radius$/, 'corner-$1-shape');

/** (b) An inherited radius inherits its shape too. */
function inheritOutlaws(rules: readonly CssRule[]): string[] {
  return rules
    .filter((rule) =>
      radii(rule).some(({ property, value }) => {
        if (value !== 'inherit') return false;
        if (declared(rule.body, 'corner-shape') === 'inherit') return false;
        return (
          property === 'border-radius' ||
          declared(rule.body, shapeOf(property)) !== 'inherit'
        );
      }),
    )
    .map(where);
}

/**
 * (c) A capsule or a circle is round: in a ladder file it says so, and in
 * no file does it take the token.
 */
function roundOutlaws(rules: readonly CssRule[]): string[] {
  const ladder = ladderFiles(rules);
  return rules
    .filter((rule) => radii(rule).some(({ value }) => isRoundByNature(value)))
    .filter((rule) => {
      const shape = lawShape(declared(rule.body, 'corner-shape'));
      if (shape === 'var(--sys-corner-shape)') return true;
      return ladder.has(rule.file) && shape !== 'round';
    })
    .map(where);
}

/** (d) The token is declared once, as `squircle` or `round`. */
function tokenOutlaws(css: string, file: string): string[] {
  const values = rulesOf(css, file).flatMap((rule) =>
    [...rule.body.matchAll(/(?<![\w-])--sys-corner-shape\s*:\s*([^;}]+)/g)].map(
      ([, value]) => (value as string).trim(),
    ),
  );
  if (values.length !== 1) {
    return [`${file} declares --sys-corner-shape ${values.length} times`];
  }
  return values[0] === 'squircle' || values[0] === 'round'
    ? []
    : [`${file} sets --sys-corner-shape to ${values[0]}`];
}

/** (e) Every allow-list row names a ladder rule the tree still holds, and says why. */
function staleRows(
  rules: readonly CssRule[],
  table: readonly CornerRoundAllowed[],
): string[] {
  const ladder = rules.filter(hasLadderRadius);
  return table
    .filter(
      (row) =>
        row.reason.length <= 20 || !ladder.some((rule) => allows([row])(rule)),
    )
    .map((row) => `${row.file} · ${row.selector}`);
}

// ── The tree ──────────────────────────────────────────────────────────

describe('the corner rule over the tree', () => {
  const rules = lawRules();

  it('finds the rules it is about', () => {
    const ladder = rules.filter(hasLadderRadius);
    for (const root of ['libs/ui/', 'libs/features/', 'apps/showcase/src/']) {
      expect(
        ladder.filter(({ file }) => file.startsWith(root)).length,
      ).toBeGreaterThan(0);
    }
    expect(ladder.length).toBeGreaterThan(100);
  });

  it('(a) every ladder radius carries the corner token', () => {
    expect(ladderOutlaws(rules)).toEqual([]);
  });

  it('(b) every inherited radius inherits its shape', () => {
    expect(inheritOutlaws(rules)).toEqual([]);
  });

  it('(c) capsules and circles stay round', () => {
    expect(roundOutlaws(rules)).toEqual([]);
  });

  it('(d) tokens.css declares the corner token once, as squircle or round', () => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- the design system's own token sheet.
    const css = readFileSync(resolve(REPO_ROOT, TOKENS), 'utf8');
    expect(tokenOutlaws(css, TOKENS)).toEqual([]);
  });

  it('keeps the table true: every row names a ladder rule the tree still holds, and says why', () => {
    expect(staleRows(rules, CORNER_ROUND_ALLOWED)).toEqual([]);
  });
});

// ── The rules on inline cases: each fails when broken, passes when fixed ─

const sheet = (css: string): CssRule[] => rulesOf(css, 'case.css');

describe('the corner rule on inline cases', () => {
  it('a ladder radius with no corner token', () => {
    expect(
      ladderOutlaws(
        sheet('.a { border-radius: var(--control-radius-regular); }'),
      ),
    ).toEqual(['case.css · .a (line 1)']);
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--control-radius-regular); corner-shape: var(--sys-corner-shape); }',
        ),
      ),
    ).toEqual([]);
  });

  it('a ladder token only as a var() fallback', () => {
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--a-radius, var(--control-radius-hero)); }',
        ),
      ),
    ).toHaveLength(1);
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--a-radius, var(--control-radius-hero)); corner-shape: var(--sys-corner-shape); }',
        ),
      ),
    ).toEqual([]);
  });

  it('a ladder token inside max()', () => {
    const radius =
      'max(var(--control-radius-subtle), calc(var(--control-radius-regular) - var(--sys-space-tight) - 1px))';
    expect(
      ladderOutlaws(sheet(`.a { border-radius: ${radius}; }`)),
    ).toHaveLength(1);
    expect(
      ladderOutlaws(
        sheet(
          `.a { border-radius: ${radius}; corner-shape: var(--sys-corner-shape); }`,
        ),
      ),
    ).toEqual([]);
  });

  it('a longhand ladder radius', () => {
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-end-start-radius: var(--control-radius-prominent); }',
        ),
      ),
    ).toHaveLength(1);
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-end-start-radius: var(--control-radius-prominent); corner-shape: var(--sys-corner-shape); }',
        ),
      ),
    ).toEqual([]);
  });

  it('a shape read through the element’s own corner knob, judged by its fallback', () => {
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--a-radius, var(--control-radius-regular)); corner-shape: var(--ui-a-corner-shape, var(--sys-corner-shape)); }',
        ),
      ),
    ).toEqual([]);
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--a-radius, var(--control-radius-regular)); corner-shape: var(--ui-a-corner-shape, round); }',
        ),
      ),
    ).toHaveLength(1);
    // A knob that is not the element's corner knob is no excuse.
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--control-radius-regular); corner-shape: var(--x, var(--sys-corner-shape)); }',
        ),
      ),
    ).toHaveLength(1);
    const ladder =
      '.l { border-radius: var(--control-radius-regular); corner-shape: var(--sys-corner-shape); } ';
    expect(
      roundOutlaws(
        sheet(
          `${ladder}.a { border-radius: var(--a-radius, var(--control-radius-capsule)); corner-shape: var(--ui-a-corner-shape, round); }`,
        ),
      ),
    ).toEqual([]);
    expect(
      roundOutlaws(
        sheet(
          `${ladder}.a { border-radius: var(--a-radius, var(--control-radius-capsule)); corner-shape: var(--ui-a-corner-shape, var(--sys-corner-shape)); }`,
        ),
      ),
    ).toHaveLength(1);
  });

  it('a ladder rule the allow-list sends back to round', () => {
    const table = [
      {
        file: 'case.css',
        selector: '.a',
        reason: 'owner, 2026-12-10: a case for this spec only',
      },
    ];
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--control-radius-regular); corner-shape: var(--sys-corner-shape); }',
        ),
        table,
      ),
    ).toHaveLength(1);
    expect(
      ladderOutlaws(
        sheet(
          '.a { border-radius: var(--control-radius-regular); corner-shape: round; }',
        ),
        table,
      ),
    ).toEqual([]);
  });

  it('border-radius: inherit without corner-shape: inherit', () => {
    expect(
      inheritOutlaws(sheet('.a::after { border-radius: inherit; }')),
    ).toEqual(['case.css · .a::after (line 1)']);
    expect(
      inheritOutlaws(
        sheet('.a::after { border-radius: inherit; corner-shape: inherit; }'),
      ),
    ).toEqual([]);
  });

  it('border-start-start-radius: inherit without either pairing', () => {
    expect(
      inheritOutlaws(sheet('.a { border-start-start-radius: inherit; }')),
    ).toHaveLength(1);
    expect(
      inheritOutlaws(
        sheet(
          '.a { border-start-start-radius: inherit; corner-start-start-shape: inherit; }',
        ),
      ),
    ).toEqual([]);
    expect(
      inheritOutlaws(
        sheet(
          '.a { border-start-start-radius: inherit; corner-shape: inherit; }',
        ),
      ),
    ).toEqual([]);
  });

  describe('in a ladder file, a capsule or circle without round', () => {
    const ladder =
      '.l { border-radius: var(--control-radius-regular); corner-shape: var(--sys-corner-shape); }\n';
    for (const [name, radius] of [
      ['the capsule token', 'var(--control-radius-capsule)'],
      ['50%', '50%'],
      ['half a control size', 'calc(var(--control-size-regular) / 2)'],
      ['a 50% fallback', 'var(--x, 50%)'],
    ] as const) {
      it(name, () => {
        expect(
          roundOutlaws(sheet(`${ladder}.c { border-radius: ${radius}; }`)),
        ).toEqual(['case.css · .c (line 2)']);
        expect(
          roundOutlaws(
            sheet(
              `${ladder}.c { border-radius: ${radius}; corner-shape: round; }`,
            ),
          ),
        ).toEqual([]);
      });
    }
  });

  it('in a file with no ladder value, a capsule that takes the token', () => {
    expect(
      roundOutlaws(
        sheet(
          '.c { border-radius: var(--control-radius-capsule); corner-shape: var(--sys-corner-shape); }',
        ),
      ),
    ).toHaveLength(1);
    expect(
      roundOutlaws(
        sheet('.c { border-radius: var(--control-radius-capsule); }'),
      ),
    ).toEqual([]);
  });

  it('bevel as the token’s value', () => {
    expect(
      tokenOutlaws(':root { --sys-corner-shape: bevel; }', 'case.css'),
    ).toEqual(['case.css sets --sys-corner-shape to bevel']);
    expect(
      tokenOutlaws(':root { --sys-corner-shape: squircle; }', 'case.css'),
    ).toEqual([]);
    expect(
      tokenOutlaws(':root { --sys-corner-shape: round; }', 'case.css'),
    ).toEqual([]);
    expect(tokenOutlaws(':root { }', 'case.css')).toHaveLength(1);
  });

  it('an allow-list row that names no rule', () => {
    const rules = sheet(
      '.a { border-radius: var(--control-radius-regular); corner-shape: round; }',
    );
    expect(
      staleRows(rules, [
        {
          file: 'case.css',
          selector: '.b',
          reason: 'owner, 2026-12-10: a case for this spec only',
        },
      ]),
    ).toEqual(['case.css · .b']);
    expect(
      staleRows(rules, [
        {
          file: 'case.css',
          selector: '.a',
          reason: 'owner, 2026-12-10: a case for this spec only',
        },
      ]),
    ).toEqual([]);
    expect(
      staleRows(rules, [
        { file: 'case.css', selector: '.a', reason: 'too short' },
      ]),
    ).toHaveLength(1);
  });
});
