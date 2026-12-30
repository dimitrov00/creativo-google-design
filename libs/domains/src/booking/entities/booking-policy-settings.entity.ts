import type { BookingPolicy } from '@creativo/domains/booking/components';
import type { WriteProvenance } from '@creativo/domains/contracts/components';
import { BookingPolicySettingsId } from '@creativo/domains/foundation/primitives';

/**
 * The tenant's booking policy — `settings/bookingPolicy`: the seven
 * `BookingPolicy` fields and the operation that last changed them.
 * Its readers type the document as this entity
 * (Law 5) — the web's live `observePolicy` (`scheduling.adapter.ts`), the
 * functions' `loadPolicy` (`firestore-settings.adapter.ts`) and the daily
 * sweep's `loadPolicyLine` (`firestore-client-stats.adapter.ts`) — and hand
 * it through `BookingPolicy.withDefaults`, which covers an absent field and
 * an absent document (§9 D28). No zone, no `countryCallingCode`, no
 * `flags`: the zone is the shop location's (Law 7.2), the dialling code a
 * deployment constant and flags are build-time manifest values.
 */
export type BookingPolicySettings = {
  readonly id: BookingPolicySettingsId;
} & BookingPolicy &
  WriteProvenance;
