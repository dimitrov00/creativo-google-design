import {
  AuthStrategyKind,
  type OtpDestinationType,
  OtpPurpose,
  ParsedIdentifier,
} from '@creativo/domains/identity/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  type OperationId,
  type OtpId,
  Result,
} from '@creativo/domains/foundation/primitives';
import {
  IdentityError,
  type RequestOtpError,
} from '@creativo/domains/identity/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  AuthDeploymentPorts,
  OtpCryptoPorts,
  OtpDeliveryPorts,
  OtpStorePorts,
  TenantPorts,
} from '@creativo/domains/identity/ports';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  IdPorts,
  TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import { AuditSystem } from '@creativo/domains/governance/audit';
import { IdentityAuditSystem } from '@creativo/domains/governance/systems';
import { OtpSystem } from '@creativo/domains/identity/systems';

/**
 * `requestOtp` — a new login challenge for a phone or an e-mail (blueprint
 * §4.1; identity flip (2), §3.2): the successor of the legacy
 * `RequestOtpUseCase` (deleted in Phase 4b) and the `requestOtpChallenge`
 * handler, as one sandwich whose only write is ONE commit with no reads
 * (the resend window and the day's allowance are the per-address limits,
 * the edge's bucket the ceiling over all; a lost race costs one extra
 * code).
 *
 * The order is frozen, refusal by refusal: (1) the deployment's ONE
 * challenge channel (`OtpSystem.channelAccepts`; a magic-link deployment
 * issues no codes at all) → `IDENTITY_OTP_CHANNEL_MISMATCH`; (2) the
 * destination parsed on that channel (an e-mail through `Email.parse`, a
 * phone through `PhoneSystem.parse` with no default country — the kernel's
 * rule) → `IDENTITY_IDENTIFIER_INVALID`; (3) the open challenges of the
 * PARSED destination created inside the day's window (`loadOpenOtps`,
 * index #10, from `OtpSystem.dailyWindowStartUtcMs`), judged by
 * `OtpSystem.issueRefusal`: the day's allowance spent →
 * `IDENTITY_OTP_DAILY_LIMIT` (2026-11-17, the real sender's limit per
 * inbox), else a challenge inside the resend window →
 * `IDENTITY_OTP_RATE_LIMITED`, carrying the seconds left on that window
 * (OR-9) so the code step restarts its countdown instead of showing a dead
 * end; (4) the tenant;
 * then the challenge is issued with the strategy's own
 * `ttlMinutes`/`maxAttempts`, saved and sent. It is saved by ONE commit
 * (audit-hardening Phase 3, P3-RU-6, P3-DEP-6): the whole-body `Set` of
 * `otps/{id}` (the transaction adapter stamps its `purgeAt` TTL) and the
 * `IDENTITY_OTP_REQUESTED` audit row (`IdentityAuditSystem.planOtpRequested`
 * — ids and tags only, never the destination, the code hash or the salt;
 * keyed by the fresh challenge id, no operation id, P3-L-20), so the row
 * lands with the challenge or not at all; a commit failure is answered as
 * the store failure, nothing sent. A refusal before the issue (channel,
 * identifier, resend window, tenant) commits nothing and plans no row
 * (P3-L-2). A send failure is answered as such — the saved challenge and
 * its row stay, as the challenge always has — and so is the deployed
 * sender's refusal
 * (`IDENTITY_OTP_SEND_UNAVAILABLE`: an unconfigured sender, or a channel it
 * does not carry), passed through unchanged so the edge words it as its
 * own code. The save and both limits still come BEFORE the send: sending
 * first would let a failed send escape the count, and the limits exist to
 * bound what reaches the provider.
 *
 * The stored `destination` is the PARSED identifier — the lower-cased
 * e-mail, the E.164 phone — the very value the probe queries
 * (2026-11-17). Until then the trimmed raw text was stored (F2-10), so a
 * client that sent «Ana@Mail.com» was never found by its own throttle, and
 * the erasure missed such a challenge; `verifyOtp` re-parses the stored
 * value, which a canonical one always passes.
 *
 * The call's transport operation id rides on the command (RU-21, read by
 * the decoder, never refused) but reaches no row: the caller is not signed
 * in, the id is text it chose, and `auditLog` is permanent (P3-L-20) — the
 * edge's outcome line carries it as the join key.
 *
 * The raw code is answered to the edge (never stored) so the callable can
 * echo it under the emulator only (`devCode`); production never forwards it.
 */

export type RequestOtpPorts = TenantPorts &
  OtpStorePorts &
  OtpDeliveryPorts &
  OtpCryptoPorts &
  AuthDeploymentPorts &
  CommitPorts &
  ClockPorts &
  HashPorts &
  IdPorts &
  TelemetryPorts;

export type RequestOtpCommand = {
  /** The channel the caller asked for — `'phone'` → `SMS`, anything else → `EMAIL` (the decoder never refuses it). */
  readonly otpDestinationType: OtpDestinationType;
  /**
   * The payload's `value` as sent — the decoder refused it only when blank.
   * Parsed here on the asked channel (the stated Law 7.4 exception: its
   * refusal must follow the channel check); the stored `destination` is
   * that parse.
   */
  readonly rawDestination: string;
  /**
   * The call's transport operation id (WS-4.1, RU-21) — optional on the
   * wire: absent or malformed is `null`, never refused. It reaches no row
   * (P3-L-20): the edge's outcome line is its join key.
   */
  readonly operationId: OperationId | null;
};

export type RequestOtpAnswer = {
  readonly otpId: OtpId;
  /** The code drawn for this challenge — for the emulator's `devCode` only. */
  readonly rawCode: string;
};

export const requestOtp =
  (ports: RequestOtpPorts) =>
  async (
    cmd: RequestOtpCommand,
  ): Promise<Result<RequestOtpAnswer, RequestOtpError>> => {
    const strategy = ports.authDeployment.strategy;
    const identifierChannel = ParsedIdentifier.channelOfDestination(
      cmd.otpDestinationType,
    );
    // The `EmailLink` clause never changes the verdict (`channelAccepts`
    // already refuses it); it narrows the strategy to an OTP one, whose
    // policy carries `maxAttempts`.
    if (
      !OtpSystem.channelAccepts(strategy, cmd.otpDestinationType) ||
      strategy.authStrategyKind === AuthStrategyKind.EmailLink
    ) {
      return Result.err(
        IdentityError.otpChannelMismatch(
          identifierChannel,
          strategy.authStrategyKind,
        ),
      );
    }

    const parsed = ParsedIdentifier.parse(
      identifierChannel,
      cmd.rawDestination,
      PhoneSystem.parseContactPhone,
    );
    if (!parsed.ok) return parsed;

    const nowUtcMs = ports.nowUtcMs();
    const open = await ports.loadOpenOtps(
      parsed.value.identifier,
      OtpSystem.dailyWindowStartUtcMs(nowUtcMs),
    );
    if (!open.ok) return open;
    const refusal = OtpSystem.issueRefusal(open.value, nowUtcMs);
    if (refusal !== null) return Result.err(refusal);

    const tenant = await ports.loadTenant();
    if (!tenant.ok) return tenant;

    const rawCode = ports.otpCrypto.nextCode();
    const salt = ports.otpCrypto.nextSalt();
    const otp = OtpSystem.issue(
      {
        tenantId: tenant.value,
        destination: parsed.value.identifier,
        otpDestinationType: cmd.otpDestinationType,
        otpPurpose: OtpPurpose.Login,
        // The narrowed OTP strategy's own policy — the numbers the client
        // reads off the same deployment, never a local copy.
        ttlMinutes: strategy.policy.ttlMinutes,
        maxAttempts: strategy.policy.maxAttempts,
      },
      { codeHash: ports.otpCrypto.hashCode(rawCode, salt), salt },
      nowUtcMs,
      ports.nextId,
    );

    // The challenge and its row, in ONE commit with no reads (P3-RU-6):
    // both land or neither does, and the send comes after (RU-3's order).
    const { id, ...body } = otp;
    const saved = await ports.commit(
      async () => null,
      (): Result<{ readonly writes: readonly WriteOp[] }, never> =>
        Result.ok({
          writes: [
            WriteOp.set([Collections.Otps, id], body),
            ...AuditSystem.createsOf(
              [IdentityAuditSystem.planOtpRequested(otp)],
              ports.hash,
            ),
          ],
        }),
    );
    if (!saved.ok) return saved;

    const sent = await ports.sendOtp(parsed.value, rawCode);
    if (!sent.ok) {
      ports.log('warn', LogEvent.OtpSendFailed, {
        otpId: otp.id,
        errorCode: sent.error.errorCode,
      });
      return sent;
    }

    return Result.ok({ otpId: otp.id, rawCode });
  };
