import { Actor, type Role, Roles } from '@creativo/domains/identity/components';
import {
  type CatalogCall,
  CatalogEdit,
} from '@creativo/domains/catalog/components';
import type { WriteOp } from '@creativo/domains/contracts/components';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import {
  type OperationId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import type { AccessError } from '@creativo/domains/identity/errors';
import { CatalogError } from '@creativo/domains/catalog/errors';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { User } from '@creativo/domains/identity/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  LogPorts,
  QuerySpec,
  ReadTx,
  StoredObjectCopyPorts,
} from '@creativo/domains/contracts/ports';
import type { StoredObjectDeletePorts } from '@creativo/domains/governance/ports';
import {
  type CatalogEditError,
  CatalogEditSystem,
  ServiceCoverSystem,
} from '@creativo/domains/catalog/systems';
import { StaffAccessSystem } from '@creativo/domains/team/systems';
import { shopDaysOf } from './fold-service-changes.pipeline';
import {
  TEAM_LOCATIONS,
  TEAM_SERVICES,
} from '@creativo/domains/team/pipelines';

/**
 * `editCatalog` — the shop's catalogue, edited in the app
 * (`docs/designs/catalogue-editor.md`): a category added, renamed, removed
 * or reordered; a service added — published, as a draft, or from a launch
 * day — changed, archived or restored, or reordered; a new service not
 * published yet launched, sent back to a draft or thrown away, its own
 * cover deleted after the commit
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`)
 * — ONE act per call, on `catalogEdit`.
 *
 * 1. **Who may**, on the VERIFIED token: a signed-in session
 *    (`CATALOG_EDIT_UNAUTHENTICATED`) holding a role that writes the
 *    catalogue (`Roles.CATALOG` — the rules' `isCatalogManager()`, the
 *    programs pages' gate; else `CATALOG_EDIT_FORBIDDEN`).
 * 2. **ONE commit** (Law 4: the transaction is the sandwich) that reads
 *    `users/{caller}`, every service, category, saved draft and shop (each
 *    shop's today, on its own wall clock, is what a scheduled change must
 *    come after — Law 7, read once here), and asks again of
 *    the STORED account — a staff member's, not blocked or erased
 *    (`StaffAccessSystem.staffOf`, `ACCESS_NOT_STAFF`), still holding a
 *    catalogue role (`CATALOG_EDIT_FORBIDDEN`): a token minted before a
 *    role was taken away edits nothing.
 * 3. **The plan** (`CatalogEditSystem.plan`): only the documents that
 *    change, at the root, each with ONE audit row credited to the caller
 *    over their stored roles; the rows land with the writes or not at all.
 *    An added document's id is the act's, so a replay finds it and writes
 *    nothing.
 *
 * A COVER (`SET_SERVICE_COVER`, the `setBarberPhoto` precedent) is a
 * picture the caller staged under their own account
 * (`pending/{caller}/{name}`); the bytes never ride the call. Before the
 * commit above:
 *
 * 4. **Who may, and whether it landed** — the same commit, writing
 *    nothing: a refusal is answered before any object is touched, and a
 *    service that already holds THIS act's cover answers at once.
 * 5. **The bytes.** The act's own object under `media/services/{id}/` is
 *    there already (a retry, or a replay that copied before) — else the
 *    staged object is (`CATALOG_SERVICE_COVER_MISSING`), is a picture the
 *    shop shows (`CATALOG_SERVICE_COVER_INVALID`), and is copied there —
 *    before the service names it, so no reader follows a path to nothing.
 *    A commit refused after the copy deletes it.
 *
 * After ANY cover act lands, the staged upload and the cover it replaced
 * or removed (one of the service's own) are deleted — a failure is logged
 * (`catalog.cover_cleanup_failed`), never the call's answer: the bucket's
 * lifecycle rule takes a staged upload a day later.
 *
 * The answer: `{ catalogEdit }` — the screen reads the catalogue's own
 * stream for what changed. A refusal commits nothing.
 */

/** The verified caller — never the payload's. */
export type CatalogCaller = {
  /** The verified session's uid; `null` without one. */
  readonly callerUserId: UserId | null;
  /** The verified token's known roles. */
  readonly callerRoles: readonly Role[];
};

/** The call as the wire decoded it, with the verified caller. */
export type EditCatalogCommand = CatalogCall.Request &
  CatalogCaller & {
    /** The act's name — REQUIRED: a replay is the same act, and an added document's id. */
    readonly operationId: OperationId;
  };

export type EditCatalogPorts = CommitPorts &
  ClockPorts &
  HashPorts &
  StoredObjectCopyPorts &
  StoredObjectDeletePorts &
  LogPorts;

/** Every saved draft — at most one per service. */
export const CATALOG_DRAFTS: QuerySpec = {
  collection: [Collections.ServiceDrafts],
  where: [],
  orderBy: [],
  // unbounded-ok: at most one draft per service of one tenant's catalogue
  limit: null,
};

/** Every category — a new one sorts after them all. */
export const CATALOG_CATEGORIES: QuerySpec = {
  collection: [Collections.ServiceCategories],
  where: [],
  orderBy: [],
  // unbounded-ok: the categories of one tenant's catalogue, a handful
  limit: null,
};

/**
 * The caller of `editCatalog` — a uid whose claims hold a role that
 * writes the catalogue, or the refusal. The wire asks it before it reads
 * the payload; the pipeline asks it again.
 */
export function admitCatalogCaller(
  caller: CatalogCaller,
): Result<
  UserId,
  CatalogError.EditUnauthenticated | CatalogError.EditForbidden
> {
  if (caller.callerUserId === null) {
    return Result.err(CatalogError.editUnauthenticated());
  }
  return Roles.managesCatalog(caller.callerRoles)
    ? Result.ok(caller.callerUserId)
    : Result.err(CatalogError.editForbidden());
}

type Snapshot = {
  readonly caller: User | null;
  readonly services: readonly Service[];
  readonly categories: readonly ServiceCategory[];
  readonly drafts: readonly ServiceDraftRecord[];
  readonly locations: readonly ShopLocation[];
};

type Refusal = CatalogEditError | AccessError | RepositoryError;

/** What the commit leaves for the steps after it. */
type Decided = {
  readonly writes: readonly WriteOp[];
  /** The cover the act replaced or removed, when it is one to delete. */
  readonly replacedPath: string | null;
};

/** The whole catalogue and the caller's stored account, inside the transaction. */
function readCatalog(callerUserId: UserId) {
  return async (tx: ReadTx): Promise<Snapshot> => {
    const [caller, services, categories, drafts, locations] = await Promise.all(
      [
        tx.get<User>([Collections.Users, callerUserId]),
        tx.query<Service>(TEAM_SERVICES),
        tx.query<ServiceCategory>(CATALOG_CATEGORIES),
        tx.query<ServiceDraftRecord>(CATALOG_DRAFTS),
        tx.query<ShopLocation>(TEAM_LOCATIONS),
      ],
    );
    return { caller, services, categories, drafts, locations };
  };
}

/** The stored account asked again, then the act planned over the stored catalogue. */
function decide(
  { caller, services, categories, drafts, locations }: Snapshot,
  cmd: EditCatalogCommand,
  callerUserId: UserId,
  nowUtcMs: UtcEpochMs,
  hash: (input: string) => string,
): Result<Decided, CatalogEditError | AccessError> {
  const staff = StaffAccessSystem.staffOf(caller, nowUtcMs);
  if (!staff.ok) return staff;
  if (!Roles.managesCatalog(staff.value.roles)) {
    return Result.err(CatalogError.editForbidden());
  }
  const facts = { services, categories, drafts };
  const planned = CatalogEditSystem.plan(
    cmd,
    facts,
    {
      operationId: cmd.operationId,
      actor: Actor.forCaller(callerUserId, staff.value.roles),
      nowUtcMs,
      shopDays: shopDaysOf(locations, nowUtcMs),
    },
    hash,
  );
  if (!planned.ok) return planned;
  return Result.ok({
    writes: planned.value,
    replacedPath:
      planned.value.length === 0
        ? null
        : CatalogEditSystem.coverLeftBehind(cmd, facts, cmd.operationId),
  });
}

export const editCatalog =
  (ports: EditCatalogPorts) =>
  async (
    cmd: EditCatalogCommand,
  ): Promise<Result<CatalogCall.Saved, Refusal>> => {
    const admitted = admitCatalogCaller(cmd);
    if (!admitted.ok) return admitted;
    const callerUserId = admitted.value;
    const saved = Result.ok({ catalogEdit: cmd.catalogEdit });
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const read = readCatalog(callerUserId);
    const decideAct = (snapshot: Snapshot) =>
      decide(snapshot, cmd, callerUserId, nowUtcMs, ports.hash);

    // 4–5. A cover's bytes, in place before the service names them.
    let copiedPath: string | null = null;
    let stagedPath: string | null = null;
    if (cmd.catalogEdit === CatalogEdit.SetServiceCover) {
      const planned = ServiceCoverSystem.planOf({
        callerUserId,
        serviceId: cmd.serviceId,
        operationId: cmd.operationId,
        stagedName: cmd.stagedName,
        mediaWidth: cmd.mediaWidth,
        mediaHeight: cmd.mediaHeight,
      });
      if (!planned.ok) return planned;
      const plan = planned.value;
      const asked = await ports.commit(
        read,
        (
          snapshot,
        ): Result<
          { readonly held: boolean; readonly writes: readonly WriteOp[] },
          CatalogEditError | AccessError
        > => {
          const decided = decideAct(snapshot);
          return decided.ok
            ? Result.ok({ held: decided.value.writes.length === 0, writes: [] })
            : decided;
        },
      );
      if (!asked.ok) return asked;
      if (asked.value.held) return saved;
      const bytes = await placeCover(
        ports,
        plan.stagedPath,
        plan.media.mediaPath,
      );
      if (!bytes.ok) return bytes;
      copiedPath = plan.media.mediaPath;
      stagedPath = plan.stagedPath;
    }

    // 1–3. The act, in one commit.
    const committed = await ports.commit(read, decideAct);
    if (!committed.ok) {
      // The service names no such object: the copy is nobody's.
      if (copiedPath !== null) {
        await discard(ports, copiedPath, cmd.operationId);
      }
      return committed;
    }

    // What follows a cover that landed.
    if (stagedPath !== null) await discard(ports, stagedPath, cmd.operationId);
    const { replacedPath } = committed.value;
    if (replacedPath !== null) {
      await discard(ports, replacedPath, cmd.operationId);
    }
    return saved;
  };

/**
 * The act's cover object in place: there already (a retry or a replay that
 * copied before), or copied from the staged upload once that is there and
 * is a picture the shop shows.
 */
async function placeCover(
  ports: StoredObjectCopyPorts,
  fromStagedPath: string,
  toMediaPath: string,
): Promise<Result<void, CatalogError | RepositoryError>> {
  const landed = await ports.statStoredObject(toMediaPath);
  if (!landed.ok) return landed;
  if (landed.value !== null) return Result.ok(undefined);
  const staged = await ports.statStoredObject(fromStagedPath);
  if (!staged.ok) return staged;
  if (staged.value === null) {
    return Result.err(CatalogError.serviceCoverMissing());
  }
  const picture = ServiceCoverSystem.admitObject(staged.value);
  if (!picture.ok) return picture;
  return ports.copyStoredObject(fromStagedPath, toMediaPath);
}

/** One object nothing names any more, deleted — a failure is logged, never the call's answer. */
async function discard(
  ports: StoredObjectDeletePorts & LogPorts,
  path: string,
  operationId: OperationId,
): Promise<void> {
  const deleted = await ports.deleteStoredObject(path);
  if (!deleted.ok) {
    ports.log('warn', LogEvent.CatalogCoverCleanupFailed, {
      path,
      operationId,
      errorCode: deleted.error.errorCode,
    });
  }
}
