import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type {
  AppointmentId,
  ClientOperationId,
} from '@creativo/domains/foundation/primitives';
import type { TillRecord } from './till-record.entity';

type IsNever<T> = [T] extends [never] ? true : false;
type EveryVariantFlat<T> = T extends unknown ? AllTrue<NoNested<T>> : never;
export const tillRecordNotNever: IsNever<TillRecord> = false;
export const tillRecordFlat: EveryVariantFlat<TillRecord> = true;

type Assert<T extends true> = T;
export type TillRecordProof = Assert<
  [TillRecord] extends [never]
    ? false
    : TillRecord extends {
          readonly id: AppointmentId;
          readonly operationId: ClientOperationId;
        }
      ? true
      : false
>;
