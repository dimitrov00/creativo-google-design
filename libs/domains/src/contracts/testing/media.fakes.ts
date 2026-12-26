import { Result, type UserId } from '@creativo/domains/foundation/primitives';
import { MediaError } from '@creativo/domains/contracts/errors';
import type {
  AvatarPorts,
  MediaResolvePorts,
  StoredFile,
} from '@creativo/domains/contracts/ports';

/**
 * `AVATAR_PORTS` — one avatar per account in the spec's map
 * (`avatars/{uid}/original`, a `https://avatars.test/…` URL), replaced on
 * upload, `null` when none, removed in place.
 */
export function memoryAvatarPorts(
  avatars: Map<UserId, StoredFile> = new Map(),
): AvatarPorts {
  return {
    uploadAvatar: async (userId) => {
      const path = `avatars/${userId}/original`;
      const file = { path, url: `https://avatars.test/${path}` };
      avatars.set(userId, file);
      return Result.ok(file);
    },
    findAvatar: async (userId) => Result.ok(avatars.get(userId) ?? null),
    removeAvatar: async (userId) => {
      avatars.delete(userId);
      return Result.ok(undefined);
    },
  };
}

/** Which Storage paths `memoryMediaResolvePorts` refuses, and how. */
export type MediaResolveScript = {
  readonly forbidden?: readonly string[];
  readonly notFound?: readonly string[];
  readonly transient?: readonly string[];
};

/**
 * `MEDIA_RESOLVE_PORTS` — one rendition per ref, `ref.mediaWidth` wide at
 * `https://media.test/<path>`, unless the script names its path forbidden,
 * not found or transient (the permanent and the retryable failures).
 */
export function memoryMediaResolvePorts(
  script: MediaResolveScript = {},
): MediaResolvePorts {
  return {
    resolveMedia: async (ref) => {
      const path = ref.mediaPath;
      if (script.forbidden?.includes(path)) {
        return Result.err(MediaError.forbidden(path));
      }
      if (script.notFound?.includes(path)) {
        return Result.err(MediaError.notFound(path));
      }
      if (script.transient?.includes(path)) {
        return Result.err(MediaError.transient(path));
      }
      return Result.ok([
        { width: ref.mediaWidth, url: `https://media.test/${path}` },
      ]);
    },
  };
}
