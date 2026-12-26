import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { BookingStatus } from '@creativo/domains/booking/primitives';
import { TranslocoService } from '@jsverse/transloco';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiModalSheet,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiSwitch } from '@creativo/ui/selection-and-input';
import {
  UiIcon,
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';

import { SCOPE_ALL, type ScopeChoiceVm } from '../staff-dashboard/staff-day.vm';
import {
  SCHEDULE_STATUSES,
  ScheduleStatusFilter,
} from '../schedule-status-filter';
import { statusFilterRowsVm } from '../staff-dashboard/schedule-status-filter.presenter';
import { staffSearchWordsOf } from '../shared/staff-search.words';

/**
 * THE SCHEDULE'S FILTER — Apple Calendar grouped lists with multi-select
 * circular checkmarks: barbers (with avatars and calendar colour swatches),
 * visit statuses (with their calendar icons), plus binary switches for free
 * time and blocked time.
 *
 * Everything edits a DRAFT: «Apply» commits barbers, statuses, and time
 * toggles together and closes; ✕ leaves the schedule untouched; «Reset»
 * restores all three sections to defaults.
 */
@Component({
  selector: 'lib-staff-status-filter-sheet',
  imports: [
    UiAvatar,
    UiButton,
    UiForegroundStyleDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetActionBar,
    UiSheetHeadline,
    UiStack,
    UiSwitch,
    UiTextDirective,
  ],
  templateUrl: './staff-status-filter-sheet.html',
  styleUrl: './staff-status-filter-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffStatusFilterSheet {
  /** The sheet asked to go (✕, Escape, the scrim). */
  readonly closed = output<void>();
  /** The chairs to pick from, everyone first (`scopeChoicesOf`). */
  readonly barbers = input<readonly ScopeChoiceVm[]>([]);
  /** The selected barber ids now (`[]` = everyone). */
  readonly selectedBarbersNow = input<readonly string[]>([]);
  /** The selected barber ids sent on «Apply» (`[]` = everyone). */
  readonly selectedBarbersPicked = output<readonly string[]>();

  protected readonly filter = inject(ScheduleStatusFilter);
  private readonly transloco = inject(TranslocoService);

  private readonly copyTable = toSignal(this.transloco.selectTranslation());
  protected readonly t = (
    key: string,
    params?: Record<string, unknown>,
  ): string => {
    this.copyTable();
    return this.transloco.translate<string>(key, params);
  };

  /** Concrete barbers (excluding the synthetic `SCOPE_ALL` row). */
  protected readonly concreteBarbers = computed(() =>
    this.barbers().filter((choice) => choice.id !== SCOPE_ALL),
  );

  protected readonly allBarbersLabel = computed(
    () =>
      this.barbers().find((choice) => choice.id === SCOPE_ALL)?.label ??
      this.t('staff.day.scopeAll'),
  );

  /** Draft barber selection; empty `selectedBarbersNow` seeds all barbers checked. */
  protected readonly selectedBarberIds = linkedSignal<readonly string[]>(() => {
    const allIds = this.concreteBarbers().map((barber) => barber.id);
    const now = this.selectedBarbersNow();
    if (now.length === 0) return allIds;
    const valid = now.filter((id) => allIds.includes(id));
    return valid.length === 0 ? allIds : valid;
  });

  protected readonly allBarbersSelected = computed(
    () =>
      this.concreteBarbers().length > 0 &&
      this.selectedBarberIds().length === this.concreteBarbers().length,
  );

  protected readonly barberSummary = computed<string | null>(() => {
    const total = this.concreteBarbers().length;
    const count = this.selectedBarberIds().length;
    if (total === 0 || count === total) return null;
    return this.t('staff.day.fieldsCount', { count, total });
  });

  protected isBarberSelected(id: string): boolean {
    return this.selectedBarberIds().includes(id);
  }

  protected toggleBarber(id: string): void {
    const allIds = this.concreteBarbers().map((barber) => barber.id);
    this.selectedBarberIds.update((held) => {
      const next = new Set(held);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return allIds.filter((barberId) => next.has(barberId));
    });
  }

  protected toggleAllBarbers(): void {
    if (this.allBarbersSelected()) {
      this.selectedBarberIds.set([]);
    } else {
      this.selectedBarberIds.set(
        this.concreteBarbers().map((barber) => barber.id),
      );
    }
  }

  // ── The status & time draft, seeded from what the schedule draws now ──
  private readonly hidden = signal<readonly BookingStatus[]>(
    this.filter.hidden(),
  );
  protected readonly blocksHidden = signal(!this.filter.blocksShown());
  // The STORED choice: a link's one-off (`?free=1`) is never applied as one.
  protected readonly freeTimeShown = signal(this.filter.storedFreeTimeShown());

  /** Where the free-time switch works: the list alone, by the view's own name. */
  protected readonly freeTimeNote = computed(() => {
    this.copyTable();
    return this.transloco.translate<string>(
      'staff.day.statusFilterFreeTimeNote',
      { view: this.transloco.translate<string>('staff.day.view.agenda') },
    );
  });

  protected readonly statusRows = computed(() => {
    this.copyTable();
    const words = staffSearchWordsOf((key, params) =>
      this.transloco.translate<string>(key, params),
    );
    return statusFilterRowsVm({
      statuses: SCHEDULE_STATUSES,
      hidden: this.hidden(),
      statusWord: words.statusWord,
    });
  });

  protected readonly allStatusesSelected = computed(
    () => this.hidden().length === 0,
  );

  protected readonly statusSummary = computed<string | null>(() => {
    const total = SCHEDULE_STATUSES.length;
    const count = total - this.hidden().length;
    if (count === total) return null;
    return this.t('staff.day.fieldsCount', { count, total });
  });

  protected toggleStatus(status: BookingStatus): void {
    this.hidden.update((held) =>
      held.includes(status)
        ? held.filter((state) => state !== status)
        : [...held, status],
    );
  }

  protected selectAllStatuses(): void {
    this.hidden.set([]);
  }

  private readonly barbersFiltered = computed(() => {
    const total = this.concreteBarbers().length;
    return total > 1 && this.selectedBarberIds().length < total;
  });

  /** The draft is off the defaults — «Reset» has work to do. */
  protected readonly resettable = computed(
    () =>
      this.barbersFiltered() ||
      this.hidden().length > 0 ||
      this.blocksHidden() ||
      this.freeTimeShown(),
  );

  /** Prevent applying a zero-barber filter when multiple barbers exist. */
  protected readonly canApply = computed(
    () =>
      this.concreteBarbers().length <= 1 || this.selectedBarberIds().length > 0,
  );

  /** Back to the defaults: all barbers, all visits, blocked time on, free time off. */
  protected reset(): void {
    this.selectedBarberIds.set(
      this.concreteBarbers().map((barber) => barber.id),
    );
    this.hidden.set([]);
    this.blocksHidden.set(false);
    this.freeTimeShown.set(false);
  }

  protected apply(): void {
    if (!this.canApply()) return;
    const allIds = this.concreteBarbers().map((barber) => barber.id);
    const chosen = this.selectedBarberIds();
    const nextBarbers =
      allIds.length > 0 && chosen.length === allIds.length ? [] : chosen;
    const now = this.selectedBarbersNow();
    const changed =
      nextBarbers.length !== now.length ||
      nextBarbers.some((id, index) => id !== now[index]);
    if (changed) this.selectedBarbersPicked.emit(nextBarbers);
    this.filter.apply({
      hidden: this.hidden(),
      blocksHidden: this.blocksHidden(),
      freeTimeShown: this.freeTimeShown(),
    });
    this.closed.emit();
  }
}
