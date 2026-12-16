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
 * 1. Every rule that sets `color` in `--sys-color-tertiary-label` is a row of
 *    `TERTIARY_ALLOWED`, matched on its file and its folded selector, with
 *    its reason: a mark, the stamp's own rule, or an inactive control's
 *    words. A mark drawn another way (an unticked ring's `box-shadow`) sets
 *    no `color`, so it needs no row.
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

/** A rule whose own `color` holds the tertiary ink, a fallback's included. */
const inksTertiary = (rule: CssRule): boolean =>
  TERTIARY.test(declared(rule.body, 'color') ?? '');

// ── The allow-list ────────────────────────────────────────────────────

interface TertiaryAllowed {
  readonly file: string;
  readonly selector: string;
  /** What the ink lands on, and why it may be tertiary. */
  readonly reason: string;
}

/**
 * The rules that may ink in tertiary: nine marks that set `color`, the
 * stamp's own rule, and two inactive controls' words. Matched on the file
 * and the folded selector.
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
    file: 'libs/features/client/booking/src/lib/bag-sheet/booking-bag-sheet.css',
    selector: '.bag-line__art',
    reason:
      'A mark: the placeholder glyph of a bag line whose service has no photo.',
  },
  {
    // Leaves with the rule: the glyphs take `uiForegroundStyle="tertiary"`
    // themselves (feature-handoffs.md, shared/visits).
    file: 'libs/features/shared/visits/src/lib/event-head/staff-event-head.css',
    selector:
      '.staff-event-head__line ui-icon, .staff-event-head__quote ui-icon',
    reason:
      'Marks: the glyphs before the event head’s fact lines and its quote.',
  },
  {
    // Leaves with the rule: the glyph takes `uiImageScale` and
    // `uiForegroundStyle="tertiary"` itself (feature-handoffs.md,
    // staff/dashboard).
    file: 'libs/features/staff/dashboard/src/lib/staff-dashboard/staff-dashboard.css',
    selector: '.agenda-card__party ui-icon',
    reason: 'A mark: the party glyph beside the agenda card’s head count.',
  },
  {
    file: 'libs/features/staff/dashboard/src/lib/staff-dashboard/staff-dashboard.css',
    selector: '.staff-run__open',
    reason:
      'A mark: a run row’s disclosure chevron (a staff-run block no template draws today).',
  },
  {
    file: 'libs/features/staff/dashboard/src/lib/visit-editor/staff-visit-editor.rows.css',
    selector: '.staff-visit__search-empty',
    reason:
      'A mark: the glyph of an empty search; its words take the secondary stamp on their own figcaptions.',
  },
  {
    file: 'libs/ui/controls/src/lib/choice-menu/choice-menu.css',
    selector: '.ui-choice-menu__chevron',
    reason: 'A mark: the quiet chevron where a chosen row would put its check.',
  },
  {
    file: 'libs/ui/modifiers/modifiers.css',
    selector: "[data-foreground-style='tertiary'][data-foreground-style]",
    reason:
      'The stamp’s own rule; the template case below holds that it lands on a ui-icon only.',
  },
  {
    file: 'libs/ui/patterns/src/lib/list-row/list-row.css',
    selector:
      ".ui-list-row:not([data-ui-context='menu'], [data-row-background='glass'], [data-variant='prominent']):is(:disabled, [aria-disabled='true'])",
    reason:
      'An inactive control’s words: a disabled List row Button (≙ `.disabled(true)`), its quiet lines with it.',
  },
  {
    file: 'libs/ui/patterns/src/lib/date-badge/date-badge.css',
    selector: ".ui-date-badge[data-state='unavailable']",
    reason:
      'An inactive control’s words: a day with nothing free, set only on a disabled button (booking-schedule-step).',
  },
  {
    file: 'libs/features/staff/dashboard/src/lib/time-grid/staff-time-grid.block.css',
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
    // The one stamp in the tree: the showcase crumb's disclosure glyph.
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
