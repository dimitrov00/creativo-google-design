import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import type { Email } from '@creativo/domains/foundation/components';
import {
  BarberId,
  OperationId,
  Result,
  StoredFields,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Roles, type Role } from '@creativo/domains/identity/components';
import { StaffInviteDelivery } from './staff-invite.data';

/** One command per act. No recipient input ever chooses an email or a role. */
export const StaffInviteAction = {
  Check: 'CHECK',
  Create: 'CREATE',
  Resend: 'RESEND',
  Revoke: 'REVOKE',
  Discover: 'DISCOVER',
  Accept: 'ACCEPT',
} as const;
export type StaffInviteAction =
  (typeof StaffInviteAction)[keyof typeof StaffInviteAction];

export const StaffInviteAnswer = {
  None: 'NONE',
  Offer: 'OFFER',
  Accepted: 'ACCEPTED',
} as const;

export type StaffInviteCall =
  | StaffInviteCall.Check
  | StaffInviteCall.Create
  | StaffInviteCall.Modify
  | StaffInviteCall.Discover
  | StaffInviteCall.Accept;

export const StaffInviteCall = {
  decode(raw: unknown): Result<StaffInviteCall.Answer, PipelineError> {
    const body = CallAnswer.read(raw);
    if (body === null) return CallAnswer.unusable();
    const staffInviteAnswer = CallAnswer.tag(
      body,
      'staffInviteAnswer',
      StaffInviteAnswer,
    );
    if (staffInviteAnswer === StaffInviteAnswer.None) {
      return Result.ok({ staffInviteAnswer });
    }
    if (staffInviteAnswer === StaffInviteAnswer.Accepted) {
      const customToken = CallAnswer.text(body, 'customToken');
      return customToken
        ? Result.ok({ staffInviteAnswer, customToken })
        : CallAnswer.unusable();
    }
    const revision = CallAnswer.parsed(body, 'revision', OperationId.parse);
    const expires = StoredFields.field(body, 'expiresAtUtcMs');
    const inviterFirstName = CallAnswer.text(body, 'inviterFirstName');
    const inviteeFirstName = CallAnswer.text(body, 'inviteeFirstName');
    const rawBarber = StoredFields.field(body, 'barberId');
    const barberId = CallAnswer.parsed(body, 'barberId', BarberId.parse);
    const grantedRoles = StoredFields.field(body, 'grantedRoles');
    const staffInviteDelivery = CallAnswer.tag(
      body,
      'staffInviteDelivery',
      StaffInviteDelivery,
    );
    if (
      staffInviteAnswer !== StaffInviteAnswer.Offer ||
      !UtcEpochMs.is(expires) ||
      !revision ||
      inviterFirstName === null ||
      inviteeFirstName === null ||
      !staffInviteDelivery ||
      (rawBarber !== null && !barberId) ||
      !Array.isArray(grantedRoles) ||
      !grantedRoles.length ||
      !grantedRoles.every(Roles.isRole) ||
      !grantedRoles.every((role) =>
        (Roles.INVITABLE as readonly Role[]).includes(role),
      )
    ) {
      return CallAnswer.unusable();
    }
    return Result.ok({
      staffInviteAnswer,
      revision,
      expiresAtUtcMs: expires,
      inviterFirstName,
      inviteeFirstName,
      barberId,
      grantedRoles,
      staffInviteDelivery,
    });
  },
} as const;

export namespace StaffInviteCall {
  export type Check = {
    readonly staffInviteAction: typeof StaffInviteAction.Check;
    readonly inviteeEmail: Email;
  };
  export type Create = {
    readonly staffInviteAction: typeof StaffInviteAction.Create;
    readonly inviteeEmail: Email;
    readonly inviteeFirstName: string;
    readonly grantedRoles: readonly Role[];
    readonly barberId: BarberId | null;
  };
  export type Modify = {
    readonly staffInviteAction:
      typeof StaffInviteAction.Resend | typeof StaffInviteAction.Revoke;
    readonly inviteeEmail: Email;
    readonly revision: OperationId;
  };
  export type Discover = {
    readonly staffInviteAction: typeof StaffInviteAction.Discover;
  };
  export type Accept = {
    readonly staffInviteAction: typeof StaffInviteAction.Accept;
    readonly revision: OperationId;
  };
  export type None = {
    readonly staffInviteAnswer: typeof StaffInviteAnswer.None;
  };
  export type Offer = {
    readonly staffInviteAnswer: typeof StaffInviteAnswer.Offer;
    readonly revision: OperationId;
    readonly grantedRoles: readonly Role[];
    readonly barberId: BarberId | null;
    readonly inviterFirstName: string;
    readonly inviteeFirstName: string;
    readonly expiresAtUtcMs: UtcEpochMs;
    readonly staffInviteDelivery: StaffInviteDelivery;
  };
  export type Accepted = {
    readonly staffInviteAnswer: typeof StaffInviteAnswer.Accepted;
    readonly customToken: string;
  };
  export type Answer = None | Offer | Accepted;
}
