import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FirebaseStorage } from 'firebase/storage';
import {
  Result,
  AppointmentPhotoId,
  AppointmentId,
  BarberId,
  CustomerId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  MediaErrorCode,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import { utcMs } from '@creativo/domains/contracts/testing';

const { refMock, uploadBytesMock, getDownloadURLMock, deleteObjectMock } =
  vi.hoisted(() => ({
    refMock: vi.fn((_storage: unknown, path: string) => ({ path })),
    uploadBytesMock: vi.fn(),
    getDownloadURLMock: vi.fn(),
    deleteObjectMock: vi.fn(),
  }));

vi.mock('firebase/storage', () => ({
  ref: refMock,
  uploadBytes: uploadBytesMock,
  getDownloadURL: getDownloadURLMock,
  deleteObject: deleteObjectMock,
}));

import { visitPhotoFixture } from '@creativo/domains/catalog/testing';
import { appointmentPhotoObjectPorts } from './appointment-photo-bytes.adapter';
const photo = (overrides: Partial<AppointmentPhoto> = {}) =>
  visitPhotoFixture({
    id: AppointmentPhotoId.of('p1'),
    appointmentId: AppointmentId.of('appt-1'),
    clientCustomerId: CustomerId.of('cus_georgi'),
    barberId: BarberId.of('ivan'),
    clientLabel: 'Георги Петров',
    takenByUserId: UserId.of('staff-ivan'),
    takenAtUtcMs: utcMs('2026-09-17T16:00:00+03:00'),
    ...overrides,
  });
const ports = () => appointmentPhotoObjectPorts({} as FirebaseStorage);
/** What `uploadPhotoBytes` is handed: the photo before its bytes have a home. */
function facts(overrides: Partial<AppointmentPhoto> = {}) {
  const { path, url, ...rest } = photo(overrides);
  expect([path, url]).toHaveLength(2);
  return rest;
}

const image = (type: string, size = 120_000) => ({ type, size }) as Blob;

describe('appointmentPhotoObjectPorts', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('uploadPhotoBytes', () => {
    it('puts the bytes under the visit, the facts as the object’s own metadata, and answers the path and URL', async () => {
      uploadBytesMock.mockResolvedValue(undefined);
      getDownloadURLMock.mockResolvedValue('https://cdn/photo.jpg');

      const answer = await ports().uploadPhotoBytes(
        facts(),
        image('image/jpeg'),
      );

      expect(answer).toEqual(
        Result.ok({
          path: 'appointmentPhotos/appt-1/p1',
          url: 'https://cdn/photo.jpg',
        }),
      );
      expect(refMock).toHaveBeenCalledWith({}, 'appointmentPhotos/appt-1/p1');
      const [, , metadata] = uploadBytesMock.mock.calls[0] as [
        unknown,
        Blob,
        { contentType: string; customMetadata: Record<string, string> },
      ];
      expect(metadata.contentType).toBe('image/jpeg');
      expect(metadata.customMetadata).toEqual({
        appointmentId: 'appt-1',
        barberId: 'ivan',
        clientCustomerId: 'cus_georgi',
        clientLabel: 'Георги Петров',
        takenByUserId: 'staff-ivan',
        takenAtUtcMs: String(utcMs('2026-09-17T16:00:00+03:00')),
      });
    });

    it('writes an empty string for a guest with no record and a shot nobody signed', async () => {
      uploadBytesMock.mockResolvedValue(undefined);
      getDownloadURLMock.mockResolvedValue('https://cdn/photo.jpg');

      await ports().uploadPhotoBytes(
        facts({ clientCustomerId: null, takenByUserId: null }),
        image('image/png'),
      );

      const [, , metadata] = uploadBytesMock.mock.calls[0] as [
        unknown,
        Blob,
        { customMetadata: Record<string, string> },
      ];
      expect(metadata.customMetadata['clientCustomerId']).toBe('');
      expect(metadata.customMetadata['takenByUserId']).toBe('');
    });

    it('leaves the limits to the caller’s guard: what slips past it goes to Storage, whose refusal is MEDIA_FORBIDDEN', async () => {
      // Not an image, and over 8 MiB: `attachVisitPhoto`'s `MediaSystem.check`
      // stops both before this call (`media.port.ts`); the adapter judges nothing.
      uploadBytesMock.mockRejectedValue({ code: 'storage/unauthorized' });
      const blob = image('application/pdf', 8 * 1024 * 1024 + 1);

      const answer = await ports().uploadPhotoBytes(facts(), blob);

      expect(answer).toEqual(
        Result.err({
          errorCode: MediaErrorCode.Forbidden,
          path: 'appointmentPhotos/appt-1/p1',
        }),
      );
      const [object, bytes, metadata] = uploadBytesMock.mock.calls[0] as [
        { path: string },
        Blob,
        { contentType: string },
      ];
      expect(object.path).toBe('appointmentPhotos/appt-1/p1');
      expect(bytes).toBe(blob);
      expect(metadata.contentType).toBe('application/pdf');
      expect(getDownloadURLMock).not.toHaveBeenCalled();
    });

    it.each([
      ['storage/unauthorized', MediaErrorCode.Forbidden],
      ['storage/retry-limit-exceeded', MediaErrorCode.Transient],
    ])('answers Storage’s %s as %s', async (code, errorCode) => {
      uploadBytesMock.mockRejectedValue({ code });

      const answer = await ports().uploadPhotoBytes(
        facts(),
        image('image/jpeg'),
      );

      expect(answer).toEqual(
        Result.err({ errorCode, path: 'appointmentPhotos/appt-1/p1' }),
      );
    });
  });

  describe('deletePhotoBytes', () => {
    it('deletes the object by its complete path', async () => {
      deleteObjectMock.mockResolvedValue(undefined);
      expect(await ports().deletePhotoBytes(photo())).toEqual(
        Result.ok(undefined),
      );
      expect(deleteObjectMock).toHaveBeenCalledWith({
        path: 'appointmentPhotos/appt-1/p1',
      });
    });
    it('treats bytes already gone as gone', async () => {
      deleteObjectMock.mockRejectedValue({ code: 'storage/object-not-found' });

      const answer = await ports().deletePhotoBytes(photo());

      expect(answer).toEqual(Result.ok(undefined));
    });

    it('surfaces a real storage failure', async () => {
      deleteObjectMock.mockRejectedValue({ code: 'storage/unauthorized' });

      const answer = await ports().deletePhotoBytes(photo());

      expect(answer).toEqual(
        Result.err({
          errorCode: RepositoryErrorCode.WriteFailed,
          path: 'appointmentPhotos/appt-1/p1',
          reason: 'storage/unauthorized',
        }),
      );
    });
  });
});
