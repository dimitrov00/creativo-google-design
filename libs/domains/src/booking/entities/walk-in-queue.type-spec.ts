import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type {
  LocalDate,
  LocationId,
} from '@creativo/domains/foundation/primitives';
import type { WalkInCall } from '@creativo/domains/booking/components';
import type { WalkInQueue } from './walk-in-queue.entity';

type IsNever<T> = [T] extends [never] ? true : false;
type EveryVariantFlat<T> = T extends unknown ? AllTrue<NoNested<T>> : never;
export const walkInQueueNotNever: IsNever<WalkInQueue> = false;
export const walkInQueueFlat: EveryVariantFlat<WalkInQueue> = true;
export const walkInTicketFlat: EveryVariantFlat<WalkInCall.StoredTicket> = true;
type Assert<T extends true> = T;
export type WalkInQueueProof = Assert<
  WalkInQueue extends {
    readonly id: LocationId;
    readonly localDate: LocalDate;
    readonly tickets: readonly WalkInCall.StoredTicket[];
  }
    ? true
    : false
>;
