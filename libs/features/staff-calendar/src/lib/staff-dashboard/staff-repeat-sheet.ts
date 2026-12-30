import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  Injector,
  viewChild,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  RepeatVisitSystem,
  RepeatState,
  type RepeatVisit,
  type StaffBookingRequest,
} from '@creativo/domains/booking/systems';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { ClientOperationId } from '@creativo/domains/foundation/primitives';
import { GATEWAY_PORTS, ID_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiIcon,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiAlert,
  type UiAlertAction,
  UiModalSheet,
  UiSheetActionBar,
} from '@creativo/ui/presentation';
import { UiChoiceMenu } from '@creativo/ui/selection-and-input';
import { StaffDayStore } from '../staff-day.store';
import { repeatDay, repeatLabel } from './staff-repeat.presenter';

/** Lives above the one-off draft. Only a save retires that draft. */
@Component({
  selector: 'lib-staff-repeat-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './staff-repeat-sheet.html',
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
    UiChoiceMenu,
    UiTextDirective,
    UiForegroundStyleDirective,
  ],
})
export class StaffRepeatSheet {
  readonly request = input.required<StaffBookingRequest>();
  readonly closed = output<boolean>();
  private readonly gateway = inject(GATEWAY_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly store = inject(StaffDayStore);
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(TranslocoService);
  private readonly locale = toSignal(this.i18n.langChanges$, {
    initialValue: this.i18n.getActiveLang(),
  });
  private readonly injector = inject(Injector);
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  private focusStage(): void {
    afterNextRender(() => this.stage()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private readonly rows = signal<readonly RepeatVisit[]>([]);
  protected readonly days = computed(() =>
    this.rows().map((row) => repeatDay(row, this.locale())),
  );
  protected readonly start = computed(() =>
    repeatLabel(this.request(), this.locale()),
  );
  protected readonly summary = computed(() =>
    RepeatVisitSystem.summary(this.rows()),
  );
  protected readonly state = RepeatState;
  readonly initialWeeks = input(1);
  protected readonly every = linkedSignal(() => String(this.initialWeeks()));
  protected readonly count = signal('4');
  protected readonly intervalOpen = signal(false);
  protected readonly countOpen = signal(false);
  protected readonly intervals = computed(() => {
    this.locale();
    return RepeatVisitSystem.intervals.map((value) => ({
      id: String(value),
      label: this.i18n.translate('staff.repeat.every' + value),
    }));
  });
  protected readonly counts = Array.from({ length: 11 }, (_, i) => ({
    id: String(i + 2),
    label: String(i + 2),
  }));
  protected readonly busy = signal(false);
  protected readonly invalid = signal(false);
  protected readonly submitted = signal(false);

  protected readonly confirming = signal(false);
  protected readonly exitActions = computed<readonly UiAlertAction[]>(() => {
    this.locale();
    return [
      {
        id: 'keep',
        role: 'cancel',
        label: this.i18n.translate('staff.repeat.keep'),
      },
      {
        id: 'leave',
        role: 'destructive',
        label: this.i18n.translate('staff.repeat.leave'),
      },
    ];
  });

  protected dismiss(): void {
    if (this.busy()) return;
    if (this.summary().retry) this.confirming.set(true);
    else this.closed.emit(this.summary().saved > 0);
  }

  protected chooseExit(id: string): void {
    this.confirming.set(false);
    if (id === 'leave') this.closed.emit(true);
    else this.focusStage();
  }

  protected reset(): void {
    if (!this.busy() && !this.submitted()) {
      this.invalid.set(false);
      this.rows.set([]);
      this.focusStage();
    }
  }

  protected include(row: RepeatVisit, included: boolean): void {
    if (!this.busy() && !this.submitted())
      this.replace(row, RepeatVisitSystem.selected(row, included));
  }

  private replace(row: RepeatVisit, next: RepeatVisit): void {
    this.rows.update((all) => all.map((item) => (item === row ? next : item)));
  }

  protected async preview(): Promise<void> {
    if (this.busy() || this.submitted()) return;
    const request = this.request();
    const today = this.store.shopNowAt()(request.locationId)?.localDate;
    const count = Number(this.count());
    this.invalid.set(true);
    if (!today || !RepeatVisitSystem.validCount(count)) return;
    const ids: ClientOperationId[] = [];
    for (let index = 0; index < count; index++) {
      const id = ClientOperationId.parse(this.ids.nextId());
      if (!id.ok) return;
      ids.push(id.value);
    }
    const plan = RepeatVisitSystem.plan(
      request,
      Number(this.every()),
      ids,
      today,
    );
    if (!plan.length) return;
    this.invalid.set(false);
    this.busy.set(true);
    this.rows.set(plan);
    this.focusStage();
    try {
      // Bound the concurrent reads even on a full twelve-date review.
      for (
        let index = 0;
        index < plan.length && !this.destroy.destroyed;
        index += 2
      ) {
        await Promise.all(
          plan.slice(index, index + 2).map((row) => this.check(row)),
        );
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async check(row: RepeatVisit): Promise<void> {
    try {
      const result = await this.gateway.callableClient(
        Callables.PreviewStaffBooking,
      )(RepeatVisitSystem.request(row));
      this.replace(
        row,
        RepeatVisitSystem.checked(
          row,
          result.ok && result.value.available,
          result.ok ? null : result.error.errorCode,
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
    this.rows.update(RepeatVisitSystem.forSubmission);
    this.submitted.set(true);
    this.focusStage();
    try {
      for (const row of this.rows()) {
        if (this.destroy.destroyed) break;
        if (!RepeatVisitSystem.canSubmit(row)) continue;
        const request = RepeatVisitSystem.reservation(
          row,
          this.rows(),
          Number(this.every()),
        );
        const saving = { ...row, repeatState: RepeatState.Saving };
        this.replace(row, saving);
        let failure: PipelineErrorCode | null = null;
        try {
          const result = await this.gateway.callableClient(
            Callables.CommitBooking,
          )(request);
          if (!result.ok) failure = result.error.errorCode;
        } catch {
          failure = PipelineErrorCode.Unavailable;
        }
        const settled = RepeatVisitSystem.settled(saving, failure);
        this.replace(saving, settled);
        if (request.repeatSlots && settled.repeatState === RepeatState.Retry)
          break;
      }
    } finally {
      this.busy.set(false);
      if (!this.destroy.destroyed) this.store.invalidateSearchWindow();
    }
  }
}
