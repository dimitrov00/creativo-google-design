import { describe, expect, it } from 'vitest';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  AuditAction,
  type AuditContext,
} from '@creativo/domains/governance/components';
import {
  type CatalogCall,
  CatalogEdit,
  CompositionKind,
  type ServiceDraft,
  ServiceLifecycle,
  ServiceSchedule,
  ServiceStatus,
  type ServiceVariant,
  type VariantDraft,
  VariantIcon,
  ServiceAddOn,
} from '@creativo/domains/catalog/components';
import { WriteAction, WriteOp } from '@creativo/domains/contracts/components';
import {
  AuditResourceId,
  BarberId,
  Currency,
  MediaRefId,
  OperationId,
  ServiceCategoryId,
  ServiceId,
  ServiceVariantId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { CatalogErrorCode } from '@creativo/domains/catalog/errors';
import { MoneyErrorCode } from '@creativo/domains/foundation/errors';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  Service,
  ServiceCategory,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  fixtureHash,
  localDate,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  serviceFixture,
  termsFixture,
} from '@creativo/domains/booking/testing';
import {
  type CatalogAct,
  type CatalogFacts,
  CatalogEditSystem,
} from './catalog-edit.system';

/*
 * The catalogue editor's decisions (`editCatalog`): each act's writes, one
 * audit row per written document, the replay that writes nothing, and the
 * refusals — over a stored catalogue of two categories and three services.
 */

const OP = OperationId.of('op-catalog-0001');
/** Today on the one shop's wall clock — a scheduled change comes after it. */
const TODAY = FIXTURE_TODAY;
const ACT: CatalogAct = {
  operationId: OP,
  actor: Actor.forCaller(UserId.of('u-owner'), [Role.Admin]),
  nowUtcMs: FIXTURE_NOW_UTC_MS,
  shopDays: [TODAY],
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
const FACTS: CatalogFacts = {
  services: SERVICES,
  categories: CATEGORIES,
  drafts: [],
};

/** A complete draft, as the form sends it. */
const DRAFT: ServiceDraft = {
  name: text('Skin fade', 'Скин фейд'),
  description: text('Down to the skin.', 'До кожата.'),
  categoryId: HAIR,
  priceCents: 3000,
  currency: 'EUR',
  durationMinutes: 40,
  setupMinutes: 0,
  cleanupMinutes: 5,
};

/** A new service published at once — the sheet's «Запази». */
const ADD_NOW = {
  catalogEdit: CatalogEdit.AddService,
  ...ServiceAddOn.none(),
  serviceStatus: ServiceStatus.Active,
} as const;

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
          { services: [], categories: [], drafts: [] },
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
            {
              services: SERVICES,
              categories: [...CATEGORIES, added],
              drafts: [],
            },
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
            { services: [archived], categories: CATEGORIES, drafts: [] },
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
          { services: [], categories: CATEGORIES, drafts: [] },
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
      const writes = unwrapOk(plan({ ...ADD_NOW, ...DRAFT }));
      const [created] = documentsOf(writes);
      expect(created).toEqual(
        WriteOp.create([Collections.Services, OP], {
          name: DRAFT.name,
          description: DRAFT.description,
          categoryId: HAIR,
          ...termsFixture(3000, 40, 0, 5),
          variants: [],
          offerings: [],
          locationIds: [],
          conflictsWith: [],
          upsellOnly: false,
          offeredWith: [],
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
          ...ServiceSchedule.none(),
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
          ...ADD_NOW,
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
            ...ADD_NOW,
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
            ...ADD_NOW,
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
            ...ADD_NOW,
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
            ...ADD_NOW,
            ...DRAFT,
            priceCents: -1,
          }),
        ).errorCode,
      ).toBe(MoneyErrorCode.InvalidAmount);
      expect(
        unwrapErr(
          plan({
            ...ADD_NOW,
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
            { ...ADD_NOW, ...DRAFT },
            {
              services: [...SERVICES, added],
              categories: CATEGORIES,
              drafts: [],
            },
          ),
        ),
      ).toEqual([]);
    });

    it('changes only the fields that differ, stamped, its row naming them ascending', () => {
      const stored = SERVICES[1] as Service;
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.ChangeService,
          ...ServiceAddOn.none(),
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
            ...ServiceAddOn.none(),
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
            ...ServiceAddOn.none(),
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
        drafts: [],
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

  describe('variants', () => {
    const SHORT = ServiceVariantId.of('short');
    const LONG = ServiceVariantId.of('long');
    const IVAN = BarberId.of('ivan');
    const NIKO = BarberId.of('niko');
    const variant = (
      variantId: ServiceVariantId,
      en: string,
      bg: string,
      priceCents: number,
      minutes: number,
      variantIcon: VariantIcon | null = null,
    ): ServiceVariant => ({
      variantId,
      name: text(en, bg),
      variantIcon,
      ...termsFixture(priceCents, minutes),
    });
    /** The cut by length: Ivan prices long hair his own way, Niko does not. */
    const LENGTHS = serviceFixture({
      id: CUT,
      categoryId: HAIR,
      sortOrder: 0,
      ...termsFixture(2800, 30),
      variants: [
        variant(SHORT, 'Short', 'Къса', 2800, 30),
        variant(LONG, 'Long', 'Дълга', 3400, 45, VariantIcon.Length),
      ],
      offerings: [
        {
          barberId: IVAN,
          ...termsFixture(3000, 30),
          overrides: [{ variantId: LONG, ...termsFixture(3600, 50) }],
        },
        { barberId: NIKO, ...termsFixture(2600, 30), overrides: [] },
      ],
    });
    const WITH_LENGTHS: CatalogFacts = {
      services: [LENGTHS, SERVICES[1] as Service, SERVICES[2] as Service],
      categories: CATEGORIES,
      drafts: [],
    };
    const MEDIUM: VariantDraft = {
      variantName: text(' Medium ', ' Средна '),
      variantIcon: VariantIcon.Scissors,
      priceCents: 3100,
      currency: 'EUR',
      durationMinutes: 40,
      setupMinutes: 0,
      cleanupMinutes: 5,
    };
    const planned = (request: CatalogCall.Request) =>
      plan(request, WITH_LENGTHS);

    it('adds a variant under the act’s id, after the others, at its own terms — the offerings untouched, one row', () => {
      const writes = unwrapOk(
        planned({
          catalogEdit: CatalogEdit.AddVariant,
          serviceId: CUT,
          ...MEDIUM,
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          variants: [
            ...LENGTHS.variants,
            {
              variantId: ServiceVariantId.of(OP),
              name: text('Medium', 'Средна'),
              variantIcon: VariantIcon.Scissors,
              ...termsFixture(3100, 40, 0, 5),
            },
          ],
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes)).toEqual([
        expect.objectContaining({
          auditAction: AuditAction.CatalogServiceChanged,
          resourceId: AuditResourceId.forService(CUT),
          catalogFields: ['variants'],
          auditOperationId: OP,
        }),
      ]);
    });

    it('the first variant of a service that had none is added the same way', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.AddVariant,
          serviceId: FADE,
          ...MEDIUM,
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, FADE], {
          variants: [
            {
              variantId: ServiceVariantId.of(OP),
              name: text('Medium', 'Средна'),
              variantIcon: VariantIcon.Scissors,
              ...termsFixture(3100, 40, 0, 5),
            },
          ],
          writeOperationId: OP,
        }),
      ]);
    });

    it('a replay finds its variant and writes nothing', () => {
      const replayed: CatalogFacts = {
        categories: CATEGORIES,
        drafts: [],
        services: [
          {
            ...LENGTHS,
            variants: [
              ...LENGTHS.variants,
              variant(ServiceVariantId.of(OP), 'Medium', 'Средна', 3100, 40),
            ],
          },
        ],
      };
      expect(
        unwrapOk(
          plan(
            { catalogEdit: CatalogEdit.AddVariant, serviceId: CUT, ...MEDIUM },
            replayed,
          ),
        ),
      ).toEqual([]);
    });

    it('refuses a variant priced in another currency, a blank name, no duration, or a service that is not stored', () => {
      const add = (draft: Partial<VariantDraft>, serviceId = CUT) =>
        unwrapErr(
          planned({
            catalogEdit: CatalogEdit.AddVariant,
            serviceId,
            ...MEDIUM,
            ...draft,
          }),
        );
      // A service stored in leva (before the euro) takes no euro variant.
      const leva = {
        ...LENGTHS,
        ...termsFixture(5000, 30, 0, 0, Currency.BGN),
      };
      expect(
        unwrapErr(
          plan(
            { catalogEdit: CatalogEdit.AddVariant, serviceId: CUT, ...MEDIUM },
            { services: [leva], categories: CATEGORIES, drafts: [] },
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceMixedCurrencyTerms,
        expected: 'BGN',
        found: 'EUR',
      });
      expect(add({ variantName: text('Medium', ' ') }).errorCode).toBe(
        CatalogErrorCode.LocalizedTextFieldEmpty,
      );
      expect(add({ durationMinutes: 0 }).errorCode).toBe(
        CatalogErrorCode.ServiceInvalidDuration,
      );
      expect(add({ priceCents: -1 }).errorCode).toBe(
        MoneyErrorCode.InvalidAmount,
      );
      expect(add({}, ServiceId.of('gone'))).toEqual({
        errorCode: CatalogErrorCode.ServiceNotFound,
        serviceId: 'gone',
      });
    });

    it(`refuses a variant past the ${CatalogEditSystem.VARIANTS_MAX}th`, () => {
      const full = {
        ...LENGTHS,
        variants: Array.from(
          { length: CatalogEditSystem.VARIANTS_MAX },
          (_, i) =>
            variant(ServiceVariantId.of(`v${i}`), `V${i}`, `В${i}`, 2800, 30),
        ),
      };
      expect(CatalogEditSystem.canAddVariant(full)).toBe(false);
      expect(CatalogEditSystem.canAddVariant(LENGTHS)).toBe(true);
      expect(
        unwrapErr(
          plan(
            { catalogEdit: CatalogEdit.AddVariant, serviceId: CUT, ...MEDIUM },
            { services: [full], categories: CATEGORIES, drafts: [] },
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceVariantLimit,
        serviceId: CUT,
        maxCount: CatalogEditSystem.VARIANTS_MAX,
      });
    });

    it('renames and reprices a variant in place — never a barber’s price for it; its stored fields write nothing', () => {
      const stored = LENGTHS.variants[1] as ServiceVariant;
      const writes = unwrapOk(
        planned({
          catalogEdit: CatalogEdit.ChangeVariant,
          serviceId: CUT,
          variantId: LONG,
          ...CatalogEditSystem.variantDraftOf(stored),
          variantName: text('Long hair', 'Дълга коса'),
          priceCents: 3500,
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          variants: [
            LENGTHS.variants[0],
            variant(
              LONG,
              'Long hair',
              'Дълга коса',
              3500,
              45,
              VariantIcon.Length,
            ),
          ],
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes).map((row) => row.catalogFields)).toEqual([
        ['variants'],
      ]);
      expect(
        unwrapOk(
          planned({
            catalogEdit: CatalogEdit.ChangeVariant,
            serviceId: CUT,
            variantId: LONG,
            ...CatalogEditSystem.variantDraftOf(stored),
          }),
        ),
      ).toEqual([]);
    });

    it('an icon alone changes a variant, «Без икона» takes it off, the same icon writes nothing', () => {
      const stored = LENGTHS.variants[1] as ServiceVariant;
      const withIcon = (variantIcon: VariantIcon | null) =>
        unwrapOk(
          planned({
            catalogEdit: CatalogEdit.ChangeVariant,
            serviceId: CUT,
            variantId: LONG,
            ...CatalogEditSystem.variantDraftOf(stored),
            variantIcon,
          }),
        );
      expect(documentsOf(withIcon(VariantIcon.Clipper))).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          variants: [
            LENGTHS.variants[0],
            variant(LONG, 'Long', 'Дълга', 3400, 45, VariantIcon.Clipper),
          ],
          writeOperationId: OP,
        }),
      ]);
      expect(documentsOf(withIcon(null))).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          variants: [
            LENGTHS.variants[0],
            variant(LONG, 'Long', 'Дълга', 3400, 45, null),
          ],
          writeOperationId: OP,
        }),
      ]);
      expect(withIcon(VariantIcon.Length)).toEqual([]);
    });

    it('refuses to change a variant that is gone', () => {
      expect(
        unwrapErr(
          planned({
            catalogEdit: CatalogEdit.ChangeVariant,
            serviceId: CUT,
            variantId: ServiceVariantId.of('gone'),
            ...MEDIUM,
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceVariantNotFound,
        serviceId: CUT,
        variantId: 'gone',
      });
    });

    it('removes a variant and every barber’s own price for it, in one write naming both fields', () => {
      expect(CatalogEditSystem.overridesOf(LENGTHS, LONG)).toBe(1);
      const writes = unwrapOk(
        planned({
          catalogEdit: CatalogEdit.RemoveVariant,
          serviceId: CUT,
          variantId: LONG,
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          variants: [LENGTHS.variants[0]],
          offerings: [
            { ...LENGTHS.offerings[0], overrides: [] },
            LENGTHS.offerings[1],
          ],
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes).map((row) => row.catalogFields)).toEqual([
        ['offerings', 'variants'],
      ]);
    });

    it('removing a variant no barber prices their own way writes the variants alone', () => {
      expect(CatalogEditSystem.overridesOf(LENGTHS, SHORT)).toBe(0);
      expect(
        documentsOf(
          unwrapOk(
            planned({
              catalogEdit: CatalogEdit.RemoveVariant,
              serviceId: CUT,
              variantId: SHORT,
            }),
          ),
        ),
      ).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          variants: [LENGTHS.variants[1]],
          writeOperationId: OP,
        }),
      ]);
    });

    it('removing a variant already gone writes nothing; a service not stored is refused', () => {
      expect(
        unwrapOk(
          planned({
            catalogEdit: CatalogEdit.RemoveVariant,
            serviceId: CUT,
            variantId: ServiceVariantId.of('gone'),
          }),
        ),
      ).toEqual([]);
      expect(
        unwrapErr(
          planned({
            catalogEdit: CatalogEdit.RemoveVariant,
            serviceId: ServiceId.of('gone'),
            variantId: LONG,
          }),
        ).errorCode,
      ).toBe(CatalogErrorCode.ServiceNotFound);
    });

    it('orders the variants named into the positions they hold — the rest keep theirs; the order they have writes nothing', () => {
      const MEDIUM_ID = ServiceVariantId.of('medium');
      const three: CatalogFacts = {
        categories: CATEGORIES,
        drafts: [],
        services: [
          {
            ...LENGTHS,
            variants: [
              LENGTHS.variants[0] as ServiceVariant,
              variant(MEDIUM_ID, 'Medium', 'Средна', 3100, 40),
              LENGTHS.variants[1] as ServiceVariant,
            ],
          },
        ],
      };
      const order = (variantIds: readonly ServiceVariantId[]) =>
        plan(
          {
            catalogEdit: CatalogEdit.OrderVariants,
            serviceId: CUT,
            variantIds,
          },
          three,
        );
      const ids = (writes: readonly WriteOp[]) =>
        (
          (documentsOf(writes)[0] as WriteOp.Update).fields[
            'variants'
          ] as readonly ServiceVariant[]
        ).map((entry) => entry.variantId);
      expect(ids(unwrapOk(order([LONG, SHORT])))).toEqual([
        LONG,
        MEDIUM_ID,
        SHORT,
      ]);
      expect(ids(unwrapOk(order([LONG, MEDIUM_ID, SHORT])))).toEqual([
        LONG,
        MEDIUM_ID,
        SHORT,
      ]);
      expect(unwrapOk(order([SHORT, MEDIUM_ID, LONG]))).toEqual([]);
      expect(unwrapErr(order([LONG, LONG]))).toEqual({
        errorCode: CatalogErrorCode.EditInvalidInput,
        field: 'variantIds',
      });
      expect(unwrapErr(order([ServiceVariantId.of('gone')])).errorCode).toBe(
        CatalogErrorCode.ServiceVariantNotFound,
      );
    });

    it('a service with variants keeps its currency, even with no barber performing it', () => {
      // Stored in leva; its variants are too, so the euro is refused.
      const unperformed = {
        ...LENGTHS,
        ...termsFixture(2800, 30, 0, 0, Currency.BGN),
        variants: [
          {
            ...(LENGTHS.variants[0] as ServiceVariant),
            ...termsFixture(2800, 30, 0, 0, Currency.BGN),
          },
        ],
        offerings: [],
      };
      expect(
        unwrapErr(
          plan(
            {
              catalogEdit: CatalogEdit.ChangeService,
              ...ServiceAddOn.none(),
              serviceId: CUT,
              ...CatalogEditSystem.draftOf(unperformed),
              currency: 'EUR',
            },
            { services: [unperformed], categories: CATEGORIES, drafts: [] },
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceMixedCurrencyTerms,
        expected: 'BGN',
        found: 'EUR',
      });
    });

    it('a new variant starts blank, with no icon, at the service’s own terms; a stored one’s draft reads back as it is', () => {
      const fresh = CatalogEditSystem.newVariantDraft(LENGTHS);
      expect(fresh).toEqual({
        variantName: text('', ''),
        variantIcon: null,
        priceCents: 2800,
        currency: 'EUR',
        durationMinutes: 30,
        setupMinutes: 0,
        cleanupMinutes: 0,
      });
      const stored = LENGTHS.variants[1] as ServiceVariant;
      expect(
        unwrapOk(
          CatalogEditSystem.variantFields(
            CatalogEditSystem.variantDraftOf(stored),
            LENGTHS,
          ),
        ),
      ).toEqual({
        name: stored.name,
        variantIcon: VariantIcon.Length,
        priceCents: stored.priceCents,
        currency: stored.currency,
        durationMinutes: stored.durationMinutes,
        setupMinutes: stored.setupMinutes,
        cleanupMinutes: stored.cleanupMinutes,
      });
    });

    it('is pure: a removal over frozen facts plans the same twice and changes nothing', () => {
      const facts = deepFreeze({
        services: [LENGTHS],
        categories: [...CATEGORIES],
        drafts: [],
      });
      const request = deepFreeze({
        catalogEdit: CatalogEdit.RemoveVariant,
        serviceId: CUT,
        variantId: LONG,
      } as const);
      const once = CatalogEditSystem.plan(request, facts, ACT, fixtureHash);
      expect(CatalogEditSystem.plan(request, facts, ACT, fixtureHash)).toEqual(
        once,
      );
    });
  });

  describe('drafts and scheduled changes', () => {
    const OWNER = UserId.of('u-owner');
    const stored = SERVICES[0] as Service;
    /** The sheet's fields with a new price — what a draft or a schedule sends. */
    const repriced: ServiceDraft = {
      ...CatalogEditSystem.draftOf(stored),
      priceCents: stored.priceCents + 700,
    };
    /** The same fields once through the save's guards. */
    const REPRICED = unwrapOk(
      CatalogEditSystem.serviceFields(repriced, CATEGORIES),
    );
    const DRAFTED: ServiceDraftRecord = {
      id: CUT,
      ...REPRICED,
      draftedByUserId: OWNER,
      draftedAtUtcMs: FIXTURE_NOW_UTC_MS,
    };
    const WITH_DRAFT: CatalogFacts = { ...FACTS, drafts: [DRAFTED] };
    const FIRST = localDate('2026-10-01');
    const SCHEDULED = serviceFixture({
      ...stored,
      ...ServiceSchedule.of(FIRST, REPRICED),
    });
    const WITH_SCHEDULE: CatalogFacts = {
      ...FACTS,
      services: [SCHEDULED, SERVICES[1] as Service, SERVICES[2] as Service],
    };

    it('saves a draft as its own document, credited to the caller, with its row naming every key', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.SaveServiceDraft,
          serviceId: CUT,
          ...repriced,
        }),
      );
      const { id: _id, ...body } = DRAFTED;
      expect(documentsOf(writes)).toEqual([
        WriteOp.set([Collections.ServiceDrafts, CUT], body),
      ]);
      const [row] = rowsOf(writes);
      expect(row?.auditAction).toBe(AuditAction.CatalogServiceDraftSaved);
      expect(row?.resourceId).toBe(AuditResourceId.forServiceDraft(CUT));
      expect(row?.catalogFields).toEqual([
        'categoryId',
        'cleanupMinutes',
        'currency',
        'description',
        'draftedAtUtcMs',
        'draftedByUserId',
        'durationMinutes',
        'name',
        'priceCents',
        'setupMinutes',
      ]);
    });

    it('a draft passes the save’s guards; the same draft again writes nothing', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.SaveServiceDraft,
            serviceId: CUT,
            ...repriced,
            durationMinutes: 0,
          }),
        ).errorCode,
      ).toBe(CatalogErrorCode.ServiceInvalidDuration);
      expect(
        unwrapOk(
          plan(
            {
              catalogEdit: CatalogEdit.SaveServiceDraft,
              serviceId: CUT,
              ...repriced,
            },
            WITH_DRAFT,
          ),
        ),
      ).toEqual([]);
    });

    it('a changed draft replaces the stored one, its row naming what changed', () => {
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.SaveServiceDraft,
            serviceId: CUT,
            ...repriced,
            durationMinutes: 50,
          },
          WITH_DRAFT,
        ),
      );
      expect(documentsOf(writes)).toHaveLength(1);
      expect(rowsOf(writes)[0]?.catalogFields).toEqual(['durationMinutes']);
    });

    it('discards a draft with its row; a draft already gone writes nothing', () => {
      const writes = unwrapOk(
        plan(
          { catalogEdit: CatalogEdit.DiscardServiceDraft, serviceId: CUT },
          WITH_DRAFT,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.remove([Collections.ServiceDrafts, CUT]),
      ]);
      expect(rowsOf(writes)[0]?.auditAction).toBe(
        AuditAction.CatalogServiceDraftDiscarded,
      );
      expect(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.DiscardServiceDraft,
            serviceId: CUT,
          }),
        ),
      ).toEqual([]);
    });

    it('saving now publishes the draft: the service changes and the draft goes, each with its row', () => {
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.ChangeService,
            ...ServiceAddOn.none(),
            serviceId: CUT,
            ...repriced,
          },
          WITH_DRAFT,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          priceCents: repriced.priceCents,
          writeOperationId: OP,
        }),
        WriteOp.remove([Collections.ServiceDrafts, CUT]),
      ]);
      expect(rowsOf(writes).map((row) => row.auditAction)).toEqual([
        AuditAction.CatalogServiceChanged,
        AuditAction.CatalogServiceDraftDiscarded,
      ]);
    });

    it('schedules a change on the service’s own slice, stamped, its row naming the scheduled fields', () => {
      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.ScheduleServiceChange,
          serviceId: CUT,
          ...repriced,
          fromLocalDate: FIRST,
        }),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          ...ServiceSchedule.of(FIRST, REPRICED),
          writeOperationId: OP,
        }),
      ]);
      const [row] = rowsOf(writes);
      expect(row?.auditAction).toBe(AuditAction.CatalogServiceChanged);
      expect(row?.catalogFields).toEqual(ServiceSchedule.FIELDS);
    });

    it('scheduling publishes the draft; the same schedule again writes nothing', () => {
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.ScheduleServiceChange,
            serviceId: CUT,
            ...repriced,
            fromLocalDate: FIRST,
          },
          WITH_DRAFT,
        ),
      );
      expect(documentsOf(writes).map((write) => write.path[0])).toEqual([
        Collections.Services,
        Collections.ServiceDrafts,
      ]);
      expect(
        unwrapOk(
          plan(
            {
              catalogEdit: CatalogEdit.ScheduleServiceChange,
              serviceId: CUT,
              ...repriced,
              fromLocalDate: FIRST,
            },
            WITH_SCHEDULE,
          ),
        ),
      ).toEqual([]);
    });

    it('a new schedule replaces the one stored, writing only what moves', () => {
      const later = localDate('2026-11-01');
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.ScheduleServiceChange,
            serviceId: CUT,
            ...repriced,
            fromLocalDate: later,
          },
          WITH_SCHEDULE,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          scheduledFromLocalDate: later,
          writeOperationId: OP,
        }),
      ]);
    });

    it('refuses a change from today or before on any shop’s clock, and with no shop at all', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.ScheduleServiceChange,
            serviceId: CUT,
            ...repriced,
            fromLocalDate: TODAY,
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ScheduleNotAfterToday,
        fromLocalDate: TODAY,
        shopLocalDate: TODAY,
      });
      const tomorrow = localDate('2026-09-29');
      // A shop already on tomorrow (a zone ahead) holds the date back.
      expect(
        CatalogEditSystem.plan(
          {
            catalogEdit: CatalogEdit.ScheduleServiceChange,
            serviceId: CUT,
            ...repriced,
            fromLocalDate: tomorrow,
          },
          FACTS,
          { ...ACT, shopDays: [TODAY, tomorrow] },
          fixtureHash,
        ),
      ).toEqual({
        ok: false,
        error: {
          errorCode: CatalogErrorCode.ScheduleNotAfterToday,
          fromLocalDate: tomorrow,
          shopLocalDate: tomorrow,
        },
      });
      expect(
        unwrapErr(
          CatalogEditSystem.plan(
            {
              catalogEdit: CatalogEdit.ScheduleServiceChange,
              serviceId: CUT,
              ...repriced,
              fromLocalDate: FIRST,
            },
            FACTS,
            { ...ACT, shopDays: [] },
            fixtureHash,
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ScheduleNotAfterToday,
        fromLocalDate: FIRST,
        shopLocalDate: null,
      });
    });

    it('a schedule passes the save’s guards: a category not stored is refused', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.ScheduleServiceChange,
            serviceId: CUT,
            ...repriced,
            categoryId: ServiceCategoryId.of('gone'),
            fromLocalDate: FIRST,
          }),
        ).errorCode,
      ).toBe(CatalogErrorCode.CategoryNotFound);
    });

    it('cancels a scheduled change, emptying the slice; nothing scheduled writes nothing', () => {
      const writes = unwrapOk(
        plan(
          { catalogEdit: CatalogEdit.CancelServiceChange, serviceId: CUT },
          WITH_SCHEDULE,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, CUT], {
          ...ServiceSchedule.none(),
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes)[0]?.catalogFields).toEqual(ServiceSchedule.FIELDS);
      expect(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.CancelServiceChange,
            serviceId: CUT,
          }),
        ),
      ).toEqual([]);
    });

    it('a category a service is scheduled to move into is held by it', () => {
      const moving = serviceFixture({
        ...stored,
        ...ServiceSchedule.of(FIRST, {
          ...REPRICED,
          categoryId: BEARD,
        }),
      });
      expect(
        unwrapErr(
          plan(
            {
              catalogEdit: CatalogEdit.RemoveCategory,
              serviceCategoryId: BEARD,
            },
            { services: [moving], categories: CATEGORIES, drafts: [] },
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.CategoryInUse,
        serviceCategoryId: BEARD,
        serviceCount: 1,
      });
    });
  });

  describe('a new service before it is published', () => {
    const TOMORROW = localDate('2026-09-29');
    const NEXT_WEEK = localDate('2026-10-05');
    const DRAFTED = ServiceId.of('drafted');
    const COMING = ServiceId.of('coming');
    /** A draft no client sees, and one listed from next week, beside the published three. */
    const drafted = serviceFixture({
      id: DRAFTED,
      categoryId: HAIR,
      sortOrder: 3,
      ...ServiceLifecycle.draft(),
    });
    const coming = serviceFixture({
      id: COMING,
      categoryId: HAIR,
      sortOrder: 4,
      ...ServiceLifecycle.upcoming(NEXT_WEEK),
    });
    const WAITING: CatalogFacts = {
      ...FACTS,
      services: [...SERVICES, drafted, coming],
    };
    /** The sheet's fields for a stored service, a price changed. */
    const repriced = (service: Service): ServiceDraft => ({
      ...CatalogEditSystem.draftOf(service),
      priceCents: 4500,
    });

    it('asks every language’s words before a draft or a launch, as before a save (owner, 2026-12-17)', () => {
      const english = { ...DRAFT, name: text('', 'Скин фейд') };
      for (const opening of [
        ServiceLifecycle.draft(),
        ServiceLifecycle.upcoming(TOMORROW),
      ]) {
        expect(
          unwrapErr(
            plan({
              catalogEdit: CatalogEdit.AddService,
              ...ServiceAddOn.none(),
              ...english,
              ...opening,
            }),
          ),
        ).toEqual({
          errorCode: CatalogErrorCode.LocalizedTextFieldEmpty,
          locale: 'en',
        });
      }
      expect(
        unwrapErr(
          plan(
            {
              catalogEdit: CatalogEdit.LaunchService,
              ...ServiceAddOn.none(),
              serviceId: DRAFTED,
              ...english,
              ...ServiceLifecycle.active(),
            },
            WAITING,
          ),
        ).errorCode,
      ).toBe(CatalogErrorCode.LocalizedTextFieldEmpty);
    });

    it('adds a draft and an upcoming service — the lifecycle at the root, the launch day only on the upcoming one', () => {
      const draft = documentsOf(
        unwrapOk(
          plan({
            catalogEdit: CatalogEdit.AddService,
            ...ServiceAddOn.none(),
            serviceStatus: ServiceStatus.Draft,
            ...DRAFT,
          }),
        ),
      )[0] as WriteOp.Create;
      expect(draft.body['serviceStatus']).toBe(ServiceStatus.Draft);
      expect(draft.body).not.toHaveProperty('launchLocalDate');

      const writes = unwrapOk(
        plan({
          catalogEdit: CatalogEdit.AddService,
          ...ServiceAddOn.none(),
          serviceStatus: ServiceStatus.Upcoming,
          launchLocalDate: TOMORROW,
          ...DRAFT,
        }),
      );
      const upcoming = documentsOf(writes)[0] as WriteOp.Create;
      expect(upcoming.path).toEqual([Collections.Services, OP]);
      expect(upcoming.body).toMatchObject({
        serviceStatus: ServiceStatus.Upcoming,
        launchLocalDate: TOMORROW,
        sortOrder: 3,
      });
      expect(rowsOf(writes)[0]?.catalogFields).toContain('launchLocalDate');
    });

    it('refuses a launch day some shop has reached — launching today is publishing', () => {
      expect(
        unwrapErr(
          plan({
            catalogEdit: CatalogEdit.AddService,
            ...ServiceAddOn.none(),
            serviceStatus: ServiceStatus.Upcoming,
            launchLocalDate: TODAY,
            ...DRAFT,
          }),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ScheduleNotAfterToday,
        fromLocalDate: TODAY,
        shopLocalDate: TODAY,
      });
      // The latest shop's today counts: one shop a day ahead has reached tomorrow.
      expect(
        unwrapErr(
          CatalogEditSystem.plan(
            {
              catalogEdit: CatalogEdit.AddService,
              ...ServiceAddOn.none(),
              serviceStatus: ServiceStatus.Upcoming,
              launchLocalDate: TOMORROW,
              ...DRAFT,
            },
            FACTS,
            { ...ACT, shopDays: [TODAY, TOMORROW] },
            fixtureHash,
          ),
        ).errorCode,
      ).toBe(CatalogErrorCode.ScheduleNotAfterToday);
    });

    it('saves a draft’s fields as they are — it stays a draft', () => {
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.ChangeService,
            ...ServiceAddOn.none(),
            serviceId: DRAFTED,
            ...repriced(drafted),
          },
          WAITING,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, DRAFTED], {
          priceCents: 4500,
          writeOperationId: OP,
        }),
      ]);
    });

    it('publishes a draft now: its fields and its status in one update, one row naming both', () => {
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.LaunchService,
            ...ServiceAddOn.none(),
            serviceId: DRAFTED,
            serviceStatus: ServiceStatus.Active,
            ...repriced(drafted),
          },
          WAITING,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.transition(
          [Collections.Services, DRAFTED],
          {
            priceCents: 4500,
            serviceStatus: ServiceStatus.Active,
            writeOperationId: OP,
          },
          [],
        ),
      ]);
      expect(rowsOf(writes)).toEqual([
        expect.objectContaining({
          auditAction: AuditAction.CatalogServiceChanged,
          catalogFields: ['priceCents', 'serviceStatus'],
        }),
      ]);
    });

    it('publishes an upcoming service now: its launch day deleted, never left behind', () => {
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.LaunchService,
            ...ServiceAddOn.none(),
            serviceId: COMING,
            serviceStatus: ServiceStatus.Active,
            ...CatalogEditSystem.draftOf(coming),
          },
          WAITING,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.transition(
          [Collections.Services, COMING],
          { serviceStatus: ServiceStatus.Active, writeOperationId: OP },
          ['launchLocalDate'],
        ),
      ]);
      expect(rowsOf(writes)[0]?.catalogFields).toEqual([
        'launchLocalDate',
        'serviceStatus',
      ]);
    });

    it('schedules a draft’s launch, and moves an upcoming one’s day — only what changes', () => {
      expect(
        documentsOf(
          unwrapOk(
            plan(
              {
                catalogEdit: CatalogEdit.LaunchService,
                ...ServiceAddOn.none(),
                serviceId: DRAFTED,
                serviceStatus: ServiceStatus.Upcoming,
                launchLocalDate: NEXT_WEEK,
                ...CatalogEditSystem.draftOf(drafted),
              },
              WAITING,
            ),
          ),
        ),
      ).toEqual([
        WriteOp.transition(
          [Collections.Services, DRAFTED],
          {
            serviceStatus: ServiceStatus.Upcoming,
            launchLocalDate: NEXT_WEEK,
            writeOperationId: OP,
          },
          [],
        ),
      ]);
      expect(
        documentsOf(
          unwrapOk(
            plan(
              {
                catalogEdit: CatalogEdit.LaunchService,
                ...ServiceAddOn.none(),
                serviceId: COMING,
                serviceStatus: ServiceStatus.Upcoming,
                launchLocalDate: TOMORROW,
                ...CatalogEditSystem.draftOf(coming),
              },
              WAITING,
            ),
          ),
        ),
      ).toEqual([
        WriteOp.transition(
          [Collections.Services, COMING],
          { launchLocalDate: TOMORROW, writeOperationId: OP },
          [],
        ),
      ]);
      // The same day again writes nothing.
      expect(
        unwrapOk(
          plan(
            {
              catalogEdit: CatalogEdit.LaunchService,
              ...ServiceAddOn.none(),
              serviceId: COMING,
              serviceStatus: ServiceStatus.Upcoming,
              launchLocalDate: NEXT_WEEK,
              ...CatalogEditSystem.draftOf(coming),
            },
            WAITING,
          ),
        ),
      ).toEqual([]);
    });

    it('a launch refuses a published service and a day already reached; its replay writes nothing', () => {
      expect(
        unwrapErr(
          plan(
            {
              catalogEdit: CatalogEdit.LaunchService,
              ...ServiceAddOn.none(),
              serviceId: CUT,
              serviceStatus: ServiceStatus.Active,
              ...DRAFT,
            },
            WAITING,
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.ServiceAlreadyPublished,
        serviceId: CUT,
      });
      expect(
        unwrapErr(
          plan(
            {
              catalogEdit: CatalogEdit.LaunchService,
              ...ServiceAddOn.none(),
              serviceId: DRAFTED,
              serviceStatus: ServiceStatus.Upcoming,
              launchLocalDate: TODAY,
              ...DRAFT,
            },
            WAITING,
          ),
        ).errorCode,
      ).toBe(CatalogErrorCode.ScheduleNotAfterToday);
      // Published by this very act: its name is on the service.
      const launched = serviceFixture({
        ...drafted,
        ...ServiceLifecycle.active(),
        writeOperationId: OP,
      });
      expect(
        unwrapOk(
          plan(
            {
              catalogEdit: CatalogEdit.LaunchService,
              ...ServiceAddOn.none(),
              serviceId: DRAFTED,
              serviceStatus: ServiceStatus.Active,
              ...CatalogEditSystem.draftOf(drafted),
            },
            { ...FACTS, services: [...SERVICES, launched] },
          ),
        ),
      ).toEqual([]);
    });

    it('calls an upcoming service’s launch off: a draft again, its day deleted; a draft has nothing to call off', () => {
      const writes = unwrapOk(
        plan(
          { catalogEdit: CatalogEdit.CancelServiceLaunch, serviceId: COMING },
          WAITING,
        ),
      );
      expect(documentsOf(writes)).toEqual([
        WriteOp.transition(
          [Collections.Services, COMING],
          { serviceStatus: ServiceStatus.Draft, writeOperationId: OP },
          ['launchLocalDate'],
        ),
      ]);
      expect(
        unwrapOk(
          plan(
            {
              catalogEdit: CatalogEdit.CancelServiceLaunch,
              serviceId: DRAFTED,
            },
            WAITING,
          ),
        ),
      ).toEqual([]);
      expect(
        unwrapErr(
          plan(
            { catalogEdit: CatalogEdit.CancelServiceLaunch, serviceId: CUT },
            WAITING,
          ),
        ).errorCode,
      ).toBe(CatalogErrorCode.ServiceAlreadyPublished);
    });

    it('throws a draft away — its document removed, one row naming every stored field — and its own cover after it', () => {
      const cover = `media/services/${DRAFTED}/op-cover`;
      const withCover = serviceFixture({
        ...drafted,
        coverMediaId: MediaRefId.of('op-cover'),
        coverMediaPath: cover,
        coverMediaWidth: 800,
        coverMediaHeight: 800,
        coverMediaFocalX: 0.5,
        coverMediaFocalY: 0.5,
      });
      const facts: CatalogFacts = {
        ...FACTS,
        services: [...SERVICES, withCover],
      };
      const request: CatalogCall.DiscardService = {
        catalogEdit: CatalogEdit.DiscardService,
        serviceId: DRAFTED,
      };
      const writes = unwrapOk(plan(request, facts));
      expect(documentsOf(writes)).toEqual([
        WriteOp.remove([Collections.Services, DRAFTED]),
      ]);
      const { id: _id, ...stored } = withCover;
      expect(rowsOf(writes)).toEqual([
        expect.objectContaining({
          auditAction: AuditAction.CatalogServiceDiscarded,
          resourceId: AuditResourceId.forService(DRAFTED),
          catalogFields: Object.keys(stored).sort(),
        }),
      ]);
      expect(CatalogEditSystem.coverLeftBehind(request, facts, OP)).toBe(cover);
      // Gone already — a replay: nothing to remove, nothing left behind.
      expect(unwrapOk(plan(request))).toEqual([]);
      expect(CatalogEditSystem.coverLeftBehind(request, FACTS, OP)).toBeNull();
    });

    it('never throws away a published service — it is archived', () => {
      const request: CatalogCall.DiscardService = {
        catalogEdit: CatalogEdit.DiscardService,
        serviceId: CUT,
      };
      expect(unwrapErr(plan(request))).toEqual({
        errorCode: CatalogErrorCode.ServiceAlreadyPublished,
        serviceId: CUT,
      });
      expect(CatalogEditSystem.coverLeftBehind(request, FACTS, OP)).toBeNull();
    });

    it('a service nobody sees yet is never archived, drafted beside itself, or given a scheduled change', () => {
      const refusals = [
        plan(
          {
            catalogEdit: CatalogEdit.SetServiceStatus,
            serviceId: DRAFTED,
            serviceStatus: ServiceStatus.Archived,
          },
          WAITING,
        ),
        plan(
          {
            catalogEdit: CatalogEdit.SaveServiceDraft,
            serviceId: COMING,
            ...repriced(coming),
          },
          WAITING,
        ),
        plan(
          {
            catalogEdit: CatalogEdit.ScheduleServiceChange,
            serviceId: DRAFTED,
            fromLocalDate: NEXT_WEEK,
            ...repriced(drafted),
          },
          WAITING,
        ),
      ];
      expect(refusals.map((refused) => unwrapErr(refused).errorCode)).toEqual([
        CatalogErrorCode.ServiceNotPublished,
        CatalogErrorCode.ServiceNotPublished,
        CatalogErrorCode.ServiceNotPublished,
      ]);
    });

    it('is pure: same input → same output, inputs untouched', () => {
      const facts = deepFreeze({
        ...WAITING,
        services: [...WAITING.services],
      });
      const request = deepFreeze({
        catalogEdit: CatalogEdit.LaunchService,
        ...ServiceAddOn.none(),
        serviceId: COMING,
        serviceStatus: ServiceStatus.Active,
        ...repriced(coming),
      } as const);
      const once = CatalogEditSystem.plan(request, facts, ACT, fixtureHash);
      expect(CatalogEditSystem.plan(request, facts, ACT, fixtureHash)).toEqual(
        once,
      );
    });
  });

  describe('add-ons', () => {
    const POMADE = ServiceId.of('pomade');
    const MASSAGE = ServiceId.of('massage');
    /** A catalogue with one add-on offered with the cut by name. */
    const withPomade: CatalogFacts = {
      ...FACTS,
      services: [
        ...SERVICES,
        serviceFixture({
          id: POMADE,
          categoryId: HAIR,
          sortOrder: 3,
          ...ServiceAddOn.with([CUT]),
        }),
      ],
    };
    const change = (
      serviceId: ServiceId,
      addOn: ServiceAddOn,
      facts: CatalogFacts = withPomade,
    ) => {
      const stored = facts.services.find(
        (service) => service.id === serviceId,
      ) as Service;
      return plan(
        {
          catalogEdit: CatalogEdit.ChangeService,
          serviceId,
          ...CatalogEditSystem.draftOf(stored),
          ...addOn,
        },
        facts,
      );
    };

    it('adds a service as an add-on offered with the services named', () => {
      const writes = unwrapOk(
        plan({ ...ADD_NOW, ...DRAFT, ...ServiceAddOn.with([CUT, FADE]) }),
      );
      expect(documentsOf(writes)[0]).toMatchObject({
        body: { upsellOnly: true, offeredWith: [CUT, FADE] },
      });
    });

    it('adds an add-on offered with every service as an empty list', () => {
      const writes = unwrapOk(
        plan({ ...ADD_NOW, ...DRAFT, ...ServiceAddOn.withEvery() }),
      );
      expect(documentsOf(writes)[0]).toMatchObject({
        body: { upsellOnly: true, offeredWith: [] },
      });
    });

    it('stores no list on a service sold on its own, whatever was sent', () => {
      const writes = unwrapOk(
        plan({
          ...ADD_NOW,
          ...DRAFT,
          upsellOnly: false,
          offeredWith: [CUT],
        }),
      );
      expect(documentsOf(writes)[0]).toMatchObject({
        body: { upsellOnly: false, offeredWith: [] },
      });
    });

    it('turns a service into an add-on, writing both fields and naming them in its row', () => {
      const writes = unwrapOk(change(TRIM, ServiceAddOn.with([CUT])));
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, TRIM], {
          offeredWith: [CUT],
          upsellOnly: true,
          writeOperationId: OP,
        }),
      ]);
      expect(rowsOf(writes).map((row) => row.catalogFields)).toEqual([
        ['offeredWith', 'upsellOnly'],
      ]);
    });

    it('writes only the list when the services it is offered with change', () => {
      const writes = unwrapOk(change(POMADE, ServiceAddOn.with([FADE, CUT])));
      expect(documentsOf(writes)).toEqual([
        WriteOp.update([Collections.Services, POMADE], {
          offeredWith: [FADE, CUT],
          writeOperationId: OP,
        }),
      ]);
    });

    it('writes nothing when the same services come back in another order', () => {
      const facts: CatalogFacts = {
        ...withPomade,
        services: withPomade.services.map((service) =>
          service.id === POMADE
            ? { ...service, ...ServiceAddOn.with([CUT, FADE]) }
            : service,
        ),
      };
      expect(
        unwrapOk(change(POMADE, ServiceAddOn.with([FADE, CUT]), facts)),
      ).toEqual([]);
    });

    it('refuses an add-on offered with itself', () => {
      expect(unwrapErr(change(POMADE, ServiceAddOn.with([POMADE])))).toEqual({
        errorCode: CatalogErrorCode.AddOnOfItself,
        serviceId: POMADE,
      });
    });

    it('refuses an add-on offered with a service that is not stored', () => {
      expect(
        unwrapErr(change(POMADE, ServiceAddOn.with([ServiceId.of('gone')]))),
      ).toEqual({
        errorCode: CatalogErrorCode.AddOnServiceNotFound,
        serviceId: 'gone',
      });
    });

    it('refuses an add-on offered with another add-on', () => {
      expect(
        unwrapErr(
          plan(
            { ...ADD_NOW, ...DRAFT, ...ServiceAddOn.with([CUT, POMADE]) },
            withPomade,
          ),
        ),
      ).toEqual({
        errorCode: CatalogErrorCode.AddOnOfAddOn,
        serviceId: POMADE,
      });
    });

    it('refuses a service named twice', () => {
      expect(unwrapErr(change(POMADE, ServiceAddOn.with([CUT, CUT])))).toEqual({
        errorCode: CatalogErrorCode.EditInvalidInput,
        field: 'offeredWith',
      });
    });

    it('refuses to make an add-on of a service another add-on is offered with', () => {
      expect(unwrapErr(change(CUT, ServiceAddOn.withEvery()))).toEqual({
        errorCode: CatalogErrorCode.AddOnHasAddOns,
        serviceId: CUT,
        addOnServiceId: POMADE,
      });
    });

    it('lets a service become an add-on beside one offered with every service', () => {
      const facts: CatalogFacts = {
        ...FACTS,
        services: [
          ...SERVICES,
          serviceFixture({
            id: MASSAGE,
            sortOrder: 3,
            ...ServiceAddOn.withEvery(),
          }),
        ],
      };
      expect(change(TRIM, ServiceAddOn.withEvery(), facts).ok).toBe(true);
    });

    it('launches a draft as an add-on, the link in the same write', () => {
      const drafted = serviceFixture({
        id: ServiceId.of('drafted'),
        categoryId: HAIR,
        sortOrder: 3,
        ...ServiceLifecycle.draft(),
      });
      const facts: CatalogFacts = {
        ...FACTS,
        services: [...SERVICES, drafted],
      };
      const writes = unwrapOk(
        plan(
          {
            catalogEdit: CatalogEdit.LaunchService,
            serviceId: drafted.id,
            ...CatalogEditSystem.draftOf(drafted),
            ...ServiceAddOn.with([CUT]),
            ...ServiceLifecycle.active(),
          },
          facts,
        ),
      );
      expect(documentsOf(writes)[0]).toMatchObject({
        fields: {
          offeredWith: [CUT],
          upsellOnly: true,
          serviceStatus: ServiceStatus.Active,
        },
      });
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const facts = deepFreeze({
      services: [...SERVICES],
      categories: [...CATEGORIES],
      drafts: [],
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
