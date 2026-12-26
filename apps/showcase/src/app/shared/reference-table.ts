import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiBadge } from '@creativo/ui/status';
import {
  CssVarAccess,
  type UiElementDoc,
} from '@creativo/showcase/catalog/ui-element-doc';
import { ScCodeBreaks } from './api-table';
import { ScInline } from './inline';

/** One cell: a value set as code, a sentence, or nothing (a dash). */
export interface ScReferenceCell {
  readonly code?: string;
  /** A sentence from a docblock: its backticked spans are code. */
  readonly text?: string;
}

export interface ScReferenceRow {
  readonly name: string;
  /** A word beside the name, for the row that differs from the others. */
  readonly badge?: string;
  readonly cells: readonly ScReferenceCell[];
}

/** One table of an element's reference, under its own heading. */
export interface ScReferenceSheet {
  readonly title: string;
  /** The first names the row; the rest head `cells`, in order. */
  readonly columns: readonly string[];
  readonly rows: readonly ScReferenceRow[];
}

/** How the default slot is named: it has no `select` to print. */
const DEFAULT_SLOT = '(default)';

/**
 * What an element's reference says beyond its signal API, as the tables
 * its page prints: its slots, the custom properties it offers and the
 * `data-*` attributes it stamps on its host. Only the tables with rows.
 */
export function referenceSheets(
  element: UiElementDoc,
): readonly ScReferenceSheet[] {
  const sheets: ScReferenceSheet[] = [
    {
      title: 'Slots',
      columns: ['Slot', 'What goes in it'],
      rows: element.slots.map((slot) => ({
        name: slot.select === '' ? DEFAULT_SLOT : slot.select,
        cells: [{ text: slot.doc }],
      })),
    },
    {
      title: 'Custom properties',
      columns: ['Property', 'Value', 'What it changes'],
      rows: element.cssVars.map((entry) => ({
        name: entry.name,
        ...(entry.cssVarAccess === CssVarAccess.Read
          ? { badge: 'read only' }
          : {}),
        cells: [{ code: entry.value }, { text: entry.doc }],
      })),
    },
    {
      title: 'State attributes',
      columns: ['Attribute', 'Values', 'Follows', 'What it means'],
      rows: element.hostAttrs.map((entry) => ({
        name: entry.name,
        cells: [
          { code: entry.values },
          { code: entry.inputs.join(', ') },
          { text: entry.doc },
        ],
      })),
    },
  ];
  return sheets.filter((sheet) => sheet.rows.length > 0);
}

/**
 * One table of an element's reference, in the look of its API table. Like
 * that table, nothing in it is written on the page: the rows come from the
 * generated catalogue. And like it, the table fits the reading column: a
 * long name or value wraps where its code may break (`codeBreaks`, and a
 * name's hyphens), so «What it means» keeps its share of the row.
 */
@Component({
  selector: 'sc-reference-table',
  imports: [ScCodeBreaks, ScInline, UiBadge],
  template: `
    <div
      class="sc-api"
      tabindex="0"
      role="region"
      [attr.aria-label]="scLabel()"
    >
      <table class="sc-api__table sc-api__table--fitted">
        <thead>
          <tr>
            @for (column of scColumns(); track column) {
              <th scope="col">{{ column }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (row of scRows(); track row.name) {
            <tr>
              <th scope="row">
                <code class="sc-api__name"
                  ><sc-code-breaks [scCode]="row.name"
                /></code>
                @if (row.badge) {
                  <span class="sc-api__kinds">
                    <span uiBadge>{{ row.badge }}</span>
                  </span>
                }
              </th>
              @for (cell of row.cells; track $index) {
                <td [class.sc-api__doc]="!!cell.text">
                  @if (cell.code) {
                    <code class="sc-api__values sc-api__values--whole"
                      ><sc-code-breaks [scCode]="cell.code"
                    /></code>
                  } @else if (cell.text) {
                    <sc-inline [scText]="cell.text" />
                  } @else {
                    <span class="sc-api__none" aria-label="none">–</span>
                  }
                </td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styleUrl: './api-table.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScReferenceTable {
  readonly scColumns = input.required<readonly string[]>();
  readonly scRows = input.required<readonly ScReferenceRow[]>();
  /** The table's accessible name: «uiButton state attributes». */
  readonly scLabel = input.required<string>();
}
