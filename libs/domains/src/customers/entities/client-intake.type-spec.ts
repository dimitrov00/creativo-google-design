import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type {
  CustomerId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import type { ClientIntake } from './client-intake.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const intakeExists: IsNever<ClientIntake> = false;
export const intakeFlat: AllTrue<NoNested<ClientIntake>> = true;
declare const intake: ClientIntake;
export const record: CustomerId = intake.id;
// @ts-expect-error The document is keyed by a client record, never an account.
export const mistakenIdentity: UserId = intake.id;
