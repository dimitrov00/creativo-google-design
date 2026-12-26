import { describe, expect, it } from 'vitest';
import {
  AccountLifecycle,
  BlockReason,
  Role,
} from '@creativo/domains/identity/components';
import {
  type CatalogCall,
  CatalogEdit,
  ServiceSchedule,
  ServiceLifecycle,
  ServiceStatus,
  ServiceAddOn,
  VariantIcon,
} from '@creativo/domains/catalog/components';
import { StoredObjectFacts } from '@creativo/domains/contracts/components';
import {
  BarberId,
  MediaRefId,
  OperationId,
  Result,
  ServiceCategoryId,
  ServiceId,
  ServiceVariantId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import { AccessErrorCode } from '@creativo/domains/identity/errors';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  Service,
  ServiceCategory,
} from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  CatalogEditSystem,
  OfferingPriceSystem,
} from '@creativo/domains/catalog/systems';
import type { CommitPlan } from '@creativo/domains/contracts/ports';
import {
  auditRowsOf,
  bodyOf,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  localDate,
  memoryStore,
  memoryTxPorts,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  locationFixture,
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import {
  admitCatalogCaller,
  type EditCatalogCommand,
  editCatalog,
} from './edit-catalog.pipeline';

/*
 * `editCatalog`: the token gate, then ONE commit that reads the caller,
 * every service and every category, asks again of the STORED account, and
 * writes what `CatalogEditSystem.plan` decided — the documents and their
 * rows, together or not at all. A cover's bytes are placed first, from the
 * caller's staged upload, and what it leaves behind is deleted after.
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

const STAGED_NAME = 'a1b2c3d4-staged';
const STAGED = `pending/${OWNER}/${STAGED_NAME}`;
const COVER = `media/services/${CUT}/${OP}`;
const OLDER = `media/services/${CUT}/op-catalog-older`;
const JPEG = StoredObjectFacts.unmeasured(90_000, 'image/jpeg');

/** The seven cover fields of an object under `path`, 1200 × 1500, a centred crop. */
const coverAt = (path: string, mediaId: string) => ({
  coverMediaId: MediaRefId.of(mediaId),
  coverMediaPath: path,
  coverMediaWidth: 1200,
  coverMediaHeight: 1500,
  coverMediaBlurhash: null,
  coverMediaFocalX: 0.5,
  coverMediaFocalY: 0.5,
});

type RigOptions = {
  readonly service?: Service;
  /** The shops stored — their zones say what day it is at each. */
  readonly locations?: readonly ShopLocation[];
  /** The objects in Storage, by path; the staged JPEG unless told. */
  readonly objects?: Readonly<Record<string, StoredObjectFacts>>;
  /** The paths whose copy or delete fails. */
  readonly failing?: readonly string[];
  readonly commit?: (commit: CommitPlan) => CommitPlan;
};

function rig(caller: User | null = STORED_OWNER, options: RigOptions = {}) {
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
      body: bodyOf(
        options.service ?? serviceFixture({ id: CUT, categoryId: HAIR }),
      ),
    },
    ...(options.locations ?? []).map((location) => ({
      path: [Collections.Locations, location.id],
      body: bodyOf(location),
    })),
  ]);
  const objects = new Map<string, StoredObjectFacts>(
    Object.entries(options.objects ?? { [STAGED]: JPEG }),
  );
  const failing = options.failing ?? [];
  /** Every Storage call, in order: `stat:<path>`, `copy:<from>→<to>`, `delete:<path>`. */
  const storage: string[] = [];
  const logged: { level: string; msg: string; fields: unknown }[] = [];
  const tx = memoryTxPorts(store);
  const commit = options.commit ? options.commit(tx.commit) : tx.commit;
  const failed = (path: string) =>
    Result.err(RepositoryError.writeFailed(path, 'storage/internal'));
  return {
    store,
    tx,
    objects,
    storage,
    logged,
    run: editCatalog({
      ...tx,
      commit,
      statStoredObject: async (path) => {
        storage.push(`stat:${path}`);
        return Result.ok(objects.get(path) ?? null);
      },
      copyStoredObject: async (fromPath, toPath) => {
        storage.push(`copy:${fromPath}→${toPath}`);
        const source = objects.get(fromPath);
        if (source === undefined || failing.includes(toPath)) {
          return failed(toPath);
        }
        objects.set(toPath, source);
        return Result.ok(undefined);
      },
      deleteStoredObject: async (path) => {
        storage.push(`delete:${path}`);
        if (failing.includes(path)) return failed(path);
        objects.delete(path);
        return Result.ok(undefined);
      },
      log: (level, msg, fields) => logged.push({ level, msg, fields }),
    }),
  };
}

const SET_COVER: CatalogCall.Request = {
  catalogEdit: CatalogEdit.SetServiceCover,
  serviceId: CUT,
  stagedName: STAGED_NAME,
  mediaWidth: 1200,
  mediaHeight: 1500,
};

const REMOVE_COVER: CatalogCall.Request = {
  catalogEdit: CatalogEdit.RemoveServiceCover,
  serviceId: CUT,
};

/** The plans that wrote something: a cover's first commit only asks. */
const written = (plans: readonly (readonly unknown[])[]) =>
  plans.filter((plan) => plan.length > 0);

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

  describe('drafts and scheduled changes', () => {
    const stored = serviceFixture({ id: CUT, categoryId: HAIR });
    const repriced = {
      ...CatalogEditSystem.draftOf(stored),
      priceCents: stored.priceCents + 700,
    };
    const FIRST = localDate('2026-10-01');

    it('a saved draft is its own document; saving the sheet now publishes it in the same commit', async () => {
      const { store, tx, run } = rig();
      unwrapOk(
        await run(
          call({
            catalogEdit: CatalogEdit.SaveServiceDraft,
            serviceId: CUT,
            ...repriced,
          }),
        ),
      );
      expect(store.get(`${Collections.ServiceDrafts}/${CUT}`)).toMatchObject({
        priceCents: repriced.priceCents,
        draftedByUserId: OWNER,
        draftedAtUtcMs: FIXTURE_NOW_UTC_MS,
      });
      // The client's catalogue is untouched until the draft is published.
      expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject({
        priceCents: stored.priceCents,
      });
      unwrapOk(
        await run(
          call(
            {
              catalogEdit: CatalogEdit.ChangeService,
              ...ServiceAddOn.none(),
              serviceId: CUT,
              ...repriced,
            },
            { operationId: OperationId.of('op-catalog-0002') },
          ),
        ),
      );
      expect(store.get(`${Collections.ServiceDrafts}/${CUT}`)).toBeUndefined();
      expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject({
        priceCents: repriced.priceCents,
      });
      expect(auditRowsOf(tx.plans).map((row) => row.auditAction)).toEqual([
        'CATALOG_SERVICE_DRAFT_SAVED',
        'CATALOG_SERVICE_CHANGED',
        'CATALOG_SERVICE_DRAFT_DISCARDED',
      ]);
    });

    it('schedules a change after today on the shop’s own clock; today itself is refused, committing nothing', async () => {
      const { store, tx, run } = rig(STORED_OWNER, {
        locations: [locationFixture()],
      });
      const schedule = (fromLocalDate: typeof FIRST) =>
        call({
          catalogEdit: CatalogEdit.ScheduleServiceChange,
          serviceId: CUT,
          ...repriced,
          fromLocalDate,
        });
      expect(unwrapErr(await run(schedule(FIXTURE_TODAY)))).toEqual({
        errorCode: CatalogErrorCode.ScheduleNotAfterToday,
        fromLocalDate: FIXTURE_TODAY,
        shopLocalDate: FIXTURE_TODAY,
      });
      expect(tx.plans.flat()).toEqual([]);
      unwrapOk(await run(schedule(FIRST)));
      expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject({
        priceCents: stored.priceCents,
        ...ServiceSchedule.of(
          FIRST,
          unwrapOk(CatalogEditSystem.serviceFields(repriced, [HAIR_CATEGORY])),
        ),
        writeOperationId: OP,
      });
    });

    it('with no shop stored, no day is after today: refused', async () => {
      const { run } = rig();
      expect(
        unwrapErr(
          await run(
            call({
              catalogEdit: CatalogEdit.ScheduleServiceChange,
              serviceId: CUT,
              ...repriced,
              fromLocalDate: FIRST,
            }),
          ),
        ),
      ).toMatchObject({ shopLocalDate: null });
    });
  });

  describe('a new service before it is published', () => {
    const draft = {
      name: { en: 'Skin fade', bg: 'Скин фейд' },
      description: { en: '', bg: '' },
      categoryId: HAIR,
      priceCents: 3000,
      currency: 'EUR',
      durationMinutes: 40,
      setupMinutes: 0,
      cleanupMinutes: 5,
    } as const;
    const ADDED = ServiceId.of(OP);
    const LAUNCH = localDate('2026-10-01');
    const op = (n: number) => ({
      operationId: OperationId.of(`op-catalog-000${n}`),
    });

    it('a draft is stored for the staff, given a launch day, then published at once — the day deleted with it', async () => {
      const { store, tx, run } = rig(STORED_OWNER, {
        locations: [locationFixture()],
      });
      unwrapOk(
        await run(
          call({
            catalogEdit: CatalogEdit.AddService,
            ...ServiceAddOn.none(),
            serviceStatus: ServiceStatus.Draft,
            ...draft,
          }),
        ),
      );
      const path = `${Collections.Services}/${ADDED}`;
      expect(store.get(path)).toMatchObject({
        serviceStatus: ServiceStatus.Draft,
        priceCents: 3000,
      });
      expect(store.get(path)).not.toHaveProperty('launchLocalDate');

      unwrapOk(
        await run(
          call(
            {
              catalogEdit: CatalogEdit.LaunchService,
              ...ServiceAddOn.none(),
              serviceId: ADDED,
              serviceStatus: ServiceStatus.Upcoming,
              launchLocalDate: LAUNCH,
              ...draft,
            },
            op(2),
          ),
        ),
      );
      expect(store.get(path)).toMatchObject({
        serviceStatus: ServiceStatus.Upcoming,
        launchLocalDate: LAUNCH,
      });

      unwrapOk(
        await run(
          call(
            {
              catalogEdit: CatalogEdit.LaunchService,
              ...ServiceAddOn.none(),
              serviceId: ADDED,
              serviceStatus: ServiceStatus.Active,
              ...draft,
              priceCents: 3200,
            },
            op(3),
          ),
        ),
      );
      expect(store.get(path)).toMatchObject({
        serviceStatus: ServiceStatus.Active,
        priceCents: 3200,
        writeOperationId: 'op-catalog-0003',
      });
      expect(store.get(path)).not.toHaveProperty('launchLocalDate');
      expect(
        auditRowsOf(tx.plans).map((row) => [
          row.auditAction,
          'catalogFields' in row ? row.catalogFields : null,
        ]),
      ).toEqual([
        ['CATALOG_SERVICE_ADDED', expect.arrayContaining(['serviceStatus'])],
        ['CATALOG_SERVICE_CHANGED', ['launchLocalDate', 'serviceStatus']],
        [
          'CATALOG_SERVICE_CHANGED',
          ['launchLocalDate', 'priceCents', 'serviceStatus'],
        ],
      ]);
    });

    it('a launch day the shop has reached is refused, committing nothing', async () => {
      const { tx, run } = rig(STORED_OWNER, {
        locations: [locationFixture()],
      });
      expect(
        unwrapErr(
          await run(
            call({
              catalogEdit: CatalogEdit.AddService,
              ...ServiceAddOn.none(),
              serviceStatus: ServiceStatus.Upcoming,
              launchLocalDate: FIXTURE_TODAY,
              ...draft,
            }),
          ),
        ).errorCode,
      ).toBe(CatalogErrorCode.ScheduleNotAfterToday);
      expect(tx.plans.flat()).toEqual([]);
    });

    it('a draft thrown away is removed with its row, and its own cover is deleted after the commit', async () => {
      const own = `media/services/${CUT}/op-catalog-cover`;
      const { store, tx, run, storage } = rig(STORED_OWNER, {
        service: serviceFixture({
          id: CUT,
          categoryId: HAIR,
          ...ServiceLifecycle.draft(),
          ...coverAt(own, 'op-catalog-cover'),
        }),
        objects: { [own]: JPEG },
      });
      unwrapOk(
        await run(
          call({ catalogEdit: CatalogEdit.DiscardService, serviceId: CUT }),
        ),
      );
      expect(store.get(`${Collections.Services}/${CUT}`)).toBeUndefined();
      expect(auditRowsOf(tx.plans).map((row) => row.auditAction)).toEqual([
        'CATALOG_SERVICE_DISCARDED',
      ]);
      expect(storage).toEqual([`delete:${own}`]);
    });

    it('a published service is never thrown away: refused, nothing written, nothing deleted', async () => {
      const own = `media/services/${CUT}/op-catalog-cover`;
      const { store, tx, run, storage } = rig(STORED_OWNER, {
        service: serviceFixture({
          id: CUT,
          categoryId: HAIR,
          ...coverAt(own, 'op-catalog-cover'),
        }),
        objects: { [own]: JPEG },
      });
      expect(
        unwrapErr(
          await run(
            call({ catalogEdit: CatalogEdit.DiscardService, serviceId: CUT }),
          ),
        ).errorCode,
      ).toBe(CatalogErrorCode.ServiceAlreadyPublished);
      expect(tx.plans.flat()).toEqual([]);
      expect(storage).toEqual([]);
      expect(store.get(`${Collections.Services}/${CUT}`)).toBeDefined();
    });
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

  it('variants: repriced, added and removed on the stored service — a barber’s own price for one stays theirs until it goes with it', async () => {
    const IVAN = BarberId.of('ivan');
    const LONG = ServiceVariantId.of('long');
    const { store, tx, run } = rig(STORED_OWNER, {
      service: serviceFixture({
        id: CUT,
        categoryId: HAIR,
        ...termsFixture(2800, 30),
        variants: [
          {
            variantId: LONG,
            variantIcon: null,
            name: { en: 'Long', bg: 'Дълга' },
            ...termsFixture(3400, 45),
          },
        ],
        offerings: [
          {
            barberId: IVAN,
            ...termsFixture(3000, 30),
            overrides: [{ variantId: LONG, ...termsFixture(3600, 50) }],
          },
        ],
      }),
    });
    const stored = (): Service => ({
      ...(store.get(`${Collections.Services}/${CUT}`) as Service),
      id: CUT,
    });
    const op = (raw: string) => ({ operationId: OperationId.of(raw) });

    unwrapOk(
      await run(
        call(
          {
            catalogEdit: CatalogEdit.ChangeVariant,
            serviceId: CUT,
            variantId: LONG,
            variantName: { en: 'Long hair', bg: 'Дълга коса' },
            variantIcon: VariantIcon.Length,
            ...termsFixture(3500, 45),
          },
          op('op-reprice'),
        ),
      ),
    );
    expect(stored().variants[0]?.variantIcon).toBe(VariantIcon.Length);
    // The booking page: nobody named → the variant's own; Ivan → his own.
    expect(OfferingPriceSystem.price(stored(), null, LONG).amountCents).toBe(
      3500,
    );
    expect(OfferingPriceSystem.price(stored(), IVAN, LONG).amountCents).toBe(
      3600,
    );

    const medium: CatalogCall.Request = {
      catalogEdit: CatalogEdit.AddVariant,
      serviceId: CUT,
      variantName: { en: 'Medium', bg: 'Средна' },
      variantIcon: null,
      ...termsFixture(3100, 40),
    };
    unwrapOk(await run(call(medium, op('op-medium'))));
    unwrapOk(await run(call(medium, op('op-medium'))));
    expect(stored().variants.map((variant) => variant.variantId)).toEqual([
      LONG,
      'op-medium',
    ]);

    unwrapOk(
      await run(
        call(
          {
            catalogEdit: CatalogEdit.RemoveVariant,
            serviceId: CUT,
            variantId: LONG,
          },
          op('op-remove'),
        ),
      ),
    );
    expect(stored().variants.map((variant) => variant.variantId)).toEqual([
      'op-medium',
    ]);
    expect(stored().offerings[0]?.overrides).toEqual([]);
    expect(stored().writeOperationId).toBe('op-remove');
    expect(
      auditRowsOf(tx.plans).map((row) =>
        'catalogFields' in row ? row.catalogFields : null,
      ),
    ).toEqual([['variants'], ['variants'], ['offerings', 'variants']]);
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
  describe('a cover', () => {
    it('places the staged picture under the service’s folder, names it on the service beside ONE row, and deletes the staged file', async () => {
      const { store, tx, objects, storage, logged, run } = rig();
      expect(await run(call(SET_COVER))).toEqual(
        Result.ok({ catalogEdit: CatalogEdit.SetServiceCover }),
      );
      expect(storage).toEqual([
        `stat:${COVER}`,
        `stat:${STAGED}`,
        `copy:${STAGED}→${COVER}`,
        `delete:${STAGED}`,
      ]);
      expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject({
        ...coverAt(COVER, OP),
        writeOperationId: OP,
      });
      expect(written(tx.plans)).toHaveLength(1);
      expect(auditRowsOf(tx.plans)).toEqual([
        expect.objectContaining({
          auditAction: 'CATALOG_SERVICE_CHANGED',
          catalogFields: [
            'coverMediaFocalX',
            'coverMediaFocalY',
            'coverMediaHeight',
            'coverMediaId',
            'coverMediaPath',
            'coverMediaWidth',
          ],
        }),
      ]);
      expect([...objects.keys()]).toEqual([COVER]);
      expect(logged).toEqual([]);
    });

    it('a replaced cover of the service’s own is deleted after the commit; a picture kept elsewhere is not', async () => {
      const own = rig(STORED_OWNER, {
        service: serviceFixture({
          id: CUT,
          categoryId: HAIR,
          ...coverAt(OLDER, 'op-catalog-older'),
        }),
        objects: { [STAGED]: JPEG, [OLDER]: JPEG },
      });
      unwrapOk(await own.run(call(SET_COVER)));
      expect(own.storage.slice(-2)).toEqual([
        `delete:${STAGED}`,
        `delete:${OLDER}`,
      ]);
      expect([...own.objects.keys()]).toEqual([COVER]);

      const seeded = rig(STORED_OWNER, {
        service: serviceFixture({
          id: CUT,
          categoryId: HAIR,
          ...coverAt('services/cut.jpg', 'cut'),
        }),
      });
      unwrapOk(await seeded.run(call(SET_COVER)));
      expect(seeded.storage).not.toContain('delete:services/cut.jpg');
    });

    it('a replay finds the cover it set and answers at once — no object touched, nothing written', async () => {
      const { tx, storage, run } = rig(STORED_OWNER, {
        service: serviceFixture({
          id: CUT,
          categoryId: HAIR,
          ...coverAt(COVER, OP),
        }),
        objects: { [COVER]: JPEG },
      });
      expect(await run(call(SET_COVER))).toEqual(
        Result.ok({ catalogEdit: CatalogEdit.SetServiceCover }),
      );
      expect(storage).toEqual([]);
      expect(written(tx.plans)).toEqual([]);
    });

    it('an object the act already copied is named without the staged upload — a retry, or a replay on another device', async () => {
      const { store, storage, run } = rig(STORED_OWNER, {
        objects: { [COVER]: JPEG },
      });
      unwrapOk(await run(call(SET_COVER)));
      expect(storage).toEqual([`stat:${COVER}`, `delete:${STAGED}`]);
      expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject(
        coverAt(COVER, OP),
      );
    });

    it('a staged upload that is not there, or no picture the shop shows, is refused — nothing copied, nothing written', async () => {
      const missing = rig(STORED_OWNER, { objects: {} });
      expect(unwrapErr(await missing.run(call(SET_COVER)))).toEqual({
        errorCode: CatalogErrorCode.ServiceCoverMissing,
      });
      expect(written(missing.tx.plans)).toEqual([]);

      const pdf = rig(STORED_OWNER, {
        objects: {
          [STAGED]: StoredObjectFacts.unmeasured(90_000, 'application/pdf'),
        },
      });
      expect(unwrapErr(await pdf.run(call(SET_COVER)))).toEqual({
        errorCode: CatalogErrorCode.ServiceCoverInvalid,
      });
      expect(pdf.storage).not.toContain(`copy:${STAGED}→${COVER}`);
      expect(written(pdf.tx.plans)).toEqual([]);
    });

    it('who may and a service that is gone are answered before any object is touched', async () => {
      const barber = registeredUserFixture({ id: OWNER, roles: [Role.Barber] });
      const demoted = rig(barber);
      expect(unwrapErr(await demoted.run(call(SET_COVER)))).toEqual({
        errorCode: CatalogErrorCode.EditForbidden,
      });
      expect(demoted.storage).toEqual([]);

      const gone = rig();
      expect(
        unwrapErr(
          await gone.run(
            call({ ...SET_COVER, serviceId: ServiceId.of('gone') }),
          ),
        ).errorCode,
      ).toBe(CatalogErrorCode.ServiceNotFound);
      expect(gone.storage).toEqual([]);

      const badName = rig();
      expect(
        unwrapErr(
          await badName.run(call({ ...SET_COVER, stagedName: '../avatars' })),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.EditInvalidInput,
        field: 'stagedName',
      });
      expect(badName.tx.transactions).toHaveLength(0);
    });

    it('a commit refused after the copy deletes the copy — the staged upload stays for the next try', async () => {
      let commits = 0;
      const { store, objects, storage, run } = rig(STORED_OWNER, {
        commit: (commit) => (read, decide) => {
          commits++;
          // The service is deleted between the question and the write.
          if (commits === 2) store.delete(`${Collections.Services}/${CUT}`);
          return commit(read, decide);
        },
      });
      expect(unwrapErr(await run(call(SET_COVER))).errorCode).toBe(
        CatalogErrorCode.ServiceNotFound,
      );
      expect(storage).toContain(`delete:${COVER}`);
      expect(objects.has(COVER)).toBe(false);
      expect(objects.has(STAGED)).toBe(true);
    });

    it('a cleanup that fails is logged, never the answer', async () => {
      const { logged, run } = rig(STORED_OWNER, { failing: [STAGED] });
      expect((await run(call(SET_COVER))).ok).toBe(true);
      expect(logged).toEqual([
        {
          level: 'warn',
          msg: LogEvent.CatalogCoverCleanupFailed,
          fields: expect.objectContaining({ path: STAGED, operationId: OP }),
        },
      ]);
    });

    it('removes a cover: the seven fields null beside ONE row, its object deleted after; none to remove writes nothing', async () => {
      const { store, tx, objects, storage, run } = rig(STORED_OWNER, {
        service: serviceFixture({
          id: CUT,
          categoryId: HAIR,
          ...coverAt(OLDER, 'op-catalog-older'),
        }),
        objects: { [OLDER]: JPEG },
      });
      expect(await run(call(REMOVE_COVER))).toEqual(
        Result.ok({ catalogEdit: CatalogEdit.RemoveServiceCover }),
      );
      expect(store.get(`${Collections.Services}/${CUT}`)).toMatchObject({
        coverMediaId: null,
        coverMediaPath: null,
        coverMediaWidth: null,
        coverMediaHeight: null,
        coverMediaFocalX: null,
        coverMediaFocalY: null,
        writeOperationId: OP,
      });
      expect(auditRowsOf(tx.plans)).toHaveLength(1);
      expect(storage).toEqual([`delete:${OLDER}`]);
      expect(objects.size).toBe(0);

      const bare = rig(STORED_OWNER, { objects: {} });
      unwrapOk(await bare.run(call(REMOVE_COVER)));
      expect(written(bare.tx.plans)).toEqual([]);
      expect(bare.storage).toEqual([]);
    });
  });
});
