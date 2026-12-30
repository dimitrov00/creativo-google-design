import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type {
  ClockPorts,
  CommitPorts,
  Hash,
  HashPorts,
  IdPorts,
  LogPorts,
  QuerySpec,
} from '@creativo/domains/contracts/ports';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type { Customer } from '@creativo/domains/customers/entities';
import type { Email } from '@creativo/domains/foundation/components';
import {
  CustomerId,
  OtpId,
  Result,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { AuditSystem } from '@creativo/domains/governance/audit';
import { IdentityAuditSystem } from '@creativo/domains/governance/systems';
import {
  AuthStrategyKind,
  Identifier,
  type OtpCode,
  OtpDestinationType,
  OtpPurpose,
  ParsedIdentifier,
} from '@creativo/domains/identity/components';
import type {
  ContactOtp,
  Otp,
  User,
} from '@creativo/domains/identity/entities';
import {
  IdentityError,
  type RequestOtpError,
  type VerifyOtpError,
} from '@creativo/domains/identity/errors';
import type {
  AuthDeploymentPorts,
  OtpCryptoPorts,
  OtpDeliveryPorts,
  TenantPorts,
} from '@creativo/domains/identity/ports';
import { IdentifierChannel } from '@creativo/domains/identity/primitives';
import {
  type ContactProof,
  type ContactProofIds,
  type ContactProofSession,
  ContactProofSystem,
  type OtpAttempt,
  OtpLimits,
  OtpSystem,
} from '@creativo/domains/identity/systems';

export type VerifyContactProofPorts = TenantPorts &
  OtpCryptoPorts &
  CommitPorts &
  ClockPorts &
  HashPorts;
export type RequestContactProofPorts = VerifyContactProofPorts &
  OtpDeliveryPorts &
  AuthDeploymentPorts &
  IdPorts &
  LogPorts;

export type RequestContactProofCommand = ContactProofSession & {
  readonly replacementEmail: Email;
};

export type VerifyContactProofCommand = ContactProofSession &
  ContactProofIds & {
    readonly currentCode: OtpCode;
    readonly replacementCode: OtpCode;
  };

/** The existing OTP throttle index. All purposes share one inbox
 * allowance, and the decision needs at most that many open rows. */
function openQuery(email: Email, now: UtcEpochMs): QuerySpec {
  return {
    collection: [Collections.Otps],
    where: [
      { field: 'destination', op: QueryOp.Eq, value: email },
      { field: 'consumedAtUtcMs', op: QueryOp.Eq, value: null },
      {
        field: 'createdAtUtcMs',
        op: QueryOp.Gte,
        value: OtpSystem.dailyWindowStartUtcMs(now),
      },
    ],
    orderBy: [{ field: 'createdAtUtcMs', descending: false }],
    limit: OtpLimits.DailyCodesPerDestination,
  };
}

function create(otp: ContactOtp): WriteOp {
  const { id, ...body } = otp;
  return WriteOp.create([Collections.Otps, id], body);
}

/** Draw independently. Only the two salted digests enter the transaction.
 * A transport retry or a failed delivery cannot escape either inbox limit. */
export const requestContactProof =
  (ports: RequestContactProofPorts) =>
  async (
    cmd: RequestContactProofCommand,
  ): Promise<Result<ContactProofIds, RequestOtpError>> => {
    const strategy = ports.authDeployment.strategy;
    if (strategy.authStrategyKind !== AuthStrategyKind.EmailOtp) {
      return Result.err(
        IdentityError.otpChannelMismatch(
          IdentifierChannel.Email,
          strategy.authStrategyKind,
        ),
      );
    }
    const tenant = await ports.loadTenant();
    if (!tenant.ok) return tenant;
    const currentCode = ports.otpCrypto.nextCode();
    const replacementCode = ports.otpCrypto.nextCode();
    const currentId = OtpId.of(ports.nextId());
    const replacementId = OtpId.of(ports.nextId());
    if (currentId === replacementId)
      return Result.err(IdentityError.otpAccountConflict());
    const now = ports.nowUtcMs();
    const customerId = CustomerId.forUser(cmd.userId, ports.hash);
    const issue = (
      email: Email,
      raw: string,
      id: OtpId,
      purpose: ContactOtp['otpPurpose'],
    ): ContactOtp => {
      const salt = ports.otpCrypto.nextSalt();
      const challenge = OtpSystem.issue(
        {
          tenantId: tenant.value,
          destination: Identifier.of(email),
          otpDestinationType: OtpDestinationType.Email,
          otpPurpose: purpose,
          ttlMinutes: strategy.policy.ttlMinutes,
          maxAttempts: strategy.policy.maxAttempts,
        },
        { salt, codeHash: ports.otpCrypto.hashCode(raw, salt) },
        now,
        () => id,
      );
      return {
        ...challenge,
        otpPurpose: purpose,
        contactUserId: cmd.userId,
        contactCurrentId: currentId,
        sessionRevision: cmd.sessionRevision,
      };
    };
    const saved = await ports.commit(
      async (tx) => {
        const [owner, record] = await Promise.all([
          tx.get<User>([Collections.Users, cmd.userId]),
          tx.get<Customer>([Collections.Customers, customerId]),
        ]);
        if (!ContactProofSystem.permitsContact(record, cmd)) {
          return Result.err(IdentityError.registrationForbidden());
        }
        const emails = ContactProofSystem.addresses(
          owner,
          cmd,
          cmd.replacementEmail,
        );
        if (!emails.ok) return emails;
        const { currentEmail, replacementEmail } = emails.value;
        const [first, second] = await Promise.all([
          tx.query<Otp>(openQuery(currentEmail, now)),
          tx.query<Otp>(openQuery(replacementEmail, now)),
        ]);
        const refused =
          OtpSystem.issueRefusal(first, now) ??
          OtpSystem.issueRefusal(second, now);
        if (refused) return Result.err(refused);
        const current = issue(
          currentEmail,
          currentCode,
          currentId,
          OtpPurpose.ContactCurrent,
        );
        const replacement = issue(
          replacementEmail,
          replacementCode,
          replacementId,
          OtpPurpose.ContactReplacement,
        );
        return Result.ok({
          current,
          replacement,
          currentEmail,
          replacementEmail,
        });
      },
      (
        read,
      ): Result<
        {
          readonly writes: readonly WriteOp[];
          readonly ids: ContactProofIds;
          readonly currentEmail: Email;
          readonly replacementEmail: Email;
        },
        IdentityError
      > => {
        if (!read.ok) return read;
        const { current, replacement, currentEmail, replacementEmail } =
          read.value;
        return Result.ok({
          currentEmail,
          replacementEmail,
          ids: { currentId: current.id, replacementId: replacement.id },
          writes: [
            create(current),
            create(replacement),
            ...AuditSystem.createsOf(
              [
                IdentityAuditSystem.planOtpRequested(current),
                IdentityAuditSystem.planOtpRequested(replacement),
              ],
              ports.hash,
            ),
          ],
        });
      },
    );
    if (!saved.ok) return saved;
    const { ids, currentEmail, replacementEmail } = saved.value;
    for (const [email, code, otpId, purpose] of [
      [currentEmail, currentCode, ids.currentId, OtpPurpose.ContactCurrent],
      [
        replacementEmail,
        replacementCode,
        ids.replacementId,
        OtpPurpose.ContactReplacement,
      ],
    ] as const) {
      const sent = await ports.sendOtp(
        ParsedIdentifier.email(email),
        code,
        purpose,
      );
      if (!sent.ok) {
        ports.log('warn', LogEvent.OtpSendFailed, {
          otpId,
          errorCode: sent.error.errorCode,
        });
        return sent;
      }
    }
    return Result.ok(ids);
  };

function changes(
  step: OtpAttempt<ContactOtp>,
  now: UtcEpochMs,
  hash: Hash,
): readonly WriteOp[] {
  const changed = step.write;
  if (!changed) return [];
  const path = [Collections.Otps, changed.id];
  if (step.result.ok) {
    return [
      WriteOp.update(path, { consumedAtUtcMs: changed.consumedAtUtcMs }),
      ...AuditSystem.createsOf(
        [IdentityAuditSystem.planOtpVerified(changed)],
        hash,
      ),
    ];
  }
  const reason = OtpSystem.refusalReasonOf(step);
  if (!reason) return [];
  return [
    WriteOp.update(path, { attemptCount: changed.attemptCount }),
    ...AuditSystem.createsOf(
      [IdentityAuditSystem.planOtpRefused(changed, reason, now)],
      hash,
    ),
  ];
}

/** No provisioning, claims or token issuance. The caller must recheck the
 * returned proof against the user in its own contact-change transaction. */
export const verifyContactProof =
  (ports: VerifyContactProofPorts) =>
  async (
    cmd: VerifyContactProofCommand,
  ): Promise<Result<ContactProof, VerifyOtpError>> => {
    const tenant = await ports.loadTenant();
    if (!tenant.ok) return tenant;
    const customerId = CustomerId.forUser(cmd.userId, ports.hash);
    const attempted = await ports.commit(
      async (tx) => {
        const [owner, record, current, replacement] = await Promise.all([
          tx.get<User>([Collections.Users, cmd.userId]),
          tx.get<Customer>([Collections.Customers, customerId]),
          tx.get<ContactOtp>([Collections.Otps, cmd.currentId]),
          tx.get<ContactOtp>([Collections.Otps, cmd.replacementId]),
        ]);
        if (!ContactProofSystem.permitsContact(record, cmd)) {
          return Result.err(IdentityError.registrationForbidden());
        }
        const pair = ContactProofSystem.pair(
          owner,
          cmd,
          current,
          replacement,
          tenant.value,
        );
        if (!pair.ok) return pair;
        const a = pair.value.current;
        const b = pair.value.replacement;
        return Result.ok({
          pair: pair.value,
          current: ports.otpCrypto.codeMatches(
            cmd.currentCode,
            a.salt,
            a.codeHash,
          ),
          replacement: ports.otpCrypto.codeMatches(
            cmd.replacementCode,
            b.salt,
            b.codeHash,
          ),
          now: ports.nowUtcMs(),
        });
      },
      (
        read,
      ): Result<
        {
          readonly verdict: Result<ContactProof, IdentityError>;
          readonly writes: readonly WriteOp[];
        },
        IdentityError
      > => {
        if (!read.ok) return read;
        const { pair, current, replacement, now } = read.value;
        const attempt = ContactProofSystem.attempt(
          pair,
          current,
          replacement,
          now,
        );
        // A wrong answer must commit its refusal before the edge reports it.
        return Result.ok({
          verdict: attempt.verdict,
          writes: attempt.changes.flatMap((step) =>
            changes(step, now, ports.hash),
          ),
        });
      },
    );
    return attempted.ok ? attempted.value.verdict : attempted;
  };
