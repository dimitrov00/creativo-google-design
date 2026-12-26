import { describe, expect, it } from 'vitest';
import { Actor, Role } from '@creativo/domains/identity/components';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import {
  AuditEntryId,
  BarberId,
  OperationId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  fixtureHash,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
} from '@creativo/domains/contracts/testing';
import { memoryAuditReadPorts } from '@creativo/domains/governance/testing';
import { memoryBarberLinkPorts } from '@creativo/domains/notifications/testing';
import {
  appointmentNoticeId,
  noticeAppointmentWrite,
} from './notice-appointment-write.pipeline';

const OP = OperationId.of('op-1');
const DESK = UserId.of('u-desk');
const IVAN_ACCOUNT = UserId.of('u-ivan');
const LINKS = new Map([[FIXTURE_IDS.barber, IVAN_ACCOUNT]]);

const deskRow = {
  ...Actor.staff(DESK, [Role.Receptionist]),
  id: AuditEntryId.of('row-1'),
  auditOperationId: OP,
  recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
} as unknown as AuditEntry;

function rig(rows: readonly AuditEntry[] = [deskRow]) {
  const store = memoryStore();
  const tx = memoryTxPorts(store);
  const telemetry = recordingTelemetry();
  const loadedLinks: BarberId[] = [];
  const links = memoryBarberLinkPorts(LINKS);
  const ports = {
    ...tx,
    ...memoryAuditReadPorts(rows),
    loadBarberLink: (barberId: BarberId) => {
      loadedLinks.push(barberId);
      return links.loadBarberLink(barberId);
    },
    log: telemetry.log,
  };
  return {
    store,
    tx,
    telemetry,
    loadedLinks,
    run: noticeAppointmentWrite(ports),
  };
}

const booked = appointmentFixture({ writeOperationId: OP });

describe('noticeAppointmentWrite', () => {
  it("writes the barber's and the client's notices when the desk booked", async () => {
    const { store, run } = rig();
    const answer = await run({ eventId: 'evt-1', before: null, after: booked });
    expect(answer).toEqual(Result.ok({ written: 2 }));
    const ivanId = appointmentNoticeId(
      'evt-1',
      IVAN_ACCOUNT,
      NotificationTopic.ChairBooked,
      fixtureHash,
    );
    expect(store.get(`users/${IVAN_ACCOUNT}/notifications/${ivanId}`)).toEqual({
      sentAtUtcMs: FIXTURE_NOW_UTC_MS,
      readAtUtcMs: null,
      notificationTopic: NotificationTopic.ChairBooked,
      appointmentId: booked.id,
      barberId: FIXTURE_IDS.barber,
      localDate: booked.localDate,
      startMinutes: booked.startMinutes,
      placement: booked.placement,
    });
    const clientId = appointmentNoticeId(
      'evt-1',
      FIXTURE_IDS.client,
      NotificationTopic.AppointmentBooked,
      fixtureHash,
    );
    expect(
      store.has(`users/${FIXTURE_IDS.client}/notifications/${clientId}`),
    ).toBe(true);
  });

  it('writes nothing more on a redelivery of the same event', async () => {
    const { tx, run } = rig();
    await run({ eventId: 'evt-1', before: null, after: booked });
    const again = await run({ eventId: 'evt-1', before: null, after: booked });
    expect(again).toEqual(Result.ok({ written: 0 }));
    expect(tx.plans).toHaveLength(1);
  });

  it('reads nothing for a write that is not news', async () => {
    const { tx, loadedLinks, run } = rig();
    const answer = await run({
      eventId: 'evt-2',
      before: booked,
      after: { ...booked, arrivedAtUtcMs: FIXTURE_NOW_UTC_MS },
    });
    expect(answer).toEqual(Result.ok({ written: 0 }));
    expect(loadedLinks).toEqual([]);
    expect(tx.plans).toEqual([]);
  });

  it('tells the barber alone when the operation left no audit row', async () => {
    const { store, run } = rig([]);
    await run({ eventId: 'evt-3', before: null, after: booked });
    expect([...store.keys()]).toEqual([
      `users/${IVAN_ACCOUNT}/notifications/${appointmentNoticeId(
        'evt-3',
        IVAN_ACCOUNT,
        NotificationTopic.ChairBooked,
        fixtureHash,
      )}`,
    ]);
  });

  it('answers a failed link read as the attempt’s error', async () => {
    const failure = RepositoryError.readFailed('barbers', 'unavailable');
    const store = memoryStore();
    const run = noticeAppointmentWrite({
      ...memoryTxPorts(store),
      ...memoryAuditReadPorts([deskRow]),
      loadBarberLink: async () => Result.err(failure),
      log: recordingTelemetry().log,
    });
    expect(
      await run({ eventId: 'evt-4', before: null, after: booked }),
    ).toEqual(Result.err(failure));
    expect(store.size).toBe(0);
  });
});
