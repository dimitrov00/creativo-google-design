import { describe, expect, it } from 'vitest';
import {
  Actor,
  AuditAction,
  type AuditContext,
  type CatalogCall,
  CatalogEdit,
  CompositionKind,
  Role,
  type ServiceDraft,
  ServiceStatus,
  WriteAction,
  WriteOp,
} from '@core/components';
import {
  AuditResourceId,
  MediaRefId,
  OperationId,
  ServiceCategoryId,
  ServiceId,
  UserId,
} from '@core/primitives';
import { CatalogErrorCode, MoneyErrorCode } from '@core/errors';
import {
  type AuditEntry,
  Collections,
  type Service,
  type ServiceCategory,
} from '@core/entities';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  fixtureHash,
  serviceFixture,
  termsFixture,
  unwrapErr,
  unwrapOk,
} from '@core/testing';
import { type CatalogFacts, CatalogEditSystem } from './catalog-edit.system';

/*
 * The catalogue editor's decisions (`editCatalog`): each act's writes, one
 * audit row per written document, the replay that writes nothing, and the
 * refusals — over a stored catalogue of two categories and three services.
 */

const OP = OperationId.of('op-catalog-0001');
const ACT = {
  operationId: OP,
  actor: Actor.forCaller(UserId.of('u-owner'), [Role.Admin]),
  nowUtcMs: FIXTURE_NOW_UTC_MS,
};

const HAIR = ServiceCategoryId.of('hair');
const BEARD = ServiceCategoryId.of('beard');
const CUT = ServiceId.of('cut');
const FADE = ServiceId.of('fade');
const TRIM = ServiceId.of('trim');

const text = (en: string, bg: string) => ({ en, bg });

const CATEGORIES: readonly ServiceCategory[] = [
  { id: HAIR, name: text('Hair', 'Коса'), sortOrder: 0 },
  { id: BEARD, name: text('Beard', 'Брада'), sortOrder: 1 },
];
const SERVICES: readonly Service[] = [
  serviceFixture({ id: CUT, categoryId: HAIR, sortOrder: 0 }),
  serviceFixture({ id: FADE, categoryId: HAIR, sortOrder: 1 }),
  serviceFixture({ id: TRIM, categoryId: BEARD, sortOrder: 2 }),
];
const FACTS: CatalogFacts = { services: SERVICES, categories: CATEGORIES };

/** A complete draft, as the form sends it. */
const DRAFT: ServiceDraft = {
  name: text('Skin fade', 'Скин фейд'),
  description: text('Down to the skin.', 'До кожата.'),
  categoryId: HAIR,
  popular: true,
  priceCents: 3000,
  currency: 'EUR',
  durationMinutes: 40,
  setupMinutes: 0,
  cleanupMinutes: 5,
};

const plan = (request: CatalogCall.Request, facts: CatalogFacts = FACTS) =>
  CatalogEditSystem.plan(request, facts, ACT, fixtureHash);

/** A catalogue row — every one this system plans. */
type CatalogRow = AuditEntry & AuditContext.Catalog;

/** The audit rows a plan creates, in order. */
const rowsOf = (writes: readonly WriteOp[]): readonly CatalogRow[] =>
  writes.flatMap((write) =>
    write.writeAction === WriteAction.Create &&
    write.path[0] === Collections.AuditLog
      ? [write.body as CatalogRow]
      : [],
  );
/** The writes that are not audit rows. */
const documentsOf = (writes: readonly WriteOp[]) =>
  writes.filter((write) => write.path[0] !== Collections.AuditLog);

describe('CatalogEditSystem', () => {
  describe('categories', () => {
    it('adds a category under the act’s id, after every other, with its row', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.AddCategory,
          categoryName: text(' Colour ', ' Боя '),
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.create([Collections.ServiceCategories, OP], {
          name: text('Colour', 'Боя'),
          sortOrder: 2,
        }),
      ]);
      expect(rowsOf(writes)).toEqual([
        expect.objectContaining({
          auditAction: AuditAction.CatalogCategoryAdded,
          resourceId: AuditResourceId.forServiceCategory(
            ServiceCategoryId.of(OP),
          ),
          catalogFields: ['name', 'sortOrder'],
          auditOperationId: OP,
          recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
        }),
      ]);
    });

    it('the first category takes the first place', () => {
      const writes = unwrapOk(
        plan(
          { catalogEdit: CatalogEdit.AddCategory, categoryName: DRAFT.name },
          { services: [], categories: [] },
        ),
      );
      expect(documentsOf(writes)[0]).toEqual(
        WriteOp.create([Collections.ServiceCategories, OP], {
          name: DRAFT.name,
          sortOrder: 0,
        }),
      );
    });

    it('a replay finds its category and writes nothing', () => {
      const added = {
        id: ServiceCategoryId.of(OP),
        name: DRAFT.name,
        sortOrder: 2,
      };
      expect(
        unwrapOk(
          plan(
            { catalogEdit: CatalogEdit.AddCategory, categoryName: DRAFT.name },
            { services: SERVICES, categories: [...CATEGORIES, added] },
          ),
        ),
      ).toEqual([]);
    });

    it('refuses a name left blank in one language', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddCategory,
            categoryName: text('Colour', '  '),
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.LocalizedTextFieldEmpty,
        locale: 'bg',
      });
    });

    it('refuses a name past its bound', () => {
      const long = 'x'.repeat(CatalogEditSystem.NAME_MAX + 1);
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddCategory,
            categoryName: text(long, 'Боя'),
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.TextTooLong,
        field: 'categoryName',
        maxLength: CatalogEditSystem.NAME_MAX,
      });
    });

    it('renames a category — the name alone, with its row; the same name writes nothing', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.RenameCategory,
          serviceCategoryId: BEARD,
          categoryName: text('Beard & shave', 'Брада и бръснене'),
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.ServiceCategories, BEARD], {
          name: text('Beard & shave', 'Брада и бръснене'),
        }),
      ]);
      expect(rowsOf(writes).map((row) => row.catalogFields)).toEqual([
        ['name'],
      ]);
      expect(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.RenameCategory,
            serviceCategoryId: BEARD,
            categoryName: text('Beard', 'Брада'),
          }),
        ),
      ).toEqual([]);
    });

    it('refuses to rename a category that is not stored', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.RenameCategory,
            serviceCategoryId: ServiceCategoryId.of('gone'),
            categoryName: DRAFT.name,
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.CategoryNotFound,
        serviceCategoryId: 'gone',
      });
    });

    it('removes an empty category; one still holding a service — archived ones too — is refused', () => {
      const archived = serviceFixture({
        id: TRIM,
        categoryId: BEARD,
        serviceStatus: ServiceStatus.Archived,
      });
      expect(
        unwrapErr(
          plan(
            {
              catalogEdit: CatalogEdit.RemoveCategory,
              serviceCategoryId: BEARD,
            },
            { services: [archived], categories: CATEGORIES },
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.CategoryInUse,
        serviceCategoryId: BEARD,
        serviceCount: 1,
      });
      const writes = unwrapOk(
        plan(
          { catalogEdit: CatalogEdit.RemoveCategory, serviceCategoryId: BEARD },
          { services: [], categories: CATEGORIES },
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.remove([Collections.ServiceCategories, BEARD]),
      ]);
      expect(rowsOf(writes)[0]?.auditAction).toBe(
        AuditAction.CatalogCategoryRemoved,
      );
    });

    it('removing a category that is already gone writes nothing', () => {
      expect(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.RemoveCategory,
            serviceCategoryId: ServiceCategoryId.of('gone'),
          }),
        ),
      ).toEqual([]);
    });

    it('orders the categories named into the places they hold, writing only those that move', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.OrderCategories,
          serviceCategoryIds: [BEARD, HAIR],
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.ServiceCategories, BEARD], {
          sortOrder: 0,
        }),
        WriteOp.update([Collections.ServiceCategories, HAIR], { sortOrder: 1 }),
      ]);
      expect(rowsOf(writes).map((row) => row.catalogFields)).toEqual([
        ['sortOrder'],
        ['sortOrder'],
      ]);
      expect(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.OrderCategories,
            serviceCategoryIds: [HAIR, BEARD],
          }),
        ),
      ).toEqual([]);
    });

    it('refuses an order naming a category twice or one not stored', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.OrderCategories,
            serviceCategoryIds: [HAIR, HAIR],
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.EditInvalidInput,
        field: 'serviceCategoryIds',
      });
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.OrderCategories,
            serviceCategoryIds: [HAIR, ServiceCategoryId.of('gone')],
          }),
        ).errorCode,
      ).toBe(CatalogErrorCode.CategoryNotFound);
    });
  });

  describe('services', () => {
    it('adds a service under the act’s id: the draft’s fields, nothing else of its own, at the end, stamped', () => {
      const writes = unwrapOk(
        plan({ catalogEdit: CatalogEdit.AddService, ...DRAFT }),
      );
      const [created] = documentsOf(writes);
      expect(created).toEqual(
        WriteOp.create([Collections.Services, OP], {
          name: DRAFT.name,
          description: DRAFT.description,
          categoryId: HAIR,
          popular: true,
          ...termsFixture(3000, 40, 0, 5),
          variants: [],
          offerings: [],
          locationIds: [],
          conflictsWith: [],
          upsellOnly: false,
          serviceStatus: ServiceStatus.Active,
          sortOrder: 3,
          compositionKind: CompositionKind.Single,
          coverMediaId: null,
          coverMediaPath: null,
          coverMediaWidth: null,
          coverMediaHeight: null,
          coverMediaBlurhash: null,
          coverMediaFocalX: null,
          coverMediaFocalY: null,
          writeOperationId: OP,
        }),
      );
      const [row] = rowsOf(writes);
      expect(row?.auditAction).toBe(AuditAction.CatalogServiceAdded);
      expect(row?.resourceId).toBe(
        AuditResourceId.forService(ServiceId.of(OP)),
      );
      // A creation's row names its whole key list, ascending.
      expect(row?.catalogFields).toEqual(
        Object.keys((created as WriteOp.Create).body).sort(),
      );
    });

    it('a description left out whole is stored blank; written in one language alone is refused', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.AddService,
          ...DRAFT,
          description: text(' ', ''),
        }),
      );
      expect(
        (documentsOf(writes)[0] as WriteOp.Create).body['description'],
      ).toEqual({ bg: '', en: '' });
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddService,
            ...DRAFT,
            description: text('Down to the skin.', ''),
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.LocalizedTextFieldEmpty,
        locale: 'bg',
      });
    });

    it('refuses a service in a category that is not stored', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddService,
            ...DRAFT,
            categoryId: ServiceCategoryId.of('gone'),
          }),
        ).errorCode,
      ).toBe(CatalogErrorCode.CategoryNotFound);
    });

    it('refuses terms that are not terms: no duration, a negative price, a currency not traded', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddService,
            ...DRAFT,
            durationMinutes: 0,
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceInvalidDuration,
        rawValue: 0,
      });
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddService,
            ...DRAFT,
            priceCents: -1,
          }),
        ).errorCode,
      ).toBe(MoneyErrorCode.InvalidAmount);
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddService,
            ...DRAFT,
            currency: 'BGN',
          }),
        ).errorCode,
      ).toBe(MoneyErrorCode.UnknownCurrency);
    });

    it('a replay finds its service and writes nothing', () => {
      const added = serviceFixture({ id: ServiceId.of(OP), sortOrder: 3 });
      expect(
        unwrapOk(
          plan(
            { catalogEdit: CatalogEdit.AddService, ...DRAFT },
            { services: [...SERVICES, added], categories: CATEGORIES },
          ),
        ),
      ).toEqual([]);
    });

    it('changes only the fields that differ, stamped, its row naming them ascending', () => {
      const stored = SERVICES[1] as Service;
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.ChangeService,
          serviceId: FADE,
          ...CatalogEditSystem.draftOf(stored),
          priceCents: stored.priceCents + 500,
          categoryId: BEARD,
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, FADE], {
          categoryId: BEARD,
          priceCents: stored.priceCents + 500,
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes).map((row) => row.catalogFields)).toEqual([
        ['categoryId', 'priceCents'],
      ]);
    });

    it('saving the stored fields writes nothing', () => {
      const stored = SERVICES[0] as Service;
      expect(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.ChangeService,
            serviceId: CUT,
            ...CatalogEditSystem.draftOf(stored),
          }),
        ),
      ).toEqual([]);
    });

    it('refuses to change a service that is not stored', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.ChangeService,
            serviceId: ServiceId.of('gone'),
            ...DRAFT,
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceNotFound,
        serviceId: 'gone',
      });
    });

    it('archives and restores a service, stamped; the status it has writes nothing', () => {
      const archive = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.SetServiceStatus,
          serviceId: TRIM,
          serviceStatus: ServiceStatus.Archived,
        }),
      );
      expect(documentsOf(archive)).toEqual([
        WriteOp.update([Collections.Services, TRIM], {
          serviceStatus: ServiceStatus.Archived,
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(archive).map((row) => row.catalogFields)).toEqual([
        ['serviceStatus'],
      ]);
      expect(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.SetServiceStatus,
            serviceId: TRIM,
            serviceStatus: ServiceStatus.Active,
          }),
        ),
      ).toEqual([]);
    });

    it('orders a category’s services into the places they hold between them — another category’s keep theirs', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.OrderServices,
          serviceIds: [FADE, CUT],
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, FADE], {
          sortOrder: 0,
          writeOperationId: OP,
        }),
        WriteOp.update([Collections.Services, CUT], {
          sortOrder: 1,
          writeOperationId: OP,
        }),
      ]);
      expect(documentsOf(writes).some((write) => write.path[1] === TRIM)).toBe(
        false,
      );
    });

    it('two services that shared a place come apart in the order sent', () => {
      const tied: CatalogFacts = {
        categories: CATEGORIES,
        services: [
          serviceFixture({ id: CUT, sortOrder: 4 }),
          serviceFixture({ id: FADE, sortOrder: 4 }),
        ],
      };
      expect(
        documentsOf(
          unwrapOk(
            plan(
              {
                catalogEdit: CatalogEdit.OrderServices,
                serviceIds: [FADE, CUT],
              },
              tied,
            ),
          ),
        ),
      ).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          sortOrder: 5,
          writeOperationId: OP,
        }),
      ]);
    });
  });

  describe('a service’s cover', () => {
    const COVER = `media/services/${CUT}/${OP}`;
    const OLDER = `media/services/${CUT}/op-older`;
    const SET: CatalogCall.SetServiceCover = {
      catalogEdit: CatalogEdit.SetServiceCover,
      serviceId: CUT,
      stagedName: 'a1b2c3d4-staged',
      mediaWidth: 1200,
      mediaHeight: 1500,
    };
    const REMOVE: CatalogCall.RemoveServiceCover = {
      catalogEdit: CatalogEdit.RemoveServiceCover,
      serviceId: CUT,
    };
    /** The catalogue with `cut` holding a cover at `path`. */
    const coveredAt = (path: string): CatalogFacts => ({
      ...FACTS,
      services: SERVICES.map((service) =>
        service.id === CUT
          ? {
              ...service,
              coverMediaId: MediaRefId.of('older'),
              coverMediaPath: path,
              coverMediaWidth: 800,
              coverMediaHeight: 800,
              coverMediaFocalX: 0.5,
              coverMediaFocalY: 0.5,
            }
          : service,
      ),
    });

    it('sets the cover named after the act — the fields that change, stamped, its row naming them ascending', () => {
      const writes = unwrapOk(plan(SET));
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          coverMediaFocalX: 0.5,
          coverMediaFocalY: 0.5,
          coverMediaHeight: 1500,
          coverMediaId: MediaRefId.of(OP),
          coverMediaPath: COVER,
          coverMediaWidth: 1200,
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes)).toEqual([
        expect.objectContaining({
          auditAction: AuditAction.CatalogServiceChanged,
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
      // A replaced cover keeps the crop: only what differs is written.
      const replaced = documentsOf(unwrapOk(plan(SET, coveredAt(OLDER))));
      expect(replaced).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          coverMediaHeight: 1500,
          coverMediaId: MediaRefId.of(OP),
          coverMediaPath: COVER,
          coverMediaWidth: 1200,
          writeOperationId: OP,
        }),
      ]);
    });

    it('a replay finds the cover it set and writes nothing', () => {
      const facts: CatalogFacts = {
        ...FACTS,
        services: SERVICES.map((service) =>
          service.id === CUT
            ? {
                ...service,
                coverMediaId: MediaRefId.of(OP),
                coverMediaPath: COVER,
                coverMediaWidth: 1200,
                coverMediaHeight: 1500,
                coverMediaFocalX: 0.5,
                coverMediaFocalY: 0.5,
              }
            : service,
        ),
      };
      expect(unwrapOk(plan(SET, facts))).toEqual([]);
      expect(CatalogEditSystem.coverLeftBehind(SET, facts, OP)).toBeNull();
    });

    it('refuses a service that is not stored, and a size that is no picture’s', () => {
      expect(
        unwrapErr(plan({ ...SET, serviceId: ServiceId.of('gone') })),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceNotFound,
        serviceId: 'gone',
      });
      expect(unwrapErr(plan({ ...SET, mediaWidth: -1 }))).toEqual({
        errorCode: CatalogErrorCode.EditInvalidInput,
        field: 'mediaWidth',
      });
      expect(
        unwrapErr(plan({ ...REMOVE, serviceId: ServiceId.of('gone') })),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceNotFound,
        serviceId: 'gone',
      });
    });

    it('removes a cover: every field it holds made null, stamped, one row; none to remove writes nothing', () => {
      const writes = unwrapOk(plan(REMOVE, coveredAt(OLDER)));
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          coverMediaFocalX: null,
          coverMediaFocalY: null,
          coverMediaHeight: null,
          coverMediaId: null,
          coverMediaPath: null,
          coverMediaWidth: null,
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes)).toHaveLength(1);
      expect(unwrapOk(plan(REMOVE))).toEqual([]);
    });

    it('coverLeftBehind names the service’s own cover a cover act replaces or removes — nothing for other acts', () => {
      expect(CatalogEditSystem.coverLeftBehind(SET, coveredAt(OLDER), OP)).toBe(
        OLDER,
      );
      expect(
        CatalogEditSystem.coverLeftBehind(REMOVE, coveredAt(OLDER), OP),
      ).toBe(OLDER);
      expect(
        CatalogEditSystem.coverLeftBehind(
          REMOVE,
          coveredAt('services/cut.jpg'),
          OP,
        ),
      ).toBeNull();
      expect(
        CatalogEditSystem.coverLeftBehind(
          {
            catalogEdit: CatalogEdit.SetServiceStatus,
            serviceId: CUT,
            serviceStatus: ServiceStatus.Archived,
          },
          coveredAt(OLDER),
          OP,
        ),
      ).toBeNull();
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const facts = deepFreeze({
      services: [...SERVICES],
      categories: [...CATEGORIES],
    });
    const request = deepFreeze({
      catalogEdit: CatalogEdit.OrderServices,
      serviceIds: [TRIM, FADE, CUT],
    } as const);
    const once = CatalogEditSystem.plan(request, facts, ACT, fixtureHash);
    const twice = CatalogEditSystem.plan(request, facts, ACT, fixtureHash);
    expect(twice).toEqual(once);
  });
});
