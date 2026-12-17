import {
  Actor,
  type CatalogCall,
  type Role,
  Roles,
  type WriteOp,
} from '@core/components';
import { type OperationId, Result, type UserId } from '@core/primitives';
import {
  type AccessError,
  CatalogError,
  type RepositoryError,
} from '@core/errors';
import {
  Collections,
  type Service,
  type ServiceCategory,
  type User,
} from '@core/entities';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  QuerySpec,
} from '@core/ports';
import {
  type CatalogEditError,
  CatalogEditSystem,
  StaffAccessSystem,
} from '@core/systems';
import { TEAM_SERVICES } from './team-caller.pipeline';

/**
 * `editCatalog` — the shop's catalogue, edited in the app
 * (`docs/designs/catalogue-editor.md`): a category added, renamed, removed
 * or reordered; a service added, changed, archived or restored, or
 * reordered — ONE act per call, on `catalogEdit`.
 *
 * 1. **Who may**, on the VERIFIED token: a signed-in session
 *    (`CATALOG_EDIT_UNAUTHENTICATED`) holding a role that writes the
 *    catalogue (`Roles.CATALOG` — the rules' `isCatalogManager()`, the
 *    programs pages' gate; else `CATALOG_EDIT_FORBIDDEN`).
 * 2. **ONE commit** (Law 4: the transaction is the sandwich) that reads
 *    `users/{caller}`, every service and every category, and asks again of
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

export type EditCatalogPorts = CommitPorts & ClockPorts & HashPorts;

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
};

export const editCatalog =
  (ports: EditCatalogPorts) =>
  async (
    cmd: EditCatalogCommand,
  ): Promise<
    Result<CatalogCall.Saved, CatalogEditError | AccessError | RepositoryError>
  > => {
    const admitted = admitCatalogCaller(cmd);
    if (!admitted.ok) return admitted;
    const callerUserId = admitted.value;
    // Read once, before the transaction: `decide` may run more than once.
    const nowUtcMs = ports.nowUtcMs();
    const committed = await ports.commit(
      async (tx): Promise<Snapshot> => {
        const [caller, services, categories] = await Promise.all([
          tx.get<User>([Collections.Users, callerUserId]),
          tx.query<Service>(TEAM_SERVICES),
          tx.query<ServiceCategory>(CATALOG_CATEGORIES),
        ]);
        return { caller, services, categories };
      },
      ({
        caller,
        services,
        categories,
      }): Result<
        { readonly writes: readonly WriteOp[] },
        CatalogEditError | AccessError
      > => {
        const staff = StaffAccessSystem.staffOf(caller, nowUtcMs);
        if (!staff.ok) return staff;
        if (!Roles.managesCatalog(staff.value.roles)) {
          return Result.err(CatalogError.editForbidden());
        }
        const planned = CatalogEditSystem.plan(
          cmd,
          { services, categories },
          {
            operationId: cmd.operationId,
            actor: Actor.forCaller(callerUserId, staff.value.roles),
            nowUtcMs,
          },
          ports.hash,
        );
        return planned.ok ? Result.ok({ writes: planned.value }) : planned;
      },
    );
    return committed.ok
      ? Result.ok({ catalogEdit: cmd.catalogEdit })
      : committed;
  };
