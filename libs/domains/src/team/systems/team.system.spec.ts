import { describe, expect, it } from 'vitest';
import { Actor } from '@creativo/domains/identity/components';
import { AuditAction } from '@creativo/domains/governance/components';
import {
  BarberActivation,
  BarberStatus,
  StaffSetupItem,
} from '@creativo/domains/team/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import {
  AuditEntryId,
  BarberId,
  LocalDate,
  LocationId,
  MediaRefId,
  OperationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { TeamErrorCode } from '@creativo/domains/team/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  barberFixture,
  barberScheduleFixture,
} from '@creativo/domains/booking/testing';
import {
  bodyOf,
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TODAY,
  fixtureHash,
  localDate,
  unwrapErr,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { AuditSystem } from '@creativo/domains/governance/audit';
import type { StaffSetupChecklist } from './staff-setup.system';
import {
  type AddBarberInput,
  type BarberProfileInput,
  TeamSystem,
} from './team.system';

const NOW = FIXTURE_NOW_UTC_MS;
const OP = OperationId.of('operation-0123456789ab');
const CENTER = FIXTURE_IDS.location;
const MLADOST = LocationId.of('loc-mladost');
const NEW = BarberId.of('b-new');

const draft = barberFixture(
  { id: NEW },
  {
    barberStatus: BarberStatus.Draft,
    barberStatusChangedAtUtcMs: NOW,
    barberDraftTargetStatus: BarberStatus.Public,
  },
);
const departed = barberFixture(
  {},
  {
    barberStatus: BarberStatus.Departed,
    barberStatusChangedAtUtcMs: NOW,
    barberDepartedUserId: null,
    barberSessionsRevokedAtUtcMs: null,
    barberKeptAccessUserId: null,
    barberRehireStatus: BarberStatus.Public,
  },
);

/*
 * WHO may make a team act is `StaffAccessSystem`'s question since staff
 * permissions stage A (`staff-access.system.spec.ts`, and the table that
 * pins the defaults to what `admit`, `admitProfileEdit` and
 * `admitActivation` answered here). What follows are the record decisions,
 * asked after the caller is admitted.
 */

describe('TeamSystem.add — a new barber record', () => {
  const input: AddBarberInput = {
    name: { bg: '  Петър Петров ', en: null },
    locationIds: [CENTER, CENTER],
    barberStartsLocalDate: localDate('2026-12-01'),
    barberLastWorkingLocalDate: null,
    barberDraftTargetStatus: BarberStatus.Public,
    barberJoinsAnyPool: true,
  };
  const context = {
    barberId: NEW,
    listedShops: [{ id: CENTER }, { id: MLADOST }],
    barberCount: 3,
    nowUtcMs: NOW,
    operationId: OP,
  };

  it('is a DRAFT with the name in both languages, its shops once each, sorted last, stamped with the call', () => {
    const barber = unwrapOk(TeamSystem.add(input, context));
    expect(barber).toMatchObject({
      id: NEW,
      name: { bg: 'Петър Петров', en: 'Петър Петров' },
      title: null,
      bio: null,
      locationIds: [CENTER],
      sortOrder: 4,
      barberStatus: BarberStatus.Draft,
      barberStatusChangedAtUtcMs: NOW,
      barberDraftTargetStatus: BarberStatus.Public,
      barberStartsLocalDate: '2026-12-01',
      barberLastWorkingLocalDate: null,
      barberJoinsAnyPool: true,
      avatarMediaId: null,
      writeOperationId: OP,
    });
  });

  it('keeps an English name the author gave', () => {
    const barber = unwrapOk(
      TeamSystem.add(
        { ...input, name: { bg: 'Петър', en: ' Petar ' } },
        context,
      ),
    );
    expect(barber.name).toEqual({ bg: 'Петър', en: 'Petar' });
  });

  it('refuses a blank name, a shop that is not listed, and a last day before the start', () => {
    expect(
      unwrapErr(
        TeamSystem.add({ ...input, name: { bg: ' ', en: 'P' } }, context),
      ),
    ).toEqual({ errorCode: TeamErrorCode.InvalidInput, field: 'name' });
    const elsewhere = LocationId.of('loc-elsewhere');
    expect(
      unwrapErr(
        TeamSystem.add({ ...input, locationIds: [elsewhere] }, context),
      ),
    ).toEqual({ errorCode: TeamErrorCode.ShopUnknown, locationId: elsewhere });
    expect(
      unwrapErr(
        TeamSystem.add(
          { ...input, barberLastWorkingLocalDate: localDate('2026-11-30') },
          context,
        ),
      ),
    ).toEqual({ errorCode: TeamErrorCode.PeriodInvalid });
  });
});

describe('TeamSystem.editProfile', () => {
  const profile: BarberProfileInput = {
    name: { bg: 'Иван Колев', en: 'Ivan Kolev' },
    title: { bg: ' Главен бръснар ', en: null },
    bio: { bg: '  ', en: null },
    instagramHandle: ' @ivan.cuts ',
    yearsExperience: 12,
  };

  it('replaces the profile: text trimmed, a blank bio none, the handle without its @', () => {
    const next = unwrapOk(TeamSystem.editProfile(barberFixture(), profile, OP));
    expect(next).toMatchObject({
      name: { bg: 'Иван Колев', en: 'Ivan Kolev' },
      title: { bg: 'Главен бръснар', en: 'Главен бръснар' },
      bio: null,
      instagramHandle: 'ivan.cuts',
      yearsExperience: 12,
      writeOperationId: OP,
      barberStatus: BarberStatus.Public,
    });
  });

  it('names the first field at fault', () => {
    const fieldOf = (change: Partial<BarberProfileInput>) => {
      const error = unwrapErr(
        TeamSystem.editProfile(barberFixture(), { ...profile, ...change }, OP),
      );
      return error.errorCode === TeamErrorCode.InvalidInput
        ? error.field
        : error.errorCode;
    };
    expect(fieldOf({ name: { bg: '', en: null } })).toBe('name');
    expect(fieldOf({ instagramHandle: 'ivan cuts!' })).toBe('instagramHandle');
    expect(fieldOf({ yearsExperience: -1 })).toBe('yearsExperience');
    expect(fieldOf({ yearsExperience: 2.5 })).toBe('yearsExperience');
    expect(fieldOf({ bio: { bg: 'я'.repeat(601), en: null } })).toBe('bio');
  });

  it('refuses a record that has left', () => {
    expect(unwrapErr(TeamSystem.editProfile(departed, profile, OP))).toEqual({
      errorCode: TeamErrorCode.BarberDeparted,
      barberId: departed.id,
    });
  });
});

describe('TeamSystem.setShops', () => {
  const facts = {
    listedShops: [{ id: CENTER }, { id: MLADOST }],
    // Ivan's roster: open-ended hours at the centre shop.
    schedule: barberScheduleFixture(),
    today: FIXTURE_TODAY,
  };

  it('refuses removing a shop the current or coming hours still name', () => {
    expect(
      unwrapErr(TeamSystem.setShops(barberFixture(), [MLADOST], facts, OP)),
    ).toEqual({ errorCode: TeamErrorCode.ShopHasHours, locationId: CENTER });
  });

  it('lets a shop go once its hours ended before today, and takes "every shop" as it is', () => {
    const ended = barberScheduleFixture({
      versions: barberScheduleFixture().versions.map((version) => ({
        ...version,
        effectiveToLocalDate: localDate('2026-09-27'),
      })),
    });
    expect(
      unwrapOk(
        TeamSystem.setShops(
          barberFixture(),
          [MLADOST],
          { ...facts, schedule: ended },
          OP,
        ),
      ).locationIds,
    ).toEqual([MLADOST]);
    expect(
      unwrapOk(TeamSystem.setShops(barberFixture(), [], facts, OP)).locationIds,
    ).toEqual([]);
    expect(
      unwrapOk(
        TeamSystem.setShops(
          barberFixture(),
          [MLADOST, CENTER],
          { ...facts, schedule: null },
          OP,
        ),
      ).locationIds,
    ).toEqual([MLADOST, CENTER]);
  });
});

describe('TeamSystem.setPhoto — a barber’s one photo, replaced whole', () => {
  const media = {
    mediaId: MediaRefId.of('operation-photo-0123456'),
    mediaPath: 'media/barbers/ivan/operation-photo-0123456',
    mediaWidth: 1200,
    mediaHeight: 1600,
    mediaBlurhash: null,
    mediaFocalX: 0.5,
    mediaFocalY: 0.5,
  };

  it('sets the seven fields of the reference and stamps the act', () => {
    const before = barberFixture();
    const next = unwrapOk(TeamSystem.setPhoto(before, media, OP));
    expect(next).toEqual({
      ...before,
      avatarMediaId: media.mediaId,
      avatarMediaPath: media.mediaPath,
      avatarMediaWidth: 1200,
      avatarMediaHeight: 1600,
      avatarMediaBlurhash: null,
      avatarMediaFocalX: 0.5,
      avatarMediaFocalY: 0.5,
      writeOperationId: OP,
    });
    expect(TeamSystem.changedFields(before, next)).toEqual(
      expect.arrayContaining(['avatarMediaId', 'avatarMediaPath']),
    );
  });

  it('gives a record that has left no photo', () => {
    expect(unwrapErr(TeamSystem.setPhoto(departed, media, OP)).errorCode).toBe(
      TeamErrorCode.BarberDeparted,
    );
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const barber = deepFreeze(barberFixture());
    const frozen = deepFreeze(media);
    expect(TeamSystem.setPhoto(barber, frozen, OP)).toEqual(
      TeamSystem.setPhoto(barber, frozen, OP),
    );
  });
});

describe('TeamSystem.rosteredShops — the shops a roster still has hours at', () => {
  it('names the shops of the versions still in force, each once', () => {
    expect(
      TeamSystem.rosteredShops(barberScheduleFixture(), FIXTURE_TODAY),
    ).toEqual([CENTER]);
  });

  it('names none for no roster, or once every version ended before today', () => {
    expect(TeamSystem.rosteredShops(null, FIXTURE_TODAY)).toEqual([]);
    const ended = barberScheduleFixture({
      versions: barberScheduleFixture().versions.map((version) => ({
        ...version,
        effectiveToLocalDate: localDate('2026-09-27'),
      })),
    });
    expect(TeamSystem.rosteredShops(ended, FIXTURE_TODAY)).toEqual([]);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const schedule = deepFreeze(barberScheduleFixture());
    expect(TeamSystem.rosteredShops(schedule, FIXTURE_TODAY)).toEqual(
      TeamSystem.rosteredShops(schedule, FIXTURE_TODAY),
    );
  });
});

describe('TeamSystem.setPeriod / setPool', () => {
  it('sets the working period, refusing a last day before the start', () => {
    const next = unwrapOk(
      TeamSystem.setPeriod(
        barberFixture(),
        localDate('2026-12-01'),
        localDate('2026-12-31'),
        OP,
      ),
    );
    expect(next.barberStartsLocalDate).toBe('2026-12-01');
    expect(next.barberLastWorkingLocalDate).toBe('2026-12-31');
    expect(
      unwrapErr(
        TeamSystem.setPeriod(
          barberFixture(),
          localDate('2026-12-01'),
          localDate('2026-11-30'),
          OP,
        ),
      ),
    ).toEqual({ errorCode: TeamErrorCode.PeriodInvalid });
  });

  it('takes a barber out of the «Който и да е» pool, and never edits a leaver', () => {
    expect(
      unwrapOk(TeamSystem.setPool(barberFixture(), false, OP))
        .barberJoinsAnyPool,
    ).toBe(false);
    expect(TeamSystem.setPool(departed, false, OP).ok).toBe(false);
  });
});

describe('TeamSystem.setAccess — who may book the record', () => {
  /** One hour on, so a new stamp is visibly a new one. */
  const LATER = UtcEpochMs.plusHours(NOW, 1);

  it('changes where a DRAFT will go live, keeping it a draft and its stamp', () => {
    const next = unwrapOk(
      TeamSystem.setAccess(draft, BarberStatus.StaffOnly, LATER, OP),
    );
    expect(next).toMatchObject({
      barberStatus: BarberStatus.Draft,
      barberDraftTargetStatus: BarberStatus.StaffOnly,
      barberStatusChangedAtUtcMs: NOW,
    });
  });

  it('moves a live record between staff-only and public, stamping the change', () => {
    const next = unwrapOk(
      TeamSystem.setAccess(barberFixture(), BarberStatus.StaffOnly, LATER, OP),
    );
    expect(next.barberStatus).toBe(BarberStatus.StaffOnly);
    expect(next.barberStatusChangedAtUtcMs).toBe(LATER);
    expect(Object.keys(next)).not.toContain('barberDraftTargetStatus');
  });

  it('answers the same record when nothing changes', () => {
    const barber = barberFixture();
    expect(
      unwrapOk(TeamSystem.setAccess(barber, BarberStatus.Public, LATER, OP)),
    ).toBe(barber);
  });
});

describe('TeamSystem.accessOf — who may book the record, read back', () => {
  it('reads a DRAFT’s target, a live record’s own status, and nobody for a leaver', () => {
    // The draft's target is the public list (its fixture, above).
    expect(TeamSystem.accessOf(draft)).toBe(BarberStatus.Public);
    expect(TeamSystem.accessOf(barberFixture())).toBe(BarberStatus.Public);
    expect(TeamSystem.accessOf(departed)).toBeNull();
  });

  it('follows setAccess on a draft and on a live record', () => {
    const LATER = UtcEpochMs.plusHours(NOW, 1);
    for (const record of [draft, barberFixture()]) {
      const next = unwrapOk(
        TeamSystem.setAccess(record, BarberStatus.StaffOnly, LATER, OP),
      );
      expect(TeamSystem.accessOf(next)).toBe(BarberStatus.StaffOnly);
    }
  });
});

describe('TeamSystem.activate — the go-live step', () => {
  const ready: StaffSetupChecklist = {
    needed: [],
    optional: [],
    ready: true,
    firstMissing: null,
  };
  const missingHours: StaffSetupChecklist = {
    ...ready,
    ready: false,
    firstMissing: StaffSetupItem.Hours,
  };

  it('takes a ready DRAFT live at its target status — exactly that variant, no draft field left', () => {
    const step = TeamSystem.activate(draft, ready, NOW, OP);
    expect(step.answer).toEqual({
      barberActivation: BarberActivation.Activated,
    });
    expect(step.barber).toMatchObject({
      id: NEW,
      barberStatus: BarberStatus.Public,
      barberStatusChangedAtUtcMs: NOW,
      writeOperationId: OP,
    });
    expect(Object.keys(step.barber ?? {})).not.toContain(
      'barberDraftTargetStatus',
    );
  });

  it('names the first needed item a DRAFT still misses, and writes nothing', () => {
    expect(TeamSystem.activate(draft, missingHours, NOW, OP)).toEqual({
      answer: {
        barberActivation: BarberActivation.NotReady,
        staffSetupItem: StaffSetupItem.Hours,
      },
      barber: null,
    });
  });

  it('leaves a live record and a leaver unchanged, whatever the checklist says', () => {
    for (const barber of [barberFixture(), departed]) {
      expect(TeamSystem.activate(barber, missingHours, NOW, OP)).toEqual({
        answer: { barberActivation: BarberActivation.Unchanged },
        barber: null,
      });
    }
  });
});

describe('TeamSystem.editable', () => {
  it('lets a draft and a live record be edited, never one that has left', () => {
    expect(unwrapOk(TeamSystem.editable(draft))).toBe(draft);
    expect(TeamSystem.editable(barberFixture()).ok).toBe(true);
    expect(unwrapErr(TeamSystem.editable(departed))).toEqual({
      errorCode: TeamErrorCode.BarberDeparted,
      barberId: FIXTURE_IDS.barber,
    });
  });
});

describe('TeamSystem.removable', () => {
  it('lets only a record that never went live be deleted', () => {
    expect(TeamSystem.removable(draft).ok).toBe(true);
    expect(unwrapErr(TeamSystem.removable(barberFixture()))).toEqual({
      errorCode: TeamErrorCode.NotDraft,
      barberId: FIXTURE_IDS.barber,
    });
    expect(TeamSystem.removable(departed).ok).toBe(false);
  });
});

describe('TeamSystem.changedFields — the names a write changes', () => {
  it('lists the stored fields that differ, ascending — never the id, never the provenance stamp', () => {
    const before = barberFixture();
    const after = unwrapOk(TeamSystem.setPool(before, false, OP));
    expect(after.writeOperationId).toBe(OP);
    expect(TeamSystem.changedFields(before, after)).toEqual([
      'barberJoinsAnyPool',
    ]);
    // A restamp alone is no change.
    expect(
      TeamSystem.changedFields(before, { ...before, writeOperationId: OP }),
    ).toEqual([]);
  });

  it('lists a creation’s and a deletion’s whole stored key list', () => {
    const created = TeamSystem.changedFields(null, draft);
    expect(created).toEqual(TeamSystem.changedFields(draft, null));
    expect(created).toContain('barberDraftTargetStatus');
    expect(created).toContain('name');
    expect(created).not.toContain('id');
    expect(created).not.toContain('writeOperationId');
    expect(created).toEqual([...created].sort());
    expect(TeamSystem.changedFields(null, null)).toEqual([]);
  });
});

describe('TeamSystem.writesOf — the record and its ONE row', () => {
  const actor = Actor.admin(UserId.of('u-admin'));
  const write = {
    action: AuditAction.TeamBarberPoolChanged,
    actor,
    nowUtcMs: NOW,
    operationId: OP,
  } as const;

  it('sets the record whole — the entity minus its id — beside its row under hash(idBasis)', () => {
    const before = barberFixture();
    const after = unwrapOk(TeamSystem.setPool(before, false, OP));
    const row = AuditSystem.planTeamBarber(
      AuditAction.TeamBarberPoolChanged,
      before.id,
      before,
      after,
      ['barberJoinsAnyPool'],
      actor,
      NOW,
      OP,
    );
    expect(
      TeamSystem.writesOf({ ...write, before, after }, fixtureHash),
    ).toEqual([
      WriteOp.set([Collections.Barbers, before.id], bodyOf(after)),
      WriteOp.create(
        [Collections.AuditLog, AuditEntryId.of(fixtureHash(row.idBasis))],
        row.row,
      ),
    ]);
    expect(row.row).toMatchObject({
      auditAction: 'TEAM_BARBER_POOL_CHANGED',
      resourceId: `barbers/${before.id}`,
      auditOperationId: OP,
      recordedAtUtcMs: NOW,
      teamBarberFields: ['barberJoinsAnyPool'],
      teamBarberStatusFrom: BarberStatus.Public,
      teamBarberStatusTo: BarberStatus.Public,
      teamBarberStartsLocalDate: before.barberStartsLocalDate,
      teamBarberLastWorkingLocalDate: null,
    });
  });

  it('removes a deleted record, its row naming the status it had and no period', () => {
    const [removal, row] = TeamSystem.writesOf(
      {
        ...write,
        action: AuditAction.TeamBarberDeleted,
        before: draft,
        after: null,
      },
      fixtureHash,
    );
    expect(removal).toEqual(WriteOp.remove([Collections.Barbers, NEW]));
    expect(row).toMatchObject({
      body: {
        auditAction: 'TEAM_BARBER_DELETED',
        resourceId: `barbers/${NEW}`,
        teamBarberStatusFrom: BarberStatus.Draft,
        teamBarberStatusTo: null,
        teamBarberStartsLocalDate: null,
        teamBarberLastWorkingLocalDate: null,
      },
    });
  });

  it('plans NOTHING for an act that changes no stored field — a save of what is there, a replay', () => {
    const barber = barberFixture();
    expect(
      TeamSystem.writesOf(
        { ...write, before: barber, after: { ...barber } },
        fixtureHash,
      ),
    ).toEqual([]);
    expect(
      TeamSystem.writesOf(
        {
          ...write,
          before: barber,
          after: unwrapOk(
            TeamSystem.setPool(barber, barber.barberJoinsAnyPool, OP),
          ),
        },
        fixtureHash,
      ),
    ).toEqual([]);
    expect(
      TeamSystem.writesOf({ ...write, before: null, after: null }, fixtureHash),
    ).toEqual([]);
  });

  it('derives the same row id for the same act — and another for another act', () => {
    const before = barberFixture();
    const after = unwrapOk(TeamSystem.setPool(before, false, OP));
    const rowPath = (operationId: OperationId) =>
      TeamSystem.writesOf(
        { ...write, before, after, operationId },
        fixtureHash,
      )[1]?.path;
    expect(rowPath(OP)).toEqual(rowPath(OP));
    expect(rowPath(OperationId.of('operation-another-0001'))).not.toEqual(
      rowPath(OP),
    );
  });
});

describe('TeamSystem.depart and sessionsRevoked — a record that leaves (team onboarding D10)', () => {
  const ACCOUNT = UserId.of('u-ivan');

  it('departs a live record: DEPARTED at now, naming who lost access and its own status as where a rehire returns — every other field kept', () => {
    const working = barberFixture();
    const left = TeamSystem.depart(working, ACCOUNT, NOW, OP);
    expect(left).toMatchObject({
      barberStatus: BarberStatus.Departed,
      barberStatusChangedAtUtcMs: NOW,
      barberDepartedUserId: ACCOUNT,
      barberSessionsRevokedAtUtcMs: null,
      barberKeptAccessUserId: null,
      barberRehireStatus: BarberStatus.Public,
      writeOperationId: OP,
      name: working.name,
      locationIds: working.locationIds,
    });
    // Exactly one lifecycle variant: nothing of the old one is carried.
    expect(TeamSystem.changedFields(working, left)).toEqual([
      'barberDepartedUserId',
      'barberKeptAccessUserId',
      'barberRehireStatus',
      'barberSessionsRevokedAtUtcMs',
      'barberStatus',
      'barberStatusChangedAtUtcMs',
    ]);
  });

  it('departs a record in preparation to where it was going, and drops its draft target', () => {
    const left = TeamSystem.depart(draft, null, NOW, OP);
    expect(left).toMatchObject({
      barberStatus: BarberStatus.Departed,
      barberRehireStatus: BarberStatus.Public,
      barberDepartedUserId: null,
    });
    expect(left).not.toHaveProperty('barberDraftTargetStatus');
  });

  it('answers a record that has left already as it is', () => {
    expect(TeamSystem.depart(departed, ACCOUNT, NOW, OP)).toBe(departed);
  });

  it('sets the revoke marker on a departure that owes one, and nothing else', () => {
    const owes = TeamSystem.depart(barberFixture(), ACCOUNT, NOW, OP);
    const later = UtcEpochMs.plusMs(NOW, 5_000);
    const settled = TeamSystem.sessionsRevoked(owes, later, OP);
    expect(TeamSystem.changedFields(owes, settled)).toEqual([
      'barberSessionsRevokedAtUtcMs',
    ]);
    expect(settled).toMatchObject({
      barberSessionsRevokedAtUtcMs: later,
      barberStatusChangedAtUtcMs: NOW,
    });
    // Nothing owed: the record itself.
    expect(TeamSystem.sessionsRevoked(settled, later, OP)).toBe(settled);
    expect(TeamSystem.sessionsRevoked(departed, later, OP)).toBe(departed);
    const working = barberFixture();
    expect(TeamSystem.sessionsRevoked(working, later, OP)).toBe(working);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const barber = deepFreeze(barberFixture());
    expect(TeamSystem.depart(barber, ACCOUNT, NOW, OP)).toEqual(
      TeamSystem.depart(barber, ACCOUNT, NOW, OP),
    );
  });
});

describe('TeamSystem.rehire — a record that has left, back on the team (team onboarding D10)', () => {
  const LAST = localDate('2026-09-30');
  const START = localDate('2026-11-16');
  /** Ivan, who left after 30 September: a public barber before, an account signed out. */
  const left = barberFixture(
    { barberLastWorkingLocalDate: LAST },
    {
      barberStatus: BarberStatus.Departed,
      barberStatusChangedAtUtcMs: NOW,
      barberDepartedUserId: UserId.of('u-ivan'),
      barberSessionsRevokedAtUtcMs: NOW,
      barberKeptAccessUserId: null,
      barberRehireStatus: BarberStatus.StaffOnly,
    },
  );
  const later = UtcEpochMs.plusMs(NOW, 60_000);

  it('returns the SAME record to where the close said a rehire returns, on a new period with no last day — never a draft — and keeps the period that ended', () => {
    const back = unwrapOk(TeamSystem.rehire(left, START, later, OP));
    expect(back).toMatchObject({
      id: left.id,
      name: left.name,
      barberStatus: BarberStatus.StaffOnly,
      barberStatusChangedAtUtcMs: later,
      barberStartsLocalDate: START,
      barberLastWorkingLocalDate: null,
      barberPastPeriods: [
        {
          pastStartsLocalDate: left.barberStartsLocalDate,
          pastLastWorkingLocalDate: left.barberLastWorkingLocalDate,
        },
      ],
      writeOperationId: OP,
    });
    // A second leave and return keeps both, oldest first.
    const again = unwrapOk(
      TeamSystem.rehire(
        {
          ...TeamSystem.depart(
            {
              ...back,
              barberLastWorkingLocalDate: LocalDate.addDays(START, 30),
            },
            null,
            later,
            OP,
          ),
        },
        LocalDate.addDays(START, 60),
        later,
        OP,
      ),
    );
    expect(again.barberPastPeriods).toEqual([
      ...back.barberPastPeriods,
      {
        pastStartsLocalDate: START,
        pastLastWorkingLocalDate: LocalDate.addDays(START, 30),
      },
    ]);
    // Exactly one lifecycle variant: nothing of the departure is carried.
    for (const field of [
      'barberDepartedUserId',
      'barberSessionsRevokedAtUtcMs',
      'barberKeptAccessUserId',
      'barberRehireStatus',
      'barberDraftTargetStatus',
    ]) {
      expect(back, field).not.toHaveProperty(field);
    }
    expect(TeamSystem.changedFields(left, back)).toEqual([
      'barberDepartedUserId',
      'barberKeptAccessUserId',
      'barberLastWorkingLocalDate',
      'barberPastPeriods',
      'barberRehireStatus',
      'barberSessionsRevokedAtUtcMs',
      'barberStartsLocalDate',
      'barberStatus',
      'barberStatusChangedAtUtcMs',
    ]);
  });

  it('refuses a start on or before the last day worked, and takes the day after it', () => {
    for (const start of [LAST, localDate('2026-09-01')]) {
      expect(unwrapErr(TeamSystem.rehire(left, start, later, OP))).toEqual({
        errorCode: TeamErrorCode.ReturnTooEarly,
        lastLocalDate: LAST,
      });
    }
    expect(
      unwrapOk(TeamSystem.rehire(left, localDate('2026-10-01'), later, OP))
        .barberStartsLocalDate,
    ).toBe('2026-10-01');
  });

  it('takes any start for a departure that never recorded a last day', () => {
    expect(
      unwrapOk(TeamSystem.rehire(departed, localDate('2026-01-01'), later, OP))
        .barberStatus,
    ).toBe(BarberStatus.Public);
  });

  it('refuses a record that has not left — a working one and one in preparation alike', () => {
    for (const record of [barberFixture(), draft]) {
      expect(unwrapErr(TeamSystem.rehire(record, START, later, OP))).toEqual({
        errorCode: TeamErrorCode.BarberNotDeparted,
        barberId: record.id,
      });
    }
  });

  it('answers the replay of a return that landed with the record as it stands', () => {
    const back = unwrapOk(TeamSystem.rehire(left, START, later, OP));
    expect(unwrapOk(TeamSystem.rehire(back, START, later, OP))).toBe(back);
    // Another act on a working record is still refused.
    expect(
      unwrapErr(
        TeamSystem.rehire(
          back,
          START,
          later,
          OperationId.of('operation-another-00001'),
        ),
      ).errorCode,
    ).toBe(TeamErrorCode.BarberNotDeparted);
  });

  it('a record that leaves and returns is live again exactly as it was', () => {
    const working = barberFixture({ barberLastWorkingLocalDate: LAST });
    const gone = TeamSystem.depart(working, null, NOW, OP);
    const back = unwrapOk(TeamSystem.rehire(gone, START, later, OP));
    expect(back.barberStatus).toBe(working.barberStatus);
    expect(back.barberJoinsAnyPool).toBe(working.barberJoinsAnyPool);
    expect(back.locationIds).toEqual(working.locationIds);
  });

  it('returnable: only a record that has left', () => {
    expect(TeamSystem.returnable(left).ok).toBe(true);
    for (const record of [barberFixture(), draft]) {
      expect(unwrapErr(TeamSystem.returnable(record)).errorCode).toBe(
        TeamErrorCode.BarberNotDeparted,
      );
    }
  });

  it('earliestReturn is the day after the last day worked; suggestedReturn is today, or that day when it is later', () => {
    expect(TeamSystem.earliestReturn(left)).toBe('2026-10-01');
    expect(TeamSystem.earliestReturn(departed)).toBeNull();
    expect(TeamSystem.suggestedReturn(left, START)).toBe(START);
    expect(TeamSystem.suggestedReturn(left, localDate('2026-09-20'))).toBe(
      '2026-10-01',
    );
    expect(TeamSystem.suggestedReturn(departed, START)).toBe(START);
    // What is suggested is a start `rehire` takes.
    expect(
      TeamSystem.rehire(
        left,
        TeamSystem.suggestedReturn(left, START),
        later,
        OP,
      ).ok,
    ).toBe(true);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const frozen = deepFreeze(left);
    expect(TeamSystem.rehire(frozen, START, later, OP)).toEqual(
      TeamSystem.rehire(frozen, START, later, OP),
    );
  });
});

describe('TeamSystem — purity', () => {
  it('is pure: same input → same output, inputs untouched', () => {
    const barber = deepFreeze(barberFixture());
    const schedule = deepFreeze(barberScheduleFixture());
    const run = () =>
      TeamSystem.setShops(
        barber,
        [CENTER],
        { listedShops: [{ id: CENTER }], schedule, today: FIXTURE_TODAY },
        OP,
      );
    expect(run()).toEqual(run());
  });
});
