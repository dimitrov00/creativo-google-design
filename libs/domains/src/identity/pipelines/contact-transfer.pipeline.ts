import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import type { ReadTx } from '@creativo/domains/contracts/ports';
import type { Customer } from '@creativo/domains/customers/entities';
import { CustomerRecordSystem } from '@creativo/domains/customers/records';
import {
  CustomerId,
  type OperationId,
  Result,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { AuditSystem } from '@creativo/domains/governance/audit';
import {
  ContactTransfer,
  type IdentityCall,
} from '@creativo/domains/identity/components';
import type { Otp, User } from '@creativo/domains/identity/entities';
import {
  IdentityError,
  type RequestOtpError,
  type VerifyOtpError,
} from '@creativo/domains/identity/errors';
import type {
  AuthSessionRevokePorts,
  ContactAdminPorts,
  ContactGatePorts,
} from '@creativo/domains/identity/ports';
import {
  type ContactProof,
  ContactTransferSystem,
  OtpLimits,
  OtpSystem,
  type TransferReceipt,
  type TransferSnapshot,
} from '@creativo/domains/identity/systems';
import {
  readContactLock,
  reserveContact,
  releaseContact,
  ownsContactLock,
  recoverContact,
} from './contact-recovery.pipeline';
import {
  readContactDevices,
  forgetContactDevices,
} from './contact-devices.pipeline';
import { StaffInviteStatus } from '@creativo/domains/team/components';
import type { StaffInvite } from '@creativo/domains/team/entities';
import {
  requestContactProof,
  verifyContactProof,
  type RequestContactProofCommand,
  type RequestContactProofPorts,
  type VerifyContactProofCommand,
  type VerifyContactProofPorts,
} from './contact-proof.pipeline';

type TransferPorts = VerifyContactProofPorts &
  ContactGatePorts &
  ContactAdminPorts &
  AuthSessionRevokePorts;
type Confirmation = VerifyContactProofCommand & {
  readonly operationId: OperationId | null;
};

/** No real sender is wired for an address change. Refuse before even reading
 * a profile or creating a challenge outside the local rehearsal. */
export const requestContactChange =
  (ports: RequestContactProofPorts & ContactGatePorts & ContactAdminPorts) =>
  async (
    cmd: RequestContactProofCommand,
  ): Promise<Result<IdentityCall.ContactChallenges, RequestOtpError>> => {
    if (!ports.contactChangeEnabled())
      return Result.err(IdentityError.registrationForbidden());
    const recovered = await recoverContact(ports)(cmd.userId);
    if (!recovered.ok) return recovered;
    return requestContactProof(ports)(cmd);
  };

async function snapshot(
  tx: ReadTx,
  proof: ContactProof,
  customerId: CustomerId,
  now: UtcEpochMs,
  reserved: boolean,
): Promise<TransferSnapshot> {
  const emails = [proof.currentEmail, proof.replacementEmail];
  const [owner, customer, holders, lock, invitations, uploads] =
    await Promise.all([
      tx.get<User>([Collections.Users, proof.userId]),
      tx.get<Customer>([Collections.Customers, customerId]),
      tx.query<User>({
        collection: [Collections.Users],
        where: [{ field: 'email', op: QueryOp.In, value: emails }],
        orderBy: [],
        limit: 2,
      }),
      readContactLock(tx, proof.userId),
      tx.query<StaffInvite>({
        collection: [Collections.StaffInvites],
        where: [
          { field: 'inviteeEmail', op: QueryOp.In, value: emails },
          {
            field: 'staffInviteStatus',
            op: QueryOp.Eq,
            value: StaffInviteStatus.Pending,
          },
        ],
        orderBy: [],
        limit: 2,
      }),
      tx.query({
        collection: [Collections.AppointmentPhotoUploads],
        where: [
          { field: 'takenByUserId', op: QueryOp.Eq, value: proof.userId },
        ],
        orderBy: [],
        limit: 1,
      }),
    ]);
  return {
    owner,
    customer,
    holders,
    invitations,
    pendingUploads: uploads.length !== 0,
    reservationMatches: reserved
      ? ownsContactLock(lock, proof, now)
      : lock === null,
  };
}

function openChallenges(tx: ReadTx, proof: ContactProof, now: UtcEpochMs) {
  return tx.query<Otp>({
    collection: [Collections.Otps],
    where: [
      {
        field: 'destination',
        op: QueryOp.In,
        value: [proof.currentEmail, proof.replacementEmail],
      },
      { field: 'consumedAtUtcMs', op: QueryOp.Eq, value: null },
      {
        field: 'createdAtUtcMs',
        op: QueryOp.Gte,
        value: OtpSystem.dailyWindowStartUtcMs(now),
      },
    ],
    orderBy: [{ field: 'createdAtUtcMs', descending: false }],
    limit: OtpLimits.DailyCodesPerDestination * 2 + 1,
  });
}

/** Re-read ownership before compensating. A lost commit acknowledgement
 * must never undo a transfer that has already become visible. */
async function reconcile(
  ports: TransferPorts,
  proof: ContactProof,
  cause: VerifyOtpError,
): Promise<Result<IdentityCall.UpdateProfileAnswer, VerifyOtpError>> {
  const path = [Collections.Otps, proof.currentId];
  const confirmed = await ports.commit(
    async (tx) => ({
      user: await tx.get<User>([Collections.Users, proof.userId]),
      receipt: await tx.get<TransferReceipt>(path),
      lock: await readContactLock(tx, proof.userId),
    }),
    ({
      user,
      receipt,
      lock,
    }): Result<
      {
        readonly lock: typeof lock;
        readonly user: User | null;
        readonly receipt: TransferReceipt | null;
        readonly writes: readonly WriteOp[];
      },
      never
    > => Result.ok({ user, receipt, lock, writes: [] }),
  );
  if (!confirmed.ok) return confirmed;
  const { user, receipt, lock } = confirmed.value;
  if (
    receipt?.contactTransfer === ContactTransfer.Simulated &&
    user?.sessionRevision === proof.currentId &&
    user.email === proof.replacementEmail
  ) {
    return Result.ok({ changed: true });
  }
  if (
    !ownsContactLock(lock, proof, ports.nowUtcMs()) ||
    receipt?.contactTransfer !== ContactTransfer.Reserved ||
    user?.email !== proof.currentEmail ||
    (user.sessionRevision ?? null) !== proof.sessionRevision
  )
    return Result.err(cause);
  const auth = await ports.readAuthContact(proof.userId);
  if (!auth.ok) return auth;
  if (ContactTransferSystem.ownsAddress(auth.value, proof.replacementEmail)) {
    const restored = await ports.setVerifiedContact(
      proof.userId,
      proof.currentEmail,
    );
    if (!restored.ok) return restored;
  } else if (
    !ContactTransferSystem.ownsAddress(auth.value, proof.currentEmail)
  ) {
    return Result.err(cause);
  }
  const releasedAt = ports.nowUtcMs();
  const released = await ports.commit(
    (tx) => readContactLock(tx, proof.userId),
    (active): Result<{ readonly writes: readonly WriteOp[] }, never> =>
      Result.ok({
        writes: ownsContactLock(active, proof, releasedAt)
          ? [
              releaseContact(proof.userId),
              WriteOp.update(path, {
                contactTransfer: ContactTransfer.Aborted,
              }),
            ]
          : [],
      }),
  );
  return released.ok ? Result.err(cause) : released;
}

export const confirmContactChange =
  (ports: TransferPorts) =>
  async (
    cmd: Confirmation,
  ): Promise<Result<IdentityCall.UpdateProfileAnswer, VerifyOtpError>> => {
    if (!ports.contactChangeEnabled())
      return Result.err(IdentityError.registrationForbidden());
    const verified = await verifyContactProof(ports)(cmd);
    if (!verified.ok) return verified;
    const proof = verified.value;
    const customerId = CustomerId.forUser(proof.userId, ports.hash);
    const path = [Collections.Otps, proof.currentId];
    const current = await ports.readAuthContact(proof.userId);
    if (!current.ok) return current;
    if (!ContactTransferSystem.ownsAddress(current.value, proof.currentEmail)) {
      return Result.err(IdentityError.otpAccountConflict());
    }

    // A single, durable record per uid coordinates competing proof pairs.
    // The expiring old-inbox receipt is independent of recovery.
    const start = ports.nowUtcMs();
    const reserved = await ports.commit(
      (tx) => snapshot(tx, proof, customerId, start, false),
      (before) => {
        const owner = ContactTransferSystem.decide(before, proof, start);
        if (!owner.ok) return owner;
        return Result.ok({
          writes: [
            reserveContact(proof, start, ports.hash),
            WriteOp.update(path, { contactTransfer: ContactTransfer.Reserved }),
          ],
        });
      },
    );
    if (!reserved.ok) return reserved;
    // Keep remote calls outside retryable Firestore callbacks. Refresh
    // retirement precedes the change. The new revision cuts off cached JWTs.
    const revoked = await ports.revokeRefreshTokens(proof.userId);
    if (!revoked.ok) return reconcile(ports, proof, revoked.error);
    const live = await ports.readAuthContact(proof.userId);
    if (!live.ok) return reconcile(ports, proof, live.error);
    if (!ContactTransferSystem.ownsAddress(live.value, proof.currentEmail)) {
      return reconcile(ports, proof, IdentityError.otpAccountConflict());
    }
    const changed = await ports.setVerifiedContact(
      proof.userId,
      proof.replacementEmail,
    );
    if (!changed.ok) return reconcile(ports, proof, changed.error);

    const after = await ports.readAuthContact(proof.userId);
    if (!after.ok) return reconcile(ports, proof, after.error);
    if (
      !ContactTransferSystem.ownsAddress(after.value, proof.replacementEmail)
    ) {
      return reconcile(ports, proof, IdentityError.otpAccountConflict());
    }
    const now = ports.nowUtcMs();
    const committed = await ports.commit(
      async (tx) => ({
        before: await snapshot(tx, proof, customerId, now, true),
        challenges: await openChallenges(tx, proof, now),
        devices: await readContactDevices(tx, proof.userId),
      }),
      ({ before, challenges, devices }) => {
        const forgotten = forgetContactDevices(proof.userId, devices);
        if (!forgotten.ok) return forgotten;
        const owner = ContactTransferSystem.decide(before, proof, now);
        if (!owner.ok) return owner;
        if (challenges.length > OtpLimits.DailyCodesPerDestination * 2) {
          return Result.err(IdentityError.otpAccountConflict());
        }
        const keys = ContactTransferSystem.change(owner.value, proof, now);
        const account = { ...owner.value, ...keys };
        const audit = AuditSystem.planOwnProfileEdit(
          proof.userId,
          AuditSystem.changedProfileFields(owner.value, account),
          now,
          cmd.operationId,
        );
        return Result.ok({
          writes: [
            WriteOp.update([Collections.Users, proof.userId], keys),
            ...CustomerRecordSystem.accountSync(
              before.customer,
              account,
              cmd.operationId,
            ),
            releaseContact(proof.userId),
            ...forgotten.value,
            ...challenges.map((otp) =>
              WriteOp.update([Collections.Otps, otp.id], {
                consumedAtUtcMs: now,
              }),
            ),
            ...(audit ? AuditSystem.createsOf([audit], ports.hash) : []),
            // Local mailbox only. Its destination is the original challenge's
            // address. No replacement address, code or live delivery credential.
            WriteOp.update(path, {
              contactTransfer: ContactTransfer.Simulated,
              contactNoticeAtUtcMs: now,
              contactNoticeText:
                'Имейлът за вход беше променен. Ако не си ти, свържи се със салона. / Your sign-in email changed. If this was not you, contact the shop.',
            }),
          ],
        });
      },
    );
    return committed.ok
      ? Result.ok({ changed: true })
      : reconcile(ports, proof, committed.error);
  };
