import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { UiBadge } from '@creativo/ui/status';
import { UiTextDirective } from '@creativo/ui/foundations';
import {
  ApiKind,
  type UiElementApi,
} from '@creativo/showcase/catalog/ui-element-doc';
import { ScInline } from './inline';

/** The marks a line of code may end after: `Exclude<`, `A,`, `A |`, `A.`. */
const MARKS = /[<([{,|._]/g;

/** A word long enough to be broken between its humps. */
const LONG_WORD = /[A-Za-z0-9]{14,}/g;

/** Where a word turns to a capital: `Ui|Sheet|Presentation|Sizing`. */
const HUMP = /(?<=[a-z0-9])[A-Z]/g;

/**
 * A piece of code (a name, a type, a default) cut where a line of it may
 * end, the way Apple's documentation lets a long symbol name wrap: after a
 * mark that closes a part of it (`<`, `(`, `,`, `|`, `.`, `_`), and inside a
 * word of fourteen letters or more where it turns to a capital
 * (`UiSheet` · `Presentation` · `Sizing`). A shorter word stays whole. The
 * pieces read back as the code: the table puts a `<wbr>` between them,
 * which is a place to wrap and no character, so what is copied is the code
 * as written.
 */
export function codeBreaks(code: string): readonly string[] {
  const cuts = new Set<number>();
  for (const mark of code.matchAll(MARKS)) cuts.add(mark.index + 1);
  for (const word of code.matchAll(LONG_WORD)) {
    for (const hump of word[0].matchAll(HUMP)) {
      cuts.add(word.index + hump.index);
    }
  }
  const at = [...cuts]
    .filter((cut) => cut > 0 && cut < code.length)
    .sort((a, b) => a - b);
  const pieces: string[] = [];
  let from = 0;
  for (const cut of at) {
    pieces.push(code.slice(from, cut));
    from = cut;
  }
  if (from < code.length) pieces.push(code.slice(from));
  return pieces;
}

/**
 * A piece of code that wraps only where `codeBreaks` lets it: its own text,
 * with a `<wbr>` (a place to wrap, and no character) at each cut, so it
 * reads and copies as written. The pieces are bare text, not a span each,
 * so a screen reader meets one run of code. `sc-api-table` and
 * `sc-reference-table` set their names, types and values through it.
 */
@Component({
  selector: 'sc-code-breaks',
  // One line on purpose: a line break between the pieces would print as a
  // space inside the code.
  template: `
    <!-- prettier-ignore -->
    @for (piece of pieces(); track $index) {@if (!$first) {<wbr />}{{ piece }}}
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScCodeBreaks {
  readonly scCode = input.required<string>();
  protected readonly pieces = computed(() => codeBreaks(this.scCode()));
}

/**
 * An element's inputs, models and outputs as a table, straight from the
 * generated catalogue: nothing here is written by hand, so it cannot
 * drift from the source.
 *
 * The table fits the reading column: a long name, type or default wraps
 * where its code may break (`codeBreaks`), so «What it does» keeps its
 * share of the row. Only where even the broken code cannot fit (a phone)
 * does the table scroll inside its own box.
 */
@Component({
  selector: 'sc-api-table',
  imports: [ScCodeBreaks, ScInline, UiBadge, UiTextDirective],
  template: `
    @if (scApi().length === 0) {
      <p uiText uiFont="callout" uiForegroundStyle="secondary">
        No inputs or outputs: it is set up by its selector and by what is
        projected into it.
      </p>
    } @else {
      <div
        class="sc-api"
        tabindex="0"
        role="region"
        [attr.aria-label]="scLabel()"
      >
        <table class="sc-api__table sc-api__table--api">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Type</th>
              <th scope="col">Default</th>
              <th scope="col">What it does</th>
            </tr>
          </thead>
          <tbody>
            @for (row of scApi(); track row.name) {
              <tr>
                <th scope="row">
                  <code class="sc-api__name"
                    ><sc-code-breaks [scCode]="row.name"
                  /></code>
                  @if (row.apiKind !== ApiKind.Input || row.required) {
                    <span class="sc-api__kinds">
                      @if (row.apiKind !== ApiKind.Input) {
                        <span uiBadge>{{
                          row.apiKind === ApiKind.Model ? 'model' : 'output'
                        }}</span>
                      }
                      @if (row.required) {
                        <span uiBadge uiTone="accent">required</span>
                      }
                    </span>
                  }
                </th>
                <td>
                  @if (row.valueType) {
                    <code class="sc-api__type"
                      ><sc-code-breaks [scCode]="row.valueType"
                    /></code>
                  }
                  @if (row.values) {
                    <code class="sc-api__values"
                      ><sc-code-breaks [scCode]="row.values"
                    /></code>
                  }
                </td>
                <td>
                  @if (row.default !== null) {
                    <code class="sc-api__type"
                      ><sc-code-breaks [scCode]="row.default"
                    /></code>
                  } @else {
                    <span class="sc-api__none" aria-label="none">–</span>
                  }
                </td>
                <td [class.sc-api__doc]="!!row.doc">
                  @if (row.doc) {
                    <sc-inline [scText]="row.doc" />
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styleUrl: './api-table.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScApiTable {
  readonly scApi = input.required<readonly UiElementApi[]>();
  protected readonly ApiKind = ApiKind;
  /** The table's accessible name: «uiButton API». */
  readonly scLabel = input('API');
}
