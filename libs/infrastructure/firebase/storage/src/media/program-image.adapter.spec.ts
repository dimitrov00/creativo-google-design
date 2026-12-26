import { expect, it, vi } from 'vitest';
import { type FirebaseStorage, getDownloadURL, ref } from 'firebase/storage';
import {
  PositionId,
  ProgramImageId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { MediaError } from '@creativo/domains/contracts/errors';
import { programImageResolvePorts } from './program-image.adapter';

vi.mock('firebase/storage', () => ({
  ref: vi.fn((_storage, path) => ({ fullPath: path })),
  getDownloadURL: vi.fn(),
}));

const storage = {} as FirebaseStorage;
const path = 'media/programs/role-barber/photo-1';
const resolveImage = () =>
  programImageResolvePorts(storage).resolveProgramImage(
    PositionId.of('role-barber'),
    ProgramImageId.of('photo-1'),
  );

it('resolves a published program image from the public media path', async () => {
  vi.mocked(getDownloadURL).mockResolvedValueOnce('https://cdn.example/photo');
  expect(await resolveImage()).toEqual(Result.ok('https://cdn.example/photo'));
  expect(ref).toHaveBeenCalledWith(storage, path);
  expect(getDownloadURL).toHaveBeenCalledWith({ fullPath: path });
});

it.each([
  ['storage/object-not-found', MediaError.notFound(path)],
  ['storage/unauthorized', MediaError.forbidden(path)],
  ['storage/retry-limit-exceeded', MediaError.transient(path)],
] as const)('maps %s with the program path', async (code, failure) => {
  vi.mocked(getDownloadURL).mockRejectedValueOnce({ code });
  expect(await resolveImage()).toEqual(Result.err(failure));
});
