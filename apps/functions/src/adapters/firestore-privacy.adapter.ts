import type { VisitFeedback } from '@creativo/domains/customers/entities';
import type { RebookTrialRecord } from '@creativo/domains/analytics/entities';
import type { DocumentData, Firestore, Query } from 'firebase-admin/firestore';
import {
  AppointmentId,
  AppointmentPhotoId,
  CustomerId,
  Result,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { DepositCall, TillCall } from '@creativo/domains/booking/components';
import type {
  Appointment,
  DepositRecord,
} from '@creativo/domains/booking/entities';
import type {
  AppointmentNote,
  AppointmentPhoto,
  AppointmentPhotoUpload,
  ClientIntake,
  ClientMoneyRecord,
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import type {
  BadgeProgress,
  CouponGrant,
  GiftVoucher,
  InvitedFriend,
  JournalEntry,
  LoyaltyAccount,
  Referral,
  SeasonProgress,
} from '@creativo/domains/loyalty/entities';
import {
  CLIENT_MONEY_DOC,
  Collections,
  Subcollections,
} from '@creativo/domains/contracts/entities';
import type { ImpersonationSession } from '@creativo/domains/governance/entities';
import type {
  InboxNotification,
  PushDevice,
} from '@creativo/domains/notifications/entities';
import type { Invitation, StaffInvite } from '@creativo/domains/team/entities';
import type { Otp, User } from '@creativo/domains/identity/entities';
import type {
  WaitlistOutcome,
  WaitlistRequest,
} from '@creativo/domains/waitlist/entities';
import type { ClientFootprintPorts } from '@creativo/domains/governance/ports';
import type { ClientStatsLoadPorts } from '@creativo/domains/scheduling/ports';
import type { Log } from '@creativo/domains/contracts/ports';
import type { LoyaltyAccountReadPorts } from '@creativo/domains/loyalty/ports';
import type {
  StoredDocument,
  StoredGuardOf,
} from '@creativo/domains/contracts/systems';
import { admitStored } from './firestore-tx.adapter';
import { IN_CHUNK, readFailed } from './store-answer';

/**
 * The person's footprint, read by the admin's privacy callables over the
 * Admin SDK (audit-hardening Phase 3, WS-C; `ClientFootprintPorts`, and
 * the loyalty and statistics reads they reuse — `LoyaltyAccountReadPorts`,
 * `ClientStatsLoadPorts`, P3-RU-26). Every read runs OUTSIDE a transaction
 * and is ONE equality or `array-contains` on a root field over the
 * automatic single-field index — no composite, no `orderBy` (the system
 * orders what it reads) — or a document by its path:
 *
 * - `loadClientRecord` — `customers/{id}`; `loadProfile` — `users/{uid}`;
 * - `listClientVisits` — `appointments where subjectCustomerIds
 *   array-contains`; `listVisitsByContact` — `appointments where
 *   contactPhone ==` and `where contactEmail ==` the value, each limited,
 *   merged by id (a visit that carries the person's contact without seating
 *   them, P3-DEP-28) — a failure names `appointments` alone, never the
 *   value; `loadVisitNotes` — `appointmentNotes/{visitId}` by one `getAll`;
 * - `listPhotosOfClient` — `appointmentPhotos where clientCustomerId ==`
 *   (every origin); `listVisitPhotos` — `appointmentId in` chunks of 30;
 * - `listClientGrants` — `couponGrants where customerId ==`;
 *   `listClientVouchers` — `giftVouchers where issuedToCustomerId ==`;
 *   `listClientJournal` — `clientJournal where customerId ==`;
 * - `listAccountNotifications` — `users/{uid}/notifications`;
 *   `listAccountPushDevices` — `users/{uid}/pushDevices`;
 *   `listAccountWaitlist` — `waitlistRequests where ownerUserId ==`;
 *   `listAccountInvitations` — `invitations where inviterUserId ==`;
 *   `listAccountInvitedFriends` — `users/{uid}/invitedFriends`;
 *   `listAccountSessions` — `impersonationSessions where targetUserId ==`;
 * - `listOtpsByDestination` — `otps where destination ==` (the erasure's
 *   sweep, WS-D): a failure names the COLLECTION only
 *   (`RepositoryError.readFailed('otps', code)`) — never the destination, a
 *   person's phone or e-mail (the `firestore-otps.adapter.ts` idiom);
 * - `loadClientReferral` — `referrals/{id}`; `loadInvitedFriend` — one of
 *   another account's `invitedFriends`, the person's name under whoever
 *   invited them;
 * - `loadLoyaltyAccount`, `listBadgeProgress`, `listSeasonProgress` —
 *   `loyaltyAccounts/{id}` and its two subcollections; `loadClientStats`,
 *   `loadClientMoney` — `clientStats/{id}` and its `restricted/money`.
 *
 * Every list applies the `limit` it is handed (the pipeline passes its cap
 * and one, so a person past the cap is refused, never truncated). Bodies
 * spread as stored (`{ id, ...data }`, Law 5 — zero mapping) but for the
 * TTL stamp: the adapter-stamped root `purgeAt` (`notifications`,
 * `invitedFriends`,
 * `waitlistRequests`, `impersonationSessions`, `otps`) is part of no entity
 * (`firestore-layout.md`), so it is never read into one — the export's
 * bundle IS the entities (P3-RU-37 (i)). The guarded
 * collections (`customers`, `appointments`, `appointmentNotes`) pass the
 * stored-document guard the composition root hands in
 * (`StoredDocumentSystem.guardOf`): the FIRST malformed document fails the
 * read — `RepositoryError.malformed(path, field)`, logged once — never a
 * silently shorter list. The registry and the log are REQUIRED (OR-33,
 * runbook §4.10). A read that throws answers `RepositoryError.readFailed`
 * whose `reason` is the failure's canonical code — never its message.
 */

/**
 * The adapter-stamped TTL root field — the one Firestore `Timestamp` a
 * document holds (`firestore-ttl.adapter.ts`), outside every entity type.
 */
const TTL_FIELD = 'purgeAt';

/**
 * A stored document as its entity: `{ id, ...data }` without the TTL stamp
 * (P3-RU-37 (i)) — every other field as stored, nothing mapped.
 */
function entityOf(id: string, data: DocumentData | undefined): StoredDocument {
  return {
    id,
    ...Object.fromEntries(
      Object.entries(data ?? {}).filter(([field]) => field !== TTL_FIELD),
    ),
  };
}

/** Keep every exported field scalar even if a stored row is malformed. */
function safeDeposit(id: string, body: DocumentData): boolean {
  return !('id' in body) && DepositCall.validStored(entityOf(id, body));
}

export const firestorePrivacyPorts = (
  db: Firestore,
  guardOf: StoredGuardOf,
  log: Log,
): ClientFootprintPorts & LoyaltyAccountReadPorts & ClientStatsLoadPorts => {
  /**
   * One document by its path — the entity, `null` when absent, or the
   * guard's refusal when `guarded` names a guarded collection.
   */
  const one = async <E>(
    path: string,
    guarded: string | null,
  ): Promise<Result<E | null, RepositoryError>> => {
    let snap;
    try {
      snap = await db.doc(path).get();
    } catch (error) {
      return Result.err(readFailed(path, error));
    }
    if (!snap.exists) return Result.ok(null);
    return admitStored<E>(
      guardOf,
      guarded,
      entityOf(snap.id, snap.data()),
      log,
    );
  };

  /**
   * Every document a query answers, each admitted — the first refusal fails
   * the read. The query is BUILT inside the read too: one the SDK refuses
   * to build is a failed read, never a throw.
   */
  const many = async <E>(
    query: () => Query,
    path: string,
    guarded: string | null,
  ): Promise<Result<E[], RepositoryError>> => {
    let page;
    try {
      // unbounded-ok: one person's whole record, on purpose: export and erasure must see all of it
      page = await query().get();
    } catch (error) {
      return Result.err(readFailed(path, error));
    }
    const rows: E[] = [];
    for (const snap of page.docs) {
      const body = snap.data();
      if (path === Collections.Deposits && !safeDeposit(snap.id, body))
        return Result.err(RepositoryError.malformed(path, 'deposit'));
      // These IDs select the only Storage object the erasure may delete.
      if (
        path === Collections.AppointmentPhotoUploads &&
        (!AppointmentPhotoId.is(snap.id) ||
          'id' in body ||
          !AppointmentId.is(body['appointmentId']) ||
          !(
            body['clientCustomerId'] === null ||
            CustomerId.is(body['clientCustomerId'])
          ) ||
          !UserId.is(body['takenByUserId']) ||
          !UtcEpochMs.is(body['takenAtUtcMs']))
      ) {
        return Result.err(RepositoryError.malformed(path, 'upload'));
      }
      const row = admitStored<E>(
        guardOf,
        guarded,
        entityOf(snap.id, body),
        log,
      );
      if (!row.ok) return row;
      rows.push(row.value);
    }
    return Result.ok(rows);
  };

  /** `<collection> where <field> == <value>`, at most `limit` — a top-level, unguarded collection. */
  const where = <E>(
    collection: string,
    field: string,
    value: string,
    limit: number,
  ): Promise<Result<E[], RepositoryError>> =>
    many<E>(
      () => db.collection(collection).where(field, '==', value).limit(limit),
      collection,
      collection,
    );

  const visitDocuments = async <E>(
    path: string,
    appointmentIds: readonly AppointmentId[],
    limit: number,
  ): Promise<Result<E[], RepositoryError>> => {
    const docs: E[] = [];
    for (
      let start = 0;
      start < appointmentIds.length && docs.length < limit;
      start += IN_CHUNK
    ) {
      const chunk = appointmentIds.slice(start, start + IN_CHUNK);
      const read = await many<E>(
        () =>
          db
            .collection(path)
            .where('appointmentId', 'in', chunk)
            .limit(limit - docs.length),
        path,
        path,
      );
      if (!read.ok) return read;
      docs.push(...read.value);
    }
    return Result.ok(docs);
  };

  return {
    loadClientRecord: (customerId) =>
      one<Customer>(
        `${Collections.Customers}/${customerId}`,
        Collections.Customers,
      ),

    loadProfile: (userId) =>
      one<User>(`${Collections.Users}/${userId}`, Collections.Users),

    listClientVisits: (customerId, limit) =>
      many<Appointment>(
        () =>
          db
            .collection(Collections.Appointments)
            .where('subjectCustomerIds', 'array-contains', customerId)
            .limit(limit),
        Collections.Appointments,
        Collections.Appointments,
      ),

    // Two root equalities over the automatic single-field indexes (neither
    // field has a `fieldOverrides` entry); the path a failure names is the
    // collection alone — the value is a person's phone or e-mail.
    listVisitsByContact: async (contact, limit) => {
      const path = Collections.Appointments;
      const byField = (field: 'contactPhone' | 'contactEmail') =>
        many<Appointment>(
          () => db.collection(path).where(field, '==', contact).limit(limit),
          path,
          path,
        );
      const [byPhone, byEmail] = await Promise.all([
        byField('contactPhone'),
        byField('contactEmail'),
      ]);
      if (!byPhone.ok) return byPhone;
      if (!byEmail.ok) return byEmail;
      const seen = new Set(byPhone.value.map((visit) => visit.id));
      const visits = [...byPhone.value];
      for (const visit of byEmail.value) {
        if (!seen.has(visit.id)) visits.push(visit);
      }
      return Result.ok(visits);
    },

    loadVisitNotes: async (appointmentIds) => {
      if (appointmentIds.length === 0) return Result.ok([]);
      const path = Collections.AppointmentNotes;
      let snaps;
      try {
        snaps = await db.getAll(
          ...appointmentIds.map((id) => db.collection(path).doc(id)),
        );
      } catch (error) {
        return Result.err(readFailed(path, error));
      }
      const notes: AppointmentNote[] = [];
      for (const snap of snaps) {
        if (!snap.exists) continue;
        const note = admitStored<AppointmentNote>(
          guardOf,
          path,
          entityOf(snap.id, snap.data()),
          log,
        );
        if (!note.ok) return note;
        notes.push(note.value);
      }
      return Result.ok(notes);
    },

    listPhotosOfClient: (clientCustomerId, limit) =>
      where<AppointmentPhoto>(
        Collections.AppointmentPhotos,
        'clientCustomerId',
        clientCustomerId,
        limit,
      ),

    listVisitPhotos: (appointmentIds, limit) =>
      visitDocuments<AppointmentPhoto>(
        Collections.AppointmentPhotos,
        appointmentIds,
        limit,
      ),
    listPhotoUploadsOfClient: (customerId, limit) =>
      where<AppointmentPhotoUpload>(
        Collections.AppointmentPhotoUploads,
        'clientCustomerId',
        customerId,
        limit,
      ),
    listVisitPhotoUploads: (appointmentIds, limit) =>
      visitDocuments<AppointmentPhotoUpload>(
        Collections.AppointmentPhotoUploads,
        appointmentIds,
        limit,
      ),

    listVisitTillChanges: async (appointmentIds, limit) => {
      const path = Subcollections.TillChanges;
      const entries: TillCall.Entry[] = [];
      for (
        let start = 0;
        start < appointmentIds.length && entries.length < limit;
        start += IN_CHUNK
      ) {
        const chunk = appointmentIds.slice(start, start + IN_CHUNK);
        let page;
        try {
          page = await db
            .collectionGroup(path)
            .where('appointmentId', 'in', chunk)
            .limit(limit - entries.length)
            .get();
        } catch (error) {
          return Result.err(readFailed(path, error));
        }
        for (const snap of page.docs) {
          const entry = snap.data();
          if (
            !TillCall.entry(entry) ||
            !chunk.includes(entry.appointmentId) ||
            snap.ref.path !==
              `${Collections.TillRecords}/${entry.appointmentId}/${path}/${entry.operationId}`
          ) {
            return Result.err(RepositoryError.malformed(path, 'entry'));
          }
          entries.push(entry);
        }
      }
      return Result.ok(entries);
    },

    listClientDeposits: (customerId, limit) =>
      where<DepositRecord>(
        Collections.Deposits,
        'holderCustomerId',
        customerId,
        limit,
      ),

    listClientGrants: (customerId, limit) =>
      where<CouponGrant>(
        Collections.CouponGrants,
        'customerId',
        customerId,
        limit,
      ),

    listClientVouchers: async (customerId, limit) => {
      const owned = (path: string) =>
        where<GiftVoucher>(path, 'issuedToCustomerId', customerId, limit);
      const [legacy, prepaid] = await Promise.all([
        owned(Collections.GiftVouchers),
        owned(Collections.PrepaidVouchers),
      ]);
      if (!legacy.ok) return legacy;
      if (!prepaid.ok) return prepaid;
      return Result.ok([...legacy.value, ...prepaid.value].slice(0, limit));
    },

    listClientJournal: (customerId, limit) =>
      where<JournalEntry>(
        Collections.ClientJournal,
        'customerId',
        customerId,
        limit,
      ),

    listAccountNotifications: (userId, limit) => {
      const path = `${Collections.Users}/${userId}/${Subcollections.Notifications}`;
      return many<InboxNotification>(
        () => db.collection(path).limit(limit),
        path,
        null,
      );
    },

    listAccountPushDevices: (userId, limit) => {
      const path = `${Collections.Users}/${userId}/${Subcollections.PushDevices}`;
      return many<PushDevice>(
        () => db.collection(path).limit(limit),
        path,
        null,
      );
    },

    listAccountWaitlistOutcomes: (userId, limit) =>
      where<WaitlistOutcome>(
        Collections.WaitlistOutcomes,
        'ownerUserId',
        userId,
        limit,
      ),

    listAccountWaitlist: (userId, limit) =>
      where<WaitlistRequest>(
        Collections.WaitlistRequests,
        'ownerUserId',
        userId,
        limit,
      ),

    listVisitFeedback: (customerId, limit) =>
      where<VisitFeedback>(
        Collections.VisitFeedback,
        'subjectCustomerId',
        customerId,
        limit,
      ),
    listStaffInvites: async (userId, email, limit) => {
      const [sent, received] = await Promise.all([
        where<StaffInvite>(
          Collections.StaffInvites,
          'inviterUserId',
          userId,
          limit,
        ),
        email === null
          ? Result.ok([])
          : where<StaffInvite>(
              Collections.StaffInvites,
              'inviteeEmail',
              email,
              limit,
            ),
      ]);
      if (!sent.ok) return sent;
      if (!received.ok) return received;
      return Result.ok([...sent.value, ...received.value]);
    },

    listAccountInvitations: (userId, limit) =>
      where<Invitation>(
        Collections.Invitations,
        'inviterUserId',
        userId,
        limit,
      ),

    listAccountInvitedFriends: (userId, limit) => {
      const path = `${Collections.Users}/${userId}/${Subcollections.InvitedFriends}`;
      return many<InvitedFriend>(
        () => db.collection(path).limit(limit),
        path,
        null,
      );
    },

    loadClientReferral: (customerId) =>
      one<Referral>(`${Collections.Referrals}/${customerId}`, null),

    loadRebookTrial: (id) =>
      one<RebookTrialRecord>(
        `${Collections.RebookTrials}/${id}`,
        Collections.RebookTrials,
      ),
    loadClientIntake: (customerId) =>
      one<ClientIntake>(
        `${Collections.ClientIntakes}/${customerId}`,
        Collections.ClientIntakes,
      ),

    loadInvitedFriend: (inviterUserId, invitedFriendId) =>
      one<InvitedFriend>(
        `${Collections.Users}/${inviterUserId}/${Subcollections.InvitedFriends}/${invitedFriendId}`,
        null,
      ),

    listAccountSessions: (userId, limit) =>
      where<ImpersonationSession>(
        Collections.ImpersonationSessions,
        'targetUserId',
        userId,
        limit,
      ),

    // The path a failure names is the collection alone — the destination
    // (a person's phone or e-mail) is the query's VALUE, never in an error.
    listOtpsByDestination: (destination, limit) =>
      where<Otp>(Collections.Otps, 'destination', destination, limit),
    listContactOtps: (userId, limit) =>
      where<Otp>(Collections.Otps, 'contactUserId', userId, limit),

    loadLoyaltyAccount: (customerId) =>
      one<LoyaltyAccount>(
        `${Collections.LoyaltyAccounts}/${customerId}`,
        Collections.LoyaltyAccounts,
      ),

    listBadgeProgress: (customerId) => {
      const path = `${Collections.LoyaltyAccounts}/${customerId}/${Subcollections.BadgeProgress}`;
      return many<BadgeProgress>(() => db.collection(path), path, null);
    },

    listSeasonProgress: (customerId) => {
      const path = `${Collections.LoyaltyAccounts}/${customerId}/${Subcollections.SeasonProgress}`;
      return many<SeasonProgress>(() => db.collection(path), path, null);
    },

    loadClientStats: (customerId) =>
      one<ClientStatsRecord>(
        `${Collections.ClientStats}/${customerId}`,
        Collections.ClientStats,
      ),

    loadClientMoney: (customerId) =>
      one<ClientMoneyRecord>(
        `${Collections.ClientStats}/${customerId}/${Subcollections.Restricted}/${CLIENT_MONEY_DOC}`,
        null,
      ),
  };
};
