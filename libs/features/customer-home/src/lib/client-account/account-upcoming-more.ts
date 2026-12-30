import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { VisitPerspective } from '@creativo/domains/customers/components';
import type { AppointmentId } from '@creativo/domains/foundation/primitives';
import {
  type AppointmentRowVm,
  VisitRow,
} from '@creativo/features/visit-browser';
import { UiListGroup } from '@creativo/ui/layout-and-organization';

/**
 * Deferred follow-up upcoming visit rows on Client Home: fetched only when a
 * client has more than one upcoming visit, keeping `<lib-visit-row>` out of
 * `/account`'s initial chunk.
 */
@Component({
  selector: 'lib-account-upcoming-more',
  imports: [UiListGroup, VisitRow],
  template: `
    <ul uiListGroup data-testid="account-upcoming-more">
      @for (row of rows(); track row.id) {
        <lib-visit-row
          [vm]="row"
          [wrapDetails]="true"
          [perspective]="VisitPerspective.Client"
          (open)="openRow.emit(row.id)"
        />
      }
    </ul>
  `,
  styleUrl: './account-upcoming-more.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountUpcomingMore {
  protected readonly VisitPerspective = VisitPerspective;
  readonly rows = input.required<readonly AppointmentRowVm[]>();
  readonly openRow = output<AppointmentId>();
}
