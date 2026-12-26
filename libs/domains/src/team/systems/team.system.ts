import type { Actor } from '@creativo/domains/identity/components';
import type { AuthoredText } from '@creativo/domains/foundation/components';
import {
  BarberActivation,
  type BarberActivationAnswer,
  type BarberEmployment,
  BarberHistory,
  BarberLifecycle,
  BarberStatus,
  type TeamBarberAction,
} from '@creativo/domains/team/components';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import {
  type MediaRef,
  WriteOp,
  WriteProvenance,
} from '@creativo/domains/contracts/components';
import { ScheduleVersion } from '@creativo/domains/scheduling/components';
import {
  type BarberId,
  LocalDate,
  type LocationId,
  type OperationId,
  Result,
  type UserId,
  type UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { TeamError } from '@creativo/domains/team/errors';
import type {
  Barber,
  BarberAvatar,
  BarberMeta,
} from '@creativo/domains/team/entities';
import type { BarberSchedule } from '@creativo/domains/scheduling/entities';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  AuditSystem,
  GovernedChangeSystem,
} from '@creativo/domains/governance/audit';

import type { StaffSetupChecklist } from './staff-setup.system';

/**
 * A listed shop, as far as the team's decisions read it — a `ShopLocation`
 * is accepted as it is (Law 3, zero inbound mapping).
 */
export type ListedShop = {
  readonly id: LocationId;
};

/** What «Добави» sends for a new barber record — ids and days already parsed at the edge. */
export type AddBarberInput = {
  readonly name: AuthoredText;
  /** The shops they work at; `[]` is every shop. */
  readonly locationIds: readonly LocationId[];
  readonly barberStartsLocalDate: LocalDate;
  readonly barberLastWorkingLocalDate: LocalDate | null;
  /** Where the record goes when its needed items are done. */
  readonly barberDraftTargetStatus: BarberLifecycle.LiveStatus;
  readonly barberJoinsAnyPool: boolean;
};

/** What the transaction knows when a record is added. */
export type AddBarberContext = {
  /** The new record's id — the pipeline's `nextId`. */
  readonly barberId: BarberId;
  /** Every listed location. */
  readonly listedShops: readonly ListedShop[];
  /** How many barber records exist — the new one sorts after them. */
  readonly barberCount: number;
  readonly nowUtcMs: UtcEpochMs;
  readonly operationId: OperationId | null;
};

/** A barber's whole public profile, as its editor saves it. */
export type BarberProfileInput = {
  readonly name: AuthoredText;
  readonly title: AuthoredText | null;
  readonly bio: AuthoredText | null;
  readonly instagramHandle: string | null;
  readonly yearsExperience: number | null;
};

/**
 * One team act on a barber record, as its pipeline decided it: the verb,
 * the record on both sides (`before` is `null` for a creation, `after` for
 * a deletion), who did it and the act's name.
 */
export type TeamBarberWrite = {
  readonly action: TeamBarberAction;
  readonly before: Barber | null;
  readonly after: Barber | null;
  /** The caller, credited over their STORED roles (`Actor.forCaller`). */
  readonly actor: Actor;
  readonly nowUtcMs: UtcEpochMs;
  readonly operationId: OperationId;
};

const NAME_MAX = 80;
const TITLE_MAX = 80;
const BIO_MAX = 600;
const EXPERIENCE_MAX = 80;
/** An Instagram handle: letters, digits, dots and underscores, at most 30. */
const INSTAGRAM = /^[A-Za-z0-9._]{1,30}$/;

/** Required text: a non-blank Bulgarian within `max`, English falling back to it. */
function requiredText(
  input: AuthoredText,
  field: string,
  max: number,
): Result<LocalizedText, TeamError> {
  const bg = input.bg.trim();
  const en = (input.en ?? '').trim();
  if (bg.length === 0 || bg.length > max || en.length > max) {
    return Result.err(TeamError.invalidInput(field));
  }
  return Result.ok({ bg, en: en.length === 0 ? bg : en });
}

/** Optional text: `null`, or a blank Bulgarian, is "none". */
function optionalText(
  input: AuthoredText | null,
  field: string,
  max: number,
): Result<LocalizedText | null, TeamError> {
  if (input === null || input.bg.trim().length === 0) return Result.ok(null);
  return requiredText(input, field, max);
}

/** The record's fields that are not its lifecycle — every one, named. */
function withoutLifecycle(
  barber: Barber,
): BarberMeta &
  BarberEmployment &
  BarberHistory &
  BarberAvatar &
  WriteProvenance {
  return {
    id: barber.id,
    name: barber.name,
    title: barber.title,
    bio: barber.bio,
    yearsExperience: barber.yearsExperience,
    locationIds: barber.locationIds,
    instagramHandle: barber.instagramHandle,
    barberJoinsAnyPool: barber.barberJoinsAnyPool,
    sortOrder: barber.sortOrder,
    barberStartsLocalDate: barber.barberStartsLocalDate,
    barberLastWorkingLocalDate: barber.barberLastWorkingLocalDate,
    barberPastPeriods: barber.barberPastPeriods,
    avatarMediaId: barber.avatarMediaId,
    avatarMediaPath: barber.avatarMediaPath,
    avatarMediaWidth: barber.avatarMediaWidth,
    avatarMediaHeight: barber.avatarMediaHeight,
    avatarMediaBlurhash: barber.avatarMediaBlurhash,
    avatarMediaFocalX: barber.avatarMediaFocalX,
    avatarMediaFocalY: barber.avatarMediaFocalY,
    writeOperationId: barber.writeOperationId,
  };
}

/** A record that has left the shop takes no edit. */
function current(barber: Barber): Result<Barber, TeamError> {
  return barber.barberStatus === BarberStatus.Departed
    ? Result.err(TeamError.barberDeparted(barber.id))
    : Result.ok(barber);
}

/** Whether `locationId` is one of the listed shops. */
function isListed(
  listed: readonly ListedShop[],
  locationId: LocationId,
): boolean {
  for (let i = 0; i < listed.length; i++) {
    if ((listed[i] as ListedShop).id === locationId) return true;
  }
  return false;
}

/** `locationIds` each once, in order, every one a listed location. */
function shopsOf(
  locationIds: readonly LocationId[],
  listed: readonly ListedShop[],
): Result<readonly LocationId[], TeamError> {
  const shops: LocationId[] = [];
  for (let i = 0; i < locationIds.length; i++) {
    const locationId = locationIds[i] as LocationId;
    if (!isListed(listed, locationId)) {
      return Result.err(TeamError.shopUnknown(locationId));
    }
    if (!shops.includes(locationId)) shops.push(locationId);
  }
  return Result.ok(shops);
}

/**
 * TeamSystem — the team callables' decisions (team onboarding D2, D5,
 * D9, `docs/designs/team-onboarding.md`). Pure: the pipeline reads the
 * barber record and what else a decision names inside its commit, asks,
 * and writes the record the decision answers — the WHOLE next record, so
 * the stored document is always exactly one lifecycle variant.
 *
 * WHO may is not asked here: `StaffAccessSystem.admit` judges the caller's
 * stored account against the owner's cells first (staff permissions P6 —
 * `TEAM_MANAGE`, `TEAM_PROFILES`, `TEAM_OFFERINGS`), and these record
 * decisions run after it.
 */
export const TeamSystem = {
  /**
   * A new barber record, as a `DRAFT`: a name (Bulgarian required), shops
   * that are all listed locations, a last working day not before the start
   * day. No title, bio, avatar or offering yet; it sorts after every
   * existing record (a tie orders by id, and the admin reorders).
   */
  add(
    input: AddBarberInput,
    context: AddBarberContext,
  ): Result<Barber, TeamError> {
    const name = requiredText(input.name, 'name', NAME_MAX);
    if (!name.ok) return name;
    const shops = shopsOf(input.locationIds, context.listedShops);
    if (!shops.ok) return shops;
    const last = input.barberLastWorkingLocalDate;
    if (last !== null && last < input.barberStartsLocalDate) {
      return Result.err(TeamError.periodInvalid());
    }
    if (!BarberLifecycle.isLiveStatus(input.barberDraftTargetStatus)) {
      return Result.err(TeamError.invalidInput('barberDraftTargetStatus'));
    }
    return Result.ok({
      id: context.barberId,
      name: name.value,
      title: null,
      bio: null,
      yearsExperience: null,
      locationIds: shops.value,
      instagramHandle: null,
      barberJoinsAnyPool: input.barberJoinsAnyPool,
      sortOrder: context.barberCount + 1,
      ...BarberLifecycle.draft(context.nowUtcMs, input.barberDraftTargetStatus),
      barberStartsLocalDate: input.barberStartsLocalDate,
      barberLastWorkingLocalDate: last,
      barberPastPeriods: BarberHistory.NONE,
      avatarMediaId: null,
      avatarMediaPath: null,
      avatarMediaWidth: null,
      avatarMediaHeight: null,
      avatarMediaBlurhash: null,
      avatarMediaFocalX: null,
      avatarMediaFocalY: null,
      ...WriteProvenance.of(context.operationId),
    });
  },

  /**
   * The record with its profile replaced: the name (required), the title
   * and bio (`null` or blank is none), the Instagram handle (a leading `@`
   * dropped; `null` or blank is none) and the years of experience (`null`,
   * or a whole number from 0 to 80). `field` of the refusal names the
   * first one at fault.
   */
  editProfile(
    barber: Barber,
    input: BarberProfileInput,
    operationId: OperationId | null,
  ): Result<Barber, TeamError> {
    const live = current(barber);
    if (!live.ok) return live;
    const name = requiredText(input.name, 'name', NAME_MAX);
    if (!name.ok) return name;
    const title = optionalText(input.title, 'title', TITLE_MAX);
    if (!title.ok) return title;
    const bio = optionalText(input.bio, 'bio', BIO_MAX);
    if (!bio.ok) return bio;
    const typedHandle = (input.instagramHandle ?? '').trim().replace(/^@/, '');
    if (typedHandle.length > 0 && !INSTAGRAM.test(typedHandle)) {
      return Result.err(TeamError.invalidInput('instagramHandle'));
    }
    const years = input.yearsExperience;
    if (
      years !== null &&
      (!Number.isInteger(years) || years < 0 || years > EXPERIENCE_MAX)
    ) {
      return Result.err(TeamError.invalidInput('yearsExperience'));
    }
    return Result.ok({
      ...barber,
      name: name.value,
      title: title.value,
      bio: bio.value,
      instagramHandle: typedHandle.length === 0 ? null : typedHandle,
      yearsExperience: years,
      ...WriteProvenance.of(operationId),
    });
  },

  /**
   * The record with this photo — its ONE photo, replaced whole (the seven
   * `avatarMedia*` fields of the reference). A record that has left takes
   * none.
   */
  setPhoto(
    barber: Barber,
    media: MediaRef,
    operationId: OperationId | null,
  ): Result<Barber, TeamError> {
    const live = current(barber);
    if (!live.ok) return live;
    return Result.ok({
      ...barber,
      avatarMediaId: media.mediaId,
      avatarMediaPath: media.mediaPath,
      avatarMediaWidth: media.mediaWidth,
      avatarMediaHeight: media.mediaHeight,
      avatarMediaBlurhash: media.mediaBlurhash,
      avatarMediaFocalX: media.mediaFocalX,
      avatarMediaFocalY: media.mediaFocalY,
      ...WriteProvenance.of(operationId),
    });
  },

  /**
   * The shops a roster still has hours at: the ones its current or coming
   * versions — still in force on `today` or later — name, each once, in
   * the roster's order. None for no roster. `setShops` lets none of them
   * go, and the shops editor holds their rows.
   */
  rosteredShops(
    schedule: BarberSchedule | null,
    today: LocalDate,
  ): readonly LocationId[] {
    if (schedule === null) return [];
    const coming: ScheduleVersion[] = [];
    for (const version of schedule.versions) {
      if (
        version.effectiveToLocalDate === null ||
        version.effectiveToLocalDate >= today
      ) {
        coming.push(version);
      }
    }
    return ScheduleVersion.locations(coming);
  },

  /**
   * The record at these shops (`[]` is every shop): every one a listed
   * location, and no shop removed while the roster still has hours there
   * ({@link TeamSystem.rosteredShops} — `TEAM_SHOP_HAS_HOURS`, naming the
   * first such shop).
   */
  setShops(
    barber: Barber,
    locationIds: readonly LocationId[],
    facts: {
      readonly listedShops: readonly ListedShop[];
      readonly schedule: BarberSchedule | null;
      readonly today: LocalDate;
    },
    operationId: OperationId | null,
  ): Result<Barber, TeamError> {
    const live = current(barber);
    if (!live.ok) return live;
    const shops = shopsOf(locationIds, facts.listedShops);
    if (!shops.ok) return shops;
    if (shops.value.length > 0) {
      const rostered = TeamSystem.rosteredShops(facts.schedule, facts.today);
      for (let i = 0; i < rostered.length; i++) {
        const locationId = rostered[i] as LocationId;
        if (!shops.value.includes(locationId)) {
          return Result.err(TeamError.shopHasHours(locationId));
        }
      }
    }
    return Result.ok({
      ...barber,
      locationIds: shops.value,
      ...WriteProvenance.of(operationId),
    });
  },

  /** The record with this working period: a last day, when set, not before the start day. */
  setPeriod(
    barber: Barber,
    barberStartsLocalDate: LocalDate,
    barberLastWorkingLocalDate: LocalDate | null,
    operationId: OperationId | null,
  ): Result<Barber, TeamError> {
    const live = current(barber);
    if (!live.ok) return live;
    if (
      barberLastWorkingLocalDate !== null &&
      barberLastWorkingLocalDate < barberStartsLocalDate
    ) {
      return Result.err(TeamError.periodInvalid());
    }
    return Result.ok({
      ...barber,
      barberStartsLocalDate,
      barberLastWorkingLocalDate,
      ...WriteProvenance.of(operationId),
    });
  },

  /** The record in or out of the «Който и да е» pool. */
  setPool(
    barber: Barber,
    barberJoinsAnyPool: boolean,
    operationId: OperationId | null,
  ): Result<Barber, TeamError> {
    const live = current(barber);
    if (!live.ok) return live;
    return Result.ok({
      ...barber,
      barberJoinsAnyPool,
      ...WriteProvenance.of(operationId),
    });
  },

  /**
   * Who may book the record: for a `DRAFT`, where it goes when it goes
   * live; for a live record, the status it now holds (the same status
   * changes nothing, and keeps its stamp).
   */
  setAccess(
    barber: Barber,
    barberStatus: BarberLifecycle.LiveStatus,
    nowUtcMs: UtcEpochMs,
    operationId: OperationId | null,
  ): Result<Barber, TeamError> {
    const live = current(barber);
    if (!live.ok) return live;
    if (barber.barberStatus === barberStatus) return Result.ok(barber);
    const rest = {
      ...withoutLifecycle(barber),
      ...WriteProvenance.of(operationId),
    };
    return Result.ok(
      barber.barberStatus === BarberStatus.Draft
        ? {
            ...rest,
            ...BarberLifecycle.draft(
              barber.barberStatusChangedAtUtcMs,
              barberStatus,
            ),
          }
        : { ...rest, ...BarberLifecycle.live(barberStatus, nowUtcMs) },
    );
  },

  /**
   * The record, departed (team onboarding D10): the lifecycle moves to
   * `DEPARTED` at `nowUtcMs`, naming the account the close took staff
   * access from (`null` for none), the account it left alone because it
   * assigns roles (`barberKeptAccessUserId`, `null` for none) and where a
   * rehire returns — a live record's own status, a `DRAFT`'s target. Every
   * other field stays. A record that has left already is answered as it is.
   */
  depart(
    barber: Barber,
    barberDepartedUserId: UserId | null,
    nowUtcMs: UtcEpochMs,
    operationId: OperationId | null,
    barberKeptAccessUserId: UserId | null = null,
  ): Barber {
    if (barber.barberStatus === BarberStatus.Departed) return barber;
    return {
      ...withoutLifecycle(barber),
      ...WriteProvenance.of(operationId),
      ...BarberLifecycle.depart(
        nowUtcMs,
        barberDepartedUserId,
        barber.barberStatus === BarberStatus.Draft
          ? barber.barberDraftTargetStatus
          : barber.barberStatus,
        barberKeptAccessUserId,
      ),
    };
  },

  /**
   * A record that has left, back on the team (team onboarding D10, «Върни
   * в екипа»): the SAME record and id, so its past visits, its prices and
   * its name stay where they are. Its lifecycle returns to where the close
   * said a rehire returns (`barberRehireStatus`) at `nowUtcMs` — never to
   * `DRAFT`: a record that has worked is not set up again — and its
   * working period starts anew on `barberStartsLocalDate`, with no last
   * day. Bookability holds the record back until that day
   * (`BARBER_BEFORE_START`).
   *
   * A record that has not left is `TEAM_BARBER_NOT_DEPARTED` — unless its
   * last write was this very act (`writeOperationId`): the replay of a
   * return that landed is answered with the record as it stands, and
   * writes nothing. A start on or before the last day worked is
   * `TEAM_RETURN_TOO_EARLY`: the two periods never share a day, so nothing
   * counts one day twice.
   */
  rehire(
    barber: Barber,
    barberStartsLocalDate: LocalDate,
    nowUtcMs: UtcEpochMs,
    operationId: OperationId | null,
  ): Result<Barber, TeamError> {
    if (barber.barberStatus !== BarberStatus.Departed) {
      return operationId !== null && barber.writeOperationId === operationId
        ? Result.ok(barber)
        : Result.err(TeamError.barberNotDeparted(barber.id));
    }
    const lastLocalDate = barber.barberLastWorkingLocalDate;
    if (lastLocalDate !== null && barberStartsLocalDate <= lastLocalDate) {
      return Result.err(TeamError.returnTooEarly(lastLocalDate));
    }
    return Result.ok({
      ...withoutLifecycle(barber),
      barberStartsLocalDate,
      barberLastWorkingLocalDate: null,
      // The period that ended is kept: the page says when they worked before.
      barberPastPeriods:
        lastLocalDate === null
          ? barber.barberPastPeriods
          : BarberHistory.withEnded(barber, {
              pastStartsLocalDate: barber.barberStartsLocalDate,
              pastLastWorkingLocalDate: lastLocalDate,
            }),
      ...WriteProvenance.of(operationId),
      ...BarberLifecycle.live(barber.barberRehireStatus, nowUtcMs),
    });
  },

  /**
   * The record «Опитай пак» names (the sessions a close still owes, ended
   * now): itself, untouched, when it has left — the revoke and its marker
   * are acts of their own, after this — and `TEAM_BARBER_NOT_DEPARTED` for
   * one that has not: nobody's access was taken, so there is nothing to
   * end.
   */
  leaver(barber: Barber): Result<Barber, TeamError> {
    return barber.barberStatus === BarberStatus.Departed
      ? Result.ok(barber)
      : Result.err(TeamError.barberNotDeparted(barber.id));
  },

  /**
   * A departed record whose account's sessions were just revoked: the
   * marker set, nothing else moved. Any other record — and a departure
   * that owes no revoke — is answered as it is.
   */
  sessionsRevoked(
    barber: Barber,
    nowUtcMs: UtcEpochMs,
    operationId: OperationId | null,
  ): Barber {
    if (!BarberLifecycle.awaitsRevoke(barber)) return barber;
    return {
      ...withoutLifecycle(barber),
      ...WriteProvenance.of(operationId),
      ...BarberLifecycle.revoked(barber, nowUtcMs),
    };
  },

  /**
   * Who may book the record, as `setAccess` would read it back: a `DRAFT`'s
   * target, a live record's own status, and `null` once it has left — a
   * leaver is booked by nobody.
   */
  accessOf(barber: Barber): BarberLifecycle.LiveStatus | null {
    if (barber.barberStatus === BarberStatus.Draft) {
      return barber.barberDraftTargetStatus;
    }
    return BarberLifecycle.isLive(barber) ? barber.barberStatus : null;
  },

  /**
   * The go-live step (idempotent): a `DRAFT` whose checklist is ready goes
   * live at its target status; one that is not names the first needed item
   * missing; any other record is unchanged. `barber` of the answer is the
   * record to write, present only when it was activated.
   */
  activate(
    barber: Barber,
    checklist: StaffSetupChecklist,
    nowUtcMs: UtcEpochMs,
    operationId: OperationId | null,
  ): {
    readonly answer: BarberActivationAnswer;
    readonly barber: Barber | null;
  } {
    if (barber.barberStatus !== BarberStatus.Draft) {
      return {
        answer: { barberActivation: BarberActivation.Unchanged },
        barber: null,
      };
    }
    if (checklist.firstMissing !== null) {
      return {
        answer: {
          barberActivation: BarberActivation.NotReady,
          staffSetupItem: checklist.firstMissing,
        },
        barber: null,
      };
    }
    return {
      answer: { barberActivation: BarberActivation.Activated },
      barber: {
        ...withoutLifecycle(barber),
        ...WriteProvenance.of(operationId),
        ...BarberLifecycle.live(barber.barberDraftTargetStatus, nowUtcMs),
      },
    };
  },

  /**
   * Whether the record still takes an edit — of itself, or of what it
   * performs: a record that has left the shop is `TEAM_BARBER_DEPARTED`.
   */
  editable: current,

  /**
   * Whether the record may be brought back («Върни в екипа»): only one
   * that has left — else `TEAM_BARBER_NOT_DEPARTED`.
   */
  returnable(barber: Barber): Result<Barber, TeamError> {
    return barber.barberStatus === BarberStatus.Departed
      ? Result.ok(barber)
      : Result.err(TeamError.barberNotDeparted(barber.id));
  },

  /**
   * The first day a return may start: the day after the last day the
   * barber worked — the two periods never share a day ({@link
   * TeamSystem.rehire}). `null` for a record with no last day: any day
   * will do.
   */
  earliestReturn(barber: Barber): LocalDate | null {
    return barber.barberLastWorkingLocalDate === null
      ? null
      : LocalDate.addDays(barber.barberLastWorkingLocalDate, 1);
  },

  /**
   * The day «Върни в екипа» opens on: the shop's `today`, or the earliest
   * return when that is later — a return is for now on, and the owner
   * moves it from there.
   */
  suggestedReturn(barber: Barber, today: LocalDate): LocalDate {
    const earliest = TeamSystem.earliestReturn(barber);
    return earliest !== null && earliest > today ? earliest : today;
  },

  /** Whether the record may be deleted: only one that never went live. */
  removable(barber: Barber): Result<Barber, TeamError> {
    return barber.barberStatus === BarberStatus.Draft
      ? Result.ok(barber)
      : Result.err(TeamError.notDraft(barber.id));
  },

  /**
   * The stored field NAMES a write changes, ascending and each once
   * (`GovernedChangeSystem.changedFields` — a creation's or a deletion's
   * whole key list) — without the record's id, which is the document's
   * name, and without `writeOperationId`, which every act restamps.
   */
  changedFields(
    before: Barber | null,
    after: Barber | null,
  ): readonly string[] {
    const names = GovernedChangeSystem.changedFields(before, after);
    const changed: string[] = [];
    for (let i = 0; i < names.length; i++) {
      const name = names[i] as string;
      if (name !== 'id' && name !== 'writeOperationId') changed.push(name);
    }
    return changed;
  },

  /**
   * The write plan of one team act (team onboarding D12): the record SET
   * whole (the document is the entity minus `id`, so it is always exactly
   * one lifecycle variant) — or removed — and its ONE `TEAM_BARBER_*` row
   * under `hash(idBasis)`, which lands with the write or not at all. An
   * act that changes no stored field plans NOTHING: a save of what is
   * already there, and the replay of an act that landed, write no document
   * and no row.
   */
  writesOf(
    write: TeamBarberWrite,
    hash: (input: string) => string,
  ): readonly WriteOp[] {
    const { before, after } = write;
    const record = after ?? before;
    if (record === null) return [];
    const fields = TeamSystem.changedFields(before, after);
    if (fields.length === 0) return [];
    const path = [Collections.Barbers, record.id];
    const { id: barberId, ...body } = record;
    return [
      after === null ? WriteOp.remove(path) : WriteOp.set(path, body),
      ...AuditSystem.createsOf(
        [
          AuditSystem.planTeamBarber(
            write.action,
            barberId,
            before,
            after,
            fields,
            write.actor,
            write.nowUtcMs,
            write.operationId,
          ),
        ],
        hash,
      ),
    ];
  },
} as const;
