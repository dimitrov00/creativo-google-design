import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { combineLatest, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { BookingPolicy } from '@creativo/domains/booking/components';
import { FlexibleWhen } from '@creativo/domains/waitlist/components';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import { observeDayDocs } from '@creativo/domains/scheduling/pipelines';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import { AvailabilitySystem } from '@creativo/domains/scheduling/systems';
import {
  BookingCartSystem,
  type DayQuery,
} from '@creativo/domains/booking/systems';
import { WaitlistOfferSystem } from '@creativo/domains/waitlist/systems';
import {
  CatalogContentService,
  CatalogWording,
} from '@creativo/features/catalog-browser';
import { SCHEDULING_READ_PORTS } from '@creativo/infrastructure/port-tokens';
import { UiProgressView } from '@creativo/ui/button';
import { UiMap } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import { UiDateTile, UiListGroup, UiListRow } from '@creativo/ui/patterns';
import { formatMinute, formatWallClock } from '@creativo/ui/wall-clock';
import { AppointmentsStore } from '../appointments.store';
import type { waitingRequestOf } from '../waitlist.presenter';

/** Mount the map and live day subscriptions only while the client is
 * looking at this request. The sheet owns the offer clock and actions. */
@Component({
  selector: 'lib-waitlist-availability',
  imports: [
    RouterLink,
    TranslocoDirective,
    UiProgressView,
    UiMap,
    UiIcon,
    UiStack,
    UiForegroundStyleDirective,
    UiTextDirective,
    UiDateTile,
    UiListGroup,
    UiListRow,
  ],
  templateUrl: './waitlist-availability.html',
  styleUrl: './waitlist-availability.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitlistAvailability {
  readonly details = input.required<ReturnType<typeof waitingRequestOf>>();
  readonly watch = input.required<WaitlistRequest | undefined>();
  readonly locale = input.required<string>();
  readonly policy = input.required<BookingPolicy>();

  private readonly catalog = inject(CatalogContentService);
  private readonly content = inject(CatalogWording);
  private readonly scheduling = inject(SCHEDULING_READ_PORTS);
  private readonly store = inject(AppointmentsStore);

  protected readonly watchPins = computed(() => {
    const shop = this.catalog
      .locations()
      .find((s) => s.id === this.watch()?.locationId);
    return shop
      ? [
          {
            id: shop.id,
            label: this.content.text(shop.name),
            address: this.content.text(shop.address),
            lat: shop.latitude,
            lng: shop.longitude,
          },
        ]
      : [];
  });

  private readonly previewQueries = computed<readonly DayQuery[]>(() => {
    const cart = this.watch(),
      now = this.store.now(),
      policy = this.policy();
    if (!cart || !now) return [];
    return WaitlistOfferSystem.previewDates(
      cart,
      now.localDate,
      BookingPolicy.horizonEndFrom(policy, now.localDate),
    ).map((localDate) => ({
      cart,
      services: this.catalog.services(),
      barbers: this.catalog.barbers(),
      locationId: cart.locationId,
      localDate,
      policy,
      now,
      riders: [],
      release: [],
      releaseLocalDate: null,
      shops: this.catalog.locations(),
    }));
  });
  private readonly previewReads = toSignal(
    toObservable(this.previewQueries).pipe(
      map((queries) => queries.map((q) => BookingCartSystem.dayDocsKey(q))),
      distinctUntilChanged(
        (a, b) =>
          a.length === b.length &&
          a.every((k, i) => BookingCartSystem.sameDayDocsKey(k, b[i] ?? null)),
      ),
      switchMap((keys) =>
        keys.length
          ? combineLatest(
              keys.map((key) => observeDayDocs(this.scheduling, key)),
            )
          : of([]),
      ),
    ),
  );
  protected readonly previews = computed(() => {
    const reads = this.previewReads(),
      locale = this.locale();
    const rows = this.previewQueries().map((query, index) => {
      const read = reads?.[index];
      const ready =
        read?.ok &&
        BookingCartSystem.sameDayDocsKey(
          read.value.key,
          BookingCartSystem.dayDocsKey(query),
        );
      const request = this.watch();
      const day = request && FlexibleWhen.windowsFor(request, query.localDate);
      // Watched dates use the same mask as an offer. Neighbouring dates
      // are explicitly separate suggestions. Only the first start is shown.
      const first = ready
        ? BookingCartSystem.dayOptions(
            query,
            read.value,
            day ? AvailabilitySystem.withinOf(day) : null,
            { ...AvailabilitySystem.DEFAULT_BUDGET, maxOptions: 1 },
          )[0]
        : undefined;
      return {
        localDate: query.localDate,
        tile: LocalDate.parts(query.localDate),
        date: formatWallClock(query.localDate, null, locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }),
        time: first ? formatMinute(first.option.startMinutes, locale) : null,
        ready,
        failed: read?.ok === false,
      };
    });
    const dates = this.watch()?.localDates ?? [];
    return {
      days: new Map(rows.map((row) => [row.localDate, row])),
      nearby: rows.filter((row) => row.time && !dates.includes(row.localDate)),
    };
  });
}
