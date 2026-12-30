import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { Role } from '@creativo/domains/identity/components';
import {
  ScheduleFileSystem,
  type ScheduleComparison,
} from '@creativo/domains/booking/systems';
import { AccountStateService } from '@creativo/features/session';
import { shareOrDownloadFile } from '@creativo/infrastructure/browser';
import { READ_AS_SESSION_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiDisclosureGroup,
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { StaffDayStore } from '../staff-day.store';

/** The owner checks the selected agenda against the previous diary, one day at a time. */
@Component({
  selector: 'lib-schedule-comparison',
  templateUrl: './schedule-comparison.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiDisclosureGroup,
    UiListGroup,
    UiListRow,
    UiStack,
    UiTextDirective,
    UiForegroundStyleDirective,
  ],
})
export class ScheduleComparisonPanel {
  private readonly account = inject(AccountStateService);
  private readonly session = inject(READ_AS_SESSION_PORTS, { optional: true });
  private readonly readAs = this.session
    ? toSignal(this.session.observeReadAs())
    : null;
  private readonly store = inject(StaffDayStore);
  protected readonly owner = computed(() => {
    const current = this.account.account();
    return this.readAs?.() === null &&
      current?.roles.includes(Role.Admin) &&
      current.id === this.account.userId()
      ? current.id
      : null;
  });
  protected readonly day = this.store.dayKey;
  protected readonly expanded = linkedSignal({
    source: this.owner,
    computation: () => false,
  });
  private readonly contents = computed(() => {
    const day = this.day();
    return day && this.owner() && this.expanded() && this.store.settled()
      ? ScheduleFileSystem.snapshot(day, this.store.lanes())
      : null;
  });
  // Clock ticks alone do not change the CSV. Returning to the same selection
  // after a change must still invalidate a pending file read.
  protected readonly scope = computed(() => ({
    csv: this.contents(),
    owner: this.owner(),
  }));
  protected readonly report = linkedSignal({
    source: this.scope,
    computation: (): ScheduleComparison | null => null,
  });
  protected readonly failed = linkedSignal({
    source: this.scope,
    computation: () => false,
  });
  protected readonly busy = signal(false);

  protected async compare(file?: File): Promise<void> {
    const scope = this.scope();
    if (this.busy() || !file || !scope.csv) return;
    this.busy.set(true);
    this.report.set(null);
    this.failed.set(false);
    try {
      const result =
        file.size > ScheduleFileSystem.maxBytes
          ? null
          : ScheduleFileSystem.compare(scope.csv, await file.text());
      if (this.scope() !== scope) return;
      this.report.set(result);
      this.failed.set(!result);
    } catch {
      if (this.scope() === scope) this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
  protected async save(differences = false): Promise<void> {
    const { csv } = this.scope();
    const report = this.report();
    if (!csv || this.busy() || (differences && !report)) return;
    this.failed.set(false);
    this.busy.set(true);
    try {
      const name = differences ? 'creativo-differences-' : 'creativo-schedule-';
      const text =
        differences && report ? ScheduleFileSystem.differences(report) : csv;
      await shareOrDownloadFile(
        name + this.day() + '.csv',
        new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }),
      );
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
