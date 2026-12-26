import type { ServicePhoto } from '@creativo/domains/catalog/entities';

/**
 * ServiceGallerySystem — a service's gallery as its readers show it
 * (`docs/designs/catalogue-editor.md` «Gallery»): the one order every
 * reader puts its photos in.
 *
 * Apart from {@link ServicePhotoSystem}, which decides the gallery's edits
 * and plans their writes and audit rows: a reader — the client's service
 * sheet on the booking and onboarding routes — needs the order alone, and
 * this file imports nothing that plans a write, so those routes do not
 * carry the catalogue editor's systems (bundle gate, 2026-12-17).
 */
export const ServiceGallerySystem = {
  /** The gallery as shown: by place, then by id — one order for every reader. */
  ordered(photos: readonly ServicePhoto[]): readonly ServicePhoto[] {
    return [...photos].sort((a, b) =>
      a.sortOrder !== b.sortOrder
        ? a.sortOrder - b.sortOrder
        : a.id < b.id
          ? -1
          : a.id > b.id
            ? 1
            : 0,
    );
  },
} as const;
