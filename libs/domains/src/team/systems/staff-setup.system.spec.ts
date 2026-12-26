import { describe, expect, it } from 'vitest';
import {
  BarberStatus,
  StaffSetupItem,
} from '@creativo/domains/team/components';
import {
  BarberId,
  MediaRefId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  barberFixture,
  barberScheduleFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_NOW_UTC_MS,
  localDate,
} from '@creativo/domains/contracts/testing';
import { StaffSetupSystem } from './staff-setup.system';

const doneOf = (
  entries: readonly { staffSetupItem: StaffSetupItem; done: boolean }[],
) => Object.fromEntries(entries.map((e) => [e.staffSetupItem, e.done]));

describe('StaffSetupSystem.checklistOf', () => {
  // Ivan performs the fixture service and works Mon–Fri from 2026-01-01.
  const ivan = barberFixture();
  const service = serviceFixture();
  const schedule = barberScheduleFixture();

  it('is ready once the record has a name, a service that lists it and hours inside its period', () => {
    const checklist = StaffSetupSystem.checklistOf(ivan, [service], schedule);
    expect(checklist.ready).toBe(true);
    expect(checklist.firstMissing).toBeNull();
    expect(doneOf(checklist.needed)).toEqual({
      NAME: true,
      START_DAY: true,
      SHOPS: true,
      SERVICES: true,
      HOURS: true,
    });
  });

  it('names the services first, then the hours, as what a new record misses', () => {
    const newcomer = barberFixture(
      { id: BarberId.of('b-new') },
      {
        barberStatus: BarberStatus.Draft,
        barberStatusChangedAtUtcMs: FIXTURE_NOW_UTC_MS,
        barberDraftTargetStatus: BarberStatus.Public,
      },
    );
    const nothing = StaffSetupSystem.checklistOf(newcomer, [service], null);
    expect(nothing.ready).toBe(false);
    expect(nothing.firstMissing).toBe(StaffSetupItem.Services);
    expect(doneOf(nothing.needed)).toMatchObject({
      SERVICES: false,
      HOURS: false,
    });

    const offered = serviceFixture({
      offerings: [
        ...service.offerings,
        { ...service.offerings[0]!, barberId: newcomer.id },
      ],
    });
    expect(
      StaffSetupSystem.checklistOf(newcomer, [offered], null).firstMissing,
    ).toBe(StaffSetupItem.Hours);
  });

  it('counts hours only inside the working period — a roster that ended before the start day, or begins after the last, is none', () => {
    const startsLater = barberFixture({
      barberStartsLocalDate: localDate('2027-01-01'),
    });
    const endedBefore = barberScheduleFixture({
      versions: schedule.versions.map((version) => ({
        ...version,
        effectiveToLocalDate: localDate('2026-12-31'),
      })),
    });
    expect(
      StaffSetupSystem.checklistOf(startsLater, [service], endedBefore)
        .firstMissing,
    ).toBe(StaffSetupItem.Hours);

    const leftEarlier = barberFixture({
      barberLastWorkingLocalDate: localDate('2025-12-31'),
    });
    expect(
      StaffSetupSystem.checklistOf(leftEarlier, [service], schedule)
        .firstMissing,
    ).toBe(StaffSetupItem.Hours);

    // An open-ended roster covers a future start.
    expect(
      StaffSetupSystem.checklistOf(startsLater, [service], schedule).ready,
    ).toBe(true);
    // A version with no segment is no hours.
    const empty = barberScheduleFixture({
      versions: schedule.versions.map((version) => ({
        ...version,
        segments: [],
      })),
    });
    expect(
      StaffSetupSystem.checklistOf(ivan, [service], empty).firstMissing,
    ).toBe(StaffSetupItem.Hours);
  });

  it('reads the optional profile details off the record, and they never hold a record back', () => {
    const bare = barberFixture({
      title: null,
      bio: null,
      instagramHandle: null,
      yearsExperience: null,
    });
    const checklist = StaffSetupSystem.checklistOf(bare, [service], schedule);
    expect(checklist.ready).toBe(true);
    expect(doneOf(checklist.optional)).toEqual({
      PHOTO: false,
      TITLE: false,
      BIO: false,
      INSTAGRAM: false,
      EXPERIENCE: false,
    });
    const full = barberFixture({
      avatarMediaId: MediaRefId.of('media-ivan'),
      instagramHandle: 'ivan.cuts',
    });
    expect(
      doneOf(StaffSetupSystem.checklistOf(full, [service], schedule).optional),
    ).toEqual({
      PHOTO: true,
      TITLE: true,
      BIO: true,
      INSTAGRAM: true,
      EXPERIENCE: true,
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const barber = deepFreeze(barberFixture());
    const services = deepFreeze([serviceFixture()]);
    const roster = deepFreeze(barberScheduleFixture());
    const once = StaffSetupSystem.checklistOf(barber, services, roster);
    expect(StaffSetupSystem.checklistOf(barber, services, roster)).toEqual(
      once,
    );
  });
});

describe('StaffSetupSystem.doneCountOf', () => {
  it('counts the needed items that are done, never the optional ones', () => {
    const fresh = StaffSetupSystem.checklistOf(
      barberFixture({ id: BarberId.of('b-new') }),
      [],
      null,
    );
    // A name, a start day and the shops are there; services and hours are not.
    expect(StaffSetupSystem.doneCountOf(fresh)).toBe(3);
    expect(fresh.needed).toHaveLength(5);
  });

  it('reaches the needed count exactly when the record is ready', () => {
    const barber = barberFixture();
    const ready = StaffSetupSystem.checklistOf(
      barber,
      [serviceFixture()],
      barberScheduleFixture(),
    );
    expect(ready.ready).toBe(true);
    expect(StaffSetupSystem.doneCountOf(ready)).toBe(ready.needed.length);
  });

  describe('profileLeftOf — the barber’s own part (account first, A5)', () => {
    it('counts the profile details done of all of them, and answers null once every one is', () => {
      const bare = barberFixture({
        title: null,
        bio: null,
        instagramHandle: null,
        yearsExperience: null,
        avatarMediaId: null,
      });
      expect(
        StaffSetupSystem.profileLeftOf(
          StaffSetupSystem.checklistOf(bare, [], null),
        ),
      ).toEqual({ done: 0, total: 5 });
      const some = { ...bare, title: { bg: 'Бръснар', en: 'Barber' } };
      expect(
        StaffSetupSystem.profileLeftOf(
          StaffSetupSystem.checklistOf(some, [], null),
        ),
      ).toEqual({ done: 1, total: 5 });
      const complete = StaffSetupSystem.checklistOf(bare, [], null);
      expect(
        StaffSetupSystem.profileLeftOf({
          ...complete,
          optional: complete.optional.map((entry) => ({
            ...entry,
            done: true,
          })),
        }),
      ).toBeNull();
    });

    it('welcomes while nothing of the profile is done — and no longer once anything is', () => {
      const bare = barberFixture({
        title: null,
        bio: null,
        instagramHandle: null,
        yearsExperience: null,
        avatarMediaId: null,
      });
      expect(
        StaffSetupSystem.welcomes(StaffSetupSystem.checklistOf(bare, [], null)),
      ).toBe(true);
      expect(
        StaffSetupSystem.welcomes(
          StaffSetupSystem.checklistOf(
            { ...bare, bio: { bg: 'Здравейте', en: 'Hi' } },
            [],
            null,
          ),
        ),
      ).toBe(false);
    });
  });
});

describe('StaffSetupSystem.setupCardDue — the ✕ puts it away for a week (account first, A5)', () => {
  const DAY_MS = 86_400_000;
  const at = (ms: number) => UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, ms);

  it('is due on a device that never put it away', () => {
    expect(StaffSetupSystem.setupCardDue(null, FIXTURE_NOW_UTC_MS)).toBe(true);
  });

  it('stays away from the press for exactly a week of real time, then is due again', () => {
    const snoozed = FIXTURE_NOW_UTC_MS;
    expect(StaffSetupSystem.setupCardDue(snoozed, snoozed)).toBe(false);
    expect(StaffSetupSystem.setupCardDue(snoozed, at(DAY_MS))).toBe(false);
    expect(StaffSetupSystem.setupCardDue(snoozed, at(7 * DAY_MS - 1))).toBe(
      false,
    );
    expect(StaffSetupSystem.setupCardDue(snoozed, at(7 * DAY_MS))).toBe(true);
    expect(StaffSetupSystem.setupCardDue(snoozed, at(30 * DAY_MS))).toBe(true);
  });

  it('never stays away longer than the week it promised: a stamp later than now is due', () => {
    expect(StaffSetupSystem.setupCardDue(at(1), FIXTURE_NOW_UTC_MS)).toBe(true);
    expect(
      StaffSetupSystem.setupCardDue(at(365 * DAY_MS), FIXTURE_NOW_UTC_MS),
    ).toBe(true);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const snoozed = FIXTURE_NOW_UTC_MS;
    const now = at(3 * DAY_MS);
    const once = StaffSetupSystem.setupCardDue(snoozed, now);
    expect(StaffSetupSystem.setupCardDue(snoozed, now)).toBe(once);
    expect(snoozed).toBe(FIXTURE_NOW_UTC_MS);
    expect(now).toBe(at(3 * DAY_MS));
  });
});
