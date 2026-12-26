import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/*
 * modifiers.css, READ AS IT IS WRITTEN. jsdom applies no cascade layers and
 * no media queries, so what must win is held where it is decided: in the
 * selectors.
 */
const css = readFileSync(resolve(__dirname, './modifiers.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ')
  .replace(/\(\s/g, '(')
  .replace(/\s\)/g, ')');

/** The body of a block, from the brace that follows `opener` to its match. */
function block(opener: string, from = 0): string {
  const start = css.indexOf(opener, from);
  if (start < 0) throw new Error(`modifiers.css has no «${opener}»`);
  const open = css.indexOf('{', start);
  let close = open + 1;
  for (let depth = 1; depth > 0; close++) {
    const char = css.charAt(close);
    if (char === '{') depth++;
    else if (char === '}') depth--;
  }
  return css.slice(open + 1, close - 1).trim();
}

describe('modifiers.css · the interactive surface’s press', () => {
  const LIVE =
    "[data-interactive]:not(:disabled, [aria-disabled='true'], [data-disabled])";

  it('scales a live surface under the thumb, ungated by hover', () => {
    expect(block(`${LIVE}:active {`)).toBe(
      'transform: scale(var(--sys-press-scale-surface));',
    );
    // Outside the pointer-only gate: a tap on a phone shows it too.
    const gate = block('@media (hover: hover) { [data-interactive]');
    expect(gate).not.toContain('transform');
  });

  it('stands still under reduced motion: the branch repeats the press rule’s own selector, so it wins', () => {
    const reduced = block(
      `@media (prefers-reduced-motion: reduce) { ${LIVE}:active`,
    );
    expect(reduced).toBe(`${LIVE}:active { transform: none; }`);
    // A shorter selector here loses to the press rule on specificity
    // ((0,2,0) against (0,3,0), same layer) and the surface still scales.
    expect(css).not.toMatch(
      /prefers-reduced-motion: reduce\) \{ \[data-interactive\]:active/,
    );
    // …and it comes after the press rule, so equal specificity falls to it.
    expect(
      css.indexOf(`@media (prefers-reduced-motion: reduce) { ${LIVE}:active`),
    ).toBeGreaterThan(css.indexOf(`${LIVE}:active { transform: scale`));
  });
});

/** The workspace root: the five control sheets live in other libraries. */
const ROOT = resolve(__dirname, '../../../..');

/** A sheet as written, comments out, whitespace as one space. */
function sheet(path: string): string {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository's own stylesheets, named by this spec.
  return readFileSync(resolve(ROOT, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\(\s/g, '(')
    .replace(/\s\)/g, ')');
}

/** Every rule's selector and body, innermost blocks only. */
function rules(text: string): { selector: string; body: string }[] {
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? '').trim(),
    body: (match[2] ?? '').trim(),
  }));
}

describe('modifiers.css · floating chrome (a bar lends its controls a backdrop)', () => {
  it('leaves setting it to the bars themselves: no ancestor rule names a bar', () => {
    // The page and sheet action bars write it on their own host from the
    // environment they provide (contextual styling, Phase 2), so the
    // context they stamp and the backdrop CSS inherits come from one
    // signal (`control-backdrop.spec.ts` in ui-environment holds the value).
    expect(css).not.toMatch(
      /\.ui-(page|sheet)-action-bar[^{]*\{[^}]*--ui-control-backdrop/,
    );
  });

  it('neither resets nor reads it here: each element does, in its own sheet', () => {
    // A popover's reset is written by the element whose popover it is (the
    // menu on its surface, the search field on its dropdown, each held by
    // its own spec), and each translucent control reads the knob itself.
    expect(css).not.toContain('[data-popover-surface]');
    expect(css).not.toContain('--ui-control-backdrop');
  });

  const READERS = [
    [
      // The button's second sheet: where it stands (button.ts `styleUrls`).
      'libs/ui/components/menus-and-actions/buttons/button.placement.css',
      ":where(.ui-button[data-button-style='bordered'])",
    ],
    [
      'libs/ui/components/selection-and-input/chips/chip.css',
      ':where(.ui-chip)',
    ],
    [
      'libs/ui/components/selection-and-input/text-fields/text-field/text-field.css',
      ':where(.ui-text-field)',
    ],
    [
      'libs/ui/components/selection-and-input/segmented-controls/segmented-control.css',
      ':where(.ui-segmented-control__track)',
    ],
    [
      'libs/ui/components/navigation-and-search/search-fields/search-field.css',
      ':where(.ui-search-field__frame)',
    ],
  ] as const;

  for (const [path, selector] of READERS) {
    it(`${selector} reads it in its own sheet, at zero specificity, none outside a bar`, () => {
      const own = rules(sheet(path)).filter(
        (rule) => rule.selector === selector,
      );
      expect(
        own.some(
          (rule) =>
            rule.body.includes(
              '-webkit-backdrop-filter: var(--ui-control-backdrop, none);',
            ) &&
            rule.body.includes(
              'backdrop-filter: var(--ui-control-backdrop, none);',
            ),
        ),
      ).toBe(true);
    });
  }

  it('is read by no opaque or fill-less style: they have nothing to see through', () => {
    // Every sheet of the button (button.ts `styleUrls`).
    const button = [
      'libs/ui/components/menus-and-actions/buttons/button.css',
      'libs/ui/components/menus-and-actions/buttons/button.placement.css',
      'libs/ui/components/menus-and-actions/buttons/button.file-picker.css',
    ].flatMap((path) => rules(sheet(path)));
    const readers = button.filter((rule) =>
      rule.body.includes('--ui-control-backdrop'),
    );
    expect(readers.length).toBeGreaterThan(0);
    for (const rule of readers) {
      expect(rule.selector).not.toContain('borderedProminent');
      expect(rule.selector).not.toContain("'plain'");
      expect(rule.selector).not.toContain("'glass'");
    }
  });
});

describe('modifiers.css · names no element', () => {
  it('leaves a button’s glass to its own style: no material rule names the button', () => {
    expect(css).not.toContain('.ui-button');
  });

  it('leaves the divider’s forced colours to divider.css', () => {
    expect(css).not.toContain('.ui-divider');
  });

  it('lifts any element that stamps data-over-state-layer, naming none', () => {
    expect(block('[data-interactive]:has([data-over-state-layer]) {')).toBe(
      'isolation: isolate;',
    );
    expect(block(':where([data-interactive] [data-over-state-layer]) {')).toBe(
      'position: relative; z-index: 1;',
    );
    expect(css).not.toContain('.ui-badge');
  });
});

describe('modifiers.css · a native button or link that is a surface (≙ .buttonStyle(.plain))', () => {
  it('takes away the platform chrome at zero specificity, and no layout', () => {
    expect(
      block(':where(button[data-interactive], a[data-interactive]) {'),
    ).toBe(
      'padding: 0; border: 0; background: none; color: inherit; font: inherit; text-decoration: none;',
    );
  });
});

describe('modifiers.css · a type role sets type only (≙ .font(_:), owner ruling R9)', () => {
  const roles = rules(css).filter((rule) =>
    rule.selector.startsWith('[data-font='),
  );

  it('finds the roles it is about', () => {
    expect(roles.map((rule) => rule.selector)).toContain(
      "[data-font='caption']",
    );
  });

  it('leaves the foreground alone in every role, the caption included', () => {
    // A caption that reads quiet says `uiForegroundStyle="secondary"`
    // beside it; the role never paints.
    for (const rule of roles) {
      expect(rule.body).not.toMatch(/(^|[;\s])color\s*:/);
    }
    expect(block("[data-font='caption'] {")).toBe(
      'font: var(--sys-font-caption); letter-spacing: var(--sys-tracking-caption);',
    );
  });
});

describe('modifiers.css · data-disabled says who writes it', () => {
  /** The comment over the disabled rule, as written. */
  const written = (): string => {
    const raw = readFileSync(resolve(__dirname, './modifiers.css'), 'utf8');
    const start = raw.indexOf('/* ── Disabled (data-disabled) ──');
    if (start < 0) throw new Error('modifiers.css has no disabled comment');
    return raw.slice(start, raw.indexOf('*/', start)).replace(/\s+/g, ' ');
  };

  it('names every design-system control that stamps it on its host', () => {
    // The controls: each component of libs/ui whose host binds the stamp,
    // by the selector it is written as.
    const writers = readdirSync(resolve(ROOT, 'libs/ui'), {
      recursive: true,
      encoding: 'utf8',
    })
      .filter(
        (path) =>
          !path.split(/[\\/]/).includes('node_modules') &&
          path.endsWith('.ts') &&
          !path.endsWith('.spec.ts'),
      )
      .map((path) =>
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- the design system's own sources, listed above.
        readFileSync(resolve(ROOT, 'libs/ui', path), 'utf8'),
      )
      .filter((source) => source.includes("'[attr.data-disabled]'"))
      .map((source) => /selector: '(ui-[a-z-]+)'/.exec(source)?.[1] ?? '?')
      .sort();
    expect(writers).toEqual([
      'ui-date-field',
      'ui-otp-field',
      'ui-phone-field',
      'ui-slider',
      'ui-text-editor',
      'ui-time-field',
      'ui-unit-field',
    ]);
    for (const writer of writers) expect(written()).toContain(writer);
  });
});

describe('the disabled cursor is the arrow (owner ruling R8)', () => {
  it('is one recipe in modifiers.css, for all three forms disabled takes', () => {
    expect(
      block(
        ":is(button, input, select, textarea, fieldset, optgroup, option):disabled, [aria-disabled='true'], [data-disabled] {",
      ),
    ).toBe('pointer-events: auto; cursor: default;');
  });

  /** Every stylesheet and component source the design system, the features
   *  and the two apps hold (inline `styles:` included), specs left out. */
  const SOURCE_ROOTS = [
    'libs/ui',
    'libs/features',
    'apps/web/src',
    'apps/showcase/src',
  ];

  it('is drawn by no sheet anywhere as «not allowed»: macOS keeps the arrow over a disabled control', () => {
    const signs = SOURCE_ROOTS.flatMap((root) =>
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the repository's own source trees, named by this spec.
      readdirSync(resolve(ROOT, root), { recursive: true, encoding: 'utf8' })
        .filter(
          (path) =>
            !path.split(/[\\/]/).includes('node_modules') &&
            (path.endsWith('.css') ||
              (path.endsWith('.ts') && !path.endsWith('.spec.ts'))),
        )
        .map((path) => join(root, path))
        .filter((path) => /cursor\s*:\s*not-allowed/.test(sheet(path))),
    );
    expect(signs).toEqual([]);
  });
});
