import { type Signal, computed, inject, signal } from '@angular/core';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import type { ProgramId } from '@creativo/domains/marketing/components';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import type { Result } from '@creativo/domains/foundation/primitives';
import { ProgramImageSystem } from '@creativo/domains/marketing/systems';
import { PROGRAM_IMAGE_RESOLVE_PORTS } from '@creativo/infrastructure/port-tokens';
import type { UiRichImageSource } from '@creativo/ui/patterns';

/** A stored description as its read answers it: the thing's `…Bodies/{id}` document. */
type StoredBody = { readonly body: LocalizedText };

/**
 * The description of the thing a programs page has open — `/careers`,
 * `/courses` and `/events` each hold one, over their own read.
 */
export type ProgramDescription<Id extends ProgramId> = {
  /** The open thing's description as stored — `null` for none, or until it answers. */
  readonly body: Signal<LocalizedText | null>;
  /** A picture's address by its id, for the sheet; `null` until it is known. */
  readonly imageSource: Signal<UiRichImageSource>;
  /** A thing was opened: its description is read, then its pictures' addresses. */
  open(id: Id): void;
  /** The sheet has left. */
  close(): void;
};

/**
 * A thing's description, read when the thing is opened — one document,
 * only then — and the addresses of the pictures it names, each asked once
 * and kept for the page's life. A thing with no description, or a read
 * that failed, answers nothing: the sheet stays as it opened. An answer
 * that arrives after another thing was opened is dropped.
 *
 * Call it where `inject` works (a field initialiser of the page).
 */
export function programDescription<Id extends ProgramId>(
  load: (id: Id) => Promise<Result<StoredBody | null, RepositoryError>>,
): ProgramDescription<Id> {
  const images = inject(PROGRAM_IMAGE_RESOLVE_PORTS);
  const opened = signal<Id | null>(null);
  const body = signal<LocalizedText | null>(null);
  const addresses = signal<ReadonlyMap<string, string>>(new Map());

  const resolve = (id: Id, stored: LocalizedText | null): void => {
    for (const imageId of ProgramImageSystem.namedIn(stored)) {
      if (addresses().has(imageId)) continue;
      void images.resolveProgramImage(id, imageId).then((address) => {
        if (!address.ok) return;
        addresses.update((known) => new Map(known).set(imageId, address.value));
      });
    }
  };

  return {
    body: body.asReadonly(),
    imageSource: computed(() => {
      const known = addresses();
      return (imageId: string): string | null => known.get(imageId) ?? null;
    }),
    open(id) {
      body.set(null);
      opened.set(id);
      void load(id).then((result) => {
        if (!result.ok || opened() !== id) return;
        const stored = result.value?.body ?? null;
        body.set(stored);
        resolve(id, stored);
      });
    },
    close() {
      opened.set(null);
      body.set(null);
    },
  };
}
