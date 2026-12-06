import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiBadge } from '@creativo/ui/controls';
import { UiTextDirective } from '@creativo/ui/modifiers';
import { ApiKind, type UiElementApi } from '@showcase/catalog/ui-element-doc';
import { ScInline } from './inline';

/**
 * An element's inputs, models and outputs as a table, straight from the
 * generated catalogue: nothing here is written by hand, so it cannot
 * drift from the source.
 */
@Component({
  selector: 'sc-api-table',
  imports: [ScInline, UiBadge, UiTextDirective],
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
        <table class="sc-api__table">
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
                  <code class="sc-api__name">{{ row.name }}</code>
                  @if (row.apiKind !== ApiKind.Input) {
                    <span uiBadge class="sc-api__kind">{{
                      row.apiKind === ApiKind.Model ? 'model' : 'output'
                    }}</span>
                  }
                  @if (row.required) {
                    <span uiBadge uiTone="accent" class="sc-api__kind"
                      >required</span
                    >
                  }
                </th>
                <td>
                  @if (row.valueType) {
                    <code class="sc-api__type">{{ row.valueType }}</code>
                  }
                  @if (row.values) {
                    <code class="sc-api__values">{{ row.values }}</code>
                  }
                </td>
                <td>
                  @if (row.default !== null) {
                    <code class="sc-api__type">{{ row.default }}</code>
                  } @else {
                    <span class="sc-api__none" aria-label="none">–</span>
                  }
                </td>
                <td class="sc-api__doc">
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
  styles: `
    :host {
      display: block;
    }
    .sc-api {
      border: 1px solid var(--sys-color-separator);
      border-radius: var(--control-radius-prominent);
      corner-shape: var(--sys-corner-shape);
      overflow-x: auto;
      background: var(--sys-color-surface);
    }
    .sc-api__table {
      inline-size: 100%;
      min-inline-size: 52rem;
      border-collapse: collapse;
      font: var(--sys-font-callout);
      font-variant-numeric: tabular-nums;
    }
    th,
    td {
      padding: var(--sys-space-compact) var(--sys-space-regular);
      text-align: start;
      vertical-align: top;
      border-block-end: 1px solid var(--sys-color-separator);
    }
    tbody tr:last-child th,
    tbody tr:last-child td {
      border-block-end: 0;
    }
    thead th {
      font: var(--sys-font-footnote);
      font-weight: 600;
      color: var(--sys-color-secondary-label);
      background: var(--sys-color-surface-secondary);
      white-space: nowrap;
    }
    tbody th {
      font-weight: 400;
      white-space: nowrap;
    }
    code {
      font-family: var(--sys-font-family-mono);
      font-size: 0.8125rem;
    }
    .sc-api__name {
      font-weight: 700;
      color: var(--sys-color-foreground);
    }
    .sc-api__kind {
      margin-inline-start: var(--sys-space-compact);
      vertical-align: middle;
    }
    /* A type reads whole: the table scrolls before a name is broken. */
    .sc-api__type {
      color: var(--sys-color-foreground);
      white-space: nowrap;
    }
    .sc-api__values {
      display: block;
      max-inline-size: 16rem;
      margin-block-start: 0.125rem;
      color: var(--sys-color-secondary-label);
    }
    .sc-api__none {
      color: var(--sys-color-tertiary-label);
    }
    .sc-api__doc {
      min-inline-size: 16rem;
      color: var(--sys-color-secondary-label);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScApiTable {
  readonly scApi = input.required<readonly UiElementApi[]>();
  protected readonly ApiKind = ApiKind;
  /** The table's accessible name: «uiButton API». */
  readonly scLabel = input('API');
}
