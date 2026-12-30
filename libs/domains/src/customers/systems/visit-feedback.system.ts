import { SeatSubject, type Seat } from '@creativo/domains/booking/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import {
  AttendanceState,
  BookingStatus,
} from '@creativo/domains/booking/primitives';
import { WriteOp } from '@creativo/domains/contracts/components';
import { Collections } from '@creativo/domains/contracts/entities';
import {
  FeedbackAction as A,
  FeedbackCall,
  FeedbackDecision as D,
  FeedbackStatus as S,
} from '@creativo/domains/customers/components';
import type {
  Customer,
  VisitFeedback,
} from '@creativo/domains/customers/entities';
import {
  type CustomerId,
  FeedbackId,
  LocalDate,
  type MonthKey,
  Result,
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { ErasureStatus } from '@creativo/domains/governance/components';
import { PrivacyError } from '@creativo/domains/governance/errors';
import {
  AccountLifecycle,
  Registration,
  Role,
  Roles,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';

type Plan = Result<
  { readonly panel: FeedbackCall.Panel; readonly writes: readonly WriteOp[] },
  PrivacyError
>;
type Session = {
  readonly caller: User | null;
  readonly callerRoles: readonly Role[];
  readonly lead: User | null;
  readonly recipient: FeedbackId | null;
  readonly now: UtcEpochMs;
};
type Owner = Session & {
  readonly id: FeedbackId;
  readonly record: Customer | null;
  readonly customerId: CustomerId;
  readonly visit: Appointment | null;
  readonly previous: VisitFeedback | null;
};
export type FeedbackEvidence = {
  readonly feedback: VisitFeedback;
  readonly visit: Appointment | null;
  readonly record: Customer | null;
};

const leadPath = [Collections.FeedbackLeads, FeedbackId.of('shop')];
const path = (id: FeedbackId) => [Collections.VisitFeedback, id];
const refused = (): Plan => Result.err(PrivacyError.forbidden());

function active(user: User | null, now: UtcEpochMs): user is User {
  return (
    !!user &&
    Registration.isRegistered(user) &&
    !AccountLifecycle.isBlockedAt(user, now)
  );
}

function leadName(lead: User | null, now: UtcEpochMs): string | null {
  if (
    !active(lead, now) ||
    !lead.roles.includes(Role.Admin) ||
    !Roles.readsClientWords(lead.roles)
  )
    return null;
  return (
    [lead.firstName, lead.lastName].filter(Boolean).join(' ').trim() || null
  );
}

function assigned(session: Session): boolean {
  return (
    session.callerRoles.includes(Role.Admin) &&
    Roles.readsClientWords(session.callerRoles) &&
    !!session.caller &&
    session.caller.id === session.lead?.id &&
    leadName(session.caller, session.now) !== null
  );
}

function linked(
  record: Customer | null,
  id: CustomerId,
  userId: UserId,
): boolean {
  return (
    !!record &&
    record.id === id &&
    record.userId === userId &&
    record.erasureStatus === ErasureStatus.None
  );
}

/** Never infer the recipient from the booker, the contact, or another worked seat. */
function choices(
  visit: Appointment | null,
  userId: UserId | null,
): readonly Seat[] {
  return !visit || !userId || visit.bookingStatus !== BookingStatus.Completed
    ? []
    : visit.seats.filter(
        (seat) =>
          seat.seatSubject === SeatSubject.Account &&
          seat.subjectUserId === userId &&
          seat.attendanceState === AttendanceState.Worked,
      );
}
function current({ feedback: f, visit, record }: FeedbackEvidence): boolean {
  return (
    linked(record, f.subjectCustomerId, f.subjectUserId) &&
    visit?.id === f.appointmentId &&
    visit.revision === f.visitRevision &&
    choices(visit, f.subjectUserId).some(
      (seat) =>
        seat.seatId === f.seatId &&
        seat.seatSubject === SeatSubject.Account &&
        seat.subjectCustomerId === f.subjectCustomerId &&
        seat.attendanceState === AttendanceState.Worked &&
        seat.workedAtUtcMs === f.workedAtUtcMs &&
        seat.barberId === f.barberId &&
        seat.serviceId === f.serviceId,
    )
  );
}
function row(f: VisitFeedback, isCurrent: boolean): FeedbackCall.Row {
  const {
    id,
    seatId,
    serviceId,
    barberId,
    rating,
    message,
    reply,
    reason,
    recipientName,
    feedbackStatus,
    updatedAtUtcMs,
  } = f;
  return {
    id,
    seatId,
    serviceId,
    barberId,
    rating,
    message,
    reply,
    reason,
    recipientName,
    feedbackStatus,
    updatedAtUtcMs,
    current: isCurrent,
  };
}
function plan(
  session: Session,
  rows: readonly FeedbackCall.Row[] = [],
  writes: readonly WriteOp[] = [],
  more = false,
): Plan {
  const name = leadName(session.lead, session.now);
  const own = assigned(session);
  return Result.ok({
    panel: {
      rows,
      more,
      leadName: name,
      assigned: own,
      recipient:
        name && !own && session.caller?.id !== session.lead?.id
          ? session.recipient
          : null,
    },
    writes,
  });
}
function stamp(f: VisitFeedback | null, now: UtcEpochMs): UtcEpochMs {
  return f && UtcEpochMs.compare(now, f.updatedAtUtcMs) <= 0
    ? UtcEpochMs.plusMs(f.updatedAtUtcMs, 1)
    : now;
}
function persist(session: Session, f: VisitFeedback, visible: boolean): Plan {
  const { id, ...body } = f;
  return plan(session, [row(f, visible)], [WriteOp.set(path(id), body)]);
}
function client(cmd: FeedbackCall.Client, s: Owner): Plan {
  const { caller, record, visit, previous, customerId, id, now } = s;
  if (!active(caller, now) || !linked(record, customerId, caller.id))
    return refused();
  if (
    previous &&
    (previous.subjectUserId !== caller.id ||
      previous.subjectCustomerId !== customerId ||
      previous.id !== id ||
      previous.appointmentId !== cmd.appointmentId)
  )
    return refused();
  const valid = !!previous && current({ feedback: previous, visit, record });
  const seats = choices(visit, caller.id);
  if (cmd.feedbackAction === A.View) {
    if (!previous && !seats.length) return refused();
    return plan(s, previous ? [row(previous, valid)] : []);
  }
  if (cmd.expected !== (previous?.updatedAtUtcMs ?? null)) return refused();
  const updatedAtUtcMs = stamp(previous, now);
  if (cmd.feedbackAction === A.Save) {
    const recipientName = leadName(s.lead, now);
    const seat = seats.find((item) => item.seatId === cmd.seatId);
    if (
      !s.lead ||
      s.lead.id === caller.id ||
      !recipientName ||
      s.recipient !== cmd.recipient ||
      visit?.id !== cmd.appointmentId ||
      visit.revision !== cmd.visitRevision ||
      seat?.seatSubject !== SeatSubject.Account ||
      seat.subjectCustomerId !== customerId ||
      seat.attendanceState !== AttendanceState.Worked ||
      !FeedbackCall.rating(cmd.rating) ||
      !FeedbackCall.note(cmd.message)
    )
      return refused();
    // An edit is a new private draft, even if the previous score was public.
    return persist(
      s,
      {
        id,
        appointmentId: visit.id,
        subjectUserId: caller.id,
        subjectCustomerId: customerId,
        leadUserId: s.lead.id,
        recipientName,
        serviceId: seat.serviceId,
        barberId: seat.barberId,
        seatId: seat.seatId,
        workedAtUtcMs: seat.workedAtUtcMs,
        visitRevision: visit.revision,
        rating: cmd.rating,
        message: cmd.message,
        reply: null,
        reason: null,
        feedbackStatus: S.Private,
        updatedAtUtcMs,
      },
      true,
    );
  }
  if (!previous) return refused();
  if (cmd.feedbackAction === A.Delete)
    return plan(s, [], [WriteOp.remove(path(id))]);
  if (cmd.feedbackAction === A.Hide)
    return persist(
      s,
      { ...previous, feedbackStatus: S.Private, updatedAtUtcMs },
      valid,
    );
  if (
    !valid ||
    previous.feedbackStatus !== S.Private ||
    s.lead?.id !== previous.leadUserId ||
    !leadName(s.lead, now) ||
    cmd.feedbackAction !== A.Request
  )
    return refused();
  return persist(
    s,
    { ...previous, feedbackStatus: S.Pending, updatedAtUtcMs },
    true,
  );
}

function lead(
  cmd: FeedbackCall.Lead,
  s: Session,
  evidence: readonly FeedbackEvidence[],
): Plan {
  const { caller, now } = s;
  if (
    !caller ||
    !Roles.readsClientWords(s.callerRoles) ||
    !s.callerRoles.includes(Role.Admin) ||
    !leadName(caller, now)
  )
    return refused();
  if (cmd.feedbackAction === A.Claim) {
    if (leadName(s.lead, now) !== null) return refused();
    return plan(
      { ...s, lead: caller },
      [],
      [WriteOp.set(leadPath, { leadUserId: caller.id })],
    );
  }
  if (!assigned(s)) return cmd.feedbackAction === A.Inbox ? plan(s) : refused();
  if (cmd.feedbackAction === A.Release)
    return plan({ ...s, lead: null }, [], [WriteOp.remove(leadPath)]);
  const visible = evidence.filter(
    ({ feedback: f, record }) =>
      f.leadUserId === caller.id &&
      f.subjectUserId !== caller.id &&
      linked(record, f.subjectCustomerId, f.subjectUserId),
  );
  if (cmd.feedbackAction === A.Inbox) {
    return plan(
      s,
      visible
        .slice(0, FeedbackCall.PAGE)
        .map((item) => row(item.feedback, current(item))),
      [],
      visible.length > FeedbackCall.PAGE,
    );
  }
  const item = visible[0];
  const f = item?.feedback;
  if (
    !item ||
    !f ||
    f.id !== cmd.id ||
    f.updatedAtUtcMs !== cmd.expected ||
    !FeedbackCall.note(cmd.text)
  )
    return refused();
  const valid = current(item);
  const updatedAtUtcMs = stamp(f, now);
  if (cmd.decision === D.Reply && cmd.text)
    return persist(s, { ...f, reply: cmd.text, updatedAtUtcMs }, valid);
  if (
    cmd.decision === D.Approve &&
    valid &&
    f.feedbackStatus === S.Pending &&
    cmd.text === null
  )
    return persist(
      s,
      { ...f, feedbackStatus: S.Published, reason: null, updatedAtUtcMs },
      true,
    );
  if (
    cmd.text &&
    ((cmd.decision === D.Reject && f.feedbackStatus === S.Pending) ||
      (cmd.decision === D.Remove && f.feedbackStatus === S.Published))
  )
    return persist(
      s,
      { ...f, feedbackStatus: S.Declined, reason: cmd.text, updatedAtUtcMs },
      valid,
    );
  return refused();
}

/** Recheck both the subject link and the current worked outcome on every
 * public read. A corrected visit or erasure cannot leave a cached rating. */
function ratings(
  scope: FeedbackCall.Scope,
  evidence: readonly FeedbackEvidence[],
): FeedbackCall.Ratings {
  const buckets = [0, 0, 0, 0, 0];
  let latest: MonthKey | null = null;
  for (const item of evidence) {
    const f = item.feedback;
    if (
      f.feedbackStatus !== S.Published ||
      f.serviceId !== scope.serviceId ||
      (scope.barberId !== null && f.barberId !== scope.barberId) ||
      !current(item)
    )
      continue;
    buckets[f.rating - 1] = (buckets[f.rating - 1] ?? 0) + 1;
    const month = item.visit ? LocalDate.monthKey(item.visit.localDate) : null;
    if (month && (latest === null || month > latest)) latest = month;
  }
  return { buckets, latest };
}
export const VisitFeedbackSystem = {
  choices,
  client,
  lead,
  assigned,
  ratings,
  leadPath,
  path,
} as const;
