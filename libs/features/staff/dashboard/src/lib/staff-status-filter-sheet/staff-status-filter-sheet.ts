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
import type { BookingStatus } from '@core/primitives';
import { TranslocoService } from '@jsverse/transloco';
import { UiButton } from '@creativo/ui/button';
import { UiAvatar, UiModalSheet, UiSwitch } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/patterns';
import { SCOPE_ALL, type ScopeChoiceVm } from '../staff-dashboard/staff-day.vm';
import {
  SCHEDULE_STATUSES,
  ScheduleStatusFilter,
} from '../schedule-status-filter';
import { statusFilterRowsVm } from '../staff-dashboard/schedule-status-filter.presenter';
import { staffSearchWordsOf } from '../staff-dashboard/staff-search.words';

/**
 * THE SCHEDULE'S FILTER — whose day it shows and which of it. Since
 * 2026-12-14 it holds the chair too, which the toolbar's face menu picked
 * before: one barber or everyone, each face wearing its calendar colour.
 * Then the booking states the schedule draws, in every view (owner,
 * 2026-11-05): a row per state with the calendar's own mark for it and a
 * switch (≙ the «Status» show-list of Cursor's and Luma's filters), and the
 * time that is not a visit — free and blocked — in a group of its own.
 *
 * Everything edits a DRAFT (owner, 2026-11-05: "apply and reset"): the
 * bar's «Приложи» takes it to the schedule and closes, ✕ leaves the
 * schedule as it was, and «Нулирай» sets the states back to everything
 * drawn — Zocdoc's «Clear all» · «Show results», Insight Timer's switches
 * over the same pair. It leaves the chair: whose day it is, not what of it
 * is hidden, and a barber lands on their own.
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
  /** The chair the schedule shows now, or `SCOPE_ALL`. */
  readonly scopeNow = input<string>(SCOPE_ALL);
  /** The chair picked, sent on «Приложи» when it changed. */
  readonly scopePicked = output<string>();

  /** The draft pick, seeded from the schedule; «Приложи» sends it. */
  protected readonly scope = linkedSignal(() => this.scopeNow());

  protected readonly filter = inject(ScheduleStatusFilter);
  private readonly transloco = inject(TranslocoService);

  private readonly copyTable = toSignal(this.transloco.selectTranslation());
  protected readonly t = (key: string): string => {
    this.copyTable();
    return this.transloco.translate<string>(key);
  };

  // ── The draft, seeded from what the schedule draws now ──────────────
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

  protected readonly rows = computed(() => {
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

  /** The draft is off the defaults — «Нулирай» has work to do. */
  protected readonly resettable = computed(
    () =>
      this.hidden().length > 0 || this.blocksHidden() || this.freeTimeShown(),
  );

  protected toggle(status: BookingStatus): void {
    this.hidden.update((held) =>
      held.includes(status)
        ? held.filter((state) => state !== status)
        : [...held, status],
    );
  }

  /** Back to the defaults: every state and blocked time drawn, free time not. */
  protected reset(): void {
    this.hidden.set([]);
    this.blocksHidden.set(false);
    this.freeTimeShown.set(false);
  }

  protected apply(): void {
    if (this.scope() !== this.scopeNow()) this.scopePicked.emit(this.scope());
    this.filter.apply({
      hidden: this.hidden(),
      blocksHidden: this.blocksHidden(),
      freeTimeShown: this.freeTimeShown(),
    });
    this.closed.emit();
  }
}
