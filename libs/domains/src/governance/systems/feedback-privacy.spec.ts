import { describe, it, expect } from 'vitest';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  FIXTURE_IDS as ids,
  FIXTURE_NOW_UTC_MS as now,
  fixtureWalkInHash,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import { FeedbackStatus } from '@creativo/domains/customers/components';
import type { VisitFeedback } from '@creativo/domains/customers/entities';
import {
  AuditEntryId,
  FeedbackId,
} from '@creativo/domains/foundation/primitives';
import { privacyWorld } from '@creativo/domains/governance/testing';
import { ClientErasureSystem } from './client-erasure.system';
import { ClientExportSystem } from './client-export.system';

describe('private feedback privacy', () => {
  it('exports only that author’s data and erases their thread exactly once', () => {
    const world = privacyWorld(),
      person = world.personFootprint;
    const own: VisitFeedback = {
      id: FeedbackId.of('mine'),
      appointmentId: ids.appointment,
      subjectCustomerId: person.record.id,
      subjectUserId: world.person.userId,
      leadUserId: world.admin,
      visitRevision: 1,
      workedAtUtcMs: now,
      updatedAtUtcMs: now,
      recipientName: 'Lead',
      serviceId: ids.service,
      barberId: ids.barber,
      seatId: ids.seat,
      rating: 3,
      message: 'mine',
      reason: null,
      reply: 'Thanks',
      feedbackStatus: FeedbackStatus.Private,
    };
    const other = {
      ...own,
      id: FeedbackId.of('other'),
      subjectUserId: world.other.userId,
      message: 'not mine',
    };
    const visitFeedback = [own, other, own];
    const archive = unwrapOk(
      ClientExportSystem.exportOf(
        { ...person, visitFeedback },
        now,
        AuditEntryId.of('export'),
        fixtureWalkInHash,
      ),
    );
    const records = JSON.parse(archive.json).visitFeedback;
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ message: 'mine', reply: 'Thanks' });
    expect(records[0]).not.toHaveProperty('leadUserId');
    expect(
      ClientErasureSystem.looseWrites({
        person,
        visitFeedback,
        notifications: [],
        pushDevices: [],
        waitlistRequests: [],
        waitlistOutcomes: [],
        invitedFriends: [],
        referral: null,
        referralCopy: null,
        invitations: [],
        staffInvites: [],
        sessions: [],
      }),
    ).toEqual([WriteOp.remove([Collections.VisitFeedback, own.id])]);
  });
});
