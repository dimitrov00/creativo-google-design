import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteApp, getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';
import { Actor } from '@creativo/domains/identity/components';
import { CancellationReason } from '@creativo/domains/booking/components';
import {
  VoucherCode,
  VoucherLifecycle,
  type VoucherRedemption,
} from '@creativo/domains/loyalty/components';
import {
  Currency,
  GiftVoucherId,
  OperationId,
} from '@creativo/domains/foundation/primitives';
import { CancellationRefusalCode } from '@creativo/domains/booking/errors';
import type { GiftVoucher } from '@creativo/domains/loyalty/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import { cancelAppointment } from '@creativo/domains/booking/pipelines';
import { appointmentFixture, cents } from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  localDate,
  pinnedNowUtcMs,
  recordingTelemetry,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { sha256Hex } from '../adapters/crypto.adapter';
import { firestoreSettingsPorts } from '../adapters/firestore-settings.adapter';
import { firestoreCommitPlan } from '../adapters/firestore-tx.adapter';
import { bodyOf } from '../adapters/store-answer';

/**
 * A client's cancel against the REAL Firestore emulator (flip 1 §5.3): the
 * visit's variant transition — the old variant's fields DELETED — and the
 * gift voucher's restored balance commit in ONE transaction, or neither.
 *
 * Emulator-only by construction, on a demo project of its own.
 */
const PROJECT_ID = 'demo-functions-cancel';

const EMULATOR_HOST = (process.env['FIRESTORE_EMULATOR_HOST'] ??=
  '127.0.0.1:8080');
if (!EMULATOR_HOST.includes('127.0.0.1')) {
  throw new Error('Refusing to run outside the local emulators.');
}

const VOUCHER = GiftVoucherId.of('v-gift50');
const OPERATION = OperationId.of('cancel-operation-0123456789');
const PATH = `${Collections.Appointments}/${FIXTURE_IDS.appointment}`;
const VOUCHER_PATH = `${Collections.GiftVouchers}/${VOUCHER}`;

/** 20,00 € of the visit paid from a 50,00 € voucher, 10,00 € left on it. */
const LINE: VoucherRedemption = {
  voucherId: VOUCHER,
  code: VoucherCode.of('GIFT50'),
  amountCents: cents(2000),
  balanceAfterCents: cents(1000),
  currency: Currency.EUR,
  appliedAtUtcMs: utcMs('2026-09-27T10:00:00.000+03:00'),
  reversedAtUtcMs: null,
};

const voucher: GiftVoucher = {
  id: VOUCHER,
  code: VoucherCode.of('GIFT50'),
  initialValueCents: cents(5000),
  balanceCents: cents(1000),
  currency: Currency.EUR,
  issuedAtUtcMs: utcMs('2026-09-01T10:00:00.000+03:00'),
  expiresAtUtcMs: null,
  expiresLocalDate: null,
  issuedToCustomerId: null,
  holderUserId: null,
  ...VoucherLifecycle.active(),
};

describe('cancelAppointment (emulator)', () => {
  let db: Firestore;

  beforeAll(() => {
    const app =
      getApps().find((a) => a.name === PROJECT_ID) ??
      initializeApp({ projectId: PROJECT_ID }, PROJECT_ID);
    db = getFirestore(app);
  });

  afterAll(async () => {
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  beforeEach(async () => {
    await fetch(
      `http://${EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
      { method: 'DELETE' },
    );
    await db.doc(VOUCHER_PATH).set(bodyOf(voucher));
  });

  function run() {
    const telemetry = recordingTelemetry();
    return cancelAppointment({
      commit: firestoreCommitPlan(
        db,
        StoredDocumentSystem.guardOf,
        telemetry.log,
      ),
      nowUtcMs: pinnedNowUtcMs(),
      nextId: () => 'id-1',
      hash: sha256Hex,
      ...firestoreSettingsPorts(db),
      ...telemetry,
    })({
      appointmentId: FIXTURE_IDS.appointment,
      callerUserId: FIXTURE_IDS.client,
      reason: CancellationReason.Unspecified,
      operationId: OPERATION,
      actor: Actor.user(FIXTURE_IDS.client),
    });
  }

  it('cancels the visit and gives the voucher back what it paid, in the same transaction', async () => {
    // Thursday — days outside the 24 h window.
    await db.doc(PATH).set(
      bodyOf(
        appointmentFixture({
          localDate: localDate('2026-10-01'),
          utcEpochMs: utcMs('2026-10-01T10:00:00.000+03:00'),
          voucherRedemptions: [LINE],
        }),
      ),
    );

    const answer = await run();

    expect(answer).toEqual({
      ok: true,
      value: { appointmentId: FIXTURE_IDS.appointment },
    });
    const visit = (await db.doc(PATH).get()).data();
    expect(visit).toMatchObject({
      bookingStatus: 'CANCELLED',
      cancelledAtUtcMs: FIXTURE_NOW_UTC_MS,
      voucherRedemptions: [{ ...LINE, reversedAtUtcMs: FIXTURE_NOW_UTC_MS }],
    });
    // One variant on disk: the confirmed variant's stamp is gone.
    expect(visit).not.toHaveProperty('confirmedAtUtcMs');
    expect((await db.doc(VOUCHER_PATH).get()).data()).toMatchObject({
      balanceCents: 3000,
      voucherStatus: 'ACTIVE',
    });
    // The cancel's row, committed with it and naming its operation (WS-1, WS-4.4).
    expect(
      (await db.collection(Collections.AuditLog).get()).docs.map((row) =>
        row.get('auditOperationId'),
      ),
    ).toEqual([OPERATION]);
  });

  it('refuses inside the window and writes nothing — the visit and the voucher as they were', async () => {
    // The fixture visit is at 10:00 today — an hour away.
    await db
      .doc(PATH)
      .set(bodyOf(appointmentFixture({ voucherRedemptions: [LINE] })));

    const answer = await run();

    expect(!answer.ok && answer.error.errorCode).toBe(
      CancellationRefusalCode.WindowClosed,
    );
    expect((await db.doc(PATH).get()).data()).toMatchObject({
      bookingStatus: 'CONFIRMED',
    });
    expect((await db.doc(VOUCHER_PATH).get()).data()?.['balanceCents']).toBe(
      1000,
    );
    expect((await db.collection(Collections.AuditLog).get()).size).toBe(0);
  });
});
