import type { AppointmentNote } from '@creativo/domains/customers/entities';
import type {
  AppointmentId,
  NotificationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { ShopAct } from './shop-acts';
import { DataState } from './frame-settings';

/** A read receipt and a staff note are direct browser writes, separate
 * from the appointment a client can read. */
export type InboxReceipt = {
  readonly userId: UserId;
  readonly notificationIds: readonly NotificationId[];
  readonly readAtUtcMs: UtcEpochMs;
};

export type ShopSave =
  | ShopAct
  | InboxReceipt
  | {
      readonly appointmentId: AppointmentId;
      readonly note: AppointmentNote | null;
    };

/**
 * THE SAVES OF ONE TAB — every act a phone saved, in order, kept in the
 * tab's `sessionStorage` under its data state. Every phone of a Screens
 * page is the showcase's own origin in the same tab, so they share it: a
 * phone opens by replaying it, and hears the others' saves as they land
 * (the `storage` event), so a booking made as the client is on the
 * barber's schedule in the next phone. Closing the tab, or «Start over»,
 * empties it.
 *
 * Only the shops that can be written keep one: the lived-in shop and the
 * empty one. A loading or failing shop answers no save.
 *
 * Imports no fixture (`ShopAct` is a type), so the showcase's own pages
 * read it without loading the shop.
 */
/**
 * Where the tab keeps its pictures (`shop-bucket.ts`): one key per Storage
 * path, under this prefix. They are part of what the tab saved, so «Start
 * over» forgets them with the acts.
 */
export const SHOP_OBJECT_PREFIX = 'sc-object:';

export const ShopJournal = {
  /** The storage key of `data`'s saves; `null` for a shop that keeps none. */
  keyOf(data: DataState): string | null {
    return data === DataState.LivedIn || data === DataState.Empty
      ? `sc-shop-saves:${data}`
      : null;
  },

  /** The saves kept for `data`, oldest first; none when the storage holds nothing readable. */
  read(storage: Storage, data: DataState): readonly ShopSave[] {
    const key = ShopJournal.keyOf(data);
    if (key === null) return [];
    try {
      const kept: unknown = JSON.parse(storage.getItem(key) ?? '[]');
      return Array.isArray(kept) ? (kept as ShopSave[]) : [];
    } catch {
      return [];
    }
  },

  /** Keeps one more save for `data`. */
  append(storage: Storage, data: DataState, act: ShopSave): void {
    const key = ShopJournal.keyOf(data);
    if (key === null) return;
    storage.setItem(
      key,
      JSON.stringify([...ShopJournal.read(storage, data), act]),
    );
  },

  /** Forgets every save of every shop, and the pictures they kept: each phone opens on the starting shop again. */
  clear(storage: Storage): void {
    for (const data of Object.values(DataState)) {
      const key = ShopJournal.keyOf(data);
      if (key !== null) storage.removeItem(key);
    }
    const pictures: string[] = [];
    for (let at = 0; at < storage.length; at++) {
      const key = storage.key(at);
      if (key?.startsWith(SHOP_OBJECT_PREFIX)) pictures.push(key);
    }
    for (const key of pictures) storage.removeItem(key);
  },
} as const;
