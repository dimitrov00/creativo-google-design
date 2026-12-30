import { describe, expect, it } from 'vitest';
import {
  BookingLifecycle,
  CancellationReason,
  CancellationReasonSet,
  StaffEditDelta,
} from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { appointmentFixture } from '@creativo/domains/booking/testing';
import {
  deepFreeze,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  AuditEntryId,
  AuditResourceId,
  BarberId,
  ClientOperationId,
  OperationId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  AuditAction,
  AuditContext,
  AuditTargetRef,
} from '@creativo/domains/governance/components';
import { Actor, Role } from '@creativo/domains/identity/components';
import {
  NotificationTopic,
  VisitNoticeCall,
} from '@creativo/domains/notifications/components';
import { VisitNoticeSystem } from './visit-notice.system';

const now = FIXTURE_NOW_UTC_MS;
const op = OperationId.of('change-1');
const visit = deepFreeze(appointmentFixture({ writeOperationId: op }));
const input = deepFreeze({
  operationId: unwrapOk(ClientOperationId.parse('check-notice-123456')),
  appointmentId: visit.id,
  revision: visit.revision,
  cancelled: false,
});
const row = deepFreeze({
  id: AuditEntryId.of('row-1'),
  recordedAtUtcMs: now,
  auditOperationId: op,
  resourceId: AuditResourceId.forAppointment(visit.id),
  ...Actor.staff(UserId.of('desk'), [Role.Receptionist]),
  ...AuditTargetRef.customer(FIXTURE_IDS.customer),
  ...AuditContext.staffEdit(AuditAction.BookingStaffRestaff, visit.revision, {
    ...StaffEditDelta.NONE,
    editRestaffFromBarberIds: [BarberId.of('old')],
    editRestaffToBarberIds: visit.barberIds,
  }),
});

describe('VisitNoticeSystem', () => {
  it('only accepts a revision-bound request and an affirmative inbox receipt', () => {
    expect(VisitNoticeCall.accepts(input)).toBe(true);
    for (const invalid of [
      { revision: -1 },
      { cancelled: 'yes' },
      { appointmentId: '/' },
      { operationId: 1 },
    ])
      expect(VisitNoticeCall.accepts({ ...input, ...invalid })).toBe(false);
    expect(VisitNoticeCall.decode({ recorded: true }).ok).toBe(true);
    expect(VisitNoticeCall.decode({ recorded: false }).ok).toBe(false);
  });

  it('shares one deterministic key only for client changes and cancellations', () => {
    const changed = NotificationTopic.AppointmentChanged;
    expect(VisitNoticeSystem.identity(visit, changed, 'a')).toBe(
      VisitNoticeSystem.identity(visit, changed, 'b'),
    );
    expect(
      VisitNoticeSystem.identity(visit, NotificationTopic.ChairBooked, 'a'),
    ).toBe('a');
    expect(VisitNoticeSystem.identity(null, changed, 'a')).toBe('a');
  });

  it('recovers the actual disposition without mutating its inputs', () => {
    const run = () => VisitNoticeSystem.recover(visit, input, [row], now);
    expect(run()).toEqual(run());
    expect(run()?.notificationTopic).toBe(NotificationTopic.AppointmentChanged);
    const reason = CancellationReason.StaffShopClosure;
    const cancelled = appointmentFixture({
      writeOperationId: op,
      lifecycle: BookingLifecycle.cancel(
        now,
        CancellationReasonSet.of([reason]),
      ),
    });
    const transition = {
      ...row,
      ...AuditContext.transition(
        AuditAction.BookingStaffCancelled,
        reason,
        null,
        {
          transitionFromBookingStatus: BookingStatus.Confirmed,
          transitionFromStatusAtUtcMs: now,
          transitionFromAttendanceState: null,
        },
      ),
    };
    expect(
      VisitNoticeSystem.recover(
        cancelled,
        { ...input, cancelled: true },
        [transition],
        now,
      )?.notificationTopic,
    ).toBe(NotificationTopic.AppointmentCancelled);
    expect(
      VisitNoticeSystem.recover(visit, input, [transition], now),
    ).toBeNull();
  });

  it('rejects actor suppression, stale state, unknown audit and an unchanged chair set', () => {
    for (const bad of [
      { ...row, ...Actor.staff(FIXTURE_IDS.client, [Role.Admin]) },
      { ...row, auditOperationId: null },
      { ...row, recordedAtUtcMs: UtcEpochMs.plusDays(now, -2) },
      { ...row, editRevision: 42 },
      { ...row, editRestaffFromBarberIds: visit.barberIds },
    ])
      expect(VisitNoticeSystem.recover(visit, input, [bad], now)).toBeNull();
    expect(VisitNoticeSystem.recover(visit, input, [], now)).toBeNull();
    expect(
      VisitNoticeSystem.recover(visit, { ...input, revision: 42 }, [row], now),
    ).toBeNull();
    expect(
      VisitNoticeSystem.recover(visit, input, [row], visit.utcEpochMs),
    ).toBeNull();
  });
});
