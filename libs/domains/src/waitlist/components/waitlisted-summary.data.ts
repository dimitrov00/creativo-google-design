import type {
  LocationId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import type { BookingCart, Party } from '@creativo/domains/booking/components';
import type { FlexibleWhen } from './flexible-when.data';

/**
 * What the waitlisted screen renders — the receipt for a watch on a set of
 * days. Split out of `booking-flow.data.ts` (pass D, D-7).
 */
export type WaitlistedSummary = {
  readonly requestId: WaitlistRequestId;
  readonly party: Party;
  readonly cart: BookingCart;
  readonly when: FlexibleWhen;
  readonly locationId: LocationId | null;
};
