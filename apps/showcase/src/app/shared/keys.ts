import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** One row of a key table: the keys, and what they do. */
export interface ScKey {
  readonly keys: readonly string[];
  readonly does: string;
}

/**
 * The keys an element answers to, as the HIG lists them: a table of two
 * columns, the keys in key caps and one plain sentence for what they do.
 * Scrolls in its own region on a narrow page.
 */
@Component({
  selector: 'sc-keys',
  template: `
    <div
      class="sc-keys"
      tabindex="0"
      role="region"
      [attr.aria-label]="scLabel()"
    >
      <table>
        <thead>
          <tr>
            <th scope="col">Key</th>
            <th scope="col">What it does</th>
          </tr>
        </thead>
        <tbody>
          @for (row of scKeys(); track row.does) {
            <tr>
              <th scope="row">
                @for (key of row.keys; track key) {
                  <kbd>{{ key }}</kbd>
                }
              </th>
              <td>{{ row.does }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .sc-keys {
      overflow-x: auto;
    }
    table {
      inline-size: 100%;
      border-collapse: collapse;
      font: var(--sys-font-callout);
      font-variant-numeric: tabular-nums;
    }
    th,
    td {
      padding: var(--sys-space-compact) var(--sys-space-regular)
        var(--sys-space-compact) 0;
      text-align: start;
      vertical-align: middle;
      border-block-end: 1px solid var(--sys-color-separator);
    }
    thead th {
      font: var(--sys-font-footnote);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      border-block-end-color: var(--sys-color-foreground);
    }
    tbody th {
      font-weight: 400;
      white-space: nowrap;
      inline-size: 11rem;
    }
    td {
      color: var(--sys-color-secondary-label);
    }
    kbd {
      display: inline-block;
      min-inline-size: 1.75rem;
      margin-inline-end: 0.25rem;
      padding: 0.125rem 0.375rem;
      border: 1px solid var(--sys-color-separator);
      border-radius: 0.375rem;
      background: var(--sys-color-surface-secondary);
      font: var(--sys-font-footnote);
      font-family: var(--sys-font-family-mono);
      font-variant-numeric: tabular-nums;
      color: var(--sys-color-foreground);
      text-align: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScKeys {
  readonly scKeys = input.required<readonly ScKey[]>();
  readonly scLabel = input('Keys');
}
