import type {
  StaffInviteDelivery,
  StaffInviteStatus,
} from '@creativo/domains/team/components';
import type { StaffInvite } from './staff-invite.entity';
import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';

type IsNever<T> = [T] extends [never] ? true : false;
type EveryVariantFlat<T> = T extends unknown ? AllTrue<NoNested<T>> : never;
export const staffInviteNotNever: IsNever<StaffInvite> = false;
export const staffInviteFlat: EveryVariantFlat<StaffInvite> = true;

type Exists<T> = [T] extends [never] ? false : true;
type Expect<T extends true> = T;

export type StaffInviteCases = [
  Expect<Exists<StaffInvite>>,
  Expect<
    Exists<
      Extract<
        StaffInvite,
        { staffInviteStatus: typeof StaffInviteStatus.Pending }
      >
    >
  >,
  Expect<
    Exists<
      Extract<
        StaffInvite,
        { staffInviteStatus: typeof StaffInviteStatus.Accepted }
      >['acceptedByUserId']
    >
  >,
  Expect<
    Exists<
      Extract<
        StaffInvite,
        { staffInviteStatus: typeof StaffInviteStatus.Revoked }
      >['revokedAtUtcMs']
    >
  >,
  Expect<
    Exists<
      Extract<
        StaffInvite,
        { staffInviteDelivery: typeof StaffInviteDelivery.Sent }
      >['deliverySentAtUtcMs']
    >
  >,
  Expect<
    Exists<
      Extract<
        StaffInvite,
        { staffInviteDelivery: typeof StaffInviteDelivery.Failed }
      >['deliveryErrorCode']
    >
  >,
];
