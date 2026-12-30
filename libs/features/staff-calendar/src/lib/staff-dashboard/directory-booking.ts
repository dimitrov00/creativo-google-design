import { effect, inject, resource, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ErasureStatus } from '@creativo/domains/governance/components';
import {
  Principal,
  Roles,
  RouteCapabilities,
} from '@creativo/domains/identity/components';
import type { Customer } from '@creativo/domains/customers/entities';
import { ClientDirectorySystem } from '@creativo/domains/customers/systems';
import {
  AccountStateService,
  DirectoryBooking,
  StaffAccessService,
} from '@creativo/features/session';
import {
  CUSTOMER_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';

/**
 * A card is a snapshot. Re-read the selected record, even on a list hit.
 * The desk may have lost access, or the client withdrawn, since the tap.
 * Never substitute a walk-in if the record is gone or unavailable.
 */
export function bindDirectoryBooking(
  ready: () => boolean,
  open: (customer: Customer) => boolean,
  failed: (key: string) => void,
): void {
  const request = inject(DirectoryBooking).request();
  if (request === null) return;
  const access = inject(StaffAccessService);
  const account = inject(AccountStateService);
  const readAs = toSignal(inject(READ_AS_SESSION_PORTS).observeReadAs());
  const records = inject(CUSTOMER_PORTS);
  const admitted = () =>
    readAs() === null &&
    account.userId() === request.viewer &&
    Principal.hasAnyRole(account.principal(), Roles.BOOK) &&
    access.opens(RouteCapabilities.Clients);
  const record = resource({
    params: () => (admitted() ? request.customerId : undefined),
    loader: ({ params }) => records.loadCustomer(params),
  });
  const once = effect(() => {
    if (!access.settled() || readAs() === undefined) return;
    if (!admitted() || record.error() !== undefined) {
      once.destroy();
      record.destroy();
      failed('staff.clients.openFailed');
      return;
    }
    if (!record.hasValue() || !ready()) return;
    const result = record.value();
    once.destroy();
    record.destroy();
    untracked(() => {
      if (!result.ok) {
        failed('staff.clients.openFailed');
      } else if (
        result.value === null ||
        result.value.id !== request.customerId ||
        result.value.erasureStatus !== ErasureStatus.None ||
        !ClientDirectorySystem.isListed(result.value)
      ) {
        failed('staff.clients.missing');
      } else if (!open(result.value)) {
        failed('staff.clients.noChair');
      }
    });
  });
}
