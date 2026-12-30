import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type { LocalDate } from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  OpeningState,
  SharedResource,
} from '@creativo/domains/scheduling/components';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { LocationHoursCall } from '@creativo/domains/team/components';
import { LocationHoursEditSystem } from '@creativo/domains/team/systems';
import { CatalogContentService } from '@creativo/features/catalog-browser';
import { CLOCK_PORTS, TEAM_ADMIN_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  ClockClosing,
  formatClock,
  formatWeekdayLabels,
} from '@creativo/ui/foundations/formatting';
import { UiListGroup, UiListRow } from '@creativo/ui/layout-and-organization';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiModalSheet, UiSheetHeadline } from '@creativo/ui/presentation';
import {
  UiCheckList,
  UiDateRow,
  UiSwitch,
  UiTextField,
} from '@creativo/ui/selection-and-input';
import { dayWords } from '../team.format';
import { TeamWording } from '../team-wording.service';

type HoursRow = {
  readonly open: boolean;
  readonly from: string;
  readonly until: string;
};

@Component({
  selector: 'lib-location-hours-sheet',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiModalSheet,
    UiSheetHeadline,
    UiCheckList,
    UiTextDirective,
    UiTextField,
    UiDateRow,
    UiSwitch,
    UiListGroup,
    UiListRow,
  ],
  templateUrl: './location-hours-sheet.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationHoursSheet {
  readonly dismissed = output<void>();
  private readonly injector = inject(Injector);
  private readonly summary =
    viewChild<ElementRef<HTMLElement>>('previewSummary');
  private readonly call = inject(TEAM_ADMIN_PORTS).setLocationHours;
  private readonly clock = inject(CLOCK_PORTS);
  protected readonly catalog = inject(CatalogContentService);
  protected readonly locale = inject(TeamWording).locale;
  protected readonly weekdays = computed(() =>
    formatWeekdayLabels(this.locale()),
  );
  protected readonly selected = signal<ShopLocation | null>(null);
  protected readonly today = signal<LocalDate | null>(null);
  protected readonly day = signal<LocalDate | null>(null);
  protected readonly rows = signal<readonly HoursRow[]>([]);
  protected readonly resources = signal<readonly SharedResource[]>([]);
  protected readonly maxGroups = SharedResource.MAX_GROUPS;
  protected readonly eligible = computed(() => {
    const shop = this.selected();
    return shop
      ? LocationHoursEditSystem.eligible(shop, this.catalog.allServices())
      : [];
  });
  protected readonly services = computed(() =>
    this.resources().map((_, index) =>
      this.eligible().map((service) => ({
        id: service.id,
        label: LocalizedText.pick(service.name, this.locale()),
        testId: 'resource-service-' + index + '-' + service.id,
      })),
    ),
  );
  protected readonly holidays = signal<readonly LocalDate[]>([]);
  protected readonly review = signal<LocationHoursCall | null>(null);
  protected readonly affected = signal<readonly LocationHoursCall.Affected[]>(
    [],
  );
  protected readonly pending = signal(false);
  protected readonly saved = signal(false);
  protected readonly message = signal<string | null>(null);
  private original: LocationHoursCall | null = null;

  protected name(shop: ShopLocation): string {
    return LocalizedText.pick(shop.name, this.locale());
  }

  protected date(value: LocalDate): string {
    return dayWords(value, null, this.locale());
  }

  protected visit(row: LocationHoursCall.Affected): string {
    return (
      this.date(row.localDate) +
      ' · ' +
      formatClock(row.startMinutes, ClockClosing.EndOfDay) +
      '–' +
      formatClock(row.endMinutes, ClockClosing.EndOfDay)
    );
  }

  protected choose(shop: ShopLocation): void {
    const now = this.clock.nowUtcMs();
    this.original = LocationHoursEditSystem.current(shop, now);
    this.selected.set(shop);
    const today = ZonedTimeSystem.shopNow(now, shop.timeZone).localDate;
    this.today.set(today);
    this.day.set(today);
    this.resources.set(this.original.sharedResources);
    this.holidays.set(this.original.closedDates);
    this.rows.set(
      this.original.openingHours.map((row) =>
        row.openingState === OpeningState.Closed
          ? { open: false, from: '', until: '' }
          : {
              open: true,
              from: formatClock(row.openMinutes, ClockClosing.EndOfDay),
              until: formatClock(row.closeMinutes, ClockClosing.EndOfDay),
            },
      ),
    );
  }

  protected changed(index: number, patch: Partial<HoursRow>): void {
    this.reset();
    this.rows.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  protected edit(index: number, field: 'from' | 'until', event: Event): void {
    this.changed(index, { [field]: (event.target as HTMLInputElement).value });
  }

  protected addResource(): void {
    this.reset();
    this.resources.update((rows) => [
      ...rows,
      { label: '', units: 1, serviceIds: [] },
    ]);
    afterNextRender(() => this.labels().at(-1)?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private readonly labels = viewChildren('resourceName', {
    read: ElementRef<HTMLInputElement>,
  });

  protected removeResource(index: number): void {
    this.reset();
    this.resources.update((rows) => rows.filter((_, i) => i !== index));
    afterNextRender(() => this.addButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  private readonly addButton = viewChild('addResourceButton', {
    read: ElementRef<HTMLButtonElement>,
  });

  protected editResource(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.changeResource(
      index,
      input.type === 'number'
        ? { units: input.valueAsNumber }
        : { label: input.value },
    );
  }

  private changeResource(index: number, patch: Partial<SharedResource>): void {
    this.reset();
    this.resources.update((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }

  protected assign(index: number, picked: string): void {
    const id = this.eligible().find((service) => service.id === picked)?.id;
    const ids = this.resources()[index]?.serviceIds;
    if (!id || !ids || this.pending()) return;
    this.changeResource(index, {
      serviceIds: ids.includes(id)
        ? ids.filter((value) => value !== id)
        : [...ids, id],
    });
  }

  protected closeDay(): void {
    this.reset();
    const day = this.day();
    const today = this.today();
    if (!day || !today || day < today || this.holidays().includes(day)) {
      this.message.set('admin.team.hours.invalidDate');
      return;
    }
    this.holidays.update((dates) => [...dates, day].sort());
  }

  protected reopen(day: LocalDate): void {
    this.reset();
    this.holidays.update((dates) => dates.filter((date) => date !== day));
  }

  private reset(): void {
    this.review.set(null);
    this.message.set(null);
    this.affected.set([]);
  }

  protected async submit(): Promise<void> {
    if (!this.original || this.pending()) return;
    const reviewed = this.review();
    const sharedResources = SharedResource.read(this.resources());
    if (!sharedResources) {
      this.message.set('admin.team.hours.resourceInvalid');
      return;
    }
    const request =
      reviewed ??
      LocationHoursEditSystem.draft(
        { ...this.original, sharedResources },
        this.rows(),
        this.holidays(),
      );
    if (!request) {
      this.message.set('admin.team.hours.invalid');
      return;
    }
    this.pending.set(true);
    this.message.set(null);
    try {
      const result = await this.call(request);
      if (!result.ok) {
        this.message.set('admin.team.hours.failed');
      } else if (
        (!reviewed || result.value.stale) &&
        !result.value.reviewDigest &&
        result.value.affected.length
      ) {
        this.reset();
        this.affected.set(result.value.affected);
        this.message.set('admin.team.hours.resourceConflict');
      } else if (result.value.stale) {
        this.reset();
        this.message.set('admin.team.hours.stale');
      } else if (reviewed) {
        if (result.value.affected.length)
          this.affected.set(result.value.affected);
        this.saved.set(true);
      } else if (!result.value.reviewDigest) {
        this.message.set('admin.team.policy.unchanged');
      } else {
        this.review.set({
          ...request,
          reviewDigest: result.value.reviewDigest,
        });
        this.affected.set(result.value.affected);
        afterNextRender(() => this.summary()?.nativeElement.focus(), {
          injector: this.injector,
        });
      }
    } finally {
      this.pending.set(false);
    }
  }
}
