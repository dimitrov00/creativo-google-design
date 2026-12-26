import { describe, expect, it } from 'vitest';
import {
  declared,
  foldSelector,
  lawRules,
  lawSources,
  literalsOf,
  openingTags,
  rulesOf,
  type CssRule,
  type TemplateTag,
} from './accent-spec-support';

/**
 * THE TERTIARY INK (owner, 2026-12-03; `docs/accessibility-conventions.md`
 * § Contrast, and the «Color» bullet of `docs/styling-conventions.md`).
 *
 *   Tertiary ink is for marks — a glyph, a ring, a dash — and for the words
 *   of a disabled or inert control, which WCAG 1.4.3 exempts. Every other
 *   word, however quiet, takes the secondary ink.
 *
 * 1. Every rule that sets `color` in `--sys-color-tertiary-label`, or an ink
 *    knob an element reads as its `color` (`--ui-*-ink`: the disclosure's
 *    ink a list row says to its chevron, the quiet ink a disabled row says
 *    to its lines), is a row of `TERTIARY_ALLOWED`, matched on its file and
 *    its folded selector, with its reason: a mark, the stamp's own rule, or
 *    an inactive control's words. A mark drawn another way (an unticked
 *    ring's `box-shadow`) sets no ink, so it needs no row.
 * 2. The tertiary stamp (`uiForegroundStyle="tertiary"`, written or bound)
 *    lands on a `ui-icon` only, in every template: the `.html` files and the
 *    components' inline templates.
 *
 * These cases read the tree as it is written, through the readers of
 * `accent-spec-support.ts`, comments stripped.
 */

/** Where an outlaw is: `file · selector (line n)`. */
const where = (rule: Pick<CssRule, 'file' | 'selector' | 'line'>): string =>
  `${rule.file} · ${rule.selector} (line ${rule.line})`;

const TERTIARY = /--sys-color-tertiary-label(?![\w-])/;

/** An ink knob: a custom property an element reads as its `color`. */
const INK_KNOB = /(?<![\w-])--ui-[\w-]*-ink\s*:\s*([^;}]+)/g;

/**
 * A rule whose own `color`, or an ink knob it says (`--ui-disclosure-ink`,
 * which a chevron reads as its `color`), holds the tertiary ink, a
 * fallback's included.
 */
const inksTertiary = (rule: CssRule): boolean =>
  TERTIARY.test(declared(rule.body, 'color') ?? '') ||
  [...rule.body.matchAll(INK_KNOB)].some(([, value = '']) =>
    TERTIARY.test(value),
  );

// ── The allow-list ────────────────────────────────────────────────────

interface TertiaryAllowed {
  readonly file: string;
  readonly selector: string;
  /** What the ink lands on, and why it may be tertiary. */
  readonly reason: string;
}

/**
 * The rules that may ink in tertiary: five marks that set `color` and one
 * that says the disclosure's ink knob, the stamp's own rule, and four
 * inactive controls' words. Matched on the file and the folded selector.
 */
const TERTIARY_ALLOWED: readonly TertiaryAllowed[] = [
  {
    file: 'apps/showcase/src/app/shared/api-table.css',
    selector: '.sc-api__none',
    reason: 'A mark: the dash an API row prints when an input has no default.',
  },
  {
    file: 'apps/showcase/src/app/shared/code.ts',
    selector: "[data-tone='MARK']",
    reason:
      'A mark: the punctuation of a code listing. Its comments are words and take the secondary ink.',
  },
  {
    file: 'apps/showcase/src/app/shared/section.ts',
    selector: '.sc-section__anchor::after',
    reason: 'A mark: the «#» after a section title, shown on hover.',
  },
  {
    file: 'libs/features/customer-booking/src/lib/bag-sheet/booking-bag-sheet.css',
    selector: '.bag-line__art',
    reason:
      'A mark: the placeholder glyph of a bag line whose service has no photo.',
  },
  {
    file: 'libs/features/working-hours/src/lib/editor-styles/staff-visit-editor.rows.css',
    selector: '.staff-visit__search-empty',
    reason:
      'A mark: the glyph of an empty search; its words take the secondary stamp on their own figcaptions.',
  },
  {
    file: 'libs/ui/foundations/styles/modifiers.css',
    selector: "[data-foreground-style='tertiary'][data-foreground-style]",
    reason:
      'The stamp’s own rule; the template case below holds that it lands on a ui-icon only.',
  },
  {
    file: 'libs/ui/components/layout-and-organization/lists/list-row/list-row.slots.css',
    selector:
      ":where(.ui-list-row:not([data-variant='prominent'])) > .ui-list-row__disclosure, :where(.ui-list-row:not([data-variant='prominent']) > [uitrailing])",
    reason:
      'A mark: the disclosure chevron a row ends in, its own or one in its trailing slot (≙ iOS’s grey disclosure indicator), a choice menu’s submenu row’s with them, said as `--ui-disclosure-ink`, which only a `nav.disclosure` reads (icon.css).',
  },
  {
    file: 'libs/ui/components/layout-and-organization/lists/list-row/list-row.css',
    selector:
      ".ui-list-row:not([data-ui-context='menu'], [data-row-background='glass'], [data-variant='prominent']):is(:disabled, [aria-disabled='true'])",
    reason:
      'An inactive control’s words: a disabled List row Button (≙ `.disabled(true)`), its quiet lines with it.',
  },
  {
    file: 'libs/ui/components/selection-and-input/pickers/choice-menu/choice-menu.css',
    selector: '.ui-choice-menu__trigger:disabled',
    reason:
      'An inactive control’s words: a disabled picker’s value and its ⌃⌄ (≙ `.disabled(true)` on a Picker), its quiet ⌃⌄ with them.',
  },
  {
    file: 'libs/ui/components/selection-and-input/date-pickers/date-badge/date-badge.css',
    selector: ".ui-date-badge[data-state='unavailable']",
    reason:
      'An inactive control’s words: a day with nothing free, set only on a disabled button (booking-schedule-step).',
  },
  {
    file: 'libs/features/staff-calendar/src/lib/time-grid/staff-time-grid.block.css',
    selector:
      '.staff-grid__event[inert]:not([data-editable]) .staff-event-head__times, .staff-grid__event[inert]:not([data-editable]) .staff-event-head__line, .staff-grid__event[inert]:not([data-editable]) .staff-event-head__inline',
    reason:
      'An inert control’s words: the times, fact lines and service of the events drawn beside the one being edited.',
  },
];

const allows =
  (table: readonly TertiaryAllowed[]) =>
  (rule: CssRule): boolean =>
    table.some(
      (row) =>
        row.file === rule.file && foldSelector(row.selector) === rule.selector,
    );

// ── The rules ─────────────────────────────────────────────────────────

/** (1) Every rule that inks in tertiary is a row of the table. */
function inkOutlaws(
  rules: readonly CssRule[],
  table: readonly TertiaryAllowed[] = TERTIARY_ALLOWED,
): string[] {
  const allowed = allows(table);
  return rules
    .filter(inksTertiary)
    .filter((rule) => !allowed(rule))
    .map(where);
}

/** Every row names a rule the tree still inks in tertiary, and says why. */
function staleRows(
  rules: readonly CssRule[],
  table: readonly TertiaryAllowed[],
): string[] {
  const inked = rules.filter(inksTertiary);
  return table
    .filter(
      (row) =>
        row.reason.length <= 20 || !inked.some((rule) => allows([row])(rule)),
    )
    .map((row) => `${row.file} · ${row.selector}`);
}

/** (2) The tags that wear the tertiary stamp, written or bound, but are no `ui-icon`. */
function stampOutlaws(text: string, file: string): TemplateTag[] {
  return openingTags(text, file).filter(
    (tag) =>
      literalsOf(tag, 'uiForegroundStyle').includes('tertiary') &&
      tag.name !== 'ui-icon',
  );
}

// ── The tree ──────────────────────────────────────────────────────────

describe('the tertiary ink over the tree', () => {
  const rules = lawRules();
  const templates = lawSources().filter(
    ({ file, text }) =>
      !file.endsWith('.css') && text.includes('uiForegroundStyle'),
  );

  it('finds the rules and the templates it is about', () => {
    expect(rules.filter(inksTertiary).length).toBeGreaterThanOrEqual(
      TERTIARY_ALLOWED.length,
    );
    expect(templates.length).toBeGreaterThan(20);
    // It finds the tertiary stamps the templates write, the showcase
    // crumb's disclosure glyph among them (features stamp glyphs too;
    // the last case below holds every stamp to a `ui-icon`).
    expect(
      templates
        .flatMap(({ file, text }) => openingTags(text, file))
        .filter((tag) =>
          literalsOf(tag, 'uiForegroundStyle').includes('tertiary'),
        )
        .map((tag) => `${tag.file} <${tag.name}>`),
    ).toContain('apps/showcase/src/app/shared/page.html <ui-icon>');
  });

  it('every rule that inks in tertiary is a mark or an inactive control’s words', () => {
    expect(inkOutlaws(rules)).toEqual([]);
  });

  it('keeps the table true: every row names a rule the tree still inks in tertiary, and says why', () => {
    expect(staleRows(rules, TERTIARY_ALLOWED)).toEqual([]);
  });

  it('the tertiary stamp lands on glyphs only', () => {
    expect(
      templates
        .flatMap(({ file, text }) => stampOutlaws(text, file))
        .map((tag) => `${tag.file}:${tag.line} <${tag.name}>`),
    ).toEqual([]);
  });
});

// ── The rules on inline cases: each fails when broken, passes when fixed ─

describe('the tertiary ink on inline cases', () => {
  it('words in tertiary ink are flagged; a row of the table is not', () => {
    const words = rulesOf(
      '.x__label { color: var(--sys-color-tertiary-label); }',
      'x.css',
    );
    expect(inkOutlaws(words)).toEqual(['x.css · .x__label (line 1)']);
    expect(
      inkOutlaws(words, [
        {
          file: 'x.css',
          selector: '.x__label',
          reason: 'A mark drawn by this label, for the inline case.',
        },
      ]),
    ).toEqual([]);
  });

  it('reads a fallback, and leaves the other inks and properties alone', () => {
    expect(
      inkOutlaws(
        rulesOf(
          '.x { color: var(--sys-color-tertiary-label, var(--sys-color-secondary-label)); }',
          'x.css',
        ),
      ),
    ).toHaveLength(1);
    expect(
      inkOutlaws(
        rulesOf('.x { color: var(--sys-color-secondary-label); }', 'x.css'),
      ),
    ).toEqual([]);
    expect(
      inkOutlaws(
        rulesOf(
          '.x { box-shadow: inset 0 0 0 1.5px var(--sys-color-tertiary-label); }',
          'x.css',
        ),
      ),
    ).toEqual([]);
  });

  it('a stale or unexplained row is flagged', () => {
    const rules = rulesOf(
      '.x { color: var(--sys-color-tertiary-label); }',
      'x.css',
    );
    expect(
      staleRows(rules, [
        { file: 'x.css', selector: '.gone', reason: 'A rule the tree lost.' },
        { file: 'x.css', selector: '.x', reason: 'A mark.' },
      ]),
    ).toEqual(['x.css · .gone', 'x.css · .x']);
  });

  it('the stamp on words is flagged, written or bound; on a ui-icon it passes', () => {
    const stamped = (template: string): string[] =>
      stampOutlaws(template, 'x.html').map((tag) => tag.name);

    expect(stamped('<span uiForegroundStyle="tertiary">x</span>')).toEqual([
      'span',
    ]);
    expect(
      stamped(
        `<span [uiForegroundStyle]="done ? 'tertiary' : 'secondary'">x</span>`,
      ),
    ).toEqual(['span']);
    expect(stamped('<ui-icon uiForegroundStyle="tertiary" />')).toEqual([]);
    expect(stamped('<span uiForegroundStyle="secondary">x</span>')).toEqual([]);
  });
});
