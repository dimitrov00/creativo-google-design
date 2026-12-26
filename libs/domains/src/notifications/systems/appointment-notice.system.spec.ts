import { describe, expect, it } from 'vitest';
import {
  Actor,
  ImpersonationScope,
  Role,
  SystemSource,
} from '@creativo/domains/identity/components';
import {
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  Placement,
} from '@creativo/domains/booking/components';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  BarberId,
  ImpersonationSessionId,
  type LocalDate,
  type MinuteOfDay,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import {
  AppointmentNoticeSystem,
  type AppointmentNoticeInput,
  type ChairAccount,
} from './appointment-notice.system';

const IVAN = FIXTURE_IDS.barber;
const NIKO = BarberId.of('b-niko');
const IVAN_ACCOUNT = UserId.of('u-ivan');
const NIKO_ACCOUNT = UserId.of('u-niko');
const DESK = UserId.of('u-desk');
const CLIENT = FIXTURE_IDS.client;

const ACCOUNTS: readonly ChairAccount[] = [
  { barberId: IVAN, linkedUserId: IVAN_ACCOUNT },
  { barberId: NIKO, linkedUserId: NIKO_ACCOUNT },
];

const HOUR_MS = 3_600_000;

/** The fixture visit: Ivan's 10:00 today, an hour after the pinned now. */
const visit = (overrides: Parameters<typeof appointmentFixture>[0] = {}) =>
  appointmentFixture(overrides);

const cancelled = (from: Appointment): Appointment => ({
  ...from,
  ...BookingLifecycle.sliceOf(
    BookingLifecycle.cancel(
      FIXTURE_NOW_UTC_MS,
      CancellationReasonSet.of([CancellationReason.ClientUnwell]),
    ),
  ),
});

function input(
  overrides: Partial<AppointmentNoticeInput>,
): AppointmentNoticeInput {
  return {
    before: null,
    after: null,
    actor: Actor.user(CLIENT),
    chairAccounts: ACCOUNTS,
    nowUtcMs: FIXTURE_NOW_UTC_MS,
    ...overrides,
  };
}

/** Who hears what, as `recipient:TOPIC` lines. */
function told(from: AppointmentNoticeInput): string[] {
  return AppointmentNoticeSystem.notices(from).map(
    (plan) => `${plan.recipientUserId}:${plan.payload.notificationTopic}`,
  );
}

const staff = (userId: UserId): Actor =>
  Actor.staff(userId, [Role.Receptionist]);

describe('AppointmentNoticeSystem.notices', () => {
  describe('a booking', () => {
    it('tells the barber when the client booked online, not the client', () => {
      const plans = AppointmentNoticeSystem.notices(input({ after: visit() }));
      expect(plans).toEqual([
        {
          recipientUserId: IVAN_ACCOUNT,
          payload: {
            notificationTopic: NotificationTopic.ChairBooked,
            appointmentId: FIXTURE_IDS.appointment,
            barberId: IVAN,
            localDate: visit().localDate,
            startMinutes: visit().startMinutes,
            placement: Placement.Self,
          },
        },
      ]);
    });

    it('tells the barber and the client when the desk booked', () => {
      expect(
        told(
          input({
            after: visit({ placement: Placement.Staff }),
            actor: staff(DESK),
          }),
        ),
      ).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_BOOKED`,
        `${CLIENT}:APPOINTMENT_BOOKED`,
      ]);
    });

    it('tells nobody at the chair when the barber booked their own chair', () => {
      expect(
        told(input({ after: visit(), actor: staff(IVAN_ACCOUNT) })),
      ).toEqual([`${CLIENT}:APPOINTMENT_BOOKED`]);
    });

    it('tells the booked barber when another barber booked for them', () => {
      expect(
        told(input({ after: visit(), actor: staff(NIKO_ACCOUNT) })),
      ).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_BOOKED`,
        `${CLIENT}:APPOINTMENT_BOOKED`,
      ]);
    });

    it('tells every barber of a party once each', () => {
      const party = visit({ barberIds: [IVAN, NIKO, IVAN] });
      expect(told(input({ after: party, actor: staff(DESK) }))).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_BOOKED`,
        `${NIKO_ACCOUNT}:CHAIR_BOOKED`,
        `${CLIENT}:APPOINTMENT_BOOKED`,
      ]);
    });

    it('tells nobody about a walk-in with no account on a chair with none', () => {
      expect(
        told(
          input({
            after: visit({ ownerUserId: null }),
            actor: staff(DESK),
            chairAccounts: [],
          }),
        ),
      ).toEqual([]);
    });

    it('tells the barbers but never the client when the actor is unknown', () => {
      expect(told(input({ after: visit(), actor: null }))).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_BOOKED`,
      ]);
    });

    it('tells the client when a system process booked (nobody they know acted)', () => {
      expect(
        told(
          input({ after: visit(), actor: Actor.system(SystemSource.AdminSdk) }),
        ),
      ).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_BOOKED`,
        `${CLIENT}:APPOINTMENT_BOOKED`,
      ]);
    });

    it('treats an impersonator as the person impersonated', () => {
      const actor = Actor.impersonator(
        UserId.of('u-admin'),
        CLIENT,
        ImpersonationSessionId.of('session-1'),
        ImpersonationScope.Write,
      );
      expect(told(input({ after: visit(), actor }))).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_BOOKED`,
      ]);
    });

    it('says nothing about a visit that has already started', () => {
      expect(
        told(
          input({
            after: visit(),
            actor: staff(DESK),
            nowUtcMs: UtcEpochMs.plusMs(visit().utcEpochMs, 0),
          }),
        ),
      ).toEqual([]);
    });

    it('treats a PENDING request like a booking', () => {
      const pending = visit({
        lifecycle: BookingLifecycle.pending(FIXTURE_NOW_UTC_MS),
      });
      expect(told(input({ after: pending }))).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_BOOKED`,
      ]);
    });
  });

  describe('a cancellation', () => {
    it('tells the barber and the client when the desk cancelled', () => {
      const before = visit();
      expect(
        told(input({ before, after: cancelled(before), actor: staff(DESK) })),
      ).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_CANCELLED`,
        `${CLIENT}:APPOINTMENT_CANCELLED`,
      ]);
    });

    it('tells only the barber when the client cancelled', () => {
      const before = visit();
      const plans = AppointmentNoticeSystem.notices(
        input({ before, after: cancelled(before) }),
      );
      expect(plans).toEqual([
        {
          recipientUserId: IVAN_ACCOUNT,
          payload: {
            notificationTopic: NotificationTopic.ChairCancelled,
            appointmentId: before.id,
            barberId: IVAN,
            localDate: before.localDate,
            startMinutes: before.startMinutes,
          },
        },
      ]);
    });

    it('says nothing about a cancellation after the visit began', () => {
      const before = visit();
      expect(
        told(
          input({
            before,
            after: cancelled(before),
            nowUtcMs: UtcEpochMs.plusMs(before.utcEpochMs, HOUR_MS),
          }),
        ),
      ).toEqual([]);
    });
  });

  describe('a change', () => {
    const later = (
      from: Appointment,
      localDate: LocalDate,
      start: MinuteOfDay,
    ) => ({
      ...from,
      localDate,
      startMinutes: start,
      utcEpochMs: UtcEpochMs.plusMs(from.utcEpochMs, 2 * HOUR_MS),
    });

    it('tells the barber where the visit went and the client it changed', () => {
      const before = visit();
      const after = later(
        before,
        before.localDate,
        (before.startMinutes + 120) as MinuteOfDay,
      );
      const plans = AppointmentNoticeSystem.notices(
        input({ before, after, actor: staff(DESK) }),
      );
      expect(plans.map((plan) => plan.payload)).toEqual([
        {
          notificationTopic: NotificationTopic.ChairMoved,
          appointmentId: before.id,
          barberId: IVAN,
          localDate: after.localDate,
          startMinutes: after.startMinutes,
          movedFromLocalDate: before.localDate,
          movedFromStartMinutes: before.startMinutes,
        },
        {
          notificationTopic: NotificationTopic.AppointmentChanged,
          appointmentId: before.id,
          localDate: after.localDate,
          startMinutes: after.startMinutes,
        },
      ]);
    });

    it('tells only the barber when the client moved their own visit', () => {
      const before = visit();
      const after = later(
        before,
        before.localDate,
        (before.startMinutes + 120) as MinuteOfDay,
      );
      expect(told(input({ before, after }))).toEqual([
        `${IVAN_ACCOUNT}:CHAIR_MOVED`,
      ]);
    });

    it('books the new barber and releases the old on a restaff', () => {
      const before = visit();
      const after = { ...before, barberIds: [NIKO] };
      expect(told(input({ before, after, actor: staff(DESK) }))).toEqual([
        `${NIKO_ACCOUNT}:CHAIR_BOOKED`,
        `${IVAN_ACCOUNT}:CHAIR_RELEASED`,
        `${CLIENT}:APPOINTMENT_CHANGED`,
      ]);
    });

    it('tells nobody about an arrival, a tip or a note', () => {
      const before = visit();
      const after = {
        ...before,
        arrivedAtUtcMs: FIXTURE_NOW_UTC_MS,
        revision: 2,
      };
      expect(told(input({ before, after, actor: staff(DESK) }))).toEqual([]);
    });

    it('tells nobody about a completion, a no-show or its correction', () => {
      const before = visit();
      const noShow = {
        ...before,
        ...BookingLifecycle.sliceOf(
          BookingLifecycle.noShow(FIXTURE_NOW_UTC_MS),
        ),
      };
      expect(
        told(input({ before, after: noShow, actor: staff(DESK) })),
      ).toEqual([]);
      expect(
        told(input({ before: noShow, after: before, actor: staff(DESK) })),
      ).toEqual([]);
    });

    it('tells nobody about a move into the past', () => {
      const before = visit();
      const after = {
        ...before,
        startMinutes: (before.startMinutes - 120) as MinuteOfDay,
        utcEpochMs: UtcEpochMs.plusMs(before.utcEpochMs, -2 * HOUR_MS),
      };
      expect(told(input({ before, after, actor: staff(DESK) }))).toEqual([]);
    });

    it('tells nobody about a deletion', () => {
      expect(
        told(input({ before: visit(), after: null, actor: staff(DESK) })),
      ).toEqual([]);
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const before = deepFreeze(visit());
    const after = deepFreeze({ ...visit(), barberIds: [NIKO] });
    const frozen = deepFreeze(input({ before, after, actor: staff(DESK) }));
    const once = AppointmentNoticeSystem.notices(frozen);
    expect(AppointmentNoticeSystem.notices(frozen)).toEqual(once);
  });
});

describe('AppointmentNoticeSystem.chairsTouched', () => {
  it('names every barber on either side of news', () => {
    const before = visit();
    expect(
      AppointmentNoticeSystem.chairsTouched(before, {
        ...before,
        barberIds: [NIKO],
      }),
    ).toEqual([IVAN, NIKO]);
    expect(AppointmentNoticeSystem.chairsTouched(null, visit())).toEqual([
      IVAN,
    ]);
  });

  it('names nobody for a write that is not news', () => {
    const before = visit();
    expect(
      AppointmentNoticeSystem.chairsTouched(before, { ...before, revision: 2 }),
    ).toEqual([]);
    expect(AppointmentNoticeSystem.chairsTouched(before, null)).toEqual([]);
    expect(
      AppointmentNoticeSystem.chairsTouched(null, cancelled(visit())),
    ).toEqual([]);
  });
});
