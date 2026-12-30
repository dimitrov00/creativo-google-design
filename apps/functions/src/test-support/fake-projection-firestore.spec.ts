import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import { AppointmentId, Result } from '@creativo/domains/foundation/primitives';
import { BookingErrorCode } from '@creativo/domains/booking/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { WriteOp } from '@creativo/domains/contracts/components';
import { QueryOp } from '@creativo/domains/contracts/entities';
import { createProjectionFirestore } from './fake-projection-firestore';

describe('FakeProjectionFirestore', () => {
  describe('as the CommitPlan double', () => {
    it('hands the read callback a ReadTx and records each attempt’s read set', async () => {
      const fake = createProjectionFirestore({ 'appointments/a1': { v: 1 } });
      await fake.commit(
        async (tx) => {
          await tx.get(['appointments', 'a1']);
          await tx.getAll([
            ['barberBusy', 'k1'],
            ['barberBusy', 'k2'],
          ]);
          return tx.query({
            collection: ['appointments'],
            where: [{ field: 'v', op: QueryOp.Eq, value: 1 }],
            orderBy: [],
            limit: null,
          });
        },
        () => Result.ok({ writes: [] }),
      );
      expect(fake.transactions).toHaveLength(1);
      expect(fake.transactions[0]?.reads).toEqual([
        ['appointments', 'a1'],
        ['barberBusy', 'k1'],
        ['barberBusy', 'k2'],
      ]);
      expect(fake.transactions[0]?.queries).toEqual([
        {
          collection: ['appointments'],
          where: [{ field: 'v', op: QueryOp.Eq, value: 1 }],
          orderBy: [],
          limit: null,
        },
      ]);
    });

    it('resumes ordered values with an ascending id tie breaker before applying the limit', async () => {
      const fake = createProjectionFirestore({
        'appointments/z': { due: 1 },
        'appointments/b': { due: 2 },
        'appointments/d': { due: 2 },
        'appointments/a': { due: 3 },
        'appointments/e': { due: 4 },
      });
      const result = await fake.commit(
        (tx) =>
          tx.query<{ id: string }>({
            collection: ['appointments'],
            where: [],
            orderBy: [{ field: 'due', descending: false }],
            startAfter: [2, AppointmentId.of('c')],
            limit: 2,
          }),
        (rows) => Result.ok({ ids: rows.map((row) => row.id), writes: [] }),
      );
      expect(result).toEqual(Result.ok({ ids: ['d', 'a'] }));
    });

    it('records every APPLIED plan — a refusal or a conflict adds none', async () => {
      const fake = createProjectionFirestore({ 'auditLog/taken': {} });
      const applied = [WriteOp.set(['barberBusy', 'k1'], { blocks: [] })];
      await fake.commit(
        async () => null,
        () => Result.ok({ writes: applied }),
      );
      await fake.commit(
        async () => null,
        () => Result.err({ errorCode: BookingErrorCode.SlotUnavailable }),
      );
      const conflict = await fake.commit(
        async () => null,
        () =>
          Result.ok({ writes: [WriteOp.create(['auditLog', 'taken'], {})] }),
      );
      expect(conflict.ok).toBe(false);
      expect(fake.plans).toEqual([applied]);
      expect(fake.docs.get('barberBusy/k1')).toEqual({ blocks: [] });
    });

    it('names the conflicting document of a plan that creates several, as the emulator does', async () => {
      const fake = createProjectionFirestore({ 'auditLog/taken': {} });
      const result = await fake.commit(
        async () => null,
        () =>
          Result.ok({
            writes: [
              WriteOp.create(['auditLog', 'fresh'], {}),
              WriteOp.create(['auditLog', 'taken'], {}),
            ],
          }),
      );
      expect(result).toEqual({
        ok: false,
        error: RepositoryError.alreadyExists('auditLog/taken'),
      });
      expect(fake.docs.has('auditLog/fresh')).toBe(false);
    });
  });

  describe('the Admin SDK surface the adapters use', () => {
    it('refuses the object-form update, which no adapter writes, and writes nothing', async () => {
      const fake = createProjectionFirestore({ 'giftVouchers/v1': { a: 1 } });
      await expect(
        fake.db.runTransaction(async (tx) => {
          tx.update(fake.db.collection('giftVouchers').doc('v1'), { b: 2 });
        }),
      ).rejects.toThrow(/object form/);
      expect(fake.docs.get('giftVouchers/v1')).toEqual({ a: 1 });
      expect(fake.writes).toEqual([]);
    });

    it('updates an absent document with NOT_FOUND, as the SDK does', async () => {
      const fake = createProjectionFirestore();
      await expect(
        fake.db.runTransaction(async (tx) => {
          tx.update(fake.db.doc('giftVouchers/v2'), new FieldPath('c'), 3);
        }),
      ).rejects.toMatchObject({ code: 5 });
      expect(fake.docs.has('giftVouchers/v2')).toBe(false);
    });

    it('queries ROOT fields only — a dotted path is refused (Law 5)', async () => {
      const fake = createProjectionFirestore({
        'settings/x': { a: { b: 1 }, 'a.b': 2 },
        'settings/y': { a: { b: 2 } },
      });
      const page = await fake.db
        .collection('settings')
        .where(new FieldPath('a.b'), '==', 2)
        .get();
      expect(page.docs.map((doc) => doc.id)).toEqual(['x']);
      await expect(
        fake.db.collection('settings').where('a.b', '==', 1).get(),
      ).rejects.toThrow(/never dot paths/);
      await expect(
        fake.db.collection('settings').orderBy(new FieldPath('a', 'b')).get(),
      ).rejects.toThrow(/never dot paths/);
    });

    it('writes a FieldPath update at the root, and refuses a nested path (Law 5)', async () => {
      const fake = createProjectionFirestore({ 'settings/x': { a: { b: 1 } } });
      const ref = fake.db.doc('settings/x');
      await fake.db.runTransaction(async (tx) => {
        tx.update(ref, new FieldPath('a.b'), 2);
      });
      expect(fake.docs.get('settings/x')).toEqual({ a: { b: 1 }, 'a.b': 2 });
      await expect(
        fake.db.runTransaction(async (tx) => {
          tx.update(ref, new FieldPath('a', 'b'), 3);
        }),
      ).rejects.toThrow(/never dot paths/);
      expect(fake.docs.get('settings/x')).toEqual({ a: { b: 1 }, 'a.b': 2 });
    });

    it('removes a root field on FieldValue.delete() (Law 6), still refusing a nested path', async () => {
      const fake = createProjectionFirestore({
        'settings/x': { keep: 1, drop: 2 },
      });
      const ref = fake.db.doc('settings/x');
      await fake.db.runTransaction(async (tx) => {
        tx.update(
          ref,
          new FieldPath('drop'),
          FieldValue.delete(),
          new FieldPath('added'),
          3,
        );
      });
      expect(fake.docs.get('settings/x')).toEqual({ keep: 1, added: 3 });
      await expect(
        fake.db.runTransaction(async (tx) => {
          tx.update(ref, new FieldPath('keep', 'x'), FieldValue.delete());
        }),
      ).rejects.toThrow(/never dot paths/);
    });

    it('makes a transaction atomic: a throw in the callback writes nothing', async () => {
      const fake = createProjectionFirestore();
      await expect(
        fake.db.runTransaction(async (tx) => {
          tx.set(fake.db.doc('settings/x'), { v: 1 });
          throw new Error('refused after staging');
        }),
      ).rejects.toThrow('refused after staging');
      expect(fake.docs.has('settings/x')).toBe(false);
    });

    it('still orders by document id and pages with startAfter', async () => {
      const fake = createProjectionFirestore({
        'clients/c': {},
        'clients/a': {},
        'clients/b': {},
      });
      const page = await fake.db
        .collection('clients')
        .where(FieldPath.documentId(), '>=', 'a')
        .orderBy(FieldPath.documentId())
        .startAfter('a')
        .limit(5)
        .get();
      expect(page.docs.map((doc) => doc.id)).toEqual(['b', 'c']);
    });

    it('batches stay all-or-nothing on a taken create', async () => {
      const fake = createProjectionFirestore({ 'auditLog/x': {} });
      const batch = fake.db.batch();
      batch.set(fake.db.doc('auditLog/y'), {});
      batch.create(fake.db.doc('auditLog/x'), {});
      await expect(batch.commit()).rejects.toMatchObject({ code: 6 });
      expect(fake.docs.has('auditLog/y')).toBe(false);
    });
  });
});
