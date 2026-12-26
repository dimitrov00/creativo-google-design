import { StoredObjectFacts } from '@creativo/domains/contracts/components';
import {
  MediaError,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type {
  MediaResolvePorts,
  StagedUploadPorts,
  StoredObjectCopyPorts,
  StoredObjectPublishPorts,
} from '@creativo/domains/contracts/ports';
import type { StoredObjectDeletePorts } from '@creativo/domains/governance/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import { MediaSystem } from '@creativo/domains/contracts/systems';
import { SHOP_PHOTO_ART } from './shop-gallery';
import { SHOP_OBJECT_PREFIX } from './shop-journal';

// The same catalogue photos as the local web seed. Uploaded replacements
// keep their own operation ids and always resolve from the phone's bucket.
const catalogueArt = new Map([
  ['classic-clippers.jpg', '/work/classic-clippers.jpg'],
  ['fade-styling.jpg', '/work/fade-styling.jpg'],
  ['scissors-trim.jpg', '/work/scissors-trim.jpg'],
  ['beard-shave.jpg', '/work/beard-shave.jpg'],
  ['ivan.jpg', '/barbers/ivan.jpg'],
  ['niko.jpg', '/barbers/niko.jpg'],
]);

/**
 * THE PICTURES OF ONE TAB — the showcase's Cloud Storage: every object a
 * phone uploaded or the shop's server copied, kept in the tab's
 * `sessionStorage` as a data URL under its Storage path. Every phone of a
 * Screens page shares it, as they share the journal (`shop-journal.ts`):
 * a service's cover set on the admin phone is the picture the booking and
 * home phones draw, and a phone that replays the act finds the cover
 * already copied (`editCatalog` then goes straight to the write).
 * «Start over» empties it with the journal.
 *
 * The tab holds a few megabytes: an upload past what it can keep answers
 * as Storage's transient failure, and the sheet words it. A replaced cover
 * is deleted as production deletes it, so a phone that replays the journal
 * from the start finds an earlier cover act's picture gone: that act is
 * refused (`CATALOG_SERVICE_COVER_MISSING`, a console warning), the later
 * one lands, and the phone ends where the others did.
 *
 * The lived-in shop's photos (`shop-gallery.ts`) are objects the tab never
 * stored: a path of {@link SHOP_PHOTO_ART} reads as the work picture it
 * names, so its stat, copy and drawing answer as for a stored object, and
 * a copy of it keeps the picture's address under the new path.
 */
export const ShopBucket = {
  /** The browser's upload into the caller's own staging folder (`STAGED_UPLOAD_PORTS`). */
  stagedUploadPorts(storage: Storage): StagedUploadPorts {
    return {
      stageUpload: async (userId, stagedName, image) => {
        const path = MediaSystem.stagedPathOf(userId, stagedName);
        const body = await dataUrlOf(image);
        return body !== null && keep(storage, path, body)
          ? Result.ok(undefined)
          : Result.err(MediaError.transient(path));
      },
    };
  },

  /**
   * The server's reads, copies and deletions (the Admin SDK's bucket). A
   * gallery's public copy (`publishStoredObject`) is the same copy here:
   * a data URL carries no custom metadata to leave behind.
   */
  serverPorts(
    storage: Storage,
  ): StoredObjectCopyPorts &
    StoredObjectPublishPorts &
    StoredObjectDeletePorts {
    const copyStoredObject: StoredObjectCopyPorts['copyStoredObject'] = async (
      fromPath,
      toPath,
    ) => {
      const body = objectAt(storage, fromPath);
      if (body === null) {
        return Result.err(RepositoryError.readFailed(fromPath, 'not-found'));
      }
      return keep(storage, toPath, body)
        ? Result.ok(undefined)
        : Result.err(RepositoryError.writeFailed(toPath, 'quota-exceeded'));
    };
    return {
      statStoredObject: async (path) => {
        const body = objectAt(storage, path);
        if (body === null) return Result.ok(null);
        const facts = factsOf(body);
        return facts === null
          ? Result.err(RepositoryError.malformed(path, 'not-a-data-url'))
          : Result.ok(facts);
      },
      copyStoredObject,
      publishStoredObject: copyStoredObject,
      deleteStoredObject: async (path) => {
        storage.removeItem(SHOP_OBJECT_PREFIX + path);
        return Result.ok(undefined);
      },
    };
  },

  /**
   * `MEDIA_RESOLVE_PORTS` — a picture the tab keeps is drawn from its own
   * bytes; every other ref (the fixture's covers) answers as `fallback` does.
   */
  mediaResolvePorts(
    storage: Storage,
    fallback: MediaResolvePorts,
  ): MediaResolvePorts {
    return {
      resolveMedia: async (ref) => {
        const body =
          objectAt(storage, ref.mediaPath) ??
          catalogueArt.get(ref.mediaId) ??
          null;
        return body === null
          ? fallback.resolveMedia(ref)
          : Result.ok([{ width: ref.mediaWidth, url: body }]);
      },
    };
  },
} as const;

/** What the tab holds under `path`: its own object, else the lived-in shop's picture, else `null`. */
function objectAt(storage: Storage, path: string): string | null {
  return (
    storage.getItem(SHOP_OBJECT_PREFIX + path) ??
    SHOP_PHOTO_ART.get(path) ??
    null
  );
}

/** A work picture's facts: a JPEG of a typical photo's size, its pixels unknown. */
const ART_BYTES = 240_000;

/** Keeps `body` under `path`; `false` when the tab has no room for it. */
function keep(storage: Storage, path: string, body: string): boolean {
  try {
    storage.setItem(SHOP_OBJECT_PREFIX + path, body);
    return true;
  } catch {
    return false;
  }
}

/** A blob as the data URL the tab keeps: its type and its bytes; `null` when it cannot be read. */
function dataUrlOf(image: Blob): Promise<string | null> {
  return new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () =>
      done(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => done(null);
    reader.readAsDataURL(image);
  });
}

/** What `statStoredObject` answers of a kept data URL: its size in bytes and its type. */
function factsOf(body: string): StoredObjectFacts | null {
  if (body.startsWith('/work/')) {
    return StoredObjectFacts.unmeasured(ART_BYTES, 'image/jpeg');
  }
  const comma = body.indexOf(',');
  const header = comma < 0 ? '' : body.slice(0, comma);
  if (!header.startsWith('data:') || !header.endsWith(';base64')) return null;
  const payload = body.slice(comma + 1);
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  // `data:image/jpeg;base64` → `image/jpeg` (a parameter after it dropped).
  const type = header.slice('data:'.length).split(';')[0] ?? '';
  return StoredObjectFacts.unmeasured(
    (payload.length * 3) / 4 - padding,
    type.length === 0 ? null : type,
  );
}
