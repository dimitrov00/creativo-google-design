import {
  type Actor,
  AuditAction,
  type CatalogAction,
  type CatalogCall,
  CatalogEdit,
  LocalizedText,
  ServiceComposition,
  type ServiceDraft,
  ServiceStatus,
  ServiceTerms,
  WriteOp,
  WriteProvenance,
} from '@core/components';
import {
  AuditResourceId,
  defect,
  type OperationId,
  Result,
  ServiceCategoryId,
  ServiceId,
  type UtcEpochMs,
} from '@core/primitives';
import { CatalogError } from '@core/errors';
import {
  Collections,
  type Service,
  type ServiceCategory,
  type ServiceCover,
} from '@core/entities';
import { AuditSystem } from './audit.system';
import { ServiceCoverSystem } from './service-cover.system';

/**
 * THE CATALOGUE EDITOR (`editCatalog`, `docs/designs/catalogue-editor.md`)
 * — pure decisions over the stored catalogue: whether an act may be made,
 * and the writes it comes to. The pipeline reads every service and every
 * category inside one transaction and hands them here; nothing here reads
 * a clock or a store.
 *
 * - **An added document's id is the act's** (`addBarber`'s precedent): a
 *   retried call finds what its first run wrote and plans nothing.
 * - **Only what changed is written**, at the root (Law 5), a service
 *   stamped with the act (`writeOperationId`) so the governed trigger plans
 *   no second row; each written document gets ONE audit row naming its
 *   changed field names, in the same commit.
 * - **Order is a permutation of places**: the documents named take, in the
 *   order sent, the `sortOrder` values they already hold between them —
 *   the rest of the catalogue keeps its own, so reordering one category's
 *   services never moves another's.
 * - **A cover is named after its act** (`ServiceCoverSystem`): the object
 *   under the service's folder takes the act's name, so a replay finds the
 *   cover it set and plans nothing; the pipeline moves the bytes.
 */

/** What every act decides on: the whole stored catalogue, whatever its status. */
export type CatalogFacts = {
  readonly services: readonly Service[];
  readonly categories: readonly ServiceCategory[];
};

/** Who makes the act, when and under which name. */
export type CatalogAct = {
  readonly operationId: OperationId;
  readonly actor: Actor;
  readonly nowUtcMs: UtcEpochMs;
};

/** A service's own fields once the editor's draft passed every guard. */
export type ServiceFields = ServiceTerms & {
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly categoryId: ServiceCategoryId;
  readonly popular: boolean;
};

/** What an act refuses with: a catalogue refusal or a price's own (`MONEY_*`). */
export type CatalogEditError = CatalogError.Terms;

/** A name — a service's or a category's — in one language, in characters. */
const NAME_MAX = 60;

/** A service's description in one language, in characters. */
const DESCRIPTION_MAX = 500;

/** The service fields `CHANGE_SERVICE` compares, ascending — what its row may name. */
const SERVICE_FIELDS = [
  'categoryId',
  'cleanupMinutes',
  'currency',
  'description',
  'durationMinutes',
  'name',
  'popular',
  'priceCents',
  'setupMinutes',
] as const;

/** The first error of a guard that reports them all — the editor shows one at a time. */
function firstOf<T, E>(result: Result<T, readonly E[]>): Result<T, E> {
  if (result.ok) return result;
  const [first] = result.error;
  return first === undefined
    ? defect('a guard refused with no error')
    : Result.err(first);
}

/** `text` trimmed and within `max` characters in every language, else the refusal. */
function bounded(
  text: LocalizedText,
  field: string,
  max: number,
): Result<LocalizedText, CatalogEditError> {
  return text.bg.length > max || text.en.length > max
    ? Result.err(CatalogError.textTooLong(field, max))
    : Result.ok(text);
}

/** A name: written in every language and within its bound. */
function nameOf(
  raw: LocalizedText,
  field: string,
): Result<LocalizedText, CatalogEditError> {
  const parsed = firstOf(LocalizedText.parse(raw));
  return parsed.ok ? bounded(parsed.value, field, NAME_MAX) : parsed;
}

/**
 * A description: left out whole (every language blank, stored blank) or
 * written whole — never said in one language alone.
 */
function descriptionOf(
  raw: LocalizedText,
): Result<LocalizedText, CatalogEditError> {
  if (raw.bg.trim().length === 0 && raw.en.trim().length === 0) {
    return Result.ok(LocalizedText.blank());
  }
  const parsed = firstOf(LocalizedText.parse(raw));
  return parsed.ok
    ? bounded(parsed.value, 'description', DESCRIPTION_MAX)
    : parsed;
}

function findService(
  services: readonly Service[],
  serviceId: ServiceId,
): Service | null {
  for (const service of services) {
    if (service.id === serviceId) return service;
  }
  return null;
}

function findCategory(
  categories: readonly ServiceCategory[],
  serviceCategoryId: ServiceCategoryId,
): ServiceCategory | null {
  for (const category of categories) {
    if (category.id === serviceCategoryId) return category;
  }
  return null;
}

/** The place after every document's — `0` for the first. */
function nextPlace(
  documents: readonly { readonly sortOrder: number }[],
): number {
  let last = -1;
  for (const document of documents) {
    if (document.sortOrder > last) last = document.sortOrder;
  }
  return last + 1;
}

/** One document moved to a new place. */
type Placed<I> = { readonly id: I; readonly sortOrder: number };

/**
 * The places the documents named take, in the order sent: the `sortOrder`
 * values they hold between them, ascending — strictly rising, so two that
 * shared a place come apart — and only the documents whose place changes.
 */
function permuted<I extends string>(
  documents: readonly { readonly id: I; readonly sortOrder: number }[],
  ids: readonly I[],
  unknown: (id: I) => CatalogEditError,
  field: string,
): Result<readonly Placed<I>[], CatalogEditError> {
  const named: { readonly id: I; readonly sortOrder: number }[] = [];
  for (const id of ids) {
    if (named.some((document) => document.id === id)) {
      return Result.err(CatalogError.editInvalidInput(field));
    }
    const found = documents.find((document) => document.id === id);
    if (found === undefined) return Result.err(unknown(id));
    named.push(found);
  }
  const places = named.map((document) => document.sortOrder);
  places.sort((a, b) => a - b);
  for (let i = 1; i < places.length; i++) {
    const previous = places[i - 1] as number;
    if ((places[i] as number) <= previous) places[i] = previous + 1;
  }
  const moved: Placed<I>[] = [];
  for (let i = 0; i < named.length; i++) {
    const document = named[i] as { readonly id: I; readonly sortOrder: number };
    const sortOrder = places[i] as number;
    if (document.sortOrder !== sortOrder) {
      moved.push({ id: document.id, sortOrder });
    }
  }
  return Result.ok(moved);
}

/** The changed field names of a service, ascending. */
function changedFields(
  service: Service,
  fields: ServiceFields,
): readonly string[] {
  const changed: string[] = [];
  for (const field of SERVICE_FIELDS) {
    const same =
      field === 'name' || field === 'description'
        ? LocalizedText.equals(service[field], fields[field])
        : service[field] === fields[field];
    if (!same) changed.push(field);
  }
  return changed;
}

/** The changed fields' values, read off the guarded draft. */
function valuesOf(
  fields: ServiceFields,
  names: readonly string[],
): { readonly [field: string]: unknown } {
  const values: { [field: string]: unknown } = {};
  for (const name of names) {
    values[name] = fields[name as keyof ServiceFields];
  }
  return values;
}

/** The writes of an act plus ONE row per written document. */
function withRows(
  writes: readonly WriteOp[],
  rows: readonly {
    readonly action: CatalogAction;
    readonly resourceId: AuditResourceId;
    readonly fields: readonly string[];
  }[],
  act: CatalogAct,
  hash: (input: string) => string,
): readonly WriteOp[] {
  return [
    ...writes,
    ...AuditSystem.createsOf(
      rows.map((row) =>
        AuditSystem.planCatalog(
          row.action,
          row.resourceId,
          row.fields,
          act.actor,
          act.nowUtcMs,
          act.operationId,
        ),
      ),
      hash,
    ),
  ];
}

/** A category's whole stored key list — a creation's row names it. */
const CATEGORY_KEYS = ['name', 'sortOrder'];

function addCategory(
  request: CatalogCall.AddCategory,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const id = ServiceCategoryId.parse(act.operationId);
  if (!id.ok) return Result.err(CatalogError.editInvalidInput('operationId'));
  // The replay: this act already added its category.
  if (findCategory(facts.categories, id.value) !== null) {
    return Result.ok([]);
  }
  const name = nameOf(request.categoryName, 'categoryName');
  if (!name.ok) return name;
  const body = { name: name.value, sortOrder: nextPlace(facts.categories) };
  return Result.ok(
    withRows(
      [WriteOp.create([Collections.ServiceCategories, id.value], body)],
      [
        {
          action: AuditAction.CatalogCategoryAdded,
          resourceId: AuditResourceId.forServiceCategory(id.value),
          fields: CATEGORY_KEYS,
        },
      ],
      act,
      hash,
    ),
  );
}

function renameCategory(
  request: CatalogCall.RenameCategory,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const category = findCategory(facts.categories, request.serviceCategoryId);
  if (category === null) {
    return Result.err(CatalogError.categoryNotFound(request.serviceCategoryId));
  }
  const name = nameOf(request.categoryName, 'categoryName');
  if (!name.ok) return name;
  if (LocalizedText.equals(category.name, name.value)) return Result.ok([]);
  return Result.ok(
    withRows(
      [
        WriteOp.update([Collections.ServiceCategories, category.id], {
          name: name.value,
        }),
      ],
      [
        {
          action: AuditAction.CatalogCategoryChanged,
          resourceId: AuditResourceId.forServiceCategory(category.id),
          fields: ['name'],
        },
      ],
      act,
      hash,
    ),
  );
}

function removeCategory(
  request: CatalogCall.RemoveCategory,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const category = findCategory(facts.categories, request.serviceCategoryId);
  // Already gone — this act's own replay, or another's: nothing to remove.
  if (category === null) return Result.ok([]);
  let held = 0;
  for (const service of facts.services) {
    if (service.categoryId === category.id) held++;
  }
  if (held > 0) {
    return Result.err(CatalogError.categoryInUse(category.id, held));
  }
  return Result.ok(
    withRows(
      [WriteOp.remove([Collections.ServiceCategories, category.id])],
      [
        {
          action: AuditAction.CatalogCategoryRemoved,
          resourceId: AuditResourceId.forServiceCategory(category.id),
          fields: CATEGORY_KEYS,
        },
      ],
      act,
      hash,
    ),
  );
}

function orderCategories(
  request: CatalogCall.OrderCategories,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const moved = permuted(
    facts.categories,
    request.serviceCategoryIds,
    CatalogError.categoryNotFound,
    'serviceCategoryIds',
  );
  if (!moved.ok) return moved;
  return Result.ok(
    withRows(
      moved.value.map(({ id, sortOrder }) =>
        WriteOp.update([Collections.ServiceCategories, id], { sortOrder }),
      ),
      moved.value.map(({ id }) => ({
        action: AuditAction.CatalogCategoryChanged,
        resourceId: AuditResourceId.forServiceCategory(id),
        fields: ['sortOrder'],
      })),
      act,
      hash,
    ),
  );
}

function addService(
  request: CatalogCall.AddService,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const id = ServiceId.parse(act.operationId);
  if (!id.ok) return Result.err(CatalogError.editInvalidInput('operationId'));
  // The replay: this act already added its service.
  if (findService(facts.services, id.value) !== null) return Result.ok([]);
  const fields = CatalogEditSystem.serviceFields(request, facts.categories);
  if (!fields.ok) return fields;
  const body = {
    ...fields.value,
    variants: [],
    offerings: [],
    locationIds: [],
    conflictsWith: [],
    upsellOnly: false,
    serviceStatus: ServiceStatus.Active,
    sortOrder: nextPlace(facts.services),
    ...ServiceComposition.single(),
    coverMediaId: null,
    coverMediaPath: null,
    coverMediaWidth: null,
    coverMediaHeight: null,
    coverMediaBlurhash: null,
    coverMediaFocalX: null,
    coverMediaFocalY: null,
    ...WriteProvenance.of(act.operationId),
  } satisfies Omit<Service, 'id'>;
  return Result.ok(
    withRows(
      [WriteOp.create([Collections.Services, id.value], body)],
      [
        {
          action: AuditAction.CatalogServiceAdded,
          resourceId: AuditResourceId.forService(id.value),
          fields: Object.keys(body).sort(),
        },
      ],
      act,
      hash,
    ),
  );
}

function changeService(
  request: CatalogCall.ChangeService,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  const fields = CatalogEditSystem.serviceFields(request, facts.categories);
  if (!fields.ok) return fields;
  // Every price on the terms matrix shares the service's currency.
  if (
    fields.value.currency !== service.currency &&
    service.offerings.length > 0
  ) {
    return Result.err(
      CatalogError.serviceMixedCurrencyTerms(
        service.currency,
        fields.value.currency,
      ),
    );
  }
  const changed = changedFields(service, fields.value);
  if (changed.length === 0) return Result.ok([]);
  return Result.ok(
    withRows(
      [
        WriteOp.update([Collections.Services, service.id], {
          ...valuesOf(fields.value, changed),
          ...WriteProvenance.of(act.operationId),
        }),
      ],
      [
        {
          action: AuditAction.CatalogServiceChanged,
          resourceId: AuditResourceId.forService(service.id),
          fields: changed,
        },
      ],
      act,
      hash,
    ),
  );
}

function setServiceStatus(
  request: CatalogCall.SetServiceStatus,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  if (service.serviceStatus === request.serviceStatus) return Result.ok([]);
  return Result.ok(
    withRows(
      [
        WriteOp.update([Collections.Services, service.id], {
          serviceStatus: request.serviceStatus,
          ...WriteProvenance.of(act.operationId),
        }),
      ],
      [
        {
          action: AuditAction.CatalogServiceChanged,
          resourceId: AuditResourceId.forService(service.id),
          fields: ['serviceStatus'],
        },
      ],
      act,
      hash,
    ),
  );
}

function orderServices(
  request: CatalogCall.OrderServices,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const moved = permuted(
    facts.services,
    request.serviceIds,
    CatalogError.serviceNotFound,
    'serviceIds',
  );
  if (!moved.ok) return moved;
  return Result.ok(
    withRows(
      moved.value.map(({ id, sortOrder }) =>
        WriteOp.update([Collections.Services, id], {
          sortOrder,
          ...WriteProvenance.of(act.operationId),
        }),
      ),
      moved.value.map(({ id }) => ({
        action: AuditAction.CatalogServiceChanged,
        resourceId: AuditResourceId.forService(id),
        fields: ['sortOrder'],
      })),
      act,
      hash,
    ),
  );
}

/**
 * A cover change as one update of the service, stamped, with its row
 * naming the cover fields that change — nothing when it holds `next`
 * already.
 */
function coverWrites(
  service: Service,
  next: ServiceCover,
  act: CatalogAct,
  hash: (input: string) => string,
): readonly WriteOp[] {
  const change = ServiceCoverSystem.changeOf(service, next);
  if (change.fields.length === 0) return [];
  return withRows(
    [
      WriteOp.update([Collections.Services, service.id], {
        ...change.values,
        ...WriteProvenance.of(act.operationId),
      }),
    ],
    [
      {
        action: AuditAction.CatalogServiceChanged,
        resourceId: AuditResourceId.forService(service.id),
        fields: change.fields,
      },
    ],
    act,
    hash,
  );
}

function setServiceCover(
  request: CatalogCall.SetServiceCover,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  const media = ServiceCoverSystem.mediaOf(
    service.id,
    act.operationId,
    request.mediaWidth,
    request.mediaHeight,
  );
  if (!media.ok) return media;
  return Result.ok(
    coverWrites(service, ServiceCoverSystem.coverOf(media.value), act, hash),
  );
}

function removeServiceCover(
  request: CatalogCall.RemoveServiceCover,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  return Result.ok(
    coverWrites(service, ServiceCoverSystem.coverOf(null), act, hash),
  );
}

export const CatalogEditSystem = {
  /** A name's bound in one language, in characters. */
  NAME_MAX,
  /** A description's bound in one language, in characters. */
  DESCRIPTION_MAX,

  /**
   * The editor's draft through every guard, the first refusal named: both
   * names written and within {@link NAME_MAX}; the description left out
   * whole or written whole within {@link DESCRIPTION_MAX}; a stored
   * category; the price a non-negative amount in a tradable currency, the
   * duration positive and each pad non-negative (`ServiceTerms.parse`).
   * The form asks it before it sends, the act again before it writes.
   */
  serviceFields(
    draft: ServiceDraft,
    categories: readonly ServiceCategory[],
  ): Result<ServiceFields, CatalogEditError> {
    const name = nameOf(draft.name, 'name');
    if (!name.ok) return name;
    const description = descriptionOf(draft.description);
    if (!description.ok) return description;
    if (findCategory(categories, draft.categoryId) === null) {
      return Result.err(CatalogError.categoryNotFound(draft.categoryId));
    }
    const terms = firstOf(ServiceTerms.parse(draft));
    if (!terms.ok) return terms;
    return Result.ok({
      ...terms.value,
      name: name.value,
      description: description.value,
      categoryId: draft.categoryId,
      popular: draft.popular,
    });
  },

  /** A stored service's own fields as the editor's starting draft. */
  draftOf(service: Service): ServiceDraft {
    return {
      name: service.name,
      description: service.description,
      categoryId: service.categoryId,
      popular: service.popular,
      priceCents: service.priceCents,
      currency: service.currency,
      durationMinutes: service.durationMinutes,
      setupMinutes: service.setupMinutes,
      cleanupMinutes: service.cleanupMinutes,
    };
  },

  /**
   * The writes an `editCatalog` act comes to — the documents it changes
   * plus one audit row each, `[]` for an act that changes nothing (a save
   * of what is stored, a replay) — or its refusal.
   */
  plan(
    request: CatalogCall.Request,
    facts: CatalogFacts,
    act: CatalogAct,
    hash: (input: string) => string,
  ): Result<readonly WriteOp[], CatalogEditError> {
    switch (request.catalogEdit) {
      case CatalogEdit.AddCategory:
        return addCategory(request, facts, act, hash);
      case CatalogEdit.RenameCategory:
        return renameCategory(request, facts, act, hash);
      case CatalogEdit.RemoveCategory:
        return removeCategory(request, facts, act, hash);
      case CatalogEdit.OrderCategories:
        return orderCategories(request, facts, act, hash);
      case CatalogEdit.AddService:
        return addService(request, facts, act, hash);
      case CatalogEdit.ChangeService:
        return changeService(request, facts, act, hash);
      case CatalogEdit.SetServiceStatus:
        return setServiceStatus(request, facts, act, hash);
      case CatalogEdit.OrderServices:
        return orderServices(request, facts, act, hash);
      case CatalogEdit.SetServiceCover:
        return setServiceCover(request, facts, act, hash);
      case CatalogEdit.RemoveServiceCover:
        return removeServiceCover(request, facts, act, hash);
    }
  },

  /**
   * The object a cover act leaves behind once it lands — the service's
   * cover before it, when it was one of its own and the act replaces or
   * removes it — for the pipeline to delete after the commit. `null` for
   * every other act, a service that is gone, and a replay.
   */
  coverLeftBehind(
    request: CatalogCall.Request,
    facts: CatalogFacts,
    operationId: OperationId,
  ): string | null {
    if (
      request.catalogEdit !== CatalogEdit.SetServiceCover &&
      request.catalogEdit !== CatalogEdit.RemoveServiceCover
    ) {
      return null;
    }
    const service = findService(facts.services, request.serviceId);
    if (service === null) return null;
    const nextPath =
      request.catalogEdit === CatalogEdit.RemoveServiceCover
        ? null
        : ServiceCoverSystem.pathOf(service.id, operationId);
    return ServiceCoverSystem.replacedPathOf(service, nextPath);
  },
} as const;
