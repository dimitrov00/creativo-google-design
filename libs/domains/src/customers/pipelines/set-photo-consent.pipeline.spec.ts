import { describe, expect, it } from 'vitest';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import {
  AuditAction,
  ErasureLifecycle,
} from '@creativo/domains/governance/components';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { AccessErrorCode } from '@creativo/domains/identity/errors';
import { PrivacyError } from '@creativo/domains/governance/errors';
import {
  CustomerId,
  OperationId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Customer } from '@creativo/domains/customers/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  auditRowsOf,
  bodyOf,
  customerOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
} from '@creativo/domains/contracts/testing';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  type SetPhotoConsentCommand,
  setPhotoConsent,
} from './set-photo-consent.pipeline';

/*
 * `setPhotoConsent`: the session gate, then ONE commit that reads the
 * caller's stored account and the record, decides whose record the caller
 * answers for (their own, or — staff working the book — the one they
 * name), and writes the record's three consent fields beside ONE
 * `PRIVACY_PHOTO_CONSENT_SET` row.
 */

const CLIENT = FIXTURE_IDS.client;
const RECORD = FIXTURE_IDS.customer;
const DESK = UserId.of('u-desk');
const OP = OperationId.of('op-consent-0001');

const STORED_CLIENT: User = registeredUserFixture({ id: CLIENT });
const STORED_DESK: User = registeredUserFixture({
  id: DESK,
  roles: [Role.Receptionist],
});

function rig(
  users: readonly User[] = [STORED_CLIENT, STORED_DESK],
  records: readonly Customer[] = [customerFixture()],
) {
  const store = memoryStore([
    ...users.map((user) => ({
      path: [Collections.Users, user.id],
      body: bodyOf(user),
    })),
    ...records.map((record) => ({
      path: [Collections.Customers, record.id],
      body: bodyOf(record),
    })),
  ]);
  const tx = memoryTxPorts(store);
  return { store, tx, run: setPhotoConsent(tx) };
}

const own = (
  photoConsent: PhotoConsent,
  extra: Partial<SetPhotoConsentCommand> = {},
): SetPhotoConsentCommand => ({
  callerUserId: CLIENT,
  callerRoles: [Role.Client],
  customerId: null,
  photoConsent,
  operationId: OP,
  ...extra,
});

const byDesk = (
  photoConsent: PhotoConsent,
  extra: Partial<SetPhotoConsentCommand> = {},
): SetPhotoConsentCommand =>
  own(photoConsent, {
    callerUserId: DESK,
    callerRoles: [Role.Receptionist],
    customerId: RECORD,
    ...extra,
  });

const storedRecord = (store: ReturnType<typeof rig>['store']) =>
  store.get(`${Collections.Customers}/${RECORD}`);

describe('setPhotoConsent', () => {
  it('a signed-out caller is refused before anything is read', async () => {
    const { tx, run } = rig();
    expect(
      unwrapErr(await run(own(PhotoConsent.Granted, { callerUserId: null }))),
    ).toEqual(PrivacyError.unauthenticated());
    expect(tx.transactions).toHaveLength(0);
  });

  it('a client answers for their OWN record — the three fields stamped with the act, ONE row, in one commit', async () => {
    const { store, tx, run } = rig();
    expect(await run(own(PhotoConsent.Granted))).toEqual(
      Result.ok({ photoConsent: PhotoConsent.Granted }),
    );
    expect(customerOf(CLIENT)).toBe(RECORD);
    expect(storedRecord(store)).toMatchObject({
      ...CustomerPhotoConsent.recorded(
        PhotoConsent.Granted,
        FIXTURE_NOW_UTC_MS,
        PhotoConsentSource.Client,
      ),
      writeOperationId: OP,
    });
    expect(tx.plans).toHaveLength(1);
    expect(auditRowsOf(tx.plans)).toEqual([
      expect.objectContaining({
        auditAction: AuditAction.PrivacyPhotoConsentSet,
        photoConsentFrom: PhotoConsent.NotGiven,
        photoConsentTo: PhotoConsent.Granted,
        photoConsentBy: PhotoConsentSource.Client,
        targetCustomerId: RECORD,
        auditOperationId: OP,
      }),
    ]);
  });

  it('the same answer again — a replay — writes nothing and answers it', async () => {
    const { tx, run } = rig();
    await run(own(PhotoConsent.Granted));
    expect(await run(own(PhotoConsent.Granted))).toEqual(
      Result.ok({ photoConsent: PhotoConsent.Granted }),
    );
    expect(tx.plans.map((plan) => plan.length > 0)).toEqual([true, false]);
    expect(auditRowsOf(tx.plans)).toHaveLength(1);
  });

  it('staff working the book answer for the record they name, recorded as staff’s', async () => {
    const granted = customerFixture(
      CustomerPhotoConsent.recorded(
        PhotoConsent.Granted,
        FIXTURE_NOW_UTC_MS,
        PhotoConsentSource.Client,
      ),
    );
    const { store, tx, run } = rig(undefined, [granted]);
    expect(await run(byDesk(PhotoConsent.NotGiven))).toEqual(
      Result.ok({ photoConsent: PhotoConsent.NotGiven }),
    );
    expect(storedRecord(store)).toMatchObject({
      photoConsent: PhotoConsent.NotGiven,
      photoConsentSource: PhotoConsentSource.Staff,
    });
    expect(auditRowsOf(tx.plans)).toEqual([
      expect.objectContaining({
        actorUserId: DESK,
        photoConsentFrom: PhotoConsent.Granted,
        photoConsentTo: PhotoConsent.NotGiven,
        photoConsentBy: PhotoConsentSource.Staff,
      }),
    ]);
  });

  it('naming a record: a client, a blocked account or no account is not staff; a content editor does not work the book', async () => {
    const blocked = registeredUserFixture({
      id: DESK,
      roles: [Role.Receptionist],
      ...AccountLifecycle.block(BlockReason.Manual, null),
    });
    const editor = registeredUserFixture({
      id: DESK,
      roles: [Role.ContentManager],
    });
    const cases: readonly [readonly User[], unknown][] = [
      [[STORED_CLIENT], { errorCode: AccessErrorCode.NotStaff }],
      [[blocked], { errorCode: AccessErrorCode.NotStaff }],
      [[], { errorCode: AccessErrorCode.NotStaff }],
      [[editor], PrivacyError.forbidden()],
    ];
    for (const [users, refusal] of cases) {
      const { store, tx, run } = rig(users);
      const caller = users[0]?.id ?? DESK;
      expect(
        unwrapErr(
          await run(byDesk(PhotoConsent.Granted, { callerUserId: caller })),
        ),
      ).toEqual(refusal);
      expect(tx.plans).toEqual([]);
      expect(storedRecord(store)).toMatchObject({
        photoConsent: PhotoConsent.NotGiven,
      });
    }
  });

  it('a record that is not there, or is under erasure, is refused — nothing written', async () => {
    const missing = rig(undefined, []);
    expect(
      unwrapErr(
        await missing.run(
          byDesk(PhotoConsent.Granted, {
            customerId: CustomerId.of('cus_nobody'),
          }),
        ),
      ),
    ).toEqual(PrivacyError.clientNotFound());
    expect(missing.tx.plans).toEqual([]);

    const erasing = rig(undefined, [
      customerFixture(ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS)),
    ]);
    expect(unwrapErr(await erasing.run(own(PhotoConsent.Granted)))).toEqual(
      PrivacyError.photoConsentErased(),
    );
    expect(erasing.tx.plans).toEqual([]);
  });
});
