import { describe, expect, it } from 'vitest';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  AuditAction,
  AuditTargetRef,
  ErasureLifecycle,
} from '@creativo/domains/governance/components';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import { PrivacyError } from '@creativo/domains/governance/errors';
import {
  AuditEntryId,
  AuditResourceId,
  CustomerId,
  OperationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  auditRowsOf,
  customerOf,
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  fixtureHash,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { customerFixture } from '@creativo/domains/identity/testing';
import { AuditSystem } from '@creativo/domains/governance/audit';
import { type ConsentAct, PhotoConsentSystem } from './photo-consent.system';

/*
 * A client's answer to "may the shop show photos of my visits?"
 * (`docs/designs/catalogue-editor.md` «Gallery»): whose record a caller
 * answers for, and the ONE update and ONE row recording it writes.
 */

const CLIENT = FIXTURE_IDS.client;
const RECORD = FIXTURE_IDS.customer;
const STAFF_USER = UserId.of('u-desk');
const OTHER_RECORD = CustomerId.of('cus_other');
const OP = OperationId.of('op-consent-0001');
const NOW = FIXTURE_NOW_UTC_MS;
const EARLIER = UtcEpochMs.plusMs(NOW, -86_400_000);

const clientAct: ConsentAct = {
  actor: Actor.forCaller(CLIENT, [Role.Client]),
  operationId: OP,
  nowUtcMs: NOW,
};

describe('PhotoConsentSystem.reachOf — whose record the caller answers for', () => {
  it('naming none: the caller’s OWN record, derived from the account, recorded as the client’s — whatever their roles', () => {
    for (const roles of [[], [Role.Client], [Role.Barber]]) {
      expect(
        unwrapOk(PhotoConsentSystem.reachOf(CLIENT, roles, null, customerOf)),
      ).toEqual({
        customerId: customerOf(CLIENT),
        photoConsentSource: PhotoConsentSource.Client,
      });
    }
  });

  it('naming one: a role that works the book, recorded as staff’s', () => {
    for (const role of [
      Role.Barber,
      Role.Receptionist,
      Role.Admin,
      Role.Sysadmin,
    ]) {
      expect(
        unwrapOk(
          PhotoConsentSystem.reachOf(
            STAFF_USER,
            [role],
            OTHER_RECORD,
            customerOf,
          ),
        ),
      ).toEqual({
        customerId: OTHER_RECORD,
        photoConsentSource: PhotoConsentSource.Staff,
      });
    }
  });

  it('naming one without such a role — a client, a content editor, no role — is forbidden', () => {
    for (const roles of [[], [Role.Client], [Role.ContentManager], ['owner']]) {
      expect(
        unwrapErr(
          PhotoConsentSystem.reachOf(CLIENT, roles, OTHER_RECORD, customerOf),
        ),
      ).toEqual(PrivacyError.forbidden());
    }
    // Naming their OWN record is still naming one: the book's rule applies.
    expect(
      PhotoConsentSystem.reachOf(CLIENT, [Role.Client], RECORD, customerOf).ok,
    ).toBe(false);
  });
});

describe('PhotoConsentSystem.planSet', () => {
  it('a yes: ONE update of the three consent fields stamped with the act, and ONE PRIVACY_PHOTO_CONSENT_SET row', () => {
    const writes = unwrapOk(
      PhotoConsentSystem.planSet(
        customerFixture(),
        RECORD,
        PhotoConsent.Granted,
        PhotoConsentSource.Client,
        clientAct,
        fixtureHash,
      ),
    );
    expect(writes).toHaveLength(2);
    expect(writes[0]).toEqual(
      WriteOp.update([Collections.Customers, RECORD], {
        photoConsent: PhotoConsent.Granted,
        photoConsentAtUtcMs: NOW,
        photoConsentSource: PhotoConsentSource.Client,
        writeOperationId: OP,
      }),
    );
    const resourceId = AuditResourceId.forCustomer(RECORD);
    expect(auditRowsOf([writes])).toEqual([
      {
        id: AuditEntryId.of(
          fixtureHash(
            AuditSystem.rowBasis(
              AuditAction.PrivacyPhotoConsentSet,
              resourceId,
              RECORD,
              AuditSystem.changeKey.photoConsentSet(OP),
            ),
          ),
        ),
        recordedAtUtcMs: NOW,
        resourceId,
        auditOperationId: OP,
        ...clientAct.actor,
        auditAction: AuditAction.PrivacyPhotoConsentSet,
        photoConsentFrom: PhotoConsent.NotGiven,
        photoConsentTo: PhotoConsent.Granted,
        photoConsentBy: PhotoConsentSource.Client,
        ...AuditTargetRef.customer(RECORD),
      },
    ]);
  });

  it('a withdrawal by staff keeps when and by whom it was withdrawn', () => {
    const granted = customerFixture(
      CustomerPhotoConsent.recorded(
        PhotoConsent.Granted,
        EARLIER,
        PhotoConsentSource.Client,
      ),
    );
    const staffAct: ConsentAct = {
      actor: Actor.forCaller(STAFF_USER, [Role.Receptionist]),
      operationId: OP,
      nowUtcMs: NOW,
    };
    const writes = unwrapOk(
      PhotoConsentSystem.planSet(
        granted,
        RECORD,
        PhotoConsent.NotGiven,
        PhotoConsentSource.Staff,
        staffAct,
        fixtureHash,
      ),
    );
    expect(writes[0]).toMatchObject({
      fields: {
        photoConsent: PhotoConsent.NotGiven,
        photoConsentAtUtcMs: NOW,
        photoConsentSource: PhotoConsentSource.Staff,
      },
    });
    expect(auditRowsOf([writes])).toEqual([
      expect.objectContaining({
        photoConsentFrom: PhotoConsent.Granted,
        photoConsentTo: PhotoConsent.NotGiven,
        photoConsentBy: PhotoConsentSource.Staff,
        actorUserId: STAFF_USER,
      }),
    ]);
  });

  it('the answer the record already holds writes nothing — a replay, or the same answer twice', () => {
    for (const answer of CustomerPhotoConsent.ANSWERS) {
      const record = customerFixture(
        CustomerPhotoConsent.recorded(
          answer,
          EARLIER,
          PhotoConsentSource.Client,
        ),
      );
      expect(
        unwrapOk(
          PhotoConsentSystem.planSet(
            record,
            RECORD,
            answer,
            PhotoConsentSource.Staff,
            clientAct,
            fixtureHash,
          ),
        ),
      ).toEqual([]);
    }
  });

  it('another act is another row; the same act re-run is the same row', () => {
    const plan = (operationId: OperationId) =>
      PhotoConsentSystem.planSet(
        customerFixture(),
        RECORD,
        PhotoConsent.Granted,
        PhotoConsentSource.Client,
        { ...clientAct, operationId },
        fixtureHash,
      );
    const first = auditRowsOf([unwrapOk(plan(OP))]);
    expect(auditRowsOf([unwrapOk(plan(OP))])).toEqual(first);
    const other = auditRowsOf([
      unwrapOk(plan(OperationId.of('op-consent-0002'))),
    ]);
    expect(other[0]?.id).not.toBe(first[0]?.id);
  });

  it('a record that is not there, or under erasure, is refused — nobody is left to agree', () => {
    const answer = (record: Parameters<typeof PhotoConsentSystem.planSet>[0]) =>
      PhotoConsentSystem.planSet(
        record,
        RECORD,
        PhotoConsent.Granted,
        PhotoConsentSource.Client,
        clientAct,
        fixtureHash,
      );
    expect(unwrapErr(answer(null))).toEqual(PrivacyError.clientNotFound());
    const erasing = ErasureLifecycle.begin(EARLIER);
    for (const lifecycle of [
      erasing,
      ErasureLifecycle.complete(erasing, NOW),
    ]) {
      expect(unwrapErr(answer(customerFixture(lifecycle)))).toEqual(
        PrivacyError.photoConsentErased(),
      );
    }
    // Even a withdrawal: an erased record already says no.
    expect(
      unwrapErr(
        PhotoConsentSystem.planSet(
          customerFixture(erasing),
          RECORD,
          PhotoConsent.NotGiven,
          PhotoConsentSource.Staff,
          clientAct,
          fixtureHash,
        ),
      ),
    ).toEqual(PrivacyError.photoConsentErased());
  });
});

describe('PhotoConsentSystem — purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const record = deepFreeze(customerFixture());
    const act = deepFreeze(clientAct);
    const roles = deepFreeze([Role.Barber]);
    const run = () => ({
      reach: PhotoConsentSystem.reachOf(STAFF_USER, roles, RECORD, customerOf),
      own: PhotoConsentSystem.reachOf(CLIENT, roles, null, customerOf),
      plan: PhotoConsentSystem.planSet(
        record,
        RECORD,
        PhotoConsent.Granted,
        PhotoConsentSource.Staff,
        act,
        fixtureHash,
      ),
    });
    const once = run();
    expect(run()).toEqual(once);
    expect(record.photoConsent).toBe(PhotoConsent.NotGiven);
  });
});

describe('PhotoConsentSystem.staffAnswerOf — the card’s «Съгласи се лично»', () => {
  const erasing = ErasureLifecycle.begin(EARLIER);
  const unasked = customerFixture();
  const agreed = customerFixture(
    CustomerPhotoConsent.recorded(
      PhotoConsent.Granted,
      EARLIER,
      PhotoConsentSource.Client,
    ),
  );

  it('a role that works the book: a yes on a record that does not say yes, its withdrawal on one that does', () => {
    for (const roles of [
      [Role.Barber],
      [Role.Receptionist],
      [Role.Admin],
      [Role.Sysadmin],
    ]) {
      expect(
        PhotoConsentSystem.staffAnswerOf(roles, unasked),
        roles.join(),
      ).toBe(PhotoConsent.Granted);
      expect(
        PhotoConsentSystem.staffAnswerOf(roles, agreed),
        roles.join(),
      ).toBe(PhotoConsent.NotGiven);
    }
  });

  it('nobody else — a client, a content editor, no role at all', () => {
    for (const roles of [[], [Role.Client], [Role.ContentManager]]) {
      expect(
        PhotoConsentSystem.staffAnswerOf(roles, unasked),
        roles.join(),
      ).toBeNull();
    }
  });

  it('never on a record being erased or erased — `planSet` would refuse it', () => {
    for (const erasure of [erasing, ErasureLifecycle.complete(erasing, NOW)]) {
      expect(
        PhotoConsentSystem.staffAnswerOf([Role.Admin], {
          ...agreed,
          ...erasure,
        }),
        erasure.erasureStatus,
      ).toBeNull();
    }
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const roles = deepFreeze([Role.Barber]);
    const record = deepFreeze(customerFixture());
    const once = PhotoConsentSystem.staffAnswerOf(roles, record);
    expect(PhotoConsentSystem.staffAnswerOf(roles, record)).toBe(once);
  });
});
