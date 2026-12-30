import type { LocationId } from '@creativo/domains/foundation/primitives';
import type { WalkInCall } from '@creativo/domains/booking/components';

/** One bounded, anonymous board per shop. Staff actions replace yesterday's board. */
export type WalkInQueue = { readonly id: LocationId } & WalkInCall.Day;
