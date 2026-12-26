import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiSegmentedControl,
  type UiSegment,
} from '@creativo/ui/selection-and-input';
import {
  UiLabel,
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { UiTextDirective } from '@creativo/ui/foundations';
import { UiSheetHeader } from '@creativo/ui/presentation';
import { ScCaption } from '@creativo/showcase/shared/caption';

@Component({
  selector: 'sc-ex-modal-sheet-on-a-page',
  imports: [
    ScCaption,
    UiButton,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiSegmentedControl,
    UiSheetHeader,
    UiStack,
    UiTextDirective,
  ],
  template: `
    <ui-stack uiSpacing="compact" uiAlignment="leading">
      <div
        class="modal-sheet-page__scroller modal-sheet-page__scroller--page"
        tabindex="0"
        role="region"
        aria-label="Visits"
      >
        <ui-sheet-header uiPage (uiLandedChange)="landed.set($event)">
          <button type="button" uiLeading uiButton>
            <ui-label uiIcon="nav.back">Back</ui-label>
          </button>
          <span uiTitle aria-hidden="true">Visits</span>
          @if (!landed()) {
            <ui-segmented-control
              uiTrailing
              uiLabel="View"
              [uiSegments]="views"
              [uiSelectedId]="view()"
              (uiPicked)="view.set($event)"
            />
          }
        </ui-sheet-header>
        <div class="modal-sheet-page__scroller-body">
          <h3 uiSheetLargeTitle uiText uiFont="largeTitle">Visits</h3>
          <p
            class="modal-sheet-page__pinned"
            uiText
            uiFont="subheadline"
            uiWeight="semibold"
          >
            This week
          </p>
          <ul uiListGroup>
            @for (row of rows; track row.id) {
              <li uiListRow uiSize="regular">
                {{ row.name }}
                <span
                  uiTrailing
                  uiText
                  uiFont="callout"
                  uiForegroundStyle="secondary"
                  >{{ row.length }}</span
                >
              </li>
            }
          </ul>
        </div>
      </div>
      <p scCaption scLive>uiLandedChange: {{ landed() }}</p>
    </ui-stack>
  `,
  styleUrl: './modal-sheet.examples.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalSheetOnAPageExample {
  /** The bar has landed: the switch leaves, its chart having scrolled away. */
  protected readonly landed = signal(false);
  protected readonly view = signal('line');
  protected readonly views: readonly UiSegment[] = [
    { id: 'line', label: 'Line', icon: 'chart.line', iconOnly: true },
    { id: 'bars', label: 'Bars', icon: 'chart.bars', iconOnly: true },
  ];
  protected readonly rows = [
    { id: 'cut', name: 'Haircut', length: '45 min' },
    { id: 'fade', name: 'Fade', length: '45 min' },
    { id: 'beard', name: 'Beard shaping', length: '30 min' },
    { id: 'shave', name: 'Shave', length: '30 min' },
    { id: 'color', name: 'Color', length: '90 min' },
    { id: 'blowout', name: 'Blowout', length: '30 min' },
    { id: 'balayage', name: 'Balayage', length: '2 h' },
    { id: 'spa', name: 'Spa day', length: '3 h' },
  ];
}
