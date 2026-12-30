import type { TillCall } from '@creativo/domains/booking/components';
import type { AppointmentId } from '@creativo/domains/foundation/primitives';

/** Latest mark. Immutable changes live under changes/{operationId}. */
export type TillRecord = { readonly id: AppointmentId } & TillCall.Entry;
