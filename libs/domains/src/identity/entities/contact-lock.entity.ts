import type {
  OtpId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * One server-only rollback marker per uid. Independent of challenge TTL:
 * it must survive until both stores agree. The two digests bind this exact
 * pair to the proof, without persisting an extra address or login secret.
 */
export type ContactLock = {
  readonly id: UserId;
  readonly currentId: OtpId;
  readonly previousRevision: OtpId | null;
  readonly currentDigest: string;
  readonly replacementDigest: string;
  readonly reservedAtUtcMs: UtcEpochMs;
  readonly recoveryAtUtcMs: UtcEpochMs | null;
};
