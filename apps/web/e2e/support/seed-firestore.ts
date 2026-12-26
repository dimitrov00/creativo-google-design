import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { workspaceRoot } from '@nx/devkit';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import {
  AccountLifecycle,
  RegistrationState,
  Role,
} from '@creativo/domains/identity/components';
import { BarberStatus, StaffLink } from '@creativo/domains/team/components';
import { BirthDate, Email } from '@creativo/domains/foundation/components';
import { BookingContact } from '@creativo/domains/booking/components';
import {
  type ClientStats,
  CustomerOrigin,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import {
  Combinability,
  CouponExpiryRule,
  CouponOccasion,
  CouponStatus,
  CouponValue,
  GrantCapacityTerms,
  GrantExpiryTerms,
  GrantLifecycle,
} from '@creativo/domains/loyalty/components';
import {
  ErasureLifecycle,
  PolicyPassStamp,
} from '@creativo/domains/governance/components';
import { NotificationPayload } from '@creativo/domains/notifications/components';
import { PhotoOrigin } from '@creativo/domains/catalog/components';
import { WriteProvenance } from '@creativo/domains/contracts/components';
import {
  ANALYTICS_RECOMPUTE_DOC,
  Collections,
  Subcollections,
  BARBER_LINK_DOC,
  STAFF_PERMISSIONS_DOC,
} from '@creativo/domains/contracts/entities';
import type {
  AppointmentNote,
  AppointmentPhoto,
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import type { Coupon, CouponGrant } from '@creativo/domains/loyalty/entities';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import { Profile, type User } from '@creativo/domains/identity/entities';
import {
  AppointmentId,
  BarberId,
  CouponId,
  CustomerId,
  JournalEntryId,
  LocalDate,
  MinuteOfDay,
  UserId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { AnalyticsRecomputeJobSystem } from '@creativo/domains/analytics/systems';
import {
  PhoneSystem,
  ZonedTimeSystem,
} from '@creativo/domains/foundation/systems';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
// Types only (erased): the testing entry's runtime half — its doubles, its
// spec contracts — is not Playwright's to load.
import type { LoyaltyClientJson } from '@creativo/domains/loyalty/testing';
import {
  type ChairService,
  DEV_CHAIR,
  upcomingAppointmentBody,
  workedAppointmentBody,
} from './appointment-seed-document';
import { SHOP_TIME_ZONE, shopInstant, sure } from './shop-clock';
import { suiteDay } from './suite-clock';

const PROJECT_ID = 'demo-creativo-test';
/** `environment.ts`'s bucket, and the dev seed's. */
const BUCKET = 'demo-creativo-test.appspot.com';

// Must be set before the Admin SDK's Firestore client is first constructed —
// mirrors `mint-custom-token.ts`'s `FIREBASE_AUTH_EMULATOR_HOST` handling for
// the Auth emulator; same port as `firebase.json`'s `emulators.firestore`.
process.env['FIRESTORE_EMULATOR_HOST'] ??= '127.0.0.1:8080';
// Same for Storage (`firebase.json`'s `emulators.storage`).
process.env['FIREBASE_STORAGE_EMULATOR_HOST'] ??= '127.0.0.1:9199';
// Same for Auth (`firebase.json`'s `emulators.auth`, as `mint-custom-token.ts`
// sets it): the erasure's person holds a real Auth user.
process.env['FIREBASE_AUTH_EMULATOR_HOST'] ??= '127.0.0.1:9099';

function adminApp() {
  return (
    getApps().find((candidate) => candidate.name === '[DEFAULT]') ??
    initializeApp({ projectId: PROJECT_ID })
  );
}

/**
 * Seeds a `users/{uid}` doc directly via the Admin SDK (bypasses Firestore
 * Security Rules): the flat REGISTERED `User` of `@creativo/domains/<owner>/entities` minus its
 * `id`, as `completeRegistration` leaves it — `client`, `ACTIVE`, the phone
 * as E.164, and the search keys `SearchFieldsSystem` derives — so the web's
 * profile reads (`ProfilePorts`) and the staff search see exactly what
 * production stores. A refused phone or birth date is a broken spec seed.
 *
 * `roles` is the STORED role set, `[client]` unless a spec says otherwise:
 * `signInAs` puts roles in the token's claims only, and a pipeline that
 * re-reads the caller's stored roles (the admin's privacy callables,
 * audit-hardening Phase 3 P3-RU-13) judges by this field.
 */
export async function seedUserProfile(
  uid: string,
  overrides: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    birthDate?: string | null;
    roles?: readonly Role[];
    /** The barber record the account is linked to (`StaffLink`) — none by default; {@link lockBarberLink} writes the record's side. */
    linkedBarberId?: string | null;
  } = {},
): Promise<void> {
  const firstName = overrides.firstName ?? 'Ada';
  const lastName = overrides.lastName ?? 'Lovelace';
  const rawPhone = overrides.phone ?? '+14155550100';
  const phone = sure(PhoneSystem.parse(rawPhone, null), rawPhone).e164;
  const rawBirthDate = overrides.birthDate ?? null;
  const birthDate =
    rawBirthDate === null ? null : BirthDate.parse(rawBirthDate);
  if (rawBirthDate !== null && birthDate === null) {
    throw new Error(`e2e seed: ${rawBirthDate} is not valid`);
  }
  const body = {
    registrationState: RegistrationState.Registered,
    phone,
    firstName,
    lastName,
    roles: overrides.roles ?? [Role.Client],
    ...AccountLifecycle.active(),
    email: null,
    birthDate,
    profileEditedAtUtcMs: null,
    ...SearchFieldsSystem.searchFields(firstName, lastName, phone, null),
    ...(overrides.linkedBarberId == null
      ? StaffLink.NONE
      : { linkedBarberId: BarberId.of(overrides.linkedBarberId) }),
  } satisfies Omit<User, 'id'>;
  await getFirestore(adminApp())
    .collection(Collections.Users)
    .doc(uid)
    .set(body);
}

/** A 1×1 PNG: the smallest image the avatar lookup can find. */
const PHOTO_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

/**
 * Puts a profile photo where `AvatarPorts.findAvatar` looks
 * (`avatars/{uid}/original`), which is what completes a profile's last
 * checklist item.
 */
export async function seedProfilePhoto(uid: string): Promise<void> {
  await getStorage(adminApp())
    .bucket(BUCKET)
    .file(`avatars/${uid}/original`)
    .save(PHOTO_PNG, { contentType: 'image/png' });
}

/**
 * The seed's fixed instants: a body is the same bytes on every run (no
 * `Date.now()` in a body). A record opened before every visit a spec
 * seeds; a grant, a stats write and a photo at one noon on the shop's clock.
 */
const RECORD_OPENED_AT_UTC_MS = shopInstant('2025-01-01', 12);
const SEEDED_AT_UTC_MS = shopInstant('2026-09-01', 12);

/** The `hash` port's production function: sha256 of the UTF-8 input, lower-case hex. */
const sha256Hex = (input: string): string =>
  createHash('sha256').update(input, 'utf8').digest('hex');

/**
 * `uid`'s client RECORD id (D29) — derived as the booking pipeline derives
 * it (`CustomerId.forUser` over the production hash), so a booking the spec
 * makes through the app finds the record the seed wrote, at the same id.
 */
export function customerIdFor(uid: string): CustomerId {
  return CustomerId.forUser(UserId.of(uid), sha256Hex);
}

/**
 * Seeds `customers/{customerIdFor(uid)}`: the record a first booking opens
 * (flatten-spec §5.5), from the account's own profile — the name the shop
 * calls them, the contact as the desk's copy, the search keys
 * `SearchFieldsSystem` derives — so the staff card's record lookup
 * (`customers where userId == uid`) finds it. Seed `users/{uid}` first.
 */
export async function seedCustomerRecord(uid: string): Promise<CustomerId> {
  const db = getFirestore(adminApp());
  const profile = (
    await db.collection(Collections.Users).doc(uid).get()
  ).data();
  if (profile === undefined) {
    throw new Error(`e2e seed: ${uid} has no profile to open a record from`);
  }
  const contact = {
    firstName: String(profile['firstName'] ?? ''),
    lastName: String(profile['lastName'] ?? ''),
  };
  const parsed = PhoneSystem.parse(String(profile['phone'] ?? ''), null);
  const phone = parsed.ok ? parsed.value.e164 : null;
  const rawEmail = profile['email'];
  const email = typeof rawEmail === 'string' ? Email.parse(rawEmail) : null;
  const id = customerIdFor(uid);
  const body = {
    userId: UserId.of(uid),
    displayName: Profile.fullName(contact),
    phone,
    email,
    ...SearchFieldsSystem.searchFields(
      contact.firstName,
      contact.lastName,
      phone,
      email,
    ),
    createdAtUtcMs: RECORD_OPENED_AT_UTC_MS,
    customerOrigin: CustomerOrigin.Seed,
    ...WriteProvenance.NONE,
    ...ErasureLifecycle.none(),
    ...CustomerPhotoConsent.NONE,
  } satisfies Omit<Customer, 'id'>;
  await db.collection(Collections.Customers).doc(id).set(body);
  return id;
}

/**
 * Seeds `appointments/{id}`: a confirmed visit `ownerUserId` booked for
 * themselves in the dev catalogue's chair, starting at `startsAt` (a naive
 * shop wall clock, `YYYY-MM-DDTHH:mm:ss`, read in the shop's zone at this
 * boundary) — the flat body {@link upcomingAppointmentBody} builds, which
 * `apps/web/src/testing/e2e-appointment-seed.spec.ts` holds to the
 * archetype — and the owner's client record beside it.
 *
 * A screen that shows the service or the barber also needs the dev
 * catalogue, which `global-setup.ts` seeds once per run.
 */
export async function seedUpcomingAppointment(
  id: string,
  ownerUserId: string,
  startsAt: string,
  barberId?: string,
): Promise<void> {
  const customerId = await seedCustomerRecord(ownerUserId);
  await getFirestore(adminApp())
    .collection(Collections.Appointments)
    .doc(id)
    .set(
      upcomingAppointmentBody(id, ownerUserId, customerId, startsAt, barberId),
    );
}

/**
 * Removes a visit a spec seeded for itself (`appointments/{id}`) — for a
 * case that books a record it ADDED, so no other spec's schedule, search
 * or figures meet a visit of a barber who is gone. The busy projection
 * follows by its trigger.
 */
export async function removeAppointment(id: string): Promise<void> {
  await getFirestore(adminApp())
    .collection(Collections.Appointments)
    .doc(id)
    .delete();
}

/**
 * Two careers positions of this attempt's own, CLOSED so no public page
 * lists them — a list with an order to arrange for `/admin/programs`.
 */
export async function seedClosedPositions(run: string): Promise<void> {
  const positions = getFirestore(adminApp()).collection(Collections.Positions);
  await Promise.all(
    [0, 1].map((place) =>
      positions.doc(`e2e-position-${run}-${place}`).set({
        title: {
          en: `Role ${place + 1} ${run}`,
          bg: `Роля ${place + 1} ${run}`,
        },
        summary: { en: 'Seeded for a scan.', bg: 'Заредена за проверка.' },
        workplaceMode: 'ON_SITE',
        locationIds: [],
        positionStatus: 'CLOSED',
        contacts: [],
        sortOrder: 900 + place,
      }),
    ),
  );
}

/**
 * Gives a seeded visit the contact the desk typed for it — the name and the
 * number a search reads (`contactName`, `contactPhone`; the seeded body
 * carries none), and the e-mail and note when given. Root fields, as every
 * write targets them (Law 5).
 */
export async function setVisitContact(
  id: string,
  contact: {
    readonly name: string;
    readonly phone: string;
    readonly email?: string;
    readonly note?: string;
  },
): Promise<void> {
  const phone = sure(PhoneSystem.parse(contact.phone, null), contact.phone);
  await getFirestore(adminApp())
    .collection(Collections.Appointments)
    .doc(id)
    .update({
      contactName: contact.name,
      contactPhone: phone.e164,
      ...(contact.email === undefined ? {} : { contactEmail: contact.email }),
      ...(contact.note === undefined ? {} : { contactNote: contact.note }),
    });
}

/**
 * Seeds `appointments/{id}`: a finished visit `ownerUserId` booked for
 * themselves in the dev catalogue's chair, worked at the naive shop-time
 * `startsAt` — the body {@link workedAppointmentBody} builds — and the
 * owner's client record. The visit a client repeats with `/book?repeat=`.
 * Its one seat sells the chair's beard trim unless `service` names another
 * of Ivan's services, in Ivan's chair unless `barberId` names another.
 */
export async function seedWorkedAppointment(
  id: string,
  ownerUserId: string,
  startsAt: string,
  service: ChairService = DEV_CHAIR,
  barberId?: string,
): Promise<void> {
  const customerId = await seedCustomerRecord(ownerUserId);
  await getFirestore(adminApp())
    .collection(Collections.Appointments)
    .doc(id)
    .set(
      workedAppointmentBody(
        id,
        ownerUserId,
        customerId,
        startsAt,
        service,
        barberId,
      ),
    );
}

/**
 * Every stored appointment `ownerUserId` booked, raw, with its id — what the
 * server FILED, for the fields no screen shows (a rebooking edge, the
 * barbers it froze).
 */
export async function readAppointmentsOwnedBy(
  ownerUserId: string,
): Promise<({ readonly id: string } & Record<string, unknown>)[]> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.Appointments)
    .where('ownerUserId', '==', ownerUserId)
    .get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

/** Confirm a client really withdrew their own request after the sheet closed. */
export async function readWaitlistStatuses(
  ownerUserId: string,
): Promise<unknown[]> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.WaitlistRequests)
    .where('ownerUserId', '==', ownerUserId)
    .get();
  return snapshot.docs.map((doc) => doc.get('waitlistStatus') as unknown);
}

/**
 * Reads back `appointments/{id}`'s stored `bookingStatus` directly via the
 * Admin SDK — used to prove a cancel-own flow actually persisted the
 * domain transition (goal 6.4), not just updated the UI optimistically.
 */
export async function readBookingStatus(id: string): Promise<string | null> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.Appointments)
    .doc(id)
    .get();
  const status = snapshot.get('bookingStatus') as unknown;
  return typeof status === 'string' ? status : null;
}

/**
 * Reads back how the first seat of `appointments/{id}` was cancelled — who
 * called it off and the reason filed, as the flat seat stores them — or
 * `null` while it is not a cancellation. What the server FILED, which the
 * screen cannot show.
 */
export async function readSeatCancellation(
  id: string,
): Promise<{ cancelledBy: string; cancellationReason: string } | null> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.Appointments)
    .doc(id)
    .get();
  const seats = snapshot.get('seats') as
    readonly Record<string, unknown>[] | undefined;
  const seat = seats?.[0];
  if (seat?.['attendanceState'] !== 'CANCELLED') return null;
  return {
    cancelledBy: String(seat['cancelledBy'] ?? ''),
    cancellationReason: String(seat['cancellationReason'] ?? ''),
  };
}

// ── The staff client card (client-card-redesign §7.3, WP7 → WP8) ────────

/** A coupon of the dev seed's promotions: open to everyone, unlimited, `couponStatus: 'ENABLED'`. */
const LISTED = {
  usageLimit: null,
  couponStatus: CouponStatus.Enabled,
  couponOccasion: null,
} as const;

/**
 * One active, single-use grant of `couponId` at its `value`, rewarding
 * `uid`'s client RECORD and read by their account (D29) — granted at the
 * seed's fixed instant.
 */
function activeGrantOf(uid: string, couponId: CouponId, value: CouponValue) {
  return {
    customerId: customerIdFor(uid),
    holderUserId: UserId.of(uid),
    couponId,
    grantedAtUtcMs: SEEDED_AT_UTC_MS,
    ...CouponValue.sliceOf(value),
    ...GrantLifecycle.active(
      GrantCapacityTerms.singleUse(),
      GrantExpiryTerms.none(),
    ),
  } satisfies Omit<CouponGrant, 'id'>;
}

/**
 * A HELD REWARD for `uid`: the dev seed's punch-card coupon — «Безплатно
 * подстригване», a free service, exclusive — and one active, single-use
 * grant of it, the one the visit sheet reads for the booker (the client
 * record, `grantStatus == 'ACTIVE'`, joined with the coupon). The coupon is
 * the FULL seed's promotion, which `--catalog-only` does not write, so it
 * is written here with the seed's own id and flat body
 * (`tools/seed/fixtures/promotions.fixtures.ts` COUPONS); the grant's id is
 * the attempt's. Returns the grant's id.
 */
export async function seedHeldReward(uid: string): Promise<string> {
  const db = getFirestore(adminApp());
  const couponId = CouponId.of('coupon-punch-free-cut');
  const coupon = {
    ...LISTED,
    name: 'Безплатно подстригване',
    code: null,
    combinability: Combinability.Exclusive,
    ...CouponValue.freeService(),
    ...CouponExpiryRule.never(),
  } satisfies Omit<Coupon, 'id'>;
  await db.collection(Collections.Coupons).doc(couponId).set(coupon);
  const grantId = `grant-${uid}-punch`;
  await db
    .collection(Collections.CouponGrants)
    .doc(grantId)
    .set(activeGrantOf(uid, couponId, coupon));
  return grantId;
}

/**
 * THE BIRTHDAY GIFT for `uid` (client-card-revision-3 §2.1.2 a, §4.6): the
 * dev seed's «Рожден ден» coupon — −20 %, exclusive, valid 30 days, and
 * carrying `couponOccasion: 'BIRTHDAY'`, which is what makes a grant of it
 * THE gift the glance's band heads (never its name) — and one active grant
 * of it for the attempt's client. The coupon is the FULL seed's promotion
 * (`tools/seed/fixtures/promotions.fixtures.ts` COUPONS), which
 * `--catalog-only` does not write, so it is written here with the seed's own
 * id and flat body; the grant's id is the attempt's. Returns the grant's id.
 */
export async function seedBirthdayGift(uid: string): Promise<string> {
  const db = getFirestore(adminApp());
  const couponId = CouponId.of('coupon-birthday');
  const coupon = {
    ...LISTED,
    name: 'Рожден ден',
    code: null,
    combinability: Combinability.Exclusive,
    ...sure(CouponValue.percentOff(20), 'twenty per cent'),
    ...sure(CouponExpiryRule.days(30), 'thirty days'),
    couponOccasion: CouponOccasion.Birthday,
  } satisfies Omit<Coupon, 'id'>;
  await db.collection(Collections.Coupons).doc(couponId).set(coupon);
  const grantId = `grant-${uid}-birthday`;
  await db
    .collection(Collections.CouponGrants)
    .doc(grantId)
    .set(activeGrantOf(uid, couponId, coupon));
  return grantId;
}

/**
 * Seeds a client's loyalty as the engine holds it — the flat
 * `loyaltyAccounts/{customerId}` body with its `badgeProgress` and
 * `seasonProgress`, and the point rows in `clientJournal` — from one of the
 * shared fixtures (`libs/domains/src/loyalty/testing/fixtures/loyalty/account-*.json`
 * of `@creativo/domains/<owner>/testing`, read by the spec as JSON: Playwright cannot load the
 * testing entry's runtime half). Keyed by `uid`'s client RECORD
 * (`customerIdFor(uid)`, D29, flip 3), as the client card resolves it: the
 * account's and every row's `customerId`, and every row's id
 * (`JournalEntryId.forEntry(customerId, seq)`), are rewritten to it. WHO
 * acted on a row (`actor*`) and the award and idempotency keys keep the
 * fixture's text: nothing reads them back as this client. The fixture is
 * deep-frozen upstream, so it is copied. The loyalty CATALOGUE is the dev
 * seed's, which `global-setup.ts` writes (`--catalog-only`).
 */
export async function seedLoyalty(
  uid: string,
  fixture: LoyaltyClientJson,
): Promise<void> {
  const copy = structuredClone(fixture);
  const customerId = customerIdFor(uid);
  const db = getFirestore(adminApp());
  const batch = db.batch();
  const account = db.collection(Collections.LoyaltyAccounts).doc(customerId);
  batch.set(account, {
    ...copy.account,
    customerId,
  } satisfies LoyaltyClientJson['account']);
  for (const [seriesId, progress] of Object.entries(copy.badgeProgress)) {
    batch.set(
      account.collection(Subcollections.BadgeProgress).doc(seriesId),
      progress,
    );
  }
  for (const [seasonId, progress] of Object.entries(copy.seasonProgress)) {
    batch.set(
      account.collection(Subcollections.SeasonProgress).doc(seasonId),
      progress,
    );
  }
  for (const row of Object.values(copy.clientJournal)) {
    batch.set(
      db
        .collection(Collections.ClientJournal)
        .doc(JournalEntryId.forEntry(customerId, row.seq)),
      {
        ...row,
        customerId,
      } satisfies LoyaltyClientJson['clientJournal'][string],
    );
  }
  await batch.commit();
}

/**
 * `clientStats/{customerId}`'s stats as the projection computes them — the
 * flat `ClientStats` slice of the `ClientStatsRecord` archetype (counts,
 * the bounded facts on the shop's wall clock, the first/last/next visit,
 * the pause suggestion), every field at the root. The record's key and
 * write stamps are {@link seedClientStats}'s.
 */
export type ClientStatsSeed = ClientStats;

/**
 * Writes `clientStats/{customerIdFor(uid)}` directly — AFTER the function
 * triggers have gone quiet (`tools/seed/settle.mjs`, run as a CLI: this
 * project may not import tooling), so the appointments trigger the spec's
 * own seeding set off cannot recompute over it. `sinceMs` is when that
 * seeding began, so a trigger that died meanwhile is reported by name. The
 * version is far ahead of any a recompute could reach in a run; no policy
 * pass has judged it.
 */
export async function seedClientStats(
  uid: string,
  stats: ClientStatsSeed,
  sinceMs: number = Date.now(),
): Promise<void> {
  await promisify(execFile)(
    'node',
    ['tools/seed/settle.mjs', `--since=${sinceMs}`],
    { cwd: workspaceRoot },
  );
  const customerId = customerIdFor(uid);
  const body = {
    customerId,
    ...stats,
    version: 1_000,
    updatedAtUtcMs: SEEDED_AT_UTC_MS,
    ...PolicyPassStamp.NONE,
  } satisfies Omit<ClientStatsRecord, 'id'>;
  await getFirestore(adminApp())
    .collection(Collections.ClientStats)
    .doc(customerId)
    .set(body);
}

/** One of the shop's work shots — the picture a seeded cut shows (1100 × 1400). */
const WORK_SHOT = 'apps/web/public/work/fade-styling.jpg';

/**
 * Puts a past cut on `appointmentId` as the visit sheet's shutter does
 * (`uploadPhotoBytes`, then `saveAppointmentPhoto`), the way the dev seed
 * does (§4.6): the JPEG at `appointmentPhotos/{appointmentId}/{photoId}`
 * with the facts as its metadata under the archetype's key names and a
 * download token, and `appointmentPhotos/{photoId}` beside it — the flat
 * `AppointmentPhoto` body, naming `uid`'s client RECORD, with the TOKENED
 * url (`appointmentPhotos/**` is staff-only in Storage, so a bare path would
 * not render). `takenAt` is an ISO instant WITH its offset, read at this
 * boundary. Returns the photo's id (`client-photo-{id}` on the card).
 */
export async function seedAppointmentPhoto(
  appointmentId: string,
  uid: string,
  options: {
    readonly barberId?: string;
    readonly clientLabel?: string;
    readonly takenAt?: string;
  } = {},
): Promise<string> {
  const photoId = `photo-${appointmentId}`;
  const path = `appointmentPhotos/${appointmentId}/${photoId}`;
  const token = randomUUID();
  const takenAtUtcMs =
    options.takenAt === undefined
      ? SEEDED_AT_UTC_MS
      : sure(ZonedTimeSystem.parseOffsetIso(options.takenAt), 'taken at');
  const body = {
    appointmentId: AppointmentId.of(appointmentId),
    barberId: BarberId.of(options.barberId ?? 'ivan'),
    clientCustomerId: customerIdFor(uid),
    clientLabel: options.clientLabel ?? 'Ada Lovelace',
    takenByUserId: null,
    takenAtUtcMs,
    path,
    url:
      `http://${process.env['FIREBASE_STORAGE_EMULATOR_HOST']}/v0/b/${BUCKET}` +
      `/o/${encodeURIComponent(path)}?alt=media&token=${token}`,
    width: 1100,
    height: 1400,
    photoOrigin: PhotoOrigin.Shot,
    label: null,
  } satisfies Omit<AppointmentPhoto, 'id'>;
  const app = adminApp();
  await getStorage(app)
    .bucket(BUCKET)
    .file(path)
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a fixed picture of the app's own.
    .save(readFileSync(join(workspaceRoot, WORK_SHOT)), {
      contentType: 'image/jpeg',
      metadata: {
        metadata: {
          firebaseStorageDownloadTokens: token,
          appointmentId: body.appointmentId,
          barberId: body.barberId,
          clientCustomerId: body.clientCustomerId,
          clientLabel: body.clientLabel,
          takenByUserId: '',
          takenAtUtcMs: String(body.takenAtUtcMs),
        },
      },
    });
  await getFirestore(app)
    .collection(Collections.AppointmentPhotos)
    .doc(photoId)
    .set(body);
  return photoId;
}

// ── The booking core's projections and the inbox (flip 1) ────────────────

/**
 * `barberBusy/{barberId}__{localDate}` (its id is `BusyKey.of`) raw, or
 * `null` while it is absent — the busy day the
 * `rebuildBusyOnAppointmentChange` trigger projects from the appointments:
 * what the SERVER filed, which no client screen shows as such.
 */
export async function readBarberBusyDay(
  barberId: BarberId,
  localDate: LocalDate,
): Promise<Record<string, unknown> | null> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.BarberBusy)
    .doc(BusyKey.of(barberId, localDate))
    .get();
  return snapshot.data() ?? null;
}

/**
 * `scheduleExceptions/{barberId}__{localDate}` (its id is `BusyKey.of`)
 * raw, or `null` while it is absent — the sanitized public effect a staff
 * block writes.
 */
export async function readScheduleException(
  barberId: BarberId,
  localDate: LocalDate,
): Promise<Record<string, unknown> | null> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.ScheduleExceptions)
    .doc(BusyKey.of(barberId, localDate))
    .get();
  return snapshot.data() ?? null;
}

/**
 * Seeds `users/{uid}/notifications/*`: `unread` announcements nobody has
 * opened (`readAtUtcMs: null`) and `read` ones already receipted — the flat
 * `InboxNotification` body (minus its `id`), stamped at the seed's fixed
 * instant. Delivery is the matcher's server plan in the product; the inbox
 * the shell's badge counts is only READ by the web, so the e2e writes it.
 */
export async function seedInbox(
  uid: string,
  counts: { readonly unread: number; readonly read: number },
): Promise<void> {
  const db = getFirestore(adminApp());
  const inbox = db
    .collection(Collections.Users)
    .doc(uid)
    .collection(Subcollections.Notifications);
  const batch = db.batch();
  const total = counts.unread + counts.read;
  for (let index = 0; index < total; index++) {
    const body = {
      sentAtUtcMs: SEEDED_AT_UTC_MS,
      readAtUtcMs: index < counts.unread ? null : SEEDED_AT_UTC_MS,
      ...NotificationPayload.announcement(
        { bg: `Съобщение ${index + 1}`, en: `Announcement ${index + 1}` },
        null,
      ),
    } satisfies Omit<InboxNotification, 'id'>;
    batch.set(inbox.doc(`${uid}-note-${index}`), body);
  }
  await batch.commit();
}

/**
 * Seeds one unread `WAITLIST_MATCH` in `users/{uid}/notifications` — the
 * matcher's delivery (its server plan in the product), for the inbox row's
 * deep link: the request `requestId` and the freed slot, `localDate` at
 * `startMinutes` on the shop's clock, sent at the seed's fixed instant.
 * Answers the notification's id.
 */
export async function seedWaitlistMatch(
  uid: string,
  requestId: string,
  localDate: LocalDate,
  startMinutes: number,
): Promise<string> {
  const id = `${uid}-match`;
  const body = {
    sentAtUtcMs: SEEDED_AT_UTC_MS,
    readAtUtcMs: null,
    ...NotificationPayload.waitlistMatch(
      WaitlistRequestId.of(requestId),
      localDate,
      sure(MinuteOfDay.of(startMinutes), `minute ${startMinutes}`),
    ),
  } satisfies Omit<InboxNotification, 'id'>;
  await getFirestore(adminApp())
    .collection(Collections.Users)
    .doc(uid)
    .collection(Subcollections.Notifications)
    .doc(id)
    .set(body);
  return id;
}

// ── The erasure's person (audit-hardening Phase 3 WS-D, the GDPR erasure) ──

/** What {@link seedErasablePerson} wrote — the ids a spec reads back. */
export type ErasablePerson = {
  /** The client RECORD (`customerIdFor(uid)`, D29). */
  readonly customerId: CustomerId;
  /** Today's visit, carrying the person's contact. */
  readonly visitId: string;
  /** The `SHOT` photo of that visit (its document and its object). */
  readonly photoId: string;
  /** The photo's object path in the bucket. */
  readonly photoPath: string;
  /** The person's run-unique phone, E.164. */
  readonly phone: string;
};

/**
 * A phone no other test's person holds: `+35988` and seven digits of the
 * uid's sha256 — so the erasure's sibling walk-in records (keyed by the
 * phone, P3-L-7) and its OTP sweep meet nobody else's data, and the Auth
 * emulator (one user per phone) takes it.
 */
function runPhoneOf(uid: string): string {
  const digits = (Number.parseInt(sha256Hex(uid).slice(0, 12), 16) % 10_000_000)
    .toString()
    .padStart(7, '0');
  const raw = `+35988${digits}`;
  return sure(PhoneSystem.parse(raw, null), raw).e164;
}

/**
 * THE ERASURE'S PERSON — a RUN-UNIQUE client the erasure journey erases
 * (the act is irreversible, and the workers share the catalogue seed, so it
 * is never a catalogue person): the account `users/{uid}` (`firstName` /
 * `lastName`, the run-unique phone), its Auth user (that phone, the full
 * name), the client record, today's visit at `startsAt` (a naive shop wall
 * clock) carrying the person's contact — the name, the phone and a note —
 * the visit's staff note (`appointmentNotes/{visitId}`) and its `SHOT` photo
 * (document and object, labelled with the name). Every body is the flat
 * archetype at the seed's fixed instants; the id is the attempt's (`uid`).
 */
export async function seedErasablePerson(
  uid: string,
  names: { readonly firstName: string; readonly lastName: string },
  startsAt: string,
): Promise<ErasablePerson> {
  const phone = runPhoneOf(uid);
  const fullName = `${names.firstName} ${names.lastName}`;
  await seedUserProfile(uid, { ...names, phone });
  await getAuth(adminApp()).createUser({
    uid,
    phoneNumber: phone,
    displayName: fullName,
  });
  const customerId = await seedCustomerRecord(uid);
  const visitId = `${uid}-today`;
  const contact = sure(
    BookingContact.create(
      {
        name: fullName,
        phone,
        email: null,
        note: `${names.firstName} asks for a quiet chair`,
      },
      (raw) => {
        const parsed = PhoneSystem.parse(raw, null);
        return parsed.ok ? parsed.value.e164 : null;
      },
    ),
    'contact',
  );
  const db = getFirestore(adminApp());
  await db
    .collection(Collections.Appointments)
    .doc(visitId)
    .set({
      ...upcomingAppointmentBody(visitId, uid, customerId, startsAt),
      ...BookingContact.sliceOf(contact),
    });
  const note = {
    text: `${fullName} — a regular, likes it short`,
    authorUserId: null,
    writtenAtUtcMs: SEEDED_AT_UTC_MS,
  } satisfies Omit<AppointmentNote, 'id'>;
  await db.collection(Collections.AppointmentNotes).doc(visitId).set(note);
  const photoId = await seedAppointmentPhoto(visitId, uid, {
    clientLabel: fullName,
  });
  return {
    customerId,
    visitId,
    photoId,
    photoPath: `appointmentPhotos/${visitId}/${photoId}`,
    phone,
  };
}

// ── A walk-in's record with no account (security hardening S-WS-F) ──

/** What {@link seedWalkInRecord} wrote — the id and the number a spec finds it by. */
export type WalkInRecord = {
  /** The client RECORD (`customers/{id}`, `userId: null`). */
  readonly customerId: CustomerId;
  /** The record's run-unique phone, E.164. */
  readonly phone: string;
  /** The same number as the desk dials it (`088…`) — what the client search is typed. */
  readonly dialled: string;
};

/**
 * A WALK-IN THE DESK ENTERED, with no account behind it (OR-26) — a
 * run-unique `customers/{id}` record, `userId: null`, `STAFF_WALK_IN`, its
 * search keys the ones `SearchFieldsSystem` derives from the name and the
 * run-unique phone (so the staff search finds it by the number), the
 * erasure tag `NONE`. The id is a digest of the attempt's `key` under its
 * own namespace — never a contact's digest: the server's keyed walk-in id
 * (`CustomerId.forWalkIn`) is not the seed's to compute, and nothing here
 * needs it to be (the card and the privacy callables take the record by
 * its id). No account, no Auth user: the erasure of this record touches
 * neither (S-WS-F).
 */
export async function seedWalkInRecord(
  key: string,
  names: { readonly firstName: string; readonly lastName: string },
): Promise<WalkInRecord> {
  // The run-unique number as its brand (`runPhoneOf` answers it as text).
  const e164 = sure(PhoneSystem.parse(runPhoneOf(key), null), 'phone').e164;
  const raw = `cus_${sha256Hex(`e2e-walk-in/v1:${key}`).slice(0, 20)}`;
  const customerId = sure(CustomerId.parse(raw), raw);
  const body = {
    userId: null,
    displayName: Profile.fullName(names),
    phone: e164,
    email: null,
    ...SearchFieldsSystem.searchFields(
      names.firstName,
      names.lastName,
      e164,
      null,
    ),
    createdAtUtcMs: RECORD_OPENED_AT_UTC_MS,
    customerOrigin: CustomerOrigin.StaffWalkIn,
    ...WriteProvenance.NONE,
    ...ErasureLifecycle.none(),
    ...CustomerPhotoConsent.NONE,
  } satisfies Omit<Customer, 'id'>;
  await getFirestore(adminApp())
    .collection(Collections.Customers)
    .doc(customerId)
    .set(body);
  return { customerId, phone: e164, dialled: `0${e164.slice(4)}` };
}

/** A top-level collection's name, as the registry spells it. */
type CollectionName = (typeof Collections)[keyof typeof Collections];

/**
 * `collection/{id}` raw, read back through the Admin SDK — or `null` while
 * it is absent: what the server FILED (an erased record's tag, a kept
 * visit's cleared contact), which no screen shows as such.
 */
/**
 * Releases a barber record's account lock (`barbers/{id}/restricted/link`), so a
 * test that links an account to that record starts from a free record — a run
 * or a retry before it may have linked one.
 */
export async function releaseBarberLink(barberId: string): Promise<void> {
  await getFirestore(adminApp())
    .collection(Collections.Barbers)
    .doc(barberId)
    .collection(Subcollections.Restricted)
    .doc(BARBER_LINK_DOC)
    .delete();
}

/**
 * Writes a barber record's account lock (`barbers/{id}/restricted/link`) for
 * `uid` — the record's side of a link `setRoles` would have made; the
 * account's side is {@link seedUserProfile}'s `linkedBarberId`. Pick a record
 * no other spec links through the card (the roles e2e links `niko` and
 * `stefan`), so two specs never contend for one lock.
 */
export async function lockBarberLink(
  barberId: string,
  uid: string,
): Promise<void> {
  await getFirestore(adminApp())
    .collection(Collections.Barbers)
    .doc(barberId)
    .collection(Subcollections.Restricted)
    .doc(BARBER_LINK_DOC)
    .set({ linkedUserId: uid });
}

/**
 * Makes a record a spec ADDED a working one whose period began on
 * `barberStartsLocalDate`, through the Admin SDK: `STAFF_ONLY` — never
 * public, so no client-facing page of another spec meets it — with the
 * draft's own field removed, so the document is exactly one lifecycle
 * variant. For a case about leaving: only a record that works has a period
 * to end, a last day can never be before the start, and a record added
 * through the app is in preparation and starts today. Only for a record
 * the spec added itself, removed again by {@link removeAddedBarber}.
 */
export async function seedWorkingBarber(
  barberId: string,
  barberStartsLocalDate: string,
): Promise<void> {
  await getFirestore(adminApp())
    .collection(Collections.Barbers)
    .doc(barberId)
    .update({
      barberStatus: BarberStatus.StaffOnly,
      barberStatusChangedAtUtcMs: Date.now(),
      barberDraftTargetStatus: FieldValue.delete(),
      barberStartsLocalDate,
    });
}

/** The account a barber record's lock names, or `null` when the record is free. */
export async function readBarberLink(barberId: string): Promise<string | null> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.Barbers)
    .doc(barberId)
    .collection(Subcollections.Restricted)
    .doc(BARBER_LINK_DOC)
    .get();
  const linked = snapshot.data()?.['linkedUserId'];
  return typeof linked === 'string' ? linked : null;
}

/**
 * Removes a barber record a spec ADDED through the app, with what names
 * it: its account lock, its roster and its entry on every service's
 * offerings. For a
 * case that stopped before it deleted the record itself — never for a
 * seeded barber, which other specs read.
 */
export async function removeAddedBarber(barberId: string): Promise<void> {
  const db = getFirestore(adminApp());
  const record = db.collection(Collections.Barbers).doc(barberId);
  await record
    .collection(Subcollections.Restricted)
    .doc(BARBER_LINK_DOC)
    .delete();
  await record.delete();
  await db.collection(Collections.BarberSchedules).doc(barberId).delete();
  const services = await db.collection(Collections.Services).get();
  for (const service of services.docs) {
    const offerings: unknown = service.get('offerings');
    if (!Array.isArray(offerings)) continue;
    const kept = (offerings as readonly { barberId?: unknown }[]).filter(
      (offering) => offering.barberId !== barberId,
    );
    if (kept.length !== offerings.length) {
      await service.ref.update({ offerings: kept });
    }
  }
}

/**
 * Removes a `users/{uid}` profile a spec seeded for itself — for a case
 * that changed the account's roles and stopped before putting them back,
 * so no other spec's Team list ever meets it as a member of staff.
 */
export async function removeUserProfile(uid: string): Promise<void> {
  await getFirestore(adminApp())
    .collection(Collections.Users)
    .doc(uid)
    .delete();
}

/**
 * Puts the owner's permissions back on the standard: deletes
 * `settings/staffPermissions` (no document is every default). A spec that
 * changes a cell calls it when it is done — the document is the whole
 * shop's, and every other spec's staff sessions read it.
 */
export async function resetStaffPermissions(): Promise<void> {
  await getFirestore(adminApp())
    .collection(Collections.Settings)
    .doc(STAFF_PERMISSIONS_DOC)
    .delete();
}

export async function readStoredBody(
  collection: CollectionName,
  id: string,
): Promise<Record<string, unknown> | null> {
  const snapshot = await getFirestore(adminApp())
    .collection(collection)
    .doc(id)
    .get();
  return snapshot.data() ?? null;
}

/** Whether the Auth emulator still holds a user `uid` (`auth/user-not-found` → `false`). */
export async function authUserExists(uid: string): Promise<boolean> {
  try {
    await getAuth(adminApp()).getUser(uid);
    return true;
  } catch (error: unknown) {
    if ((error as { code?: unknown }).code === 'auth/user-not-found') {
      return false;
    }
    throw error;
  }
}

/** Whether the bucket still holds the object at `path`. */
export async function storedObjectExists(path: string): Promise<boolean> {
  const [exists] = await getStorage(adminApp())
    .bucket(BUCKET)
    .file(path)
    .exists();
  return exists;
}

/**
 * The `auditAction` of every `auditLog` row about the account `uid`
 * (`targetUserId`), read back through the Admin SDK — what the server
 * FILED for an act on that account (the roles change's
 * `PROFILE_ROLES_CHANGED`, security hardening S-WS-E), in no set order.
 */
export async function readAuditActionsFor(
  uid: string,
): Promise<readonly string[]> {
  const snapshot = await getFirestore(adminApp())
    .collection(Collections.AuditLog)
    .where('targetUserId', '==', uid)
    .get();
  return snapshot.docs.map((doc) => String(doc.get('auditAction')));
}

/**
 * A NEW FULL-REACH RECOMPUTE PASS (staff-analytics-v2 PR 4b, plan item 79):
 * writes `backfillJobs/analyticsRecompute` through the Admin SDK with the
 * body `startAnalyticsRecompute` writes — `barbers` in their sorted order,
 * the full reach on `nowIso`'s shop day — which fires
 * `continueAnalyticsRecomputeOnJobWrite` in the functions emulator. No
 * functions export, no `runJob` change.
 *
 * The caller names the barbers, and names only the catalogue's: a pass over
 * every record there is would also write a year of days for a barber another
 * spec added for a moment. Those days outlive the record: no report reads
 * them (`loadAnalyticsDays` asks for the scope's barbers alone), but writing
 * them lengthens the pass.
 */
export async function startAnalyticsRecompute(
  nowIso: string,
  barbers: readonly string[],
): Promise<void> {
  const db = getFirestore(adminApp());
  const barberIds = barbers.map((id) => BarberId.of(id)).sort();
  const nowUtcMs = sure(ZonedTimeSystem.parseOffsetIso(nowIso), 'now');
  const today = ZonedTimeSystem.shopNow(nowUtcMs, SHOP_TIME_ZONE).localDate;
  const extent = AnalyticsRecomputeJobSystem.extentOf(
    null,
    today,
    null,
    barberIds,
  );
  const { id, ...body } = AnalyticsRecomputeJobSystem.start(extent, nowUtcMs);
  await db.collection(Collections.BackfillJobs).doc(id).set(body);
}

/** Waits for the pass to record `jobFinishedAtUtcMs` — the steps run in the functions emulator. */
export async function waitForAnalyticsRecompute(
  timeoutMs = 120_000,
): Promise<void> {
  const ref = getFirestore(adminApp())
    .collection(Collections.BackfillJobs)
    .doc(ANALYTICS_RECOMPUTE_DOC);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const snapshot = await ref.get();
    const job = snapshot.data();
    if (job !== undefined && job['jobFinishedAtUtcMs'] !== null) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('e2e: the analytics recompute did not finish in time');
}

/**
 * THE DAY DOCUMENT CATCHING UP (staff-analytics-v2 PR 4b): a worked visit
 * seeded on a PAST day is reflected in «Анализи» only once the appointment
 * trigger has rewritten `analyticsDays/{barberId}__{localDate}` (the read
 * path takes a past day's figures from its document, under the flag). A
 * spec that seeds a past day and then reads the report waits here until the
 * document's stamp is later than the seed; a live day (today, yesterday) has
 * no document and is read from its visits, so nothing is waited for.
 */
export async function waitForAnalyticsDay(
  barberId: string,
  localDate: string,
  seededAtUtcMs: number,
  timeoutMs = 60_000,
): Promise<void> {
  const today = suiteDay();
  if (LocalDate.daysBetween(localDate as LocalDate, today) < 2) return;
  const ref = getFirestore(adminApp())
    .collection(Collections.AnalyticsDays)
    .doc(`${barberId}__${localDate}`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const day = (await ref.get()).data();
    if (
      day !== undefined &&
      typeof day['dayComputedAtUtcMs'] === 'number' &&
      day['dayComputedAtUtcMs'] >= seededAtUtcMs
    ) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(
    `e2e: the day document ${barberId}__${localDate} did not catch up with the seed`,
  );
}
