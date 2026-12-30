import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { firstValueFrom, from, timeout } from 'rxjs';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { cancellationReasonWords } from '@creativo/features/wording';
import {
  type BookingCall,
  CancellationReason,
  EditCommand,
} from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  RepeatSeriesSystem,
  RepeatVisitSystem,
  RepeatState,
  type RepeatProgress,
  type RepeatTarget,
} from '@creativo/domains/booking/systems';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  Tag,
  type AppointmentId,
  ClientOperationId,
  type LocalDate,
  MinuteOfDay,
  TrackMinute,
} from '@creativo/domains/foundation/primitives';
import {
  APPOINTMENT_READ_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
} from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiIcon,
  UiTextDirective,
} from '@creativo/ui/foundations';
import { ClockClosing, formatClock } from '@creativo/ui/foundations/formatting';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiAlert,
  UiModalSheet,
  UiSheetActionBar,
} from '@creativo/ui/presentation';
import { UiChoiceMenu, UiTimeField } from '@creativo/ui/selection-and-input';
import { StaffDayStore } from '../staff-day.store';
import { repeatTime, repeatWord } from './staff-repeat.presenter';
import { ScheduleAccess } from './schedule-access';
import { StaffRepeatSheet } from './staff-repeat-sheet';

type SeriesRow = RepeatProgress & {
  readonly request: BookingCall.StaffEdit | BookingCall.Transition;
  readonly original: Appointment;
  readonly localDate: LocalDate;
  readonly startMinutes: MinuteOfDay;
};

/** A review holds the versions it read. Calendar updates may remove the
 * underlying day row during save, so this sheet lives beside the editor. */
@Component({
  selector: 'lib-staff-series-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-series-sheet.html',
  styleUrl: './staff-repeat-sheet.css',
  imports: [
    TranslocoDirective,
    UiAlert,
    UiModalSheet,
    UiSheetActionBar,
    UiStack,
    UiButton,
    UiListGroup,
    UiListRow,
    NgTemplateOutlet,
    UiIcon,
    UiTimeField,
    UiChoiceMenu,
    UiTextDirective,
    UiForegroundStyleDirective,
    StaffRepeatSheet,
  ],
})
export class StaffSeriesSheet {
  readonly target = input.required<RepeatTarget>();
  readonly closed = output<boolean>();
  private readonly gates = inject(ScheduleAccess);
  private readonly reads = inject(APPOINTMENT_READ_PORTS);
  private readonly gateway = inject(GATEWAY_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly store = inject(StaffDayStore);
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly i18n = inject(TranslocoService);
  private readonly locale = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });

  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly members = signal<readonly Appointment[]>([]);
  protected readonly future = computed(() =>
    RepeatSeriesSystem.upcoming(
      this.members(),
      this.target(),
      this.store.nowUtcMs(),
    ),
  );
  protected readonly mayMove = computed(() =>
    this.future().some(this.gates.editVisit),
  );
  protected readonly mayCancel = computed(() =>
    this.future().some(this.gates.cancelVisit),
  );
  protected readonly restricted = computed(() =>
    this.future().some(
      (visit) => !this.gates.editVisit(visit) && !this.gates.cancelVisit(visit),
    ),
  );

  protected readonly continuation = computed(() => {
    const first = this.members()[0];
    const today = first && this.store.shopNowAt()(first.locationId)?.localDate;
    return today
      ? RepeatSeriesSystem.continuation(this.members(), today)
      : null;
  });
  protected readonly extending = signal(false);
  protected readonly time = signal('');
  protected readonly offset = signal('0');
  protected readonly picking = signal(false);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly confirming = signal(false);
  protected readonly cancelling = signal(false);
  protected readonly verifyCancel = signal(false);
  protected readonly pickingReason = signal(false);
  protected readonly reason = signal<CancellationReason>(
    CancellationReason.Unspecified,
  );
  protected readonly reasons = computed(() => {
    this.locale();
    return [
      CancellationReason.Unspecified,
      CancellationReason.ClientChangedPlans,
      CancellationReason.ClientUnwell,
      CancellationReason.StaffBarberAbsence,
      CancellationReason.StaffShopClosure,
    ].map((id) => ({
      id,
      label: this.i18n.translate(
        id === CancellationReason.Unspecified
          ? 'staff.repeat.noReason'
          : 'staff.day.cancelReasonCode.' + cancellationReasonWords[id],
      ),
    }));
  });
  protected readonly cancelActions = computed(() => {
    this.locale();
    return [
      {
        id: 'stay',
        role: 'cancel' as const,
        label: this.i18n.translate('staff.repeat.keep'),
      },
      {
        id: 'cancel',
        role: 'destructive' as const,
        label: this.i18n.translate('staff.repeat.cancelCount', this.summary()),
      },
    ];
  });
  protected readonly invalid = signal(false);
  protected readonly rows = signal<readonly SeriesRow[]>([]);
  private permitted(row: SeriesRow): boolean {
    return 'commands' in row.request
      ? this.gates.saveVisit(row.original, row.request.commands)
      : this.gates.cancelVisit(row.original);
  }

  // A role can change between preview, confirmation and the next individual write.
  private readonly reviewed = computed(() =>
    this.rows().map((row) =>
      row.repeatState === RepeatState.Saved ||
      row.repeatState === RepeatState.Saving ||
      this.permitted(row)
        ? row
        : { ...row, repeatState: RepeatState.Unavailable, included: false },
    ),
  );

  protected readonly summary = computed(() =>
    RepeatVisitSystem.summary(this.reviewed()),
  );
  protected readonly state = RepeatState;
  protected readonly days = computed(() =>
    this.reviewed().map((row) => ({
      row,
      from: repeatTime(row.original, this.locale()),
      to: repeatTime(row, this.locale()),
      word:
        row.repeatState === RepeatState.Unavailable && !this.permitted(row)
          ? 'staff.repeat.permission'
          : row.repeatState === RepeatState.Saved
            ? this.cancelling()
              ? 'staff.repeat.cancelled'
              : 'staff.repeat.moved'
            : this.cancelling() &&
                row.repeatState === RepeatState.Available &&
                row.included
              ? 'staff.repeat.toCancel'
              : repeatWord(row),
    })),
  );
  protected readonly choices = computed(() => {
    this.locale();
    return Array.from({ length: 13 }, (_, index) => {
      const n = index - 6;
      return {
        id: String(n),
        label: this.i18n.translate(
          n === 0
            ? 'staff.repeat.sameDay'
            : n < 0
              ? 'staff.repeat.earlier'
              : 'staff.repeat.later',
          { count: Math.abs(n) },
        ),
      };
    });
  });
  protected readonly exitActions = computed(() => {
    this.locale();
    return [
      {
        id: 'stay',
        role: 'cancel' as const,
        label: this.i18n.translate('staff.repeat.keep'),
      },
      {
        id: 'leave',
        role: 'destructive' as const,
        label: this.i18n.translate('staff.repeat.leave'),
      },
    ];
  });

  constructor() {
    afterNextRender(() => void this.load());
  }

  private focus(): void {
    if (!this.destroy.destroyed)
      afterNextRender(() => this.stage()?.nativeElement.focus(), {
        injector: this.injector,
      });
  }

  private async read(id: AppointmentId) {
    return firstValueFrom(
      from(this.reads.loadAppointment(id)).pipe(timeout(15000)),
    );
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.failed.set(true);
    try {
      const id = this.target().repeatSeriesId;
      const result = await this.read(id);
      if (!result.ok || !result.value || this.destroy.destroyed) return;
      const anchor = result.value;
      const slots = anchor.repeatSlots;
      if (!slots || !RepeatVisitSystem.validCount(slots.length)) return;
      const found = await Promise.all(
        slots.map((slot) =>
          slot.appointmentId === id ? result : this.read(slot.appointmentId),
        ),
      );
      if (this.destroy.destroyed || found.some((item) => !item.ok)) return;
      const members = RepeatSeriesSystem.members(
        anchor,
        found.map((item) => (item.ok ? item.value : null)),
      );
      if (!members.some((row) => row.id === this.target().appointmentId))
        return;
      this.members.set(members);
      const next = this.future()[0];
      if (next)
        this.time.set(
          formatClock(
            TrackMinute.ofProven(next.startMinutes),
            ClockClosing.Wrap,
          ),
        );
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
      this.focus();
    }
  }

  protected dismiss(): void {
    if (this.busy() || this.extending()) return;
    if (this.summary().retry) this.confirming.set(true);
    else this.closed.emit(this.summary().saved > 0);
  }

  protected exit(action: string): void {
    this.confirming.set(false);
    if (action === 'leave') this.closed.emit(true);
    else this.focus();
  }

  protected reset(): void {
    this.cancelling.set(false);
    this.rows.set([]);
    this.focus();
  }

  protected include(row: SeriesRow, included: boolean): void {
    if (!this.busy() && !this.submitted() && this.permitted(row))
      this.replace(row, RepeatVisitSystem.selected(row, included));
  }

  private replace(row: SeriesRow, next: SeriesRow): void {
    this.rows.update((all) => all.map((item) => (item === row ? next : item)));
  }

  protected chooseReason(reason: string): void {
    if (Tag.has(CancellationReason, reason)) this.reason.set(reason);
  }

  protected confirmCancellation(id: string): void {
    this.verifyCancel.set(false);
    if (id === 'cancel') void this.save();
    else this.focus();
  }

  protected async preview(cancel = false): Promise<void> {
    if (this.busy() || this.submitted()) return;
    if (!(cancel ? this.mayCancel() : this.mayMove())) return;
    const plan: SeriesRow[] = [];
    this.invalid.set(true);
    for (const original of this.future()) {
      const id = ClientOperationId.parse(this.ids.nextId());
      if (!id.ok) return;
      if (cancel) {
        const request = RepeatSeriesSystem.cancel(
          original,
          this.reason(),
          id.value,
        );
        if (!request) return;
        plan.push({
          request,
          original,
          localDate: original.localDate,
          startMinutes: original.startMinutes,
          repeatState: RepeatState.Available,
          repeatFailure: null,
          included: this.gates.cancelVisit(original),
        });
        continue;
      }
      const request = RepeatSeriesSystem.move(
        original,
        Number(this.offset()),
        this.time(),
        id.value,
      );
      if (!request) continue;
      const move = request.commands[0];
      if (move?.editCommand !== EditCommand.Move) return;
      plan.push({
        request,
        original,
        localDate: move.localDate,
        startMinutes: move.startMinutes,
        repeatState: RepeatState.Checking,
        repeatFailure: null,
        included: false,
      });
    }
    if (!plan.length) return;
    this.invalid.set(false);
    this.cancelling.set(cancel);
    this.rows.set(plan);
    this.focus();
    if (cancel) return;
    this.busy.set(true);
    try {
      for (let i = 0; i < plan.length && !this.destroy.destroyed; i += 2)
        await Promise.all(plan.slice(i, i + 2).map((row) => this.check(row)));
    } finally {
      this.busy.set(false);
    }
  }

  private async check(row: SeriesRow): Promise<void> {
    if (!('commands' in row.request)) return;
    if (!this.permitted(row)) {
      this.replace(
        row,
        RepeatVisitSystem.checked(row, false, PipelineErrorCode.InvalidRequest),
      );
      return;
    }
    try {
      const answer = await this.gateway.callableClient(
        Callables.PreviewStaffEdit,
      )(row.request);
      this.replace(
        row,
        RepeatVisitSystem.checked(
          row,
          answer.ok && answer.value.available,
          answer.ok ? null : answer.error.errorCode,
        ),
      );
    } catch {
      this.replace(
        row,
        RepeatVisitSystem.checked(row, false, PipelineErrorCode.Unavailable),
      );
    }
  }

  protected async save(): Promise<void> {
    if (this.busy() || !this.summary().selected) return;
    this.busy.set(true);
    this.submitted.set(true);
    this.focus();
    try {
      for (const row of this.reviewed()) {
        if (this.destroy.destroyed) break;
        if (!RepeatVisitSystem.canSubmit(row) || !this.permitted(row)) continue;
        const saving: SeriesRow = { ...row, repeatState: RepeatState.Saving };
        this.replace(row, saving);
        let failure: PipelineErrorCode | null = null;
        try {
          const result =
            'commands' in row.request
              ? await this.gateway.callableClient(
                  Callables.StaffEditAppointment,
                )(row.request)
              : await this.gateway.callableClient(
                  Callables.TransitionAppointment,
                )(row.request);
          if (!result.ok) failure = result.error.errorCode;
        } catch {
          failure = PipelineErrorCode.Unavailable;
        }
        this.replace(saving, RepeatVisitSystem.settled(saving, failure));
      }
    } finally {
      this.busy.set(false);
      if (!this.destroy.destroyed) this.store.invalidateSearchWindow();
    }
  }
}
