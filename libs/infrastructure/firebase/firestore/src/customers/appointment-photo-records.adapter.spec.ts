import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import {
  AppointmentId,
  AppointmentPhotoId,
  CustomerId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import { utcMs } from '@creativo/domains/contracts/testing';

const {
  docMock,
  setDocMock,
  batch,
  deleteDocMock,
  getDocsMock,
  onSnapshotMock,
  whereMock,
  orderByMock,
  limitMock,
} = vi.hoisted(() => ({
  docMock: vi.fn((_db: unknown, col: string, id: string) => `${col}/${id}`),
  setDocMock: vi.fn(),
  batch: { set: vi.fn(), delete: vi.fn(), commit: vi.fn() },
  deleteDocMock: vi.fn(),
  getDocsMock: vi.fn(),
  onSnapshotMock: vi.fn(),
  whereMock: vi.fn((...parts: unknown[]) => ({ where: parts })),
  orderByMock: vi.fn((...parts: unknown[]) => ({ orderBy: parts })),
  limitMock: vi.fn((max: number) => ({ limit: max })),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db: unknown, name: string) => ({ collection: name })),
  query: vi.fn((...parts: unknown[]) => parts),
  where: whereMock,
  orderBy: orderByMock,
  limit: limitMock,
  doc: docMock,
  setDoc: setDocMock,
  writeBatch: () => batch,
  deleteDoc: deleteDocMock,
  getDocs: getDocsMock,
  onSnapshot: onSnapshotMock,
}));

import { visitPhotoFixture } from '@creativo/domains/catalog/testing';
import { appointmentPhotoDocumentPorts } from './appointment-photo-records.adapter';
const photo = (overrides: Partial<AppointmentPhoto> = {}) =>
  visitPhotoFixture({
    id: AppointmentPhotoId.of('p1'),
    appointmentId: AppointmentId.of('appt-1'),
    clientCustomerId: CustomerId.of('cus_georgi'),
    ...overrides,
  });
const ports = () => appointmentPhotoDocumentPorts({} as Firestore);
/** A stored photo document, as `saveAppointmentPhoto` writes it. */
function stored(overrides: Partial<AppointmentPhoto>) {
  const { id, ...body } = photo(overrides);
  return { id, data: () => body };
}

type StoredPhoto = ReturnType<typeof stored>;

/** A stored document's field, by the name a query part gives it. */
const fieldOf = (entry: StoredPhoto, field: string): unknown =>
  new Map<string, unknown>(Object.entries(entry.data())).get(field);

/** One part of the query the mocked `query` hands `getDocs`. */
type QueryPart = {
  readonly where?: readonly [string, string, unknown];
  readonly orderBy?: readonly [string, 'asc' | 'desc'];
  readonly limit?: number;
};

/**
 * `getDocs` answering from `documents` as Firestore does — every `==`
 * filter, then the `orderBy`, then the `limit` — so a spec reads what the
 * query really asks for, not what a canned answer happens to hold.
 */
function answerFrom(documents: readonly StoredPhoto[]): void {
  getDocsMock.mockImplementation(async (parts: readonly QueryPart[]) => {
    let docs = [...documents];
    for (const part of parts) {
      if (part.where !== undefined) {
        const [field, op, value] = part.where;
        expect(op).toBe('==');
        docs = docs.filter((entry) => fieldOf(entry, field) === value);
      }
    }
    for (const part of parts) {
      if (part.orderBy !== undefined) {
        const [field, direction] = part.orderBy;
        const sign = direction === 'desc' ? -1 : 1;
        const of = (entry: StoredPhoto) => fieldOf(entry, field) as number;
        docs.sort((a, b) => sign * (of(a) - of(b)));
      }
    }
    for (const part of parts) {
      if (part.limit !== undefined) docs = docs.slice(0, part.limit);
    }
    return { docs };
  });
}

describe('appointmentPhotoDocumentPorts', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('saveAppointmentPhoto', () => {
    it('reserves the key, then publishes the shot and consumes its key in one commit', async () => {
      const { id, ...body } = photo();
      const { appointmentId, clientCustomerId, takenAtUtcMs, takenByUserId } =
        body;
      const upload = {
        appointmentId,
        sessionRevision: null,
        clientCustomerId,
        takenAtUtcMs,
        takenByUserId,
      };
      expect(await ports().beginPhotoUpload({ id, ...upload })).toEqual(
        Result.ok(undefined),
      );
      expect(setDocMock).toHaveBeenCalledWith(
        `appointmentPhotoUploads/${id}`,
        upload,
      );

      const answer = await ports().saveAppointmentPhoto(photo());

      expect(answer).toEqual(Result.ok(undefined));
      expect(batch.set).toHaveBeenCalledWith(`appointmentPhotos/${id}`, body);
      expect(batch.delete).toHaveBeenCalledWith(
        `appointmentPhotoUploads/${id}`,
      );
      expect(batch.commit).toHaveBeenCalledTimes(1);
    });

    it("assigns one of the shop's own pictures by the document alone — nothing goes up", async () => {
      setDocMock.mockResolvedValue(undefined);
      const library = photo({
        photoOrigin: PhotoOrigin.Library,
        label: 'Модерна визия',
        path: '/work/modern-cut.jpg',
        url: '/work/modern-cut.jpg',
        width: null,
        height: null,
      });

      const answer = await ports().saveAppointmentPhoto(library);

      expect(answer).toEqual(Result.ok(undefined));
      expect(setDocMock).toHaveBeenCalledTimes(1);
    });

    it('turns a refused write into REPOSITORY_WRITE_FAILED', async () => {
      batch.commit.mockRejectedValueOnce({ code: 'permission-denied' });

      const answer = await ports().saveAppointmentPhoto(photo());

      expect(answer).toEqual(
        Result.err({
          errorCode: RepositoryErrorCode.WriteFailed,
          path: 'appointmentPhotos/p1',
          reason: 'permission-denied',
        }),
      );
    });
  });

  describe('observeAppointmentPhotos', () => {
    it("reads the visit's photos by one equality, in the order they were taken", async () => {
      onSnapshotMock.mockImplementation(
        (
          _query: unknown,
          onNext: (snapshot: { docs: ReturnType<typeof stored>[] }) => void,
        ) => {
          onNext({
            docs: [
              stored({
                id: AppointmentPhotoId.of('later'),
                takenAtUtcMs: utcMs('2026-09-17T17:00:00+03:00'),
              }),
              stored({
                id: AppointmentPhotoId.of('earlier'),
                takenAtUtcMs: utcMs('2026-09-17T16:00:00+03:00'),
              }),
            ],
          });
          return () => undefined;
        },
      );

      const seen: Result<readonly AppointmentPhoto[], unknown>[] = [];
      const subscription = ports()
        .observeAppointmentPhotos(AppointmentId.of('appt-1'))
        .subscribe((answer) => seen.push(answer));

      expect(whereMock).toHaveBeenCalledWith('appointmentId', '==', 'appt-1');
      expect(
        seen.map((answer) => answer.ok && answer.value.map((p) => p.id)),
      ).toEqual([['earlier', 'later']]);
      subscription.unsubscribe();
    });

    it('answers a refused listen as the port’s RepositoryError', () => {
      onSnapshotMock.mockImplementation(
        (_query: unknown, _onNext: unknown, onError: (e: unknown) => void) => {
          onError({ code: 'permission-denied' });
          return () => undefined;
        },
      );

      const seen: unknown[] = [];
      ports()
        .observeAppointmentPhotos(AppointmentId.of('appt-1'))
        .subscribe((answer) => seen.push(answer))
        .unsubscribe();

      expect(seen).toEqual([
        Result.err({
          errorCode: RepositoryErrorCode.ReadFailed,
          path: 'appointmentPhotos',
          reason: 'permission-denied',
        }),
      ]);
    });
  });

  it('deletes the document by its ID', async () => {
    deleteDocMock.mockResolvedValue(undefined);
    expect(await ports().deletePhotoRecord(photo())).toEqual(
      Result.ok(undefined),
    );
    expect(deleteDocMock).toHaveBeenCalledWith('appointmentPhotos/p1');
  });
  it('propagates a refused document deletion', async () => {
    deleteDocMock.mockRejectedValueOnce({ code: 'permission-denied' });
    expect(await ports().deletePhotoRecord(photo())).toEqual(
      Result.err({
        errorCode: RepositoryErrorCode.WriteFailed,
        path: 'appointmentPhotos/p1',
        reason: 'permission-denied',
      }),
    );
  });
  describe('listClientPhotos', () => {
    it('asks for the client record’s newest shots, both filters in the query, ordered so the limit keeps the newest', async () => {
      getDocsMock.mockResolvedValue({
        docs: [
          stored({ id: AppointmentPhotoId.of('p3') }),
          stored({ id: AppointmentPhotoId.of('p2') }),
        ],
      });

      const answer = await ports().listClientPhotos(
        CustomerId.of('cus_georgi'),
        6,
      );

      // Index #22: (clientCustomerId, photoOrigin, takenAtUtcMs desc).
      expect(whereMock.mock.calls).toEqual([
        ['clientCustomerId', '==', 'cus_georgi'],
        ['photoOrigin', '==', PhotoOrigin.Shot],
      ]);
      expect(orderByMock).toHaveBeenCalledWith('takenAtUtcMs', 'desc');
      expect(limitMock).toHaveBeenCalledWith(6);
      // The answer is the read as it came: nothing is set aside afterwards.
      expect(answer.ok && answer.value.map((p) => p.id)).toEqual(['p3', 'p2']);
    });

    it('fills every place with a shot although library pictures adopted onto the visits are the newest documents', async () => {
      answerFrom([
        stored({
          id: AppointmentPhotoId.of('cover-new'),
          photoOrigin: PhotoOrigin.Library,
          label: 'Фейд · витрина',
          takenAtUtcMs: utcMs('2026-09-17T19:00:00+03:00'),
        }),
        stored({
          id: AppointmentPhotoId.of('shot-4'),
          takenAtUtcMs: utcMs('2026-09-17T18:00:00+03:00'),
        }),
        stored({
          id: AppointmentPhotoId.of('cover-old'),
          photoOrigin: PhotoOrigin.Library,
          label: 'Модерна визия',
          takenAtUtcMs: utcMs('2026-09-17T17:30:00+03:00'),
        }),
        stored({
          id: AppointmentPhotoId.of('shot-3'),
          takenAtUtcMs: utcMs('2026-09-10T17:00:00+03:00'),
        }),
        stored({
          id: AppointmentPhotoId.of('someone-else'),
          clientCustomerId: CustomerId.of('cus_ivo'),
          takenAtUtcMs: utcMs('2026-09-12T12:00:00+03:00'),
        }),
        stored({
          id: AppointmentPhotoId.of('shot-2'),
          takenAtUtcMs: utcMs('2026-08-20T17:00:00+03:00'),
        }),
        stored({
          id: AppointmentPhotoId.of('shot-1'),
          takenAtUtcMs: utcMs('2026-08-01T17:00:00+03:00'),
        }),
      ]);

      const answer = await ports().listClientPhotos(
        CustomerId.of('cus_georgi'),
        3,
      );

      // Filtered after the limit, the two covers would have taken two of
      // the three places and left one shot (`shot-4`) on the card.
      expect(answer.ok && answer.value.map((p) => p.id)).toEqual([
        'shot-4',
        'shot-3',
        'shot-2',
      ]);
    });

    it('reads nothing for no room', async () => {
      const answer = await ports().listClientPhotos(
        CustomerId.of('cus_georgi'),
        0,
      );

      expect(answer).toEqual(Result.ok([]));
      expect(getDocsMock).not.toHaveBeenCalled();
    });

    it('answers a failed read with a failed Result', async () => {
      getDocsMock.mockRejectedValue({ code: 'permission-denied' });

      const answer = await ports().listClientPhotos(
        CustomerId.of('cus_georgi'),
        6,
      );

      expect(answer).toEqual(
        Result.err({
          errorCode: RepositoryErrorCode.ReadFailed,
          path: 'appointmentPhotos',
          reason: 'permission-denied',
        }),
      );
    });
  });

  describe('countPhotosByAppointment', () => {
    it('counts each visit’s own photos, every asked id answered in its place', async () => {
      getDocsMock.mockResolvedValue({
        docs: [
          stored({
            id: AppointmentPhotoId.of('p1'),
            appointmentId: AppointmentId.of('a-03'),
          }),
          stored({
            id: AppointmentPhotoId.of('p2'),
            appointmentId: AppointmentId.of('a-03'),
          }),
          stored({
            id: AppointmentPhotoId.of('cover'),
            appointmentId: AppointmentId.of('a-05'),
            photoOrigin: PhotoOrigin.Library,
          }),
        ],
      });

      const answer = await ports().countPhotosByAppointment([
        AppointmentId.of('a-03'),
        AppointmentId.of('a-05'),
        AppointmentId.of('a-07'),
      ]);

      expect(whereMock).toHaveBeenCalledWith('appointmentId', 'in', [
        'a-03',
        'a-05',
        'a-07',
      ]);
      expect(answer).toEqual(Result.ok([2, 0, 0]));
    });

    it('asks thirty ids at a time — Firestore’s cap on one `in`', async () => {
      getDocsMock.mockResolvedValue({ docs: [] });
      const ids = Array.from({ length: 65 }, (_, i) =>
        AppointmentId.of(`a-${i}`),
      );

      const answer = await ports().countPhotosByAppointment(ids);

      expect(getDocsMock).toHaveBeenCalledTimes(3);
      const sizes = whereMock.mock.calls.map(
        (call) => (call[2] as readonly string[]).length,
      );
      expect(sizes).toEqual([30, 30, 5]);
      expect(answer.ok && answer.value).toHaveLength(65);
    });

    it('reads nothing for no ids, and asks for an id once however often it is listed', async () => {
      getDocsMock.mockResolvedValue({ docs: [] });

      const none = await ports().countPhotosByAppointment([]);
      expect(none).toEqual(Result.ok([]));
      expect(getDocsMock).not.toHaveBeenCalled();

      const twice = await ports().countPhotosByAppointment([
        AppointmentId.of('a-1'),
        AppointmentId.of('a-1'),
        AppointmentId.of('a-2'),
      ]);
      expect(whereMock).toHaveBeenCalledWith('appointmentId', 'in', [
        'a-1',
        'a-2',
      ]);
      expect(twice).toEqual(Result.ok([0, 0, 0]));
    });

    it('answers a failed read with a failed Result', async () => {
      getDocsMock.mockRejectedValue({ code: 'unavailable' });

      const answer = await ports().countPhotosByAppointment([
        AppointmentId.of('a-1'),
      ]);

      expect(answer.ok).toBe(false);
    });
  });
});
