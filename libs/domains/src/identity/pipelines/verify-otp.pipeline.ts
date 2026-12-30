import {
  type IdentityCall,
  type OtpCode,
  OtpDestinationType,
  OtpPurpose,
  ParsedIdentifier,
  SessionKind,
} from '@creativo/domains/identity/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  type OperationId,
  type OtpId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  IdentityError,
  type VerifyOtpError,
} from '@creativo/domains/identity/errors';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Collections, QueryOp } from '@creativo/domains/contracts/entities';
import { IdentifierChannel } from '@creativo/domains/identity/primitives';
import type { Otp, User } from '@creativo/domains/identity/entities';
import type {
  AuthAdminPorts,
  AuthUserLookupPorts,
  OtpCryptoPorts,
} from '@creativo/domains/identity/ports';
import type {
  ClockPorts,
  CommitPorts,
  Hash,
  HashPorts,
  ReadTx,
  TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import { AuditSystem } from '@creativo/domains/governance/audit';
import { IdentityAuditSystem } from '@creativo/domains/governance/systems';
import {
  type OtpAttempt,
  OtpSystem,
  RegistrationSystem,
} from '@creativo/domains/identity/systems';
import { runWithCreateRetry } from '@creativo/domains/customers/pipelines';
import {
  type ContactRecoveryPorts,
  readContactLock,
  recoverContact,
} from './contact-recovery.pipeline';

/**
 * `verifyOtp` — a typed code against its challenge, and the session it
 * signs into (blueprint §4.1; identity flip (2), F2-9): today's
 * `VerifyOtpUseCase` and the `verifyOtpChallenge` handler, as two
 * transactions around the account lookup.
 *
 * - **tx 1 — the attempt.** `otps/{otpId}` is read inside the transaction,
 *   the typed code is hashed and compared in the read half (`codeMatches`,
 *   constant time), and `OtpSystem.attempt` decides. The decision ALWAYS
 *   answers ok with its plan — `attemptCount` on a wrong code,
 *   `consumedAtUtcMs` on success, nothing for a consumed, expired or locked
 *   challenge — and the verdict rides beside it, so a wrong code's
 *   increment COMMITS and the refusal is answered after (a `Result.err`
 *   from decide would write nothing and silently disable the lock-out).
 *   Root-key `Update`s only: the expiry (and so `purgeAt`) never moves.
 *   Each state change carries its audit row in the same plan
 *   (audit-hardening Phase 3, P3-DEP-7): the consumption
 *   `IDENTITY_OTP_VERIFIED`, a recorded wrong code `IDENTITY_OTP_REFUSED`
 *   (`WRONG_CODE`, or `LOCKED_OUT` when it exhausts the challenge —
 *   `OtpSystem.refusalReasonOf`), keyed by the challenge and its attempt
 *   count, no operation id (P3-L-20); a refusal that changes nothing
 *   (expired, consumed, locked, not found) plans no row (P3-L-2).
 *   A correct login code also pins its sole destination owner in this
 *   snapshot. A concurrent transfer cannot redirect an in-flight sign-in.
 * - **tx 2 — a new identity only.** The Auth user is provisioned for the
 *   destination; when Auth refuses because one already holds it (the
 *   first-verification race, or an orphan Auth user), that uid is resolved
 *   (`findAuthUserByDestination`). `users/{uid}` is read inside the
 *   transaction and `RegistrationSystem.adoptStub` decides for EVERY uid:
 *   absent → the flat `PROVISIONED` stub is created; a `PROVISIONED` stub of
 *   this same contact → no write; `REGISTERED`, or another contact →
 *   `IDENTITY_OTP_ACCOUNT_CONFLICT`, nothing written (never a sign-in into
 *   someone else's account). A stub `Create` that loses its race at commit
 *   (`ALREADY_EXISTS`) re-runs tx 2 ONCE (`runWithCreateRetry`), which
 *   re-reads the winner's stub and plans no write; a second conflict is the
 *   answer. A NEW session minted from the in-transaction body.
 *
 * The claims always come from the account the session signs into — the
 * stored roles once registered (an out-of-band staff grant reaches the
 * token), plain `client` for a registered account with none, onboarding
 * before that (`RegistrationSystem.claimsFor`) — and the tenant from the
 * challenge.
 *
 * - **The session row** (P3-RU-12, P3-L-3). After a successful mint and
 *   BEFORE the answer, one more commit rechecks ownership, revision
 *   and roles against the signed snapshot, then creates
 *   `IDENTITY_SESSION_ISSUED` on the account's timeline, keyed by the
 *   consumed challenge and naming the call's operation id: the row exists
 *   iff the token was answered. A failed mint plans no row; a failed row
 *   commit answers the store failure and the token is never answered.
 */

export type VerifyOtpPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  OtpCryptoPorts &
  AuthUserLookupPorts &
  AuthAdminPorts &
  TelemetryPorts;

export type VerifyOtpCommand = {
  readonly otpId: OtpId;
  readonly code: OtpCode;
  /**
   * The call's transport operation id (WS-4.1, RU-21) — optional on the
   * wire: absent or malformed is `null`, never refused. Only the session
   * row names it (the caller has proved the destination by then); the
   * pre-session rows never do (P3-L-20).
   */
  readonly operationId: OperationId | null;
};

/** A correct challenge pins its destination and the accounts holding it at consumption. */
type AttemptRead = {
  readonly attempt: OtpAttempt;
  readonly destination: ParsedIdentifier | null;
  readonly owners: readonly User[];
  readonly pendingTransfer: boolean;
} | null;

/** What tx 1 decided: the verdict, answered after the commit, and the plan that commits regardless. */
type AttemptDecision = {
  readonly verdict: Result<Otp, IdentityError>;
  readonly destination: ParsedIdentifier | null;
  readonly owners: readonly User[];
  readonly pendingTransfer: boolean;
  readonly writes: readonly WriteOp[];
};

/** What tx 2 decided: the account the session signs into, and the stub `Create` when it was absent. */
type AdoptionDecision = {
  readonly user: User;
  readonly writes: readonly WriteOp[];
};

/**
 * The root-key `Update` an attempt's write implies: the consumption stamp
 * on success, the recorded wrong code otherwise — never a `Set`, so the
 * expiry (and its `purgeAt`) is never re-stamped.
 */
function attemptWrites(otpId: OtpId, attempt: OtpAttempt): readonly WriteOp[] {
  if (attempt.write === null) return [];
  const path = [Collections.Otps, otpId];
  return attempt.result.ok
    ? [WriteOp.update(path, { consumedAtUtcMs: attempt.write.consumedAtUtcMs })]
    : [WriteOp.update(path, { attemptCount: attempt.write.attemptCount })];
}

/**
 * The audit row an attempt's state change carries (P3-DEP-7): the
 * consumed challenge's `IDENTITY_OTP_VERIFIED`, a recorded wrong code's
 * `IDENTITY_OTP_REFUSED` with `OtpSystem.refusalReasonOf`'s reason, and no
 * row for an attempt that changed nothing.
 */
function attemptRows(
  attempt: OtpAttempt,
  nowUtcMs: UtcEpochMs,
  hash: Hash,
): readonly WriteOp[] {
  if (attempt.result.ok) {
    return AuditSystem.createsOf(
      [IdentityAuditSystem.planOtpVerified(attempt.result.value)],
      hash,
    );
  }
  const reason = OtpSystem.refusalReasonOf(attempt);
  if (reason === null || attempt.write === null) return [];
  return AuditSystem.createsOf(
    [IdentityAuditSystem.planOtpRefused(attempt.write, reason, nowUtcMs)],
    hash,
  );
}

/** A single indexed field, at most two rows. A shared destination never selects a winner. */
function ownersOf(
  tx: ReadTx,
  destination: ParsedIdentifier,
): Promise<readonly User[]> {
  const field =
    destination.identifierChannel === IdentifierChannel.Phone
      ? 'phone'
      : 'email';
  return tx.query<User>({
    collection: [Collections.Users],
    where: [{ field, op: QueryOp.Eq, value: destination.identifier }],
    orderBy: [],
    limit: 2,
  });
}

export const verifyOtp =
  (ports: VerifyOtpPorts, recovery?: ContactRecoveryPorts) =>
  async (
    cmd: VerifyOtpCommand,
  ): Promise<Result<IdentityCall.VerifyOtpAnswer, VerifyOtpError>> => {
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();

    // ── tx 1: the attempt ────────────────────────────────────────────────
    const attempted = await ports.commit(
      async (tx): Promise<AttemptRead> => {
        const otp = await tx.get<Otp>([Collections.Otps, cmd.otpId]);
        // A transfer proof cannot be consumed, guessed or exchanged for a login.
        if (otp === null || otp.otpPurpose !== OtpPurpose.Login) return null;
        const attempt = OtpSystem.attempt(
          otp,
          ports.otpCrypto.codeMatches(cmd.code, otp.salt, otp.codeHash),
          nowUtcMs,
        );
        if (
          !attempt.result.ok ||
          (otp.otpDestinationType !== OtpDestinationType.Sms &&
            otp.otpDestinationType !== OtpDestinationType.Email)
        ) {
          return {
            attempt,
            destination: null,
            owners: [],
            pendingTransfer: false,
          };
        }
        const parsed = ParsedIdentifier.parse(
          ParsedIdentifier.channelOfDestination(otp.otpDestinationType),
          otp.destination,
          PhoneSystem.parseContactPhone,
        );
        const owners = parsed.ok ? await ownersOf(tx, parsed.value) : [];
        const owner = owners[0];
        return {
          attempt,
          destination: parsed.ok ? parsed.value : null,
          owners,
          pendingTransfer:
            owners.length === 1 &&
            owner !== undefined &&
            (await readContactLock(tx, owner.id)) !== null,
        };
      },
      (read): Result<AttemptDecision, never> => {
        if (read === null) {
          return Result.ok({
            verdict: Result.err(IdentityError.otpNotFound()),
            destination: null,
            owners: [],
            pendingTransfer: false,
            writes: [],
          });
        }
        const { attempt, destination, owners } = read;
        return Result.ok({
          verdict: attempt.result,
          pendingTransfer: read.pendingTransfer,
          destination,
          owners,
          writes: [
            ...attemptWrites(cmd.otpId, attempt),
            ...attemptRows(attempt, nowUtcMs, ports.hash),
          ],
        });
      },
    );
    if (!attempted.ok) return attempted;
    const verdict = attempted.value.verdict;
    if (!verdict.ok) return verdict;
    const otp = verdict.value;

    // ── outside: the destination and the account holding it ────────────
    const { destination, owners, pendingTransfer } = attempted.value;
    if (destination === null) {
      return Result.err(IdentityError.otpDestinationCorrupted());
    }
    const found = owners[0];

    let user: User;
    let sessionKind: SessionKind;
    if (found !== undefined) {
      if (!RegistrationSystem.mayIssueSession(found, owners, destination)) {
        return Result.err(IdentityError.otpAccountConflict());
      }
      if (pendingTransfer) {
        if (!recovery) return Result.err(IdentityError.otpAccountConflict());
        const recovered = await recoverContact(recovery)(found.id);
        if (!recovered.ok) return recovered;
      }
      const holder = await ports.findAuthUserByDestination(destination);
      if (!holder.ok) return holder;
      if (holder.value !== null && holder.value !== found.id) {
        return Result.err(IdentityError.otpAccountConflict());
      }
      user = found;
      sessionKind = SessionKind.Returning;
    } else {
      const resolved = await authUidFor(ports, destination);
      if (!resolved.ok) return resolved;
      const uid = resolved.value;

      // ── tx 2: the stub, created only when absent ─────────────────────
      const userPath = [Collections.Users, uid];
      const adopted = await runWithCreateRetry(
        () =>
          ports.commit(
            (tx) =>
              Promise.all([
                tx.get<User>(userPath),
                ownersOf(tx, destination),
                readContactLock(tx, uid),
              ]),
            ([stored, owners, lock]): Result<
              AdoptionDecision,
              IdentityError
            > => {
              if (lock !== null)
                return Result.err(IdentityError.otpAccountConflict());
              const decision = RegistrationSystem.adoptStub(
                stored,
                uid,
                destination,
                owners,
              );
              if (!decision.ok) return decision;
              const { id, ...body } = decision.value.user;
              return Result.ok({
                user: decision.value.user,
                writes: decision.value.createStub
                  ? [WriteOp.create([Collections.Users, id], body)]
                  : [],
              });
            },
          ),
        [Collections.Users],
      );
      if (!adopted.ok) {
        ports.log('warn', LogEvent.OtpVerifyAdoptionRefused, {
          uid,
          errorCode: adopted.error.errorCode,
        });
        return adopted;
      }
      user = adopted.value.user;
      sessionKind = SessionKind.New;
    }

    const token = await ports.mintCustomToken(
      user.id,
      RegistrationSystem.claimsFor(
        user.registrationState,
        user.roles,
        otp.tenantId,
        user.sessionRevision,
      ),
    );
    if (!token.ok) return token;

    // ── the session row: after the mint, before the answer (P3-RU-12) ───
    const issued = await ports.commit(
      (tx) =>
        Promise.all([ownersOf(tx, destination), readContactLock(tx, user.id)]),
      ([fresh, lock]): Result<
        { readonly writes: readonly WriteOp[] },
        IdentityError
      > => {
        if (
          lock !== null ||
          !RegistrationSystem.mayIssueSession(user, fresh, destination)
        ) {
          return Result.err(IdentityError.otpAccountConflict());
        }
        return Result.ok({
          writes: AuditSystem.createsOf(
            [
              IdentityAuditSystem.planSessionIssued(
                otp,
                user.id,
                sessionKind,
                cmd.operationId,
                nowUtcMs,
              ),
            ],
            ports.hash,
          ),
        });
      },
    );
    if (!issued.ok) return issued;
    return Result.ok({ sessionKind, customToken: token.value });
  };

/**
 * The Auth uid of a destination no account holds: a new Auth user, or —
 * when Auth already holds the destination (the race's winner, an orphan) —
 * that user. Nobody found after the refusal (deleted in between) is an Auth
 * failure, as any provisioning failure is today.
 */
async function authUidFor(
  ports: AuthAdminPorts & AuthUserLookupPorts,
  destination: ParsedIdentifier,
): Promise<Result<UserId, PipelineError>> {
  const provisioned = await ports.provisionAuthUser(destination);
  if (!provisioned.ok) return provisioned;
  if (provisioned.value !== null) return Result.ok(provisioned.value);
  const held = await ports.findAuthUserByDestination(destination);
  if (!held.ok) return held;
  return held.value === null
    ? Result.err(PipelineError.bare(PipelineErrorCode.Unknown))
    : Result.ok(held.value);
}
