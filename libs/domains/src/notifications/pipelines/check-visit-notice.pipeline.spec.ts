import { describe, expect, it } from 'vitest';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import { StaffEditDelta } from '@creativo/domains/booking/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  bodyOf,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  memoryStore,
  memoryTxPorts,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AuditEntryId,
  AuditResourceId,
  BarberId,
  ClientOperationId,
  OperationId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  AuditAction,
  AuditContext,
  AuditTargetRef,
  ErasureLifecycle,
} from '@creativo/domains/governance/components';
import { memoryAuditReadPorts } from '@creativo/domains/governance/testing';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import { memoryBarberLinkPorts } from '@creativo/domains/notifications/testing';
import { NotificationTopic } from '@creativo/domains/notifications/components';
import { checkVisitNotice } from './check-visit-notice.pipeline';
import { noticeAppointmentWrite } from './notice-appointment-write.pipeline';

const before = appointmentFixture();
const op = OperationId.of('change-1');
const barber = BarberId.of('replacement');
const after = appointmentFixture({
  barberIds: [barber],
  revision: before.revision + 1,
  writeOperationId: op,
});
const staff = registeredUserFixture({
  id: UserId.of('desk'),
  roles: [Role.Receptionist],
});
const customer = customerFixture({
  id: FIXTURE_IDS.customer,
  userId: FIXTURE_IDS.client,
});
const client = registeredUserFixture({
  id: FIXTURE_IDS.client,
  roles: [Role.Client],
});
const audit = {
  ...Actor.staff(staff.id, staff.roles),
  id: AuditEntryId.of('row-1'),
  recordedAtUtcMs: FIXTURE_NOW_UTC_MS,
  auditOperationId: op,
  resourceId: AuditResourceId.forAppointment(after.id),
  ...AuditTargetRef.customer(customer.id),
  ...AuditContext.staffEdit(AuditAction.BookingStaffRestaff, after.revision, {
    ...StaffEditDelta.NONE,
    editRestaffFromBarberIds: before.barberIds,
    editRestaffToBarberIds: after.barberIds,
  }),
};
const cmd = {
  callerUserId: staff.id,
  callerRoles: staff.roles,
  input: {
    operationId: unwrapOk(ClientOperationId.parse('check-notice-123456')),
    appointmentId: after.id,
    revision: after.revision,
    cancelled: false,
  },
};

function rig() {
  const store = memoryStore([
    { path: [Collections.Appointments, after.id], body: bodyOf(after) },
    { path: [Collections.Users, staff.id], body: bodyOf(staff) },
    { path: [Collections.Users, client.id], body: bodyOf(client) },
    { path: [Collections.Customers, customer.id], body: bodyOf(customer) },
    { path: [Collections.AuditLog, audit.id], body: bodyOf(audit) },
  ]);
  const ports = memoryTxPorts(store);
  const links = new Map([
    [FIXTURE_IDS.barber, UserId.of('chair-a')],
    [barber, UserId.of('chair-b')],
  ]);
  const trigger = noticeAppointmentWrite({
    ...ports,
    ...memoryAuditReadPorts([audit]),
    ...memoryBarberLinkPorts(links),
    log: recordingTelemetry().log,
  });
  return {
    store,
    retry: checkVisitNotice(ports),
    send: () => trigger({ eventId: 'original', before, after }),
    notices: () =>
      [...store].filter(([key]) => key.includes('/notifications/')),
  };
}

describe('checkVisitNotice', () => {
  it.each([true, false])(
    'deduplicates across trigger and staff retries, recovery first = %s',
    async (first) => {
      const { retry, send, notices, store } = rig();
      if (first) expect(unwrapOk(await retry(cmd))).toEqual({ recorded: true });
      expect(unwrapOk(await send()).written).toBe(first ? 2 : 3);
      const rows = notices();
      expect(rows).toHaveLength(3);
      expect(rows.map(([, body]) => body['notificationTopic']).sort()).toEqual([
        NotificationTopic.AppointmentChanged,
        NotificationTopic.ChairBooked,
        NotificationTopic.ChairReleased,
      ]);
      const delivered = rows.find(([key]) =>
        key.startsWith(`users/${client.id}/`),
      );
      if (!delivered) throw new Error('missing client receipt');
      store.set(delivered[0], {
        ...delivered[1],
        readAtUtcMs: FIXTURE_NOW_UTC_MS,
      });
      const saved = [...store];
      expect(unwrapOk(await retry(cmd))).toEqual({ recorded: true });
      expect(unwrapOk(await retry(cmd))).toEqual({ recorded: true });
      expect(unwrapOk(await send()).written).toBe(0);
      expect([...store]).toEqual(saved);
    },
  );

  it('refuses stale roles, a changed revision, missing audit and an erasing client', async () => {
    const { retry, store, notices } = rig();
    expect((await retry({ ...cmd, callerRoles: [Role.Client] })).ok).toBe(
      false,
    );
    expect((await retry({ ...cmd, callerUserId: client.id })).ok).toBe(false);
    expect(
      (await retry({ ...cmd, input: { ...cmd.input, revision: 3 } })).ok,
    ).toBe(false);
    store.delete(`auditLog/${audit.id}`);
    expect((await retry(cmd)).ok).toBe(false);
    store.set(`auditLog/${audit.id}`, bodyOf(audit));
    store.set(`customers/${customer.id}`, {
      ...bodyOf(customer),
      ...ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS),
    });
    expect((await retry(cmd)).ok).toBe(false);
    expect(notices()).toHaveLength(0);
    expect(store.get(`appointments/${after.id}`)).toEqual(bodyOf(after));
  });
});
