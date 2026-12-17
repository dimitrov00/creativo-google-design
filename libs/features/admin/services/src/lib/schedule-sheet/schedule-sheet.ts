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
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import {
  CatalogEdit,
  ServiceSchedule,
  type ServiceDraft,
} from '@core/components';
import type { Service } from '@core/entities';
import { LocalDate } from '@core/primitives';
import { CatalogPricingSystem, ServiceScheduleSystem } from '@core/systems';
import {
  DEFAULT_LOCALE,
  intlLocaleOf,
  loadedLanguage,
  translateCodedError,
  wordServerRefusal,
} from '@creativo/infrastructure/i18n';
import { UiButton } from '@creativo/ui/button';
import { UiDateRow, UiModalSheet } from '@creativo/ui/controls';
import { UiHeaderProminenceDirective } from '@creativo/ui/environment';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiNotice,
  UiSectionFooter,
  UiSheetActionBar,
} from '@creativo/ui/patterns';
import { AdminServicesStore } from '../admin-services.store';

/**
 * «НАСРОЧИ ПРОМЯНАТА» — the service sheet's fields set to take effect from
 * a later day («Drafts and scheduled changes»,
 * `docs/designs/catalogue-editor.md`), in a short sheet stacked on the
 * service sheet. ONE answer: the first day, a date row whose month offers
 * nothing before the day after the shop's today
 * (`ServiceScheduleSystem.earliestStart`). It opens on the change already
 * scheduled, else on that first day. «Насрочи» sends
 * `SCHEDULE_SERVICE_CHANGE`, which replaces any change scheduled; the
 * server judges the day again on every shop's wall clock and the sheet
 * words a refusal. A change that lands closes this sheet and the service
 * sheet behind it.
 */
@Component({
  selector: 'lib-schedule-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslocoDirective,
    UiButton,
    UiDateRow,
    UiForegroundStyleDirective,
    UiHeaderProminenceDirective,
    UiListGroup,
    UiModalSheet,
    UiNotice,
    UiSectionFooter,
    UiSheetActionBar,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './schedule-sheet.html',
  styleUrl: '../catalogue-sheet.css',
})
export class ScheduleSheet {
  private readonly store = inject(AdminServicesStore);
  private readonly transloco = inject(TranslocoService);

  /** The service the change is scheduled on, as stored. */
  readonly service = input.required<Service>();
  /** The fields as the service sheet holds them now: the change itself. */
  readonly fields = input.required<ServiceDraft>();
  /** The change landed: the service sheet closes behind this one. */
  readonly scheduled = output<void>();
  /** The sheet finished closing: the service sheet lets it go. */
  readonly closed = output<void>();

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  /** The `Intl` locale the capsule names its day in. */
  protected readonly figureLang = computed(() =>
    intlLocaleOf(this.lang() ?? DEFAULT_LOCALE),
  );

  protected readonly closing = signal(false);
  protected readonly saving = signal(false);
  /** Why the change was refused, worded; `null` while none was. */
  protected readonly refusal = signal<string | null>(null);

  /** Clients are quoted the service's own terms — else a barber's own, never scheduled. */
  protected readonly ownPriceQuoted = computed(() =>
    CatalogPricingSystem.quotesOwnTerms(this.service()),
  );
  /** The shop's today; `null` until its zone is read. */
  protected readonly today = this.store.today;
  /** The first day a change may start: the day after the shop's today. */
  protected readonly earliest = computed(() => {
    const today = this.today();
    return today === null ? null : ServiceScheduleSystem.earliestStart([today]);
  });
  /** The day picked: the change already scheduled, else the first day offered. */
  protected readonly from = linkedSignal((): LocalDate | null => {
    const earliest = this.earliest();
    const scheduled = ServiceSchedule.changeOf(this.service())?.fromLocalDate;
    if (scheduled === undefined || earliest === null) return earliest;
    return LocalDate.later(scheduled, earliest);
  });
  /** The day picked is one a change may start on — the rule the server asks. */
  protected readonly canSchedule = computed(() => {
    const from = this.from();
    const today = this.today();
    return (
      from !== null &&
      today !== null &&
      ServiceScheduleSystem.startsAfterToday(from, [today]).ok
    );
  });

  protected async schedule(): Promise<void> {
    const from = this.from();
    if (from === null || !this.canSchedule() || this.saving()) return;
    this.saving.set(true);
    this.refusal.set(null);
    const answer = await this.store.edit({
      catalogEdit: CatalogEdit.ScheduleServiceChange,
      serviceId: this.service().id,
      fromLocalDate: from,
      ...this.fields(),
    });
    this.saving.set(false);
    if (answer.ok) {
      this.closing.set(true);
      this.scheduled.emit();
      return;
    }
    this.refusal.set(
      wordServerRefusal(answer.error, (code, params) =>
        translateCodedError(this.transloco, { ...params, errorCode: code }),
      ) ?? this.transloco.translate('admin.services.saveFailed'),
    );
  }

  protected dismiss(): void {
    if (this.saving()) return;
    this.closing.set(true);
  }
}
