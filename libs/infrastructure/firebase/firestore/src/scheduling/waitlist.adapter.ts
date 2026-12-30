import {
  type Firestore,
  collection,
  doc,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Collections } from '@creativo/domains/contracts/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import type {
  ScheduleWaitlistPorts,
  WaitlistReadPorts,
} from '@creativo/domains/scheduling/ports';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { AS_STORED, observeQuery, readDoc } from '../internal/observe';

/** The matcher's status and date index (#14). A multi-day request arrives once. */
export const scheduleWaitlistPorts = (
  db: Firestore,
): ScheduleWaitlistPorts => ({
  observeScheduleWaitlist: (days) =>
    observeQuery<WaitlistRequest>(
      // unbounded-ok: only active requests for at most seven visible shop days
      query(
        collection(db, Collections.WaitlistRequests),
        where('waitlistStatus', 'in', [
          WaitlistStatus.Open,
          WaitlistStatus.Matched,
        ]),
        where('localDates', 'array-contains-any', days),
      ),
      Collections.WaitlistRequests,
    ),
});

/**
 * `waitlistRequests/*`, read side (flip 1, plan §3.4) — the successor of
 * `FirestoreWaitlistReader.observeMine`. A person's standing requests,
 * live, newest first (index #17: `ownerUserId`, `createdAtUtcMs` desc); the
 * request is the ACCOUNT's (D29), the rules read key `ownerUserId`. Writes
 * go through the waitlist callables only.
 */
export const waitlistReadPorts = (db: Firestore): WaitlistReadPorts => ({
  loadWaitlistRequest: (id) =>
    readDoc<WaitlistRequest>(
      doc(db, Collections.WaitlistRequests, id),
      AS_STORED,
      true,
    ),
  observeMyWaitlistRequests: (ownerUserId) =>
    observeQuery<WaitlistRequest>(
      // unbounded-ok: one client's waitlist requests, which a TTL removes
      query(
        collection(db, Collections.WaitlistRequests),
        where('ownerUserId', '==', ownerUserId),
        orderBy('createdAtUtcMs', 'desc'),
      ),
      Collections.WaitlistRequests,
    ),
});
