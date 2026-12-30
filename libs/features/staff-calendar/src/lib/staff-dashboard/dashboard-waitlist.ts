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
import { Principal, Role, Roles } from '@creativo/domains/identity/components';
import { FlagName } from '@creativo/domains/contracts/components';
import { ErasureStatus } from '@creativo/domains/governance/components';
import { CatalogWording } from '@creativo/features/catalog-browser';
import type { VisitLookup } from '@creativo/features/visit-browser';
import { StaffDayStore } from '../staff-day.store';
import {
  scheduleWaitlistRows,
  type WaitlistContact,
} from './dashboard-waitlist.presenter';
import {
  WaitlistSystem,
  type ScheduleWaitlist,
} from '@creativo/domains/waitlist/systems';
import {
  CUSTOMER_PORTS,
  FLAGS_PORTS,
  READ_AS_SESSION_PORTS,
  SCHEDULE_WAITLIST_PORTS,
} from '@creativo/infrastructure/ports';

/** The schedule owns this listener. Opening a visit on another day does not change it. */
export function createDashboardWaitlist(
  principal: Signal<Principal | undefined>,
  lookup: Signal<VisitLookup>,
  maySearchClients: () => boolean,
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
  const timedOffers = inject(FLAGS_PORTS).flagOn(FlagName.WaitlistTimedOffers);
  const session = inject(READ_AS_SESSION_PORTS, { optional: true });
  const support = session ? toSignal(session.observeReadAs()) : null;
  const canContact = computed(() => {
    const user = principal();
    return (
      !!user &&
      maySearchClients() &&
      !!support &&
      support() === null &&
      !Principal.hasRole(user, Role.Sysadmin) &&
      Principal.hasAnyRole(user, [Role.Admin, Role.Receptionist])
    );
  });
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
  const contacts = resource({
    params: () => {
      const owners =
        open() && customers && maySearchClients()
          ? result()?.owners
          : undefined;
      return owners ? { owners, allowContact: canContact() } : undefined;
    },
    loader: async ({ params: { owners, allowContact } }) => {
      const byOwner = new Map<UserId, WaitlistContact>();
      if (customers)
        await Promise.all(
          owners.map(async (owner) => {
            const response = await customers.loadCustomerForUser(owner);
            if (
              response.ok &&
              response.value?.userId === owner &&
              response.value.erasureStatus === ErasureStatus.None
            ) {
              const { displayName, phone, email } = response.value;
              byOwner.set(owner, {
                displayName,
                phone: allowContact ? phone : null,
                email: allowContact ? email : null,
              });
            }
          }),
        );
      return byOwner;
    },
  });
  return {
    open,
    timedOffers,
    canContact,
    contactLoading: contacts.isLoading,
    count,
    failed,
    result,
    days: computed(() => {
      const data = result();
      if (!data || !open()) return [];
      translations();
      return scheduleWaitlistRows(
        data,
        contacts.hasValue() ? contacts.value() : undefined,
        lookup(),
        content.locale(),
        timedOffers ? store.nowUtcMs() : null,
        (key, params) => words.translate<string>(key, params),
      );
    }),
    retry: () => retry.update((attempt) => attempt + 1),
  };
}
