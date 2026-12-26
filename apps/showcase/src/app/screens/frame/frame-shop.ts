import { BehaviorSubject, type Observable, defer, of } from 'rxjs';
import type { DocBody } from '@creativo/domains/contracts/components';
import { Roles } from '@creativo/domains/identity/components';
import type { AppointmentNote } from '@creativo/domains/customers/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  type PipelineError,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type { AppointmentNotePorts } from '@creativo/domains/customers/ports';
import type {
  CallableName,
  CallableWire,
  IdPorts,
} from '@creativo/domains/contracts/ports';
import type { InboxPorts } from '@creativo/domains/notifications/ports';
import { browserClockPorts } from '@creativo/infrastructure/browser';
import { SHOWCASE_CLOCK } from '../world/showcase-clock';
import {
  type AppointmentId,
  Result,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { MemoryStore } from '@creativo/domains/contracts/testing';
import { memoryInboxPorts } from '@creativo/domains/notifications/testing';
import {
  DataState,
  type FrameSettings,
  type Persona,
} from '../world/frame-settings';
import { PEOPLE, permissionsOf, storedUsers } from '../world/people';
import { type Shop, shopOf } from '../world/shop';
import type { ShopAct } from '../world/shop-acts';
import {
  applyReceipt,
  inboxOf,
  inboxPath,
  seedInboxes,
} from '../world/shop-inbox';
import { ShopJournal, type ShopSave } from '../world/shop-journal';
import {
  type ShopCaller,
  operationIdOf,
  perform,
  expireOffers,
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
  readonly nowUtcMs: () => UtcEpochMs;
  /** What the screens read, refilled from the store after every act. */
  readonly tables: ShopTables;
  /** What the store does not hold: the policy, the programs the content pages read. */
  readonly base: Shop;
  /** Ticks after every act that changed the store. */
  readonly changes: Observable<number>;
  readonly notes: AppointmentNotePorts;
  readonly inbox: InboxPorts;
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
  readonly before: readonly ShopSave[];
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
  if (settings.data === DataState.LivedIn) seedInboxes(store, base);
  const refused: { act: ShopAct; error: PipelineError }[] = [];
  const caller = callerOf(settings.persona);
  const mayBook = Roles.mayBook(caller.roles);
  const teamNotes = new Map<AppointmentId, AppointmentNote>();
  const applyNote = (id: AppointmentId, note: AppointmentNote | null) => {
    if (note === null) teamNotes.delete(id);
    else teamNotes.set(id, note);
  };
  const replay = async (act: ShopSave, index: number) => {
    if ('notificationIds' in act) {
      applyReceipt(store, act);
      return;
    }
    if ('note' in act) {
      if (mayBook) applyNote(act.appointmentId, act.note);
      return;
    }
    const answer = await perform(
      store,
      base.policy,
      act,
      callerOf(act.persona),
      index,
    );
    if (!answer.ok) refused.push({ act, error: answer.error });
  };
  for (const [index, act] of saves.before.entries()) await replay(act, index);
  let applied = saves.before.length;

  const tables = tablesOf(store);
  const clock = browserClockPorts();
  let start: UtcEpochMs | null = null;
  const nowUtcMs = () =>
    start === null
      ? SHOWCASE_CLOCK.nowUtcMs
      : UtcEpochMs.plusMs(
          SHOWCASE_CLOCK.nowUtcMs,
          UtcEpochMs.elapsedMs(start, clock.nowUtcMs()),
        );
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let closed = false;
  const scheduleExpiry = () => {
    if (timeout !== null) clearTimeout(timeout);
    if (closed) return;
    const due = tables.waitlist
      .flatMap((r) => (r.offerExpiresAtUtcMs ? [r.offerExpiresAtUtcMs] : []))
      .sort()[0];
    if (!due) return;
    start ??= clock.nowUtcMs();
    timeout = setTimeout(
      () =>
        void inTurn(async () => {
          if (closed) return;
          await expireOffers(store, base.policy, nowUtcMs());
          changed();
        }),
      Math.max(50, UtcEpochMs.elapsedMs(nowUtcMs(), due)),
    );
  };
  const changes = new BehaviorSubject(0);
  const changed = () => {
    refillTables(tables, store);
    scheduleExpiry();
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

  scheduleExpiry();
  const journal = saves.journal;
  const record = (save: ShopSave) => {
    if (journal !== null)
      ShopJournal.append(journal.storage, journal.data, save);
    applied += 1;
    changed();
  };
  const call = <N extends CallableName>(
    callable: N,
    input: CallableWire[N]['input'],
  ) =>
    inTurn(async () => {
      await catchUp();
      const act = {
        persona: settings.persona,
        callable,
        input,
        operationId: operationIdOf(callable, input, saves.ids.nextId),
      } as ShopAct;
      const before = new Map(store);
      const answer = await perform(
        store,
        base.policy,
        act,
        caller,
        applied,
        nowUtcMs(),
      );
      if (answer.ok && wrote(before, store)) record(act);
      return answer as Result<CallableWire[N]['answer'], PipelineError>;
    });

  // The other phones' saves, as the tab's storage tells of them.
  const key = journal === null ? null : ShopJournal.keyOf(journal.data);
  const catchUp = async () => {
    if (journal === null) return;
    const kept = ShopJournal.read(journal.storage, journal.data);
    if (kept.length < applied) {
      location.reload();
      return;
    }
    const fresh = kept.slice(applied);
    for (const [index, act] of fresh.entries())
      await replay(act, applied + index);
    applied = kept.length;
    if (fresh.length > 0) changed();
  };
  const hear = (event: StorageEvent) => {
    if (journal === null || event.storageArea !== journal.storage) return;
    if (event.key !== key && event.key !== null) return;
    void inTurn(catchUp);
  };
  if (journal !== null) addEventListener('storage', hear);

  const inbox: InboxPorts = {
    observeInbox: (uid) =>
      defer(() => {
        if (uid !== caller.userId) {
          return of(
            Result.err(
              RepositoryError.readFailed(inboxPath(uid), 'permission-denied'),
            ),
          );
        }
        return memoryInboxPorts(
          new Map([[uid, inboxOf(store, uid)]]),
        ).observeInbox(uid);
      }),
    markNotificationsRead: (userId, notificationIds, readAtUtcMs) =>
      inTurn(async () => {
        await catchUp();
        const receipt = { userId, notificationIds, readAtUtcMs };
        if (userId !== caller.userId || !applyReceipt(store, receipt)) {
          return Result.err(
            RepositoryError.writeFailed(inboxPath(userId), 'permission-denied'),
          );
        }
        record(receipt);
        return Result.ok(undefined);
      }),
  };

  // The book's own read and write boundary, matching appointmentNotes.
  // Read the latest journal inside the turn before appending a cancellation
  // reason, even if the other phone's storage event is still on its way.
  const writeNote = (id: AppointmentId, note: AppointmentNote | null) => {
    const path = `${Collections.AppointmentNotes}/${id}`;
    if (
      !mayBook ||
      (note !== null &&
        (note.id !== id ||
          note.authorUserId !== caller.userId ||
          !store.has(`${Collections.Appointments}/${id}`)))
    ) {
      return Result.err(RepositoryError.writeFailed(path, 'permission-denied'));
    }
    applyNote(id, note);
    record({ appointmentId: id, note });
    return Result.ok(undefined);
  };
  const notes: AppointmentNotePorts = {
    observeAppointmentNote: (id) =>
      defer(() =>
        of(
          mayBook
            ? Result.ok(teamNotes.get(id) ?? null)
            : Result.err(
                RepositoryError.readFailed(
                  `${Collections.AppointmentNotes}/${id}`,
                  'permission-denied',
                ),
              ),
        ),
      ),
    saveAppointmentNote: (id, note) =>
      inTurn(async () => {
        await catchUp();
        return writeNote(id, note);
      }),
    updateAppointmentNote: (id, decide) =>
      inTurn(async () => {
        if (!mayBook)
          return Result.err(
            RepositoryError.writeFailed(
              `${Collections.AppointmentNotes}/${id}`,
              'permission-denied',
            ),
          );
        await catchUp();
        const next = decide(teamNotes.get(id) ?? null);
        if (next === null) return Result.ok(null);
        const write = writeNote(id, next);
        return write.ok ? Result.ok(next) : write;
      }),
  };

  const keep = (path: string, body: DocBody | null) => {
    if (body === null) store.delete(path);
    else store.set(path, body);
    changed();
  };

  return {
    store,
    nowUtcMs,
    tables,
    base,
    changes,
    notes,
    inbox,
    call,
    keep,
    refused,
    close: () => {
      closed = true;
      if (timeout !== null) clearTimeout(timeout);
      removeEventListener('storage', hear);
    },
  };
}
