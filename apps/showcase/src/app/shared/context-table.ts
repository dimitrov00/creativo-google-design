import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import type { UiContext } from '@creativo/ui/environment';
import { ScReferenceTable, type ScReferenceRow } from './reference-table';

/** An element's context table: one flat look per context, `content` first. */
export type ScContextLooks = Readonly<Record<UiContext, object>>;

/** The prefixes of a look's fields that make a column of their own. */
const OWN_COLUMNS: readonly (readonly [prefix: string, title: string])[] = [
  ['primaryAction', 'Primary action'],
  ['corner', 'On a control’s corner'],
];

/** A look's field, as a column of the table names it. */
const SIZE_FIELDS = ['controlSize'];

interface Column {
  readonly title: string;
  readonly keys: readonly string[];
}

/**
 * The columns of the table, from the fields of a look: the look itself,
 * then each prefixed part of it (the primary action's look, a corner
 * badge's), then the size. The generated pages print the same columns
 * (`tools/ui-index/build-element-docs.mjs`, `contextColumnsOf`).
 */
function columnsOf(look: object): readonly Column[] {
  const keys = Object.keys(look);
  const prefixed = (key: string) =>
    OWN_COLUMNS.some(([prefix]) => key.startsWith(prefix));
  const own = keys.filter(
    (key) => !SIZE_FIELDS.includes(key) && !prefixed(key),
  );
  return [
    ...(own.length > 0 ? [{ title: 'Look', keys: own }] : []),
    ...OWN_COLUMNS.map(([prefix, title]) => ({
      title,
      keys: keys.filter((key) => key.startsWith(prefix)),
    })).filter((column) => column.keys.length > 0),
    ...(keys.some((key) => SIZE_FIELDS.includes(key))
      ? [{ title: 'Size', keys: SIZE_FIELDS }]
      : []),
  ];
}

/**
 * A field's value as the table prints it. A flag says its name when it is
 * set and nothing when it is not («fill · glass» in a floating bar, a dash
 * where a place sets none): «true · true» would name neither. `null` is
 * `none`, the word the page gives the look no value names (the section
 * header's trio), or a dash.
 */
const printed = (key: string, value: unknown, none: string): string => {
  if (typeof value === 'boolean') return value ? key : '';
  return value === null || value === undefined ? none : String(value);
};

/**
 * An element's «In context» table, read at run time from the context table
 * the element itself resolves with: one row per context, so the page can
 * say nothing the element does not do. For a page written by hand, until
 * it converts to a docs file and `pnpm ui:docs` prints the table from the
 * same source (docs/designs/contextual-styling.md § 7.2). None of these
 * elements sets a knob in the context sheet, so the table has no sheet
 * column.
 */
export function contextTableOf(
  looks: ScContextLooks,
  none = '',
): {
  readonly columns: readonly string[];
  readonly rows: readonly ScReferenceRow[];
} {
  const entries = Object.entries(looks) as [string, object][];
  const first = entries[0]?.[1] ?? {};
  const columns = columnsOf(first);
  return {
    columns: ['Context', ...columns.map((column) => column.title)],
    rows: entries.map(([context, look]) => ({
      name: context,
      cells: columns.map((column) => {
        const said = column.keys
          .map((key) =>
            printed(key, (look as Record<string, unknown>)[key], none),
          )
          .filter((value) => value !== '')
          .join(' · ');
        return said === '' ? {} : { code: said };
      }),
    })),
  };
}

/** The «In context» table of an element, from its context table. */
@Component({
  selector: 'sc-context-table',
  imports: [ScReferenceTable],
  template: `
    <sc-reference-table
      [scColumns]="table().columns"
      [scRows]="table().rows"
      [scLabel]="scLabel()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScContextTable {
  readonly scLooks = input.required<ScContextLooks>();
  /** The table's accessible name: «Badge in context». */
  readonly scLabel = input.required<string>();
  /** What the table says where a look's value is `null`: the look no value
   *  names (a section header's «trio»). Unset, a dash. */
  readonly scNone = input('');

  protected readonly table = computed(() =>
    contextTableOf(this.scLooks(), this.scNone()),
  );
}
