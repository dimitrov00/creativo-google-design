import type { Firestore } from 'firebase-admin/firestore';
import { Result } from '@creativo/domains/foundation/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import type { LeadTimeWritePorts } from '@creativo/domains/scheduling/ports';
import { withPurgeAt } from './firestore-ttl.adapter';
import { writeFailed } from './store-answer';

/**
 * The lead-time sample writer (flip 1, blueprint §4.1 `sampleLeadTime`): one
 * `Set` of `barberLeadTimeSamples/{barberId__localDate}` — the entity minus
 * its id — with the TTL root `purgeAt` stamped by THE one stamp
 * (`firestore-ttl.adapter.ts`, F1-7: `localDate` + 400 d). A write that
 * throws answers a `RepositoryError` value whose `reason` is the failure's
 * canonical code; the pipeline logs it and samples the next barber.
 */

export const firestoreLeadTimePorts = (db: Firestore): LeadTimeWritePorts => ({
  writeLeadTimeSample: async (sample) => {
    const { id, ...body } = sample;
    const path = [Collections.BarberLeadTimeSamples, id];
    try {
      await db.doc(path.join('/')).set(withPurgeAt(path, body));
      return Result.ok(undefined);
    } catch (error) {
      return Result.err(writeFailed(path.join('/'), error));
    }
  },
});
