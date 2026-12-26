import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, TOKENS_DIR, stripCssComments } from './accent-spec-support';

/*
 * THE CONTEXT SHEET'S FOUR RULES (docs/designs/contextual-styling.md § 6.2,
 * the header of `theme-contexts.css`). The sheet is the theme's second
 * half: what a look measures and paints in a context. Its blocks may only
 * turn the knobs an element documents, on that element, to token values —
 * so a context block can never reach past its element, re-point a token,
 * or freeze a colour a scheme or increased contrast should move.
 */

const SHEET = resolve(TOKENS_DIR, 'theme-contexts.css');
const UI_ROOT = resolve(REPO_ROOT, 'libs/ui');

/** One block of the sheet: its selector list, its at-rules, its declarations. */
type Block = {
  readonly selectors: readonly string[];
  readonly within: readonly string[];
  readonly declarations: readonly (readonly [string, string])[];
};

/** The sheet's blocks, comments out, at-rules kept as the stack around each. */
function blocksOf(css: string): Block[] {
  const blocks: Block[] = [];
  const within: string[] = [];
  let prelude = '';
  for (let at = 0; at < css.length; at++) {
    // eslint-disable-next-line security/detect-object-injection -- an index into the sheet's own text.
    const char = css[at] as string;
    if (char === '{') {
      const head = prelude.trim();
      prelude = '';
      if (head.startsWith('@')) {
        within.push(head.replace(/\s+/g, ' '));
        continue;
      }
      const close = css.indexOf('}', at);
      const body = css.slice(at + 1, close);
      blocks.push({
        selectors: head.split(',').map((s) => s.replace(/\s+/g, ' ').trim()),
        within: [...within],
        declarations: body
          .split(';')
          .map((d) => d.trim())
          .filter(Boolean)
          .map((d) => {
            const colon = d.indexOf(':');
            return [
              d.slice(0, colon).trim(),
              d
                .slice(colon + 1)
                .replace(/\s+/g, ' ')
                .trim(),
            ] as const;
          }),
      });
      at = close;
    } else if (char === '}') {
      within.pop();
      prelude = '';
    } else if (char === ';' && prelude.trim().startsWith('@')) {
      prelude = '';
    } else {
      prelude += char;
    }
  }
  return blocks;
}

/** The contexts the environment names, read from its own union. */
function contextNames(): readonly string[] {
  const source = readFileSync(
    resolve(UI_ROOT, 'foundations/environment/environment.ts'),
    'utf8',
  );
  const union = /export type UiContext =([^;]*);/.exec(source)?.[1] ?? '';
  return [...union.matchAll(/\|\s*'(\w+)'/g)].map(([, name]) => name as string);
}

/** Every TypeScript source under `libs/ui`, specs left out. */
function uiSources(dir = UI_ROOT): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : uiSources(path);
    }
    return entry.name.endsWith('.ts') && !entry.name.includes('.spec.')
      ? [path]
      : [];
  });
}

/** The design-system element whose host carries `className`, with its sheet. */
type Element = {
  readonly file: string;
  readonly source: string;
  readonly css: string;
  readonly knobs: readonly string[];
};

const ELEMENTS = new Map<string, Element | null>();

function elementOf(className: string): Element | null {
  if (ELEMENTS.has(className)) return ELEMENTS.get(className) ?? null;
  const file = uiSources().find((path) =>
    readFileSync(path, 'utf8').includes(`class: '${className}'`),
  );
  let found: Element | null = null;
  if (file) {
    const source = readFileSync(file, 'utf8');
    // The docblock's «KNOBS» paragraph: up to the next blank docblock line.
    const knobsParagraph = /\* KNOBS\b([\s\S]*?)\n\s*\*\s*\n/.exec(source)?.[1];
    found = {
      file: relative(REPO_ROOT, file),
      source,
      css: readFileSync(file.replace(/\.ts$/, '.css'), 'utf8'),
      knobs: [...(knobsParagraph ?? '').matchAll(/`(--ui-[\w-]+)`/g)].map(
        ([, knob]) => knob as string,
      ),
    };
  }
  ELEMENTS.set(className, found);
  return found;
}

/** A token: a `--sys-*` or `--control-*` custom property, no fallback. */
const TOKEN = String.raw`var\(--(?:sys|control)-[\w-]+\)`;
const VALUE = new RegExp(
  String.raw`^(?:0|${TOKEN}|color-mix\(in [\w-]+(?: [\w-]+)?, ${TOKEN}(?: \d+(?:\.\d+)?%)?, (?:${TOKEN}|transparent)(?: \d+(?:\.\d+)?%)?\))$`,
);
/**
 * One element's class, ONE context attribute, then only that element's own
 * look attributes: no combinator, no pseudo-class, no second element.
 */
const SELECTOR =
  /^\.(ui-[a-z-]+)\[data-ui-context='(\w+)'\]((?:\[data-[a-z-]+(?:='[\w-]+')?\])*)$/;

describe('theme-contexts.css', () => {
  const css = stripCssComments(readFileSync(SHEET, 'utf8'));
  const blocks = blocksOf(css);
  const contexts = contextNames();

  it('reads the sheet and the contexts it may name', () => {
    expect(blocks.length).toBeGreaterThan(0);
    expect(contexts).toContain('content');
    expect(contexts).toContain('alert');
    expect(contexts.length).toBeGreaterThanOrEqual(12);
  });

  it('1 · sets knobs on the element that reads them: its class and a real context, no combinator', () => {
    for (const block of blocks) {
      for (const selector of block.selectors) {
        const match = SELECTOR.exec(selector);
        expect(match, `«${selector}» is not element + context`).not.toBeNull();
        const [, className, context, narrowing] = match as RegExpExecArray;
        expect(contexts, `«${selector}» names no UiContext`).toContain(context);
        const element = elementOf(className as string);
        expect(element, `«${className}» is no libs/ui element`).not.toBeNull();
        // A narrowing attribute is one the element stamps on itself.
        for (const [, attribute] of (narrowing as string).matchAll(
          /\[(data-[a-z-]+)/g,
        )) {
          expect(
            element?.source,
            `${element?.file} stamps no ${attribute}`,
          ).toContain(`'[attr.${attribute}]'`);
        }
      }
    }
  });

  it('2 · turns only knobs: the `--ui-*` knobs its element documents and its sheet reads', () => {
    for (const block of blocks) {
      const className = SELECTOR.exec(block.selectors[0] as string)?.[1];
      const element = elementOf(className as string);
      expect(element?.knobs.length).toBeGreaterThan(0);
      for (const [property] of block.declarations) {
        expect(property, `${block.selectors.join(', ')}`).toMatch(
          /^--ui-[\w-]+$/,
        );
        expect(
          element?.knobs,
          `${element?.file} documents no ${property}`,
        ).toContain(property);
        expect(
          element?.css,
          `${property} is read by no rule of its element's sheet`,
        ).toContain(`var(${property}`);
      }
    }
  });

  it('3 · sets tokens only: a `--sys-*` or `--control-*` token, a `color-mix()` of them, or 0', () => {
    for (const block of blocks) {
      for (const [property, value] of block.declarations) {
        expect(value, `${block.selectors[0]} ${property}`).toMatch(VALUE);
      }
    }
  });

  it('4 · sits in `sys-tokens`, imported after the scheme files in both apps', () => {
    for (const block of blocks) {
      expect(block.within).toEqual(['@layer sys-tokens']);
    }
    for (const app of [
      'apps/web/src/styles.css',
      'apps/showcase/src/styles.css',
    ]) {
      const styles = readFileSync(resolve(REPO_ROOT, app), 'utf8');
      const sheet = styles.indexOf(
        "libs/ui/support/tokens/theme-contexts.css'",
      );
      expect(sheet, `${app} imports no context sheet`).toBeGreaterThan(0);
      expect(sheet).toBeGreaterThan(
        styles.indexOf("libs/ui/support/tokens/theme-dark.css'"),
      );
      expect(sheet).toBeGreaterThan(
        styles.indexOf("libs/ui/support/tokens/theme-light.css'"),
      );
    }
  });

  it('holds the button’s first two contexts: the alert’s cell and the section header’s action', () => {
    const selectors = blocks.flatMap((block) => block.selectors);
    expect(selectors).toEqual(
      expect.arrayContaining([
        ".ui-button[data-ui-context='alert']",
        ".ui-button[data-ui-context='alert'][data-primary-action]",
        ".ui-button[data-ui-context='sectionHeader']",
      ]),
    );
  });
});

describe('the list row’s contexts (Phase 7)', () => {
  const css = stripCssComments(readFileSync(SHEET, 'utf8'));
  const blocks = blocksOf(css);
  const said = (selector: string) =>
    blocks.find((block) => block.selectors.includes(selector))?.declarations;

  it('squares a variant row in a card, on the row itself', () => {
    expect(said(".ui-list-row[data-ui-context='card']")).toEqual([
      ['--ui-list-row-radius', '0'],
    ]);
  });

  it('lays a list’s glass segment on the control fill', () => {
    expect(
      said(".ui-list-row[data-ui-context='list'][data-row-background='glass']"),
    ).toEqual([['--ui-list-row-fill', 'var(--sys-color-fill)']]);
  });

  it('is read where the row paints: its variants’ radius, its segment’s fill and wash', () => {
    // The row's two sheets, read whole in its `styleUrls` order
    // (list-row.ts), so a rule moved across their seam moves no spec.
    const sheet = ['list-row.css', 'list-row.slots.css']
      .map((name) =>
        stripCssComments(
          readFileSync(
            resolve(
              UI_ROOT,
              'components/layout-and-organization/lists/list-row',
              name,
            ),
            'utf8',
          ),
        ),
      )
      .join('\n')
      .replace(/\s+/g, ' ');
    expect(sheet).toContain(
      'border-radius: var(--ui-list-row-radius, var(--control-radius-prominent));',
    );
    expect(sheet).toContain(
      'background: var(--ui-list-row-fill, var(--sys-color-surface-secondary));',
    );
    expect(sheet).toContain(
      'var(--sys-color-accent) var(--sys-alpha-segment-selected), var(--ui-list-row-fill, var(--sys-color-surface-secondary))',
    );
  });
});

describe('the four rules refuse what they say they refuse', () => {
  // The rules, run over blocks this spec writes: each of these must fail.
  const refused = [
    // An ancestor's block reaches every button below it.
    ".ui-toolbar[data-ui-context='topBar'] .ui-button { --ui-button-radius: 0; }",
    // A context the environment does not name.
    ".ui-button[data-ui-context='sidebar'] { --ui-button-radius: 0; }",
    // A pseudo-class is no look attribute.
    ".ui-button[data-ui-context='alert']:hover { --ui-button-radius: 0; }",
  ];
  for (const sheet of refused) {
    it(`refuses «${sheet}»`, () => {
      const [block] = blocksOf(`@layer sys-tokens { ${sheet} }`);
      const selector = block?.selectors[0] as string;
      const match = SELECTOR.exec(selector);
      const passes =
        match !== null && contextNames().includes(match[2] as string);
      expect(passes).toBe(false);
    });
  }

  it('refuses a property, an undocumented knob, a raw colour and a fallback', () => {
    const [block] = blocksOf(
      "@layer sys-tokens { .ui-button[data-ui-context='alert'] { color: red; --ui-button-gap: 0; --ui-button-ink: #fff; --ui-button-font: var(--sys-font-body, 16px); } }",
    );
    const knobs = elementOf('ui-button')?.knobs ?? [];
    const [color, gap, ink, font] = block?.declarations ?? [];
    expect(color?.[0]).not.toMatch(/^--ui-[\w-]+$/);
    expect(knobs).not.toContain(gap?.[0]);
    expect(ink?.[1]).not.toMatch(VALUE);
    expect(font?.[1]).not.toMatch(VALUE);
    // And accepts the forms the sheet may use.
    for (const value of [
      '0',
      'var(--sys-color-foreground)',
      'var(--control-radius-regular)',
      'color-mix(in srgb, var(--sys-color-accent) 12%, transparent)',
      'color-mix(in oklab, var(--sys-color-accent), var(--sys-color-surface) 40%)',
    ]) {
      expect(value).toMatch(VALUE);
    }
  });
});
