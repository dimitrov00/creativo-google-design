import { describe, expect, it } from 'vitest';
import {
  AccountLifecycle,
  BlockReason,
  type CatalogCall,
  CatalogEdit,
  Role,
  ServiceStatus,
} from '@core/components';
import {
  OperationId,
  Result,
  ServiceCategoryId,
  ServiceId,
  UserId,
} from '@core/primitives';
import { AccessErrorCode, CatalogErrorCode } from '@core/errors';
import { Collections, type ServiceCategory, type User } from '@core/entities';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  memoryStore,
  memoryTxPorts,
  registeredUserFixture,
  serviceFixture,
  unwrapErr,
  unwrapOk,
} from '@core/testing';
import {
  admitCatalogCaller,
  type EditCatalogCommand,
  editCatalog,
} from './edit-catalog.pipeline';

/*
 * `editCatalog`: the token gate, then ONE commit that reads the caller,
 * every service and every category, asks again of the STORED account, and
 * writes what `CatalogEditSystem.plan` decided — the documents and their
 * rows, together or not at all.
 */

const OWNER = UserId.of('u-owner');
const EDITOR = UserId.of('u-editor');
const OP = OperationId.of('op-catalog-0001');
const HAIR = ServiceCategoryId.of('hair');
const CUT = ServiceId.of('cut');

const STORED_OWNER: User = registeredUserFixture({
  id: OWNER,
  roles: [Role.Admin],
});
const HAIR_CATEGORY: ServiceCategory = {
  id: HAIR,
  name: { en: 'Hair', bg: 'Коса' },
  sortOrder: 0,
};

function rig(caller: User | null = STORED_OWNER) {
  const store = memoryStore([
    ...(caller === null
      ? []
      : [{ path: [Collections.Users, caller.id], body: bodyOf(caller) }]),
    {
      path: [Collections.ServiceCategories, HAIR],
      body: bodyOf(HAIR_CATEGORY),
    },
    {
      path: [Collections.Services, CUT],
      body: bodyOf(serviceFixture({ id: CUT, categoryId: HAIR })),
    },
  ]);
  const tx = memoryTxPorts(store);
  return { store, tx, run: editCatalog(tx) };
}

const ARCHIVE_CUT: CatalogCall.Request = {
  catalogEdit: CatalogEdit.SetServiceStatus,
  serviceId: CUT,
  serviceStatus: ServiceStatus.Archived,
};

const call = (
  request: CatalogCall.Request,
  extra: Partial<EditCatalogCommand> = {},
): EditCatalogCommand =>
  ({
    callerUserId: OWNER,
    callerRoles: [Role.Admin],
    operationId: OP,
    ...request,
    ...extra,
  }) as EditCatalogCommand;

describe('editCatalog', () => {
  it('commits the act’s writes and its row in ONE plan, and answers the act', async () => {
    const { store, tx, run } = rig();
    const answer = await run(call(ARCHIVE_CUT));
    expect(answer).toEqual(
      Result.ok({ catalogEdit: CatalogEdit.SetServiceStatus }),
    );
    // The callable answers this value as it is: exactly the wire's keys.
    expect(Object.keys(unwrapOk(answer))).toEqual(['catalogEdit']);
    expect(tx.plans).toHaveLength(1);
    expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject({
      serviceStatus: ServiceStatus.Archived,
      writeOperationId: OP,
    });
    expect(auditRowsOf(tx.plans)).toEqual([
      expect.objectContaining({
        auditAction: 'CATALOG_SERVICE_CHANGED',
        catalogFields: ['serviceStatus'],
        actorAdminUserId: OWNER,
        recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
      }),
    ]);
  });

  it('adds a category under the act’s id — a replay of the act writes nothing more', async () => {
    const { store, tx, run } = rig();
    const add: CatalogCall.Request = {
      catalogEdit: CatalogEdit.AddCategory,
      categoryName: { en: 'Beard', bg: 'Брада' },
    };
    unwrapOk(await run(call(add)));
    unwrapOk(await run(call(add)));
    expect(store.get(`${Collections.ServiceCategories}/${OP}`)).toEqual({
      name: { en: 'Beard', bg: 'Брада' },
      sortOrder: 1,
    });
    expect(auditRowsOf(tx.plans)).toHaveLength(1);
  });

  it('a refusal of the system commits nothing', async () => {
    const { tx, run } = rig();
    const answer = await run(
      call({
        catalogEdit: CatalogEdit.RemoveCategory,
        serviceCategoryId: HAIR,
      }),
    );
    expect(unwrapErr(answer).errorCode).toBe(CatalogErrorCode.CategoryInUse);
    expect(tx.plans.flat()).toEqual([]);
  });

  describe('who may', () => {
    it('the token gate: no session, then no catalogue role — before anything is read', async () => {
      expect(
        unwrapErr(admitCatalogCaller({ callerUserId: null, callerRoles: [] })),
      ).toEqual({ errorCode: CatalogErrorCode.EditUnauthenticated });
      const { tx, run } = rig();
      expect(
        unwrapErr(await run(call(ARCHIVE_CUT, { callerRoles: [Role.Barber] }))),
      ).toEqual({ errorCode: CatalogErrorCode.EditForbidden });
      expect(tx.transactions).toHaveLength(0);
    });

    it('a content manager edits the catalogue, as they write the programs pages', async () => {
      const editor = registeredUserFixture({
        id: EDITOR,
        roles: [Role.ContentManager],
      });
      const { run } = rig(editor);
      expect(
        (
          await run(
            call(ARCHIVE_CUT, {
              callerUserId: EDITOR,
              callerRoles: [Role.ContentManager],
            }),
          )
        ).ok,
      ).toBe(true);
    });

    it('the STORED account decides: a role taken away since the token, a blocked account, no account', async () => {
      const demoted = registeredUserFixture({
        id: OWNER,
        roles: [Role.Barber],
      });
      expect(unwrapErr(await rig(demoted).run(call(ARCHIVE_CUT)))).toEqual({
        errorCode: CatalogErrorCode.EditForbidden,
      });

      const blocked = registeredUserFixture({
        id: OWNER,
        roles: [Role.Admin],
        ...AccountLifecycle.block(BlockReason.Manual, null),
      });
      expect(unwrapErr(await rig(blocked).run(call(ARCHIVE_CUT)))).toEqual({
        errorCode: AccessErrorCode.NotStaff,
      });

      const { tx, run } = rig(null);
      expect(unwrapErr(await run(call(ARCHIVE_CUT)))).toEqual({
        errorCode: AccessErrorCode.NotStaff,
      });
      expect(tx.plans.flat()).toEqual([]);
    });
  });
});
