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
  type CatalogCall,
  type ServiceAddOn,
  ServiceLifecycle,
  ServiceSchedule,
  type ServiceDraft,
} from '@creativo/domains/catalog/components';
import type { Service } from '@creativo/domains/catalog/entities';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import {
  CatalogPricingSystem,
  ServiceScheduleSystem,
} from '@creativo/domains/catalog/systems';
import { DEFAULT_LOCALE, intlLocaleOf } from '@creativo/infrastructure/i18n';
import {
  loadedLanguage,
  translateCodedError,
} from '@creativo/infrastructure/i18n/angular';
import { wordServerRefusal } from '@creativo/features/wording';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiDateRow } from '@creativo/ui/selection-and-input';
import {
  UiModalSheet,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiHeaderProminenceDirective,
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiStack,
  UiListGroup,
  UiSectionFooter,
} from '@creativo/ui/layout-and-organization';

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
 *
 * «НАСРОЧИ ПУСКАНЕТО» — the same sheet for a service not published yet
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`):
 * a new one (`service` is `null`) is added as `UPCOMING`, a draft or an
 * upcoming one moved to its launch day (`LAUNCH_SERVICE`). It opens on the
 * launch day already set, else on the first day offered. What a launch
 * reaches is the whole service, so the footer on a change's scope is not
 * said.
 */
@Component({
  selector: 'lib-schedule-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiSheetHeadline,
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

  /** The service the change or launch is scheduled on, as stored; `null` for a new one. */
  readonly service = input.required<Service | null>();
  /** The fields as the service sheet holds them now: the change itself. */
  readonly fields = input.required<ServiceDraft>();
  /** Whether it is an add-on, and of whom — a launch writes it with the
   *  fields; a change scheduled never carries it. */
  readonly addOn = input.required<ServiceAddOn>();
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

  /** The service is not published yet: its launch day is asked, not a change's. */
  protected readonly launching = computed(() => {
    const service = this.service();
    return service === null || !ServiceLifecycle.isPublished(service);
  });
  /** Clients are quoted the service's own terms — else a barber's own, never scheduled. */
  protected readonly ownPriceQuoted = computed(() => {
    const service = this.service();
    return service === null || CatalogPricingSystem.quotesOwnTerms(service);
  });
  /** The shop's today; `null` until its zone is read. */
  protected readonly today = this.store.today;
  /** The first day a change may start: the day after the shop's today. */
  protected readonly earliest = computed(() => {
    const today = this.today();
    return today === null ? null : ServiceScheduleSystem.earliestStart([today]);
  });
  /**
   * The day picked: the launch day or the change already scheduled, else
   * the first day offered.
   */
  protected readonly from = linkedSignal((): LocalDate | null => {
    const earliest = this.earliest();
    const scheduled = this.scheduledDay();
    if (scheduled === null || earliest === null) return earliest;
    return LocalDate.later(scheduled, earliest);
  });
  /** The launch day, or the day a change is scheduled from; `null` while none is set. */
  private scheduledDay(): LocalDate | null {
    const service = this.service();
    if (service === null) return null;
    if (this.launching()) return ServiceLifecycle.launchOf(service);
    return ServiceSchedule.changeOf(service)?.fromLocalDate ?? null;
  }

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
    const answer = await this.store.edit(this.requestOf(from));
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

  /**
   * The act the day is sent with: a change scheduled on a published
   * service; a new service added as upcoming; an unpublished one moved to
   * its launch day.
   */
  private requestOf(from: LocalDate): CatalogCall.Request {
    const service = this.service();
    const fields = this.fields();
    if (service === null) {
      return {
        catalogEdit: CatalogEdit.AddService,
        ...fields,
        ...this.addOn(),
        ...ServiceLifecycle.upcoming(from),
      };
    }
    return this.launching()
      ? {
          catalogEdit: CatalogEdit.LaunchService,
          serviceId: service.id,
          ...fields,
          ...this.addOn(),
          ...ServiceLifecycle.upcoming(from),
        }
      : {
          catalogEdit: CatalogEdit.ScheduleServiceChange,
          serviceId: service.id,
          fromLocalDate: from,
          ...fields,
        };
  }

  protected dismiss(): void {
    if (this.saving()) return;
    this.closing.set(true);
  }
}
