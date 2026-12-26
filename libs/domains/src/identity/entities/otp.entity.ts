import type {
  Identifier,
  OtpDestinationType,
  OtpPurpose,
} from '@creativo/domains/identity/components';
import type {
  OtpId,
  TenantId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * An in-flight (or resolved) one-time-code challenge — `otps/{id}`, flat
 * (Law 6; flatten-spec §3.7). The document body is this type minus `id`,
 * byte for byte: `*UtcMs` epoch stamps and SCREAMING_SNAKE tags, written
 * by `requestOtp`'s commit (a whole-body `Set` beside its
 * `IDENTITY_OTP_REQUESTED` audit row) and the `verifyOtp` transaction's
 * root-key `Update`s. No audit row ever copies `destination`, `codeHash`
 * or `salt` (R36 / T5: `IdentityAuditSystem` picks its fields explicitly).
 *
 * `destination` is the identifier value as a scalar (the payload text,
 * trimmed — F2-10) — index #10 (`destination, consumedAtUtcMs,
 * createdAtUtcMs`) and the open-window probe query it — and
 * `otpDestinationType` says which channel.
 * The code itself is never stored: only `codeHash` and its `salt`, computed
 * by the `OtpCrypto` port. Every instant is a lifecycle stamp (`*UtcMs`): an
 * OTP has no location, so no shop clock (flatten-spec F-5). `purgeAt`
 * (= `expiresAtUtcMs` + 24 h, a TTL Timestamp) is adapter-stamped at the
 * document root and is not an entity field.
 */
export type Otp = {
  readonly id: OtpId;
  readonly tenantId: TenantId;
  readonly destination: Identifier;
  readonly otpDestinationType: OtpDestinationType;
  readonly otpPurpose: OtpPurpose;
  readonly codeHash: string;
  readonly salt: string;
  readonly expiresAtUtcMs: UtcEpochMs;
  /** Wrong codes recorded so far (`OtpSystem.recordAttempt`). */
  readonly attemptCount: number;
  /** The lock-out threshold, stored per challenge. */
  readonly maxAttempts: number;
  /** When the challenge was used; `null` while open. */
  readonly consumedAtUtcMs: UtcEpochMs | null;
  readonly createdAtUtcMs: UtcEpochMs;
};
