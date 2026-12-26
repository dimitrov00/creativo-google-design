import {
  computed,
  effect,
  inject,
  resource,
  signal,
  type Signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import type { UserId } from '@creativo/domains/foundation/primitives';
import { Principal, Roles } from '@creativo/domains/identity/components';
import { CatalogWording } from '@creativo/features/catalog-browser';
import type { VisitLookup } from '@creativo/features/visit-browser';
import { StaffDayStore } from '../staff-day.store';
import { scheduleWaitlistRows } from './dashboard-waitlist.presenter';
import {
  WaitlistSystem,
  type ScheduleWaitlist,
} from '@creativo/domains/waitlist/systems';
import {
  CUSTOMER_PORTS,
  SCHEDULE_WAITLIST_PORTS,
} from '@creativo/infrastructure/port-tokens';

/** The schedule owns this listener. Opening a visit on another day does not change it. */
export function createDashboardWaitlist(
  principal: Signal<Principal | undefined>,
  lookup: Signal<VisitLookup>,
) {
  const store = inject(StaffDayStore);
  const content = inject(CatalogWording);
  const words = inject(TranslocoService);
  const translations = toSignal(words.selectTranslation());
  const viewer = computed(() => {
    const user = principal();
    return user &&
      Principal.isActive(user) &&
      Principal.hasAnyRole(user, Roles.BOOK)
      ? user.userId
      : null;
  });
  const reader = inject(SCHEDULE_WAITLIST_PORTS, { optional: true });
  const customers = inject(CUSTOMER_PORTS, { optional: true });
  const open = signal(false);
  const retry = signal(0);
  const dates = computed(
    () => WaitlistSystem.scheduleDays(store.visibleDays(), store.todayKey()),
    {
      equal: (a, b) =>
        a.length === b.length && a.every((day, i) => day === b[i]),
    },
  );
  const query = computed(() => {
    const user = viewer();
    const days = dates();
    return reader && user && days.length
      ? { user, days, attempt: retry() }
      : null;
  });
  const answer = signal<{
    query: NonNullable<ReturnType<typeof query>>;
    data: ScheduleWaitlist | null;
  } | null>(null);
  effect((onCleanup) => {
    const current = query();
    if (!reader || !current) {
      open.set(false);
      answer.set(null);
      return;
    }
    const sub = untracked(() =>
      reader.observeScheduleWaitlist(current.days).subscribe((read) => {
        answer.set({
          query: current,
          data: read.ok
            ? WaitlistSystem.onSchedule(read.value, current.days)
            : null,
        });
      }),
    );
    onCleanup(() => sub.unsubscribe());
  });
  // An old count must never be shown against a newly selected week or session.
  const result = computed(() => {
    const last = answer();
    return last?.query === query() ? last.data : undefined;
  });
  const count = computed(() => result()?.owners.length ?? 0);
  const failed = computed(() => result() === null);

  // The badge costs one range listener. Read names only while the sheet is
  // open, once per person, including a request shown under several dates.
  const names = resource({
    params: () => (open() && customers ? result()?.owners : undefined),
    loader: async ({ params: owners }) => {
      const byOwner = new Map<UserId, string>();
      if (customers)
        await Promise.all(
          owners.map(async (owner) => {
            const response = await customers.loadCustomerForUser(owner);
            if (response.ok && response.value?.userId === owner)
              byOwner.set(owner, response.value.displayName);
          }),
        );
      return byOwner;
    },
  });
  return {
    open,
    count,
    failed,
    result,
    days: computed(() => {
      const data = result();
      if (!data || !open()) return [];
      translations();
      return scheduleWaitlistRows(
        data,
        names.hasValue() ? names.value() : undefined,
        lookup(),
        content.locale(),
        store.nowUtcMs(),
        (key, params) => words.translate<string>(key, params),
      );
    }),
    retry: () => retry.update((attempt) => attempt + 1),
  };
}
