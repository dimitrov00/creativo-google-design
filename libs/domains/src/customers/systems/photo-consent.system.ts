import { type Actor, Roles } from '@creativo/domains/identity/components';
import {
  AuditAction,
  AuditContext,
  AuditTargetRef,
  type ErasureLifecycle,
  ErasureStatus,
} from '@creativo/domains/governance/components';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import {
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import {
  AuditResourceId,
  type CustomerId,
  type OperationId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { PrivacyError } from '@creativo/domains/governance/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import { AuditSystem } from '@creativo/domains/governance/audit';

/** Whose record an answer goes on, and who is recording it. */
export type ConsentReach = {
  /** The record the answer goes on. */
  readonly customerId: CustomerId;
  /** Who records it: the client for their own record, staff for one they name. */
  readonly photoConsentSource: PhotoConsentSource;
};

/** The act's facts: who records it, its name and its clock. */
export type ConsentAct = {
  readonly actor: Actor;
  readonly operationId: OperationId;
  readonly nowUtcMs: UtcEpochMs;
};

/**
 * PhotoConsentSystem — a client's answer to "may the shop show photos of
 * my visits?", recorded on their client record (`CustomerPhotoConsent`,
 * `setPhotoConsent`, `docs/designs/catalogue-editor.md` «Gallery»): whose
 * record a caller may answer for, and what recording the answer writes.
 * Pure: the pipeline reads and commits; publishing or taking back the
 * client's gallery photos follows on the record's trigger
 * (`ServicePhotoSystem.consentHolds`).
 */
export const PhotoConsentSystem = {
  /**
   * Whose record the caller answers for:
   *
   * - naming no record (`null`), their OWN — the record derived from their
   *   account (`CustomerId.forUser`), recorded as the client's;
   * - naming one, a record staff look after: a role that works the book
   *   (`Roles.mayBook` — the client card's readers), recorded as staff's,
   *   told in person; anyone else is `PRIVACY_FORBIDDEN`.
   */
  reachOf(
    callerUserId: UserId,
    storedRoles: readonly string[],
    named: CustomerId | null,
    ownRecordOf: (userId: UserId) => CustomerId,
  ): Result<ConsentReach, PrivacyError> {
    if (named === null) {
      return Result.ok({
        customerId: ownRecordOf(callerUserId),
        photoConsentSource: PhotoConsentSource.Client,
      });
    }
    return Roles.mayBook(storedRoles)
      ? Result.ok({
          customerId: named,
          photoConsentSource: PhotoConsentSource.Staff,
        })
      : Result.err(PrivacyError.forbidden());
  },

  /**
   * The answer staff holding `storedRoles` may record on `record`, told in
   * person — a yes's withdrawal on a record that says yes, else a yes — or
   * `null`, none: only a role {@link reachOf} admits for a named record
   * (`Roles.mayBook`), and never on a record {@link planSet} refuses as
   * erased. The client card offers exactly this act.
   */
  staffAnswerOf(
    storedRoles: readonly string[],
    record: CustomerPhotoConsent & ErasureLifecycle,
  ): PhotoConsent | null {
    if (
      !Roles.mayBook(storedRoles) ||
      record.erasureStatus !== ErasureStatus.None
    ) {
      return null;
    }
    return CustomerPhotoConsent.isGranted(record)
      ? PhotoConsent.NotGiven
      : PhotoConsent.Granted;
  },

  /**
   * What recording `answer` on the STORED record writes: a record that is
   * not there is `PRIVACY_CLIENT_NOT_FOUND`; one being erased or erased is
   * `PRIVACY_PHOTO_CONSENT_ERASED` (nobody is left to agree). A record that
   * already says `answer` writes nothing — this act's replay, or the same
   * answer twice. Else ONE update of its consent fields, stamped with the
   * act (`writeOperationId`), and ONE `PRIVACY_PHOTO_CONSENT_SET` row —
   * the answer before and after and who recorded it, credited to the
   * caller, targeting the record.
   */
  planSet(
    record: Customer | null,
    customerId: CustomerId,
    answer: PhotoConsent,
    source: PhotoConsentSource,
    act: ConsentAct,
    hash: (input: string) => string,
  ): Result<readonly WriteOp[], PrivacyError> {
    if (record === null) return Result.err(PrivacyError.clientNotFound());
    if (record.erasureStatus !== ErasureStatus.None) {
      return Result.err(PrivacyError.photoConsentErased());
    }
    if (record.photoConsent === answer) return Result.ok([]);
    const resourceId = AuditResourceId.forCustomer(customerId);
    return Result.ok([
      WriteOp.update([Collections.Customers, customerId], {
        ...CustomerPhotoConsent.recorded(answer, act.nowUtcMs, source),
        ...WriteProvenance.of(act.operationId),
      }),
      ...AuditSystem.createsOf(
        [
          {
            row: {
              recordedAtUtcMs: act.nowUtcMs,
              resourceId,
              auditOperationId: act.operationId,
              ...act.actor,
              ...AuditContext.photoConsentSet(
                record.photoConsent,
                answer,
                source,
              ),
              ...AuditTargetRef.customer(customerId),
            },
            idBasis: AuditSystem.rowBasis(
              AuditAction.PrivacyPhotoConsentSet,
              resourceId,
              customerId,
              AuditSystem.changeKey.photoConsentSet(act.operationId),
            ),
          },
        ],
        hash,
      ),
    ]);
  },
} as const;
