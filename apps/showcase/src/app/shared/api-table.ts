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
  styleUrl: './api-table.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScApiTable {
  readonly scApi = input.required<readonly UiElementApi[]>();
  protected readonly ApiKind = ApiKind;
  /** The table's accessible name: «uiButton API». */
  readonly scLabel = input('API');
}
