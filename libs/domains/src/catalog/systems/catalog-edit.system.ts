import { Actor } from '@creativo/domains/identity/components';
import { AuditAction } from '@creativo/domains/governance/components';
import {
  type BarberOffering,
  type CatalogAction,
  type CatalogCall,
  CatalogEdit,
  LocalizedText,
  ServiceAddOn,
  ServiceComposition,
  type ServiceDraft,
  type ServiceFields,
  ServiceLifecycle,
  ServiceSchedule,
  ServiceStatus,
  ServiceTerms,
  type ServiceVariant,
  type VariantDraft,
  type VariantIcon,
  type VariantTerms,
} from '@creativo/domains/catalog/components';
import {
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import {
  AuditResourceId,
  defect,
  type LocalDate,
  type OperationId,
  Result,
  ServiceCategoryId,
  ServiceId,
  ServiceVariantId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { CatalogError } from '@creativo/domains/catalog/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  Service,
  ServiceCategory,
  ServiceCover,
  ServiceDraftRecord,
} from '@creativo/domains/catalog/entities';
import { AuditSystem } from '@creativo/domains/governance/audit';
import { ServiceCoverSystem } from './service-cover.system';
import { ServiceFieldsSystem } from './service-fields.system';
import { ServiceLaunchSystem } from './service-launch.system';
import { ServiceScheduleSystem } from './service-schedule.system';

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
 *   services never moves another's. A service's variants, an array, are
 *   ordered the same way over their positions.
 * - **A variant act writes its service** (`variants`, and `offerings` when
 *   a removed variant takes barbers' overrides with it): one document, one
 *   row (`docs/designs/catalogue-editor.md` «Variants»).
 * - **A cover is named after its act** (`ServiceCoverSystem`): the object
 *   under the service's folder takes the act's name, so a replay finds the
 *   cover it set and plans nothing; the pipeline moves the bytes.
 * - **A draft and a scheduled change** («Drafts and scheduled changes»)
 *   hold the same own fields under the same guards as a save. A draft is
 *   its own document (`serviceDrafts/{serviceId}`, one per service); a
 *   scheduled change is the service's `scheduled*` slice. Saving the
 *   service now, or scheduling it, publishes the draft: the draft goes in
 *   the same commit, with its own row.
 * - **A new service may wait** before its first publication
 *   (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`):
 *   born a `DRAFT` or `UPCOMING` from a later day, it is saved as it is,
 *   then launched (`LAUNCH_SERVICE`), sent back to a draft
 *   (`CANCEL_SERVICE_LAUNCH`) or thrown away (`DISCARD_SERVICE`). Those
 *   acts refuse a published service (`CATALOG_SERVICE_ALREADY_PUBLISHED`);
 *   archiving, a draft of a change and a scheduled change refuse an
 *   unpublished one (`CATALOG_SERVICE_NOT_PUBLISHED`).
 * - **An add-on** («Add-ons», {@link CatalogEditSystem.addOnOf}) is saved
 *   with the act that writes the service now — `ADD_SERVICE`,
 *   `CHANGE_SERVICE`, `LAUNCH_SERVICE` — never in a draft or a scheduled
 *   change: booking asks for add-ons before a day is picked.
 */

/** What every act decides on: the whole stored catalogue, whatever its status. */
export type CatalogFacts = {
  readonly services: readonly Service[];
  readonly categories: readonly ServiceCategory[];
  /** Every saved draft — at most one per service. */
  readonly drafts: readonly ServiceDraftRecord[];
};

/** Who makes the act, when and under which name. */
export type CatalogAct = {
  readonly operationId: OperationId;
  readonly actor: Actor;
  readonly nowUtcMs: UtcEpochMs;
  /**
   * Today on each shop's wall clock (Law 7: the pipeline reads it once,
   * from the clock and each location's zone) — what a scheduled change
   * must come after.
   */
  readonly shopDays: readonly LocalDate[];
};

/** A variant's own fields once the editor's draft passed every guard. */
export type VariantFields = ServiceTerms & {
  readonly name: LocalizedText;
  readonly variantIcon: VariantIcon | null;
};

/** What an act refuses with: a catalogue refusal or a price's own (`MONEY_*`). */
export type CatalogEditError = CatalogError.Terms;

/** A name — a service's or a category's — in one language, in characters. */
const NAME_MAX = 60;

/** A service's description in one language, in characters. */
const DESCRIPTION_MAX = 500;

/** How many variants one service may declare — a choice, not a price list. */
const VARIANTS_MAX = 10;

/** A stored body: the entity minus `id`, variant by variant. */
type BodyOf<E> = E extends unknown ? Omit<E, 'id'> : never;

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
export type Placed<I> = { readonly id: I; readonly sortOrder: number };

/**
 * The places the documents named take, in the order sent: the `sortOrder`
 * values they hold between them, ascending — strictly rising, so two that
 * shared a place come apart — and only the documents whose place changes.
 */
function permuted<I extends string, E>(
  documents: readonly { readonly id: I; readonly sortOrder: number }[],
  ids: readonly I[],
  unknown: (id: I) => E,
  field: string,
): Result<readonly Placed<I>[], E | CatalogError.EditInvalidInput> {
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

/** The writes of an act plus ONE row per written document. */
/** One audit row an act plans: its verb, the document, the fields written. */
type ActRow = {
  readonly action: CatalogAction;
  readonly resourceId: AuditResourceId;
  readonly fields: readonly string[];
};

function withRows(
  writes: readonly WriteOp[],
  rows: readonly ActRow[],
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
  // A service scheduled to move into it holds it too: the fold would put
  // the service in a category that is gone.
  let held = 0;
  for (const service of facts.services) {
    if (
      service.categoryId === category.id ||
      service.scheduledCategoryId === category.id
    ) {
      held++;
    }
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
  const addOn = CatalogEditSystem.addOnOf(request, id.value, facts.services);
  if (!addOn.ok) return addOn;
  const lifecycle = openingOf(request, act);
  if (!lifecycle.ok) return lifecycle;
  const body = {
    ...fields.value,
    variants: [],
    offerings: [],
    locationIds: [],
    conflictsWith: [],
    ...addOn.value,
    ...lifecycle.value,
    sortOrder: nextPlace(facts.services),
    ...ServiceComposition.single(),
    coverMediaId: null,
    coverMediaPath: null,
    coverMediaWidth: null,
    coverMediaHeight: null,
    coverMediaBlurhash: null,
    coverMediaFocalX: null,
    coverMediaFocalY: null,
    ...ServiceSchedule.none(),
    ...WriteProvenance.of(act.operationId),
  } satisfies BodyOf<Service>;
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

/**
 * The state a request asks a service to stand in, through the one guard a
 * state has: a launch day after today on every shop's wall clock
 * (`ServiceScheduleSystem.startsAfterToday`, the rule a scheduled change
 * keeps) — launching today is publishing now.
 */
function openingOf<L extends ServiceLifecycle.Opening>(
  request: L,
  act: CatalogAct,
): Result<ServiceLifecycle.Opening, CatalogEditError> {
  const opening: ServiceLifecycle.Opening = request;
  if (opening.serviceStatus !== ServiceStatus.Upcoming) {
    return Result.ok({ serviceStatus: opening.serviceStatus });
  }
  const from = ServiceScheduleSystem.startsAfterToday(
    opening.launchLocalDate,
    act.shopDays,
  );
  return from.ok ? Result.ok(ServiceLifecycle.upcoming(from.value)) : from;
}

/**
 * A stored service's own fields from the editor's draft, through every
 * guard: the draft's ({@link CatalogEditSystem.serviceFields}), and the
 * one currency of its terms matrix — each offering's and each variant's
 * price shares the service's currency, so a service that has either keeps
 * it.
 */
function ownFieldsOf(
  service: Service,
  draft: ServiceDraft,
  categories: readonly ServiceCategory[],
): Result<ServiceFields, CatalogEditError> {
  const fields = CatalogEditSystem.serviceFields(draft, categories);
  if (!fields.ok) return fields;
  if (
    fields.value.currency !== service.currency &&
    (service.offerings.length > 0 || service.variants.length > 0)
  ) {
    return Result.err(
      CatalogError.serviceMixedCurrencyTerms(
        service.currency,
        fields.value.currency,
      ),
    );
  }
  return fields;
}

function findDraft(
  drafts: readonly ServiceDraftRecord[],
  serviceId: ServiceId,
): ServiceDraftRecord | null {
  for (const draft of drafts) {
    if (draft.id === serviceId) return draft;
  }
  return null;
}

/** A draft's whole stored key list — its removal's row names it. */
const DRAFT_KEYS = [
  ...ServiceFieldsSystem.FIELDS,
  'draftedAtUtcMs',
  'draftedByUserId',
].sort();

/** The draft's removal, with its row — the act published it or threw it away. */
function draftRemoval(draft: ServiceDraftRecord): {
  readonly write: WriteOp;
  readonly row: ActRow;
} {
  return {
    write: WriteOp.remove([Collections.ServiceDrafts, draft.id]),
    row: {
      action: AuditAction.CatalogServiceDraftDiscarded,
      resourceId: AuditResourceId.forServiceDraft(draft.id),
      fields: DRAFT_KEYS,
    },
  };
}

/** The add-on fields `next` changes on `stored`, ascending — `[]` when none. */
function addOnChangedOf(
  stored: ServiceAddOn,
  next: ServiceAddOn,
): readonly (typeof ServiceAddOn.FIELDS)[number][] {
  const changed: (typeof ServiceAddOn.FIELDS)[number][] = [];
  if (!ServiceAddOn.sameServices(stored.offeredWith, next.offeredWith)) {
    changed.push('offeredWith');
  }
  if (stored.upsellOnly !== next.upsellOnly) changed.push('upsellOnly');
  return changed;
}

/** The named add-on fields' values — a root-field update (Law 5). */
function addOnValuesOf(
  addOn: ServiceAddOn,
  names: readonly (typeof ServiceAddOn.FIELDS)[number][],
): { readonly [field: string]: unknown } {
  const values: { [field: string]: unknown } = {};
  for (const name of names) values[name] = addOn[name];
  return values;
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
  const fields = ownFieldsOf(service, request, facts.categories);
  if (!fields.ok) return fields;
  const addOn = CatalogEditSystem.addOnOf(request, service.id, facts.services);
  if (!addOn.ok) return addOn;
  const changed = ServiceFieldsSystem.changedOf(service, fields.value);
  const addOnChanged = addOnChangedOf(service, addOn.value);
  const writes: WriteOp[] = [];
  const rows: ActRow[] = [];
  if (changed.length > 0 || addOnChanged.length > 0) {
    writes.push(
      WriteOp.update([Collections.Services, service.id], {
        ...ServiceFieldsSystem.valuesOf(fields.value, changed),
        ...addOnValuesOf(addOn.value, addOnChanged),
        ...WriteProvenance.of(act.operationId),
      }),
    );
    rows.push({
      action: AuditAction.CatalogServiceChanged,
      resourceId: AuditResourceId.forService(service.id),
      fields: [...changed, ...addOnChanged].sort(),
    });
  }
  // Saved now, the sheet's fields published its draft — the sheet opens
  // on the draft whenever there is one.
  const draft = findDraft(facts.drafts, service.id);
  if (draft !== null) {
    const removal = draftRemoval(draft);
    writes.push(removal.write);
    rows.push(removal.row);
  }
  return Result.ok(
    writes.length === 0 ? [] : withRows(writes, rows, act, hash),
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
  // A draft is thrown away, never archived; it is published by its launch.
  if (!ServiceLifecycle.isPublished(service)) {
    return Result.err(CatalogError.serviceNotPublished(service.id));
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

/* ── A service's variants ─────────────────────────────────────────────── */

/** The position of `variantId` among `variants`, or `-1`. */
function variantIndex(
  variants: readonly ServiceVariant[],
  variantId: ServiceVariantId,
): number {
  for (let i = 0; i < variants.length; i++) {
    if ((variants[i] as ServiceVariant).variantId === variantId) return i;
  }
  return -1;
}

/** A variant from its id and guarded fields — one field order, one hidden class. */
function variantOf(
  variantId: ServiceVariantId,
  fields: VariantFields,
): ServiceVariant {
  return {
    variantId,
    name: fields.name,
    variantIcon: fields.variantIcon,
    priceCents: fields.priceCents,
    currency: fields.currency,
    durationMinutes: fields.durationMinutes,
    setupMinutes: fields.setupMinutes,
    cleanupMinutes: fields.cleanupMinutes,
  };
}

/** A service's variants (and, when given, its offerings) written, with its one row. */
function writeVariants(
  service: Service,
  variants: readonly ServiceVariant[],
  offerings: readonly BarberOffering[] | null,
  act: CatalogAct,
  hash: (input: string) => string,
): readonly WriteOp[] {
  return withRows(
    [
      WriteOp.update([Collections.Services, service.id], {
        variants,
        ...(offerings === null ? {} : { offerings }),
        ...WriteProvenance.of(act.operationId),
      }),
    ],
    [
      {
        action: AuditAction.CatalogServiceChanged,
        resourceId: AuditResourceId.forService(service.id),
        fields: offerings === null ? ['variants'] : ['offerings', 'variants'],
      },
    ],
    act,
    hash,
  );
}

function addVariant(
  request: CatalogCall.AddVariant,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  const id = ServiceVariantId.parse(act.operationId);
  if (!id.ok) return Result.err(CatalogError.editInvalidInput('operationId'));
  // The replay: this act already added its variant.
  if (variantIndex(service.variants, id.value) >= 0) return Result.ok([]);
  if (!CatalogEditSystem.canAddVariant(service)) {
    return Result.err(
      CatalogError.serviceVariantLimit(service.id, VARIANTS_MAX),
    );
  }
  const fields = CatalogEditSystem.variantFields(request, service);
  if (!fields.ok) return fields;
  return Result.ok(
    writeVariants(
      service,
      [...service.variants, variantOf(id.value, fields.value)],
      null,
      act,
      hash,
    ),
  );
}

function changeVariant(
  request: CatalogCall.ChangeVariant,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  const at = variantIndex(service.variants, request.variantId);
  if (at < 0) {
    return Result.err(
      CatalogError.serviceVariantNotFound(service.id, request.variantId),
    );
  }
  const fields = CatalogEditSystem.variantFields(request, service);
  if (!fields.ok) return fields;
  const stored = service.variants[at] as ServiceVariant;
  if (
    LocalizedText.equals(stored.name, fields.value.name) &&
    stored.variantIcon === fields.value.variantIcon &&
    ServiceTerms.equals(stored, fields.value)
  ) {
    return Result.ok([]);
  }
  const variants = [...service.variants];
  variants[at] = variantOf(stored.variantId, fields.value);
  return Result.ok(writeVariants(service, variants, null, act, hash));
}

/** `overrides` without the one for `variantId`. */
function withoutOverride(
  overrides: readonly VariantTerms[],
  variantId: ServiceVariantId,
): readonly VariantTerms[] {
  const kept: VariantTerms[] = [];
  for (let i = 0; i < overrides.length; i++) {
    const override = overrides[i] as VariantTerms;
    if (override.variantId !== variantId) kept.push(override);
  }
  return kept;
}

function removeVariant(
  request: CatalogCall.RemoveVariant,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  const at = variantIndex(service.variants, request.variantId);
  // Already gone — this act's own replay, or another's: nothing to remove.
  if (at < 0) return Result.ok([]);
  const variants = [
    ...service.variants.slice(0, at),
    ...service.variants.slice(at + 1),
  ];
  // Every barber's own price for it goes too: an override of a variant the
  // service does not declare is unbookable, and the catalogue's guard
  // refuses it (`CATALOG_SERVICE_UNKNOWN_VARIANT_TERMS`).
  if (CatalogEditSystem.overridesOf(service, request.variantId) === 0) {
    return Result.ok(writeVariants(service, variants, null, act, hash));
  }
  const offerings: BarberOffering[] = [];
  for (let i = 0; i < service.offerings.length; i++) {
    const offering = service.offerings[i] as BarberOffering;
    offerings.push({
      ...offering,
      overrides: withoutOverride(offering.overrides, request.variantId),
    });
  }
  return Result.ok(writeVariants(service, variants, offerings, act, hash));
}

function orderVariants(
  request: CatalogCall.OrderVariants,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  // The variants named take, in the order sent, the positions they hold
  // between them; every other variant keeps its own.
  const positions: number[] = [];
  for (const variantId of request.variantIds) {
    const at = variantIndex(service.variants, variantId);
    if (at < 0) {
      return Result.err(
        CatalogError.serviceVariantNotFound(service.id, variantId),
      );
    }
    if (positions.includes(at)) {
      return Result.err(CatalogError.editInvalidInput('variantIds'));
    }
    positions.push(at);
  }
  const places = [...positions].sort((a, b) => a - b);
  const variants = [...service.variants];
  let moved = false;
  for (let i = 0; i < positions.length; i++) {
    const from = positions[i] as number;
    const to = places[i] as number;
    if (from !== to) moved = true;
    variants[to] = service.variants[from] as ServiceVariant;
  }
  return moved
    ? Result.ok(writeVariants(service, variants, null, act, hash))
    : Result.ok([]);
}

/* ── A service's draft and its scheduled change ───────────────────────── */

function saveServiceDraft(
  request: CatalogCall.SaveServiceDraft,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  // A service nobody sees yet is private as it stands: its own fields are
  // saved, never drafted beside it.
  if (!ServiceLifecycle.isPublished(service)) {
    return Result.err(CatalogError.serviceNotPublished(service.id));
  }
  // A draft passes the save's own guards, so it can always be saved or
  // scheduled as it stands.
  const fields = ownFieldsOf(service, request, facts.categories);
  if (!fields.ok) return fields;
  const stored = findDraft(facts.drafts, service.id);
  const changed =
    stored === null
      ? DRAFT_KEYS
      : ServiceFieldsSystem.changedOf(stored, fields.value);
  // The same draft again — a replay, or a save of what is kept: nothing.
  if (changed.length === 0) return Result.ok([]);
  const draftedByUserId = Actor.apparentUserId(act.actor);
  if (draftedByUserId === null) {
    return defect('a draft is saved by a person, never by the system');
  }
  const body = {
    ...fields.value,
    draftedByUserId,
    draftedAtUtcMs: act.nowUtcMs,
  } satisfies Omit<ServiceDraftRecord, 'id'>;
  return Result.ok(
    withRows(
      [WriteOp.set([Collections.ServiceDrafts, service.id], body)],
      [
        {
          action: AuditAction.CatalogServiceDraftSaved,
          resourceId: AuditResourceId.forServiceDraft(service.id),
          fields: changed,
        },
      ],
      act,
      hash,
    ),
  );
}

function discardServiceDraft(
  request: CatalogCall.DiscardServiceDraft,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const draft = findDraft(facts.drafts, request.serviceId);
  // Already gone — this act's own replay, or published meanwhile.
  if (draft === null) return Result.ok([]);
  const removal = draftRemoval(draft);
  return Result.ok(withRows([removal.write], [removal.row], act, hash));
}

/** Two optional texts alike: both absent, or both present and equal. */
function sameText(a: LocalizedText | null, b: LocalizedText | null): boolean {
  return a === null || b === null ? a === b : LocalizedText.equals(a, b);
}

/** The `scheduled*` fields `next` changes on the stored slice, ascending. */
function changedSchedule(
  stored: ServiceSchedule,
  next: ServiceSchedule,
): readonly (keyof ServiceSchedule)[] {
  const changed: (keyof ServiceSchedule)[] = [];
  for (const field of ServiceSchedule.FIELDS) {
    const same =
      field === 'scheduledName' || field === 'scheduledDescription'
        ? sameText(stored[field], next[field])
        : stored[field] === next[field];
    if (!same) changed.push(field);
  }
  return changed;
}

/** The slice's changed fields written on the service, stamped, with its row. */
function scheduleWrites(
  service: Service,
  next: ServiceSchedule,
  act: CatalogAct,
): { readonly writes: readonly WriteOp[]; readonly rows: readonly ActRow[] } {
  const changed = changedSchedule(service, next);
  if (changed.length === 0) return { writes: [], rows: [] };
  const values: { [field: string]: unknown } = {};
  for (const field of changed) values[field] = next[field];
  return {
    writes: [
      WriteOp.update([Collections.Services, service.id], {
        ...values,
        ...WriteProvenance.of(act.operationId),
      }),
    ],
    rows: [
      {
        action: AuditAction.CatalogServiceChanged,
        resourceId: AuditResourceId.forService(service.id),
        fields: changed,
      },
    ],
  };
}

function scheduleServiceChange(
  request: CatalogCall.ScheduleServiceChange,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  // A service nobody sees yet changes now, or launches on a day of its own.
  if (!ServiceLifecycle.isPublished(service)) {
    return Result.err(CatalogError.serviceNotPublished(service.id));
  }
  const fields = ownFieldsOf(service, request, facts.categories);
  if (!fields.ok) return fields;
  const from = ServiceScheduleSystem.startsAfterToday(
    request.fromLocalDate,
    act.shopDays,
  );
  if (!from.ok) return from;
  // One change at a time: a new one replaces what was scheduled.
  const planned = scheduleWrites(
    service,
    ServiceSchedule.of(from.value, fields.value),
    act,
  );
  const writes = [...planned.writes];
  const rows = [...planned.rows];
  // Scheduled, the sheet's fields published its draft.
  const draft = findDraft(facts.drafts, service.id);
  if (draft !== null) {
    const removal = draftRemoval(draft);
    writes.push(removal.write);
    rows.push(removal.row);
  }
  return Result.ok(
    writes.length === 0 ? [] : withRows(writes, rows, act, hash),
  );
}

function cancelServiceChange(
  request: CatalogCall.CancelServiceChange,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = findService(facts.services, request.serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(request.serviceId));
  }
  // Nothing scheduled — a replay, or folded in meanwhile: nothing to call off.
  const planned = scheduleWrites(service, ServiceSchedule.none(), act);
  return Result.ok(
    planned.writes.length === 0
      ? []
      : withRows(planned.writes, planned.rows, act, hash),
  );
}

/* ── A new service before it is published ─────────────────────────────── */

/**
 * The unpublished service an act is for — `CATALOG_SERVICE_NOT_FOUND` when
 * it is gone, `CATALOG_SERVICE_ALREADY_PUBLISHED` once clients may have
 * booked it.
 */
function unpublishedOf(
  facts: CatalogFacts,
  serviceId: ServiceId,
): Result<Service, CatalogEditError> {
  const service = findService(facts.services, serviceId);
  if (service === null) {
    return Result.err(CatalogError.serviceNotFound(serviceId));
  }
  return ServiceLifecycle.isPublished(service)
    ? Result.err(CatalogError.serviceAlreadyPublished(service.id))
    : Result.ok(service);
}

/**
 * The service's own fields that change and its move to `next`, as ONE
 * update of the document — the stale variant field deleted — stamped, with
 * one row naming every field written; nothing when it stands there already.
 */
function lifecycleWrites(
  service: Service,
  fields: ServiceFields | null,
  addOn: ServiceAddOn | null,
  next: ServiceLifecycle,
  act: CatalogAct,
  hash: (input: string) => string,
): readonly WriteOp[] {
  const changed =
    fields === null ? [] : ServiceFieldsSystem.changedOf(service, fields);
  const addOnChanged = addOn === null ? [] : addOnChangedOf(service, addOn);
  const move = ServiceLaunchSystem.moveOf(service, next);
  if (
    changed.length === 0 &&
    addOnChanged.length === 0 &&
    move.fields.length === 0
  ) {
    return [];
  }
  return withRows(
    [
      WriteOp.transition(
        [Collections.Services, service.id],
        {
          ...(fields === null
            ? {}
            : ServiceFieldsSystem.valuesOf(fields, changed)),
          ...(addOn === null ? {} : addOnValuesOf(addOn, addOnChanged)),
          ...move.values,
          ...WriteProvenance.of(act.operationId),
        },
        move.deleteFields,
      ),
    ],
    [
      {
        action: AuditAction.CatalogServiceChanged,
        resourceId: AuditResourceId.forService(service.id),
        fields: [...changed, ...addOnChanged, ...move.fields].sort(),
      },
    ],
    act,
    hash,
  );
}

function launchService(
  request: CatalogCall.LaunchService,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  // The replay: this act already wrote the service — it stands published,
  // or upcoming, with this act's name on it.
  const stamped = findService(facts.services, request.serviceId);
  if (stamped !== null && stamped.writeOperationId === act.operationId) {
    return Result.ok([]);
  }
  const service = unpublishedOf(facts, request.serviceId);
  if (!service.ok) return service;
  const fields = ownFieldsOf(service.value, request, facts.categories);
  if (!fields.ok) return fields;
  const addOn = CatalogEditSystem.addOnOf(
    request,
    service.value.id,
    facts.services,
  );
  if (!addOn.ok) return addOn;
  const next = openingOf(request, act);
  if (!next.ok) return next;
  return Result.ok(
    lifecycleWrites(
      service.value,
      fields.value,
      addOn.value,
      next.value,
      act,
      hash,
    ),
  );
}

function cancelServiceLaunch(
  request: CatalogCall.CancelServiceLaunch,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  const service = unpublishedOf(facts, request.serviceId);
  if (!service.ok) return service;
  // A draft already — a replay, or called off meanwhile: nothing to write.
  return Result.ok(
    lifecycleWrites(
      service.value,
      null,
      null,
      ServiceLifecycle.draft(),
      act,
      hash,
    ),
  );
}

function discardService(
  request: CatalogCall.DiscardService,
  facts: CatalogFacts,
  act: CatalogAct,
  hash: (input: string) => string,
): Result<readonly WriteOp[], CatalogEditError> {
  // Already gone — this act's own replay, or another's: nothing to remove.
  if (findService(facts.services, request.serviceId) === null) {
    return Result.ok([]);
  }
  const service = unpublishedOf(facts, request.serviceId);
  if (!service.ok) return service;
  const { id, ...stored } = service.value;
  const writes: WriteOp[] = [WriteOp.remove([Collections.Services, id])];
  const rows: ActRow[] = [
    {
      action: AuditAction.CatalogServiceDiscarded,
      resourceId: AuditResourceId.forService(id),
      fields: Object.keys(stored).sort(),
    },
  ];
  const draft = findDraft(facts.drafts, id);
  if (draft !== null) {
    const removal = draftRemoval(draft);
    writes.push(removal.write);
    rows.push(removal.row);
  }
  return Result.ok(withRows(writes, rows, act, hash));
}

export const CatalogEditSystem = {
  /** A name's bound in one language, in characters. */
  NAME_MAX,
  /** A description's bound in one language, in characters. */
  DESCRIPTION_MAX,
  /** How many variants one service may declare. */
  VARIANTS_MAX,

  /**
   * The places the documents named take, in the order sent — the
   * `sortOrder` values they hold between them, ascending, strictly rising —
   * and only the documents whose place changes. An id named twice is
   * `CATALOG_EDIT_INVALID_INPUT` naming `field`; one not among `documents`
   * is `unknown(id)`. The services' and categories' order, and a gallery's
   * (`ServicePhotoSystem`).
   */
  permuted,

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
    });
  },

  /**
   * Whether `serviceId` is an add-on, and beside which services, as a
   * request asks it — through every guard, the first refusal named. A
   * service sold on its own offers with nothing (its list is stored empty,
   * whatever was sent). An add-on is offered with services sold on their
   * own: never itself (`CATALOG_ADD_ON_OF_ITSELF`), never a service the
   * catalogue does not hold (`CATALOG_ADD_ON_SERVICE_NOT_FOUND`), never
   * another add-on (`CATALOG_ADD_ON_OF_ADD_ON`), none twice
   * (`CATALOG_EDIT_INVALID_INPUT`, `offeredWith`); an empty list is every
   * one of them. And a service another add-on is offered with by name does
   * not become one (`CATALOG_ADD_ON_HAS_ADD_ONS`): it would be an add-on's
   * add-on. A service of any state may be named — a draft's link waits
   * for its launch, an archived one's for its return.
   */
  addOnOf(
    request: ServiceAddOn,
    serviceId: ServiceId,
    services: readonly Service[],
  ): Result<ServiceAddOn, CatalogEditError> {
    if (!request.upsellOnly) return Result.ok(ServiceAddOn.none());
    for (const other of services) {
      if (
        other.id !== serviceId &&
        other.upsellOnly &&
        other.offeredWith.includes(serviceId)
      ) {
        return Result.err(CatalogError.addOnHasAddOns(serviceId, other.id));
      }
    }
    const named: ServiceId[] = [];
    for (const id of request.offeredWith) {
      if (named.includes(id)) {
        return Result.err(CatalogError.editInvalidInput('offeredWith'));
      }
      if (id === serviceId) {
        return Result.err(CatalogError.addOnOfItself(serviceId));
      }
      const target = findService(services, id);
      if (target === null) {
        return Result.err(CatalogError.addOnServiceNotFound(id));
      }
      if (target.upsellOnly) return Result.err(CatalogError.addOnOfAddOn(id));
      named.push(id);
    }
    return Result.ok(ServiceAddOn.with(named));
  },

  /**
   * Own fields as the editor's starting draft — a stored service's, its
   * saved draft's (`ServiceDraftRecord`) or its scheduled change's.
   */
  draftOf(service: ServiceFields): ServiceDraft {
    return {
      name: service.name,
      description: service.description,
      categoryId: service.categoryId,
      priceCents: service.priceCents,
      currency: service.currency,
      durationMinutes: service.durationMinutes,
      setupMinutes: service.setupMinutes,
      cleanupMinutes: service.cleanupMinutes,
    };
  },

  /**
   * A variant draft through every guard, the first refusal named: the name
   * written in every language and within {@link NAME_MAX}; the terms a
   * non-negative amount, a positive duration and non-negative pads
   * (`ServiceTerms.parse`), in the service's own currency — every price on
   * its terms matrix shares it (`CATALOG_SERVICE_MIXED_CURRENCY_TERMS`).
   * The form asks it before it sends, the act again before it writes.
   */
  variantFields(
    draft: VariantDraft,
    service: ServiceTerms,
  ): Result<VariantFields, CatalogEditError> {
    const name = nameOf(draft.variantName, 'variantName');
    if (!name.ok) return name;
    const terms = firstOf(ServiceTerms.parse(draft));
    if (!terms.ok) return terms;
    if (terms.value.currency !== service.currency) {
      return Result.err(
        CatalogError.serviceMixedCurrencyTerms(
          service.currency,
          terms.value.currency,
        ),
      );
    }
    return Result.ok({
      ...terms.value,
      name: name.value,
      variantIcon: draft.variantIcon,
    });
  },

  /** A stored variant as the editor's starting draft. */
  variantDraftOf(variant: ServiceVariant): VariantDraft {
    return {
      variantName: variant.name,
      variantIcon: variant.variantIcon,
      priceCents: variant.priceCents,
      currency: variant.currency,
      durationMinutes: variant.durationMinutes,
      setupMinutes: variant.setupMinutes,
      cleanupMinutes: variant.cleanupMinutes,
    };
  },

  /**
   * A new variant's starting draft: blank names and no icon at the
   * service's own terms — where a variant that costs the same as the
   * service starts.
   */
  newVariantDraft(service: ServiceTerms): VariantDraft {
    return {
      variantName: LocalizedText.blank(),
      variantIcon: null,
      priceCents: service.priceCents,
      currency: service.currency,
      durationMinutes: service.durationMinutes,
      setupMinutes: service.setupMinutes,
      cleanupMinutes: service.cleanupMinutes,
    };
  },

  /**
   * How many barbers price `variantId` with an override of their own —
   * what `REMOVE_VARIANT` takes away with it, so the sheet can say so
   * before it asks.
   */
  overridesOf(
    service: Pick<Service, 'offerings'>,
    variantId: ServiceVariantId,
  ): number {
    let count = 0;
    for (let i = 0; i < service.offerings.length; i++) {
      const overrides = (service.offerings[i] as BarberOffering).overrides;
      for (let k = 0; k < overrides.length; k++) {
        if ((overrides[k] as VariantTerms).variantId === variantId) {
          count++;
          break;
        }
      }
    }
    return count;
  },

  /** May `service` declare one more variant ({@link VARIANTS_MAX})? */
  canAddVariant(service: Pick<Service, 'variants'>): boolean {
    return service.variants.length < VARIANTS_MAX;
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
      case CatalogEdit.AddVariant:
        return addVariant(request, facts, act, hash);
      case CatalogEdit.ChangeVariant:
        return changeVariant(request, facts, act, hash);
      case CatalogEdit.RemoveVariant:
        return removeVariant(request, facts, act, hash);
      case CatalogEdit.OrderVariants:
        return orderVariants(request, facts, act, hash);
      case CatalogEdit.SaveServiceDraft:
        return saveServiceDraft(request, facts, act, hash);
      case CatalogEdit.DiscardServiceDraft:
        return discardServiceDraft(request, facts, act, hash);
      case CatalogEdit.ScheduleServiceChange:
        return scheduleServiceChange(request, facts, act, hash);
      case CatalogEdit.CancelServiceChange:
        return cancelServiceChange(request, facts, act, hash);
      case CatalogEdit.LaunchService:
        return launchService(request, facts, act, hash);
      case CatalogEdit.CancelServiceLaunch:
        return cancelServiceLaunch(request, facts, act, hash);
      case CatalogEdit.DiscardService:
        return discardService(request, facts, act, hash);
    }
  },

  /**
   * The object a cover act leaves behind once it lands — the service's
   * cover before it, when it was one of its own and the act replaces or
   * removes it, or throws away the unpublished service that held it — for
   * the pipeline to delete after the commit. `null` for every other act, a
   * service that is gone, and a replay.
   */
  coverLeftBehind(
    request: CatalogCall.Request,
    facts: CatalogFacts,
    operationId: OperationId,
  ): string | null {
    if (
      request.catalogEdit !== CatalogEdit.SetServiceCover &&
      request.catalogEdit !== CatalogEdit.RemoveServiceCover &&
      request.catalogEdit !== CatalogEdit.DiscardService
    ) {
      return null;
    }
    const service = findService(facts.services, request.serviceId);
    if (service === null) return null;
    if (
      request.catalogEdit === CatalogEdit.DiscardService &&
      ServiceLifecycle.isPublished(service)
    ) {
      return null;
    }
    const nextPath =
      request.catalogEdit === CatalogEdit.SetServiceCover
        ? ServiceCoverSystem.pathOf(service.id, operationId)
        : null;
    return ServiceCoverSystem.replacedPathOf(service, nextPath);
  },
} as const;
