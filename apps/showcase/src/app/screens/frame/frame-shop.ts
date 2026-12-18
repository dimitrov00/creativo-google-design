import { BehaviorSubject, type Observable } from 'rxjs';
import type { DocBody } from '@core/components';
import type { PipelineError } from '@core/errors';
import type { CallableName, CallableWire, IdPorts } from '@core/ports';
import type { Result } from '@core/primitives';
import type { MemoryStore } from '@core/testing';
import type {
  DataState,
  FrameSettings,
  Persona,
} from '../world/frame-settings';
import { PEOPLE, permissionsOf, storedUsers } from '../world/people';
import { type Shop, shopOf } from '../world/shop';
import type { ShopAct } from '../world/shop-acts';
import { ShopJournal } from '../world/shop-journal';
import {
  type ShopCaller,
  operationIdOf,
  perform,
  sweepCapacity,
} from '../world/shop-server';
import {
  type ShopTables,
  refillTables,
  storeOf,
  tablesOf,
} from '../world/shop-store';

/**
 * ONE PHONE'S SHOP — the starting shop of its data state as a store, the
 * acts before it replayed over it, and every save the phone makes from
 * then on performed by the server's pipelines (`shop-server.ts`) and kept.
 * The read ports read {@link FrameShop.tables}, refilled after every act,
 * and re-read on {@link FrameShop.changes}, as Firestore's listeners would
 * hear the write.
 */
export type FrameShop = {
  /** The shop's documents, as the server reads and writes them. */
  readonly store: MemoryStore;
  /** What the screens read, refilled from the store after every act. */
  readonly tables: ShopTables;
  /** What the store does not hold: the policy, the programs the content pages read. */
  readonly base: Shop;
  /** Ticks after every act that changed the store. */
  readonly changes: Observable<number>;
  /** A call of the phone's person: performed, and kept when it changed the shop. */
  readonly call: <N extends CallableName>(
    callable: N,
    input: CallableWire[N]['input'],
  ) => Promise<Result<CallableWire[N]['answer'], PipelineError>>;
  /**
   * A browser's own write — one the rules let the app make without a
   * callable (a visit's photo): kept in the store and heard by every read,
   * `null` removing the document. Not journaled: the other phones of the
   * tab do not see it.
   */
  readonly keep: (path: string, body: DocBody | null) => void;
  /** The acts the replay could not perform, with the server's answer. */
  readonly refused: readonly {
    readonly act: ShopAct;
    readonly error: PipelineError;
  }[];
  /** Stops hearing the other phones' saves. */
  readonly close: () => void;
};

/** Where a phone's saves come from and go. */
export type FrameSaves = {
  /** The acts the phone opens after, oldest first. */
  readonly before: readonly ShopAct[];
  /** Mints the operation id of a call that carries none (`ID_PORTS`'s). */
  readonly ids: IdPorts;
  /**
   * Where the phone keeps what it saves, and hears the other phones'
   * saves: the tab's storage under the data state. `null` keeps them to
   * the phone (a journey's step, a spec).
   */
  readonly journal: {
    readonly storage: Storage;
    readonly data: DataState;
  } | null;
};

/** The caller a person's session makes: their account and its roles. */
export function callerOf(persona: Persona): ShopCaller {
  const user = PEOPLE[persona].user;
  return user === null
    ? { userId: null, roles: [] }
    : { userId: user.id, roles: user.roles };
}

/** Whether an act wrote anything: a document added, replaced or removed. */
function wrote(before: ReadonlyMap<string, unknown>, after: MemoryStore) {
  if (before.size !== after.size) return true;
  for (const [key, body] of after) if (before.get(key) !== body) return true;
  return false;
}

/** The saves a phone of the tab opens after: the tab's journal of its data state. */
export function tabSaves(
  storage: Storage,
  data: DataState,
  ids: IdPorts,
): FrameSaves {
  return {
    before: ShopJournal.read(storage, data),
    ids,
    journal: ShopJournal.keyOf(data) === null ? null : { storage, data },
  };
}

export async function openFrameShop(
  settings: FrameSettings,
  saves: FrameSaves,
): Promise<FrameShop> {
  const base = shopOf(settings.data);
  const store = storeOf(
    base,
    storedUsers(),
    permissionsOf(settings.permissions),
  );
  // Book's calendar months, as production's 03:00 sweep leaves them.
  await sweepCapacity(store, base.policy);
  const refused: { act: ShopAct; error: PipelineError }[] = [];
  const replay = async (act: ShopAct) => {
    const answer = await perform(
      store,
      base.policy,
      act,
      callerOf(act.persona),
    );
    if (!answer.ok) refused.push({ act, error: answer.error });
  };
  for (const act of saves.before) await replay(act);
  let applied = saves.before.length;

  const tables = tablesOf(store);
  const changes = new BehaviorSubject(0);
  const changed = () => {
    refillTables(tables, store);
    changes.next(changes.value + 1);
  };

  // One act at a time, the phone's own and the others', in the order they
  // land: every phone then replays the same acts in the same order.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next;
    return next;
  };

  const caller = callerOf(settings.persona);
  const call = <N extends CallableName>(
    callable: N,
    input: CallableWire[N]['input'],
  ) =>
    inTurn(async () => {
      const act = {
        persona: settings.persona,
        callable,
        input,
        operationId: operationIdOf(callable, input, saves.ids.nextId),
      } as ShopAct;
      const before = new Map(store);
      const answer = await perform(store, base.policy, act, caller);
      if (answer.ok && wrote(before, store)) {
        applied += 1;
        if (saves.journal !== null) {
          ShopJournal.append(saves.journal.storage, saves.journal.data, act);
        }
        changed();
      }
      return answer as Result<CallableWire[N]['answer'], PipelineError>;
    });

  // The other phones' saves, as the tab's storage tells of them.
  const journal = saves.journal;
  const key = journal === null ? null : ShopJournal.keyOf(journal.data);
  const hear = (event: StorageEvent) => {
    if (journal === null || event.storageArea !== journal.storage) return;
    if (event.key !== key && event.key !== null) return;
    void inTurn(async () => {
      const kept = ShopJournal.read(journal.storage, journal.data);
      if (kept.length < applied) {
        // The tab started over: open on the starting shop again.
        location.reload();
        return;
      }
      const fresh = kept.slice(applied);
      for (const act of fresh) await replay(act);
      applied = kept.length;
      if (fresh.length > 0) changed();
    });
  };
  if (journal !== null) addEventListener('storage', hear);

  const keep = (path: string, body: DocBody | null) => {
    if (body === null) store.delete(path);
    else store.set(path, body);
    changed();
  };

  return {
    store,
    tables,
    base,
    changes,
    call,
    keep,
    refused,
    close: () => removeEventListener('storage', hear),
  };
}
