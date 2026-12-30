import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestContext,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  type Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AccountLifecycle,
  AccountStatus,
  Actor,
  BlockReason,
  ParsedIdentifier,
  RegistrationState,
  Role,
  SystemSource,
} from '@creativo/domains/identity/components';
import {
  AuditAction,
  AuditContext,
  AuditTargetRef,
  ErasureLifecycle,
} from '@creativo/domains/governance/components';
import {
  BadgeCategoryKind,
  Combinability,
  CouponExpiryRule,
  CouponOccasion,
  CouponStatus,
  CouponValue,
  GrantCapacityTerms,
  GrantExpiryTerms,
  GrantLifecycle,
  HeadRole,
  JournalEffect,
  JournalFeed,
  JournalVisibility,
  SeasonKind,
  StreakRule,
  StreakRuleDirection,
  StreakRuleParameter,
  StreakTransition,
  VoucherCode,
  VoucherLifecycle,
} from '@creativo/domains/loyalty/components';
import {
  BarberStatus,
  StaffPermissions,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  CustomerOrigin,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import {
  DayWindows,
  ExceptionEffectRule,
  LocationStatus,
} from '@creativo/domains/scheduling/components';
import {
  E164,
  Email,
  MinuteRange,
  RichText,
} from '@creativo/domains/foundation/components';
import {
  EnrollmentStatus,
  PositionStatus,
} from '@creativo/domains/marketing/components';
import {
  NotificationPayload,
  NotificationTopic,
} from '@creativo/domains/notifications/components';
import {
  PhotoOrigin,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import { WaitlistLifecycle } from '@creativo/domains/waitlist/components';
import { WriteProvenance } from '@creativo/domains/contracts/components';
import type {
  AppointmentNote,
  AppointmentPhoto,
  ClientMoneyRecord,
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import type { AuditEntry } from '@creativo/domains/governance/entities';
import type { Barber } from '@creativo/domains/team/entities';
import type { BarberLeadTimeSample } from '@creativo/domains/analytics/entities';
import type {
  BarberSchedule,
  ScheduleException,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';
import type {
  Coupon,
  CouponGrant,
  GiftVoucher,
  JournalEntry,
  LoyaltyAccount,
  StreakDefinition,
  StreakDefinitionVersion,
} from '@creativo/domains/loyalty/entities';
import type { InboxNotification } from '@creativo/domains/notifications/entities';
import type {
  Service,
  ServiceCategory,
} from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import {
  AppointmentId,
  AuditResourceId,
  BarberId,
  CouponId,
  Currency,
  JournalEntryId,
  LocationId,
  PublishRequestId,
  ServiceCategoryId,
  StreakDefinitionVersionId,
  UserId,
  UtcEpochMs,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { RegistrationSystem } from '@creativo/domains/identity/systems';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import {
  appointmentFixture,
  cents,
  minuteCount,
} from '@creativo/domains/booking/testing';
import {
  bodyOf,
  FIXTURE_TIME_ZONE,
  customerOf,
  endMinute,
  localDate,
  minute,
  textFixture,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import {
  courseOf,
  positionOf,
  shopEventOf,
} from '@creativo/domains/marketing/testing';
import {
  streakDefinitionFixture,
  streakDefinitionVersionFixture,
} from '@creativo/domains/loyalty/testing';
import { createEmulatorTestEnv } from './emulator-test-env';

/** The login phone and the e-mail of the accounts below. */
const IVAN_PHONE = E164.of('+359888123456');
const IVAN_EMAIL = Email.of('ivan@example.com');

/**
 * A registered `users/{uid}` document — the flat `User` (`@creativo/domains/<owner>/entities`)
 * minus its `id`, field for field what `completeRegistration` sets
 * (`REGISTERED`, `ACTIVE`, the search keys `SearchFieldsSystem` derives) —
 * so a rule that admits an edit of this shape admits the real save, and a
 * refusal is about the field under test, not a fixture that drifted.
 * `overrides` replace root keys verbatim (a block passes its variant keys).
 */
function registeredUser(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const body = {
    registrationState: RegistrationState.Registered,
    phone: IVAN_PHONE,
    firstName: 'Ivan',
    lastName: 'Petrov',
    roles: [Role.Client],
    ...AccountLifecycle.active(),
    email: IVAN_EMAIL,
    birthDate: null,
    profileEditedAtUtcMs: null,
    sessionRevision: null,
    ...SearchFieldsSystem.searchFields(
      'Ivan',
      'Petrov',
      IVAN_PHONE,
      IVAN_EMAIL,
    ),
    linkedBarberId: null,
  } satisfies Omit<User, 'id'>;
  return { ...body, ...overrides };
}

/**
 * The `PROVISIONED` stub `verifyOtp` creates on a first phone sign-in —
 * `RegistrationSystem.provision`'s entity, as its document: the path its id
 * names and the body minus `id` (every key present, the login phone only,
 * names and birth date `null`, `roles: []`, no search keys). Its
 * `firstName: null` fails the rules' registered test exactly as an absent
 * key would.
 */
function provisionedStub(uid: string): {
  readonly path: string;
  readonly body: Omit<User, 'id'>;
} {
  const { id, ...body } = RegistrationSystem.provision(
    UserId.of(uid),
    ParsedIdentifier.phone(IVAN_PHONE),
  );
  return { path: `users/${id}`, body };
}

/** A block the server wrote — `AccountLifecycle`'s variant keys, at the root. */
const SERVER_BLOCK = AccountLifecycle.block(BlockReason.Manual, null);

/** The client record of an account, derived as the pipelines derive it (D29). */
const recordOf = (uid: string) => customerOf(UserId.of(uid));

/** 2026-09-01 09:00 in Sofia — the instant the flat fixtures below stamp. */
const SEPT_FIRST = utcMs('2026-09-01T09:00:00.000+03:00');

/** The terms the grants below are issued under — one use, no expiry — which a USED grant keeps (OR-13). */
const SINGLE_USE_TERMS: GrantLifecycle.Terms = {
  ...GrantCapacityTerms.singleUse(),
  ...GrantExpiryTerms.none(),
};

/**
 * A coupon grant as `couponGrants/{id}` stores it (`CouponGrant`, flip 1):
 * the record it rewards, the account that may read it, the value it was
 * granted at and its lifecycle — every field at the root.
 */
function grantBody(
  holder: string | null,
  lifecycle: GrantLifecycle = GrantLifecycle.active(
    GrantCapacityTerms.singleUse(),
    GrantExpiryTerms.none(),
  ),
): Omit<CouponGrant, 'id'> {
  return {
    customerId: recordOf(holder ?? 'walk-in'),
    holderUserId: holder === null ? null : UserId.of(holder),
    couponId: CouponId.of('coupon-1'),
    grantedAtUtcMs: SEPT_FIRST,
    ...unwrapOk(CouponValue.percentOff(20)),
    ...lifecycle,
  } satisfies Omit<CouponGrant, 'id'>;
}

/** A gift voucher as `giftVouchers/{id}` stores it (`GiftVoucher`, flip 1). */
function voucherBody(
  holder: string | null,
  code: string,
  balance = 2500,
): Omit<GiftVoucher, 'id'> {
  return {
    code: VoucherCode.of(code),
    initialValueCents: cents(5000),
    balanceCents: cents(balance),
    currency: Currency.EUR,
    issuedAtUtcMs: SEPT_FIRST,
    expiresAtUtcMs: null,
    expiresLocalDate: null,
    issuedToCustomerId: holder === null ? null : recordOf(holder),
    holderUserId: holder === null ? null : UserId.of(holder),
    ...VoucherLifecycle.active(),
  } satisfies Omit<GiftVoucher, 'id'>;
}

/**
 * A client's statistics, trimmed: rules check who, never the shape — but
 * every key a flat `ClientStatsRecord` key, keyed by the client RECORD.
 */
function statsBody(uid: string): Partial<Omit<ClientStatsRecord, 'id'>> {
  return {
    customerId: recordOf(uid),
    lifetimeVisitsCompleted: 23,
    lifetimeNoShows: 1,
    lifetimeLateCancels: 0,
    lifetimeClientCancels: 2,
    avgCadenceDays: 28,
    version: 4,
    updatedAtUtcMs: SEPT_FIRST,
  } satisfies Partial<Omit<ClientStatsRecord, 'id'>>;
}

/** The staff-only spend beside them (`ClientMoneyRecord`, `lifetimeSpendCents` + `currency`). */
function moneyBody(uid: string, spent: number): Omit<ClientMoneyRecord, 'id'> {
  return {
    customerId: recordOf(uid),
    lifetimeSpendCents: cents(spent),
    currency: Currency.EUR,
    version: 4,
    updatedAtUtcMs: SEPT_FIRST,
  } satisfies Omit<ClientMoneyRecord, 'id'>;
}

/** `body` with one root key dropped — a document missing a key its entity declares. */
function withoutKey(
  body: Record<string, unknown>,
  key: string,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(body).filter(([name]) => name !== key),
  );
}

/**
 * The whole body a catalogue manager's save writes for each programs
 * collection (`programsPorts` → `saveBody`): the `@creativo/domains/<owner>/testing` fixtures
 * `programs.adapter.integration.spec.ts` saves, every optional `null`
 * (pass E, E-15 — the shape the rules admit).
 */
const POSITION_BODY = bodyOf(positionOf('doc-3'));
const COURSE_BODY = bodyOf(courseOf('doc-3'));
const EVENT_BODY = bodyOf(shopEventOf('doc-3'));

/**
 * The same three with every optional filled and every tag moved off its
 * default — the non-`null` branch of each check: a location list, a starts
 * label, an event at a shop at the day's last minute (1439).
 */
const FILLED_POSITION_BODY = bodyOf(
  positionOf('doc-4', {
    locationIds: [LocationId.of('loc-center')],
    positionStatus: PositionStatus.Closed,
    contacts: [
      { contactMethod: 'LINK', contactValue: 'https://example.test/apply' },
    ],
    sortOrder: 3,
  }),
);
const FILLED_COURSE_BODY = bodyOf(
  courseOf('doc-4', {
    enrollmentStatus: EnrollmentStatus.Upcoming,
    startsLabel: textFixture('Spring 2027', 'Пролет 2027'),
    contacts: [
      { contactMethod: 'LINK', contactValue: 'https://example.test/course' },
    ],
    sortOrder: 2,
  }),
);
const FILLED_EVENT_BODY = bodyOf(
  shopEventOf('doc-4', {
    startMinutes: minute(1439),
    locationId: LocationId.of('loc-center'),
    contacts: [
      { contactMethod: 'LINK', contactValue: 'https://example.test/rsvp' },
    ],
    sortOrder: 1,
  }),
);

/** Each programs collection: its saved body, and that body with every optional filled. */
const PROGRAMS: ReadonlyArray<
  readonly [string, Record<string, unknown>, Record<string, unknown>]
> = [
  ['positions', POSITION_BODY, FILLED_POSITION_BODY],
  ['courses', COURSE_BODY, FILLED_COURSE_BODY],
  ['events', EVENT_BODY, FILLED_EVENT_BODY],
];

/**
 * The catalogue, the roster and the settings as their documents store them,
 * trimmed: no client writes them since pass E (DEP-6), so these rules check
 * who, never the shape — but every key is a flat root key of its entity.
 */
const CATEGORY_BODY = {
  name: textFixture('Haircuts', 'Подстригване'),
  sortOrder: 1,
} satisfies Omit<ServiceCategory, 'id'>;

const SERVICE_BODY = {
  name: textFixture('Haircut', 'Подстригване'),
  categoryId: ServiceCategoryId.of('cat-1'),
  serviceStatus: ServiceStatus.Active,
  sortOrder: 1,
} satisfies Partial<Omit<Service, 'id'>>;

const BARBER_BODY = {
  name: textFixture('Ivan', 'Иван'),
  locationIds: [LocationId.of('loc-center')],
  barberStatus: BarberStatus.Public,
  sortOrder: 1,
} satisfies Partial<Omit<Barber, 'id'>>;

const LOCATION_BODY = {
  name: textFixture('Center', 'Център'),
  locationStatus: LocationStatus.Active,
  sortOrder: 1,
} satisfies Partial<Omit<ShopLocation, 'id'>>;

const SCHEDULE_BODY = {
  turnaroundMinutes: minuteCount(10),
  versions: [],
  writeOperationId: null,
} satisfies Omit<BarberSchedule, 'id'>;

/** Who `isCatalogManager()` admits — the catalogue's writers until pass E. */
const CATALOGUE_ROLES = ['content_manager', 'admin', 'sysadmin'] as const;
/** Who works the book — the roster's writers until pass E, a day exception's until team onboarding O4. */
const ROSTER_ROLES = ['barber', 'receptionist', 'admin', 'sysadmin'] as const;

describe('firestore.rules', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await createEmulatorTestEnv('demo-firestore-rules');
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  /** A signed-in caller whose ID token carries exactly these role claims. */
  function signedIn(uid: string, ...roles: string[]): RulesTestContext {
    return testEnv.authenticatedContext(uid, { roles });
  }

  // A second operational role must never opt support into shop edits.
  const supportSessions = (uid: string) => [
    signedIn(uid, Role.Sysadmin),
    signedIn(
      uid,
      Role.Sysadmin,
      Role.Barber,
      Role.Receptionist,
      Role.ContentManager,
    ),
  ];

  async function seed(
    path: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), path), data);
    });
  }

  /**
   * `appointments/{id}` for each id, as the callables write it (rules off —
   * appointments are callable-only): the visit a note or a photo must name
   * (S-DEP-5, PF-2, open to attachments), so a case about the author,
   * the stamp or the role is refused for that reason only.
   */
  async function seedAppointments(...ids: string[]): Promise<void> {
    for (const id of ids) {
      await seed(`appointments/${id}`, bodyOf(appointmentFixture()));
    }
  }

  /**
   * THE ONE READ OF THE EMULATOR'S CLOCK (audit hardening RU-18): the
   * stamp window (`stampInWindow`, ±300 s) judges `request.time` — the
   * emulator's own clock, which no spec can pin — so a stamp under test is
   * built from what the emulator answers for "now": a `serverTimestamp()`
   * written (rules off) to a probe document and read back, the probe then
   * removed. Read immediately before each write it times; every offset in
   * the cases below is a margin of at least 60 s around the 300 s edge.
   */
  async function emulatorNowMs(): Promise<UtcEpochMs> {
    // Assigned inside the callback: typed wide so the check below is real.
    let at = null as number | null;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const probe = doc(ctx.firestore(), 'clockProbes/now');
      await setDoc(probe, { at: serverTimestamp() });
      const read = (await getDoc(probe)).get('at') as Timestamp;
      at = read.toMillis();
      await deleteDoc(probe);
    });
    if (at === null) throw new Error('emulatorNowMs: the probe read nothing');
    return unwrapOk(UtcEpochMs.of(at));
  }

  /** `now` moved by `seconds` — a stamp that far from the emulator's clock. */
  const shifted = (now: UtcEpochMs, seconds: number): UtcEpochMs =>
    UtcEpochMs.plusMs(now, seconds * 1000);

  describe('users/{uid} — owner-only', () => {
    it('enforces the signed revision after a transfer on ownership, staff access and read-as', async () => {
      const uid = 'changed-user';
      const sessionRevision = 'new-proof';
      await seed(`users/${uid}`, registeredUser({ sessionRevision }));
      await seedAppointments('a-1');
      for (const token of [{}, { sessionRevision: 'old-proof' }]) {
        const old = testEnv
          .authenticatedContext(uid, { roles: [Role.Admin], ...token })
          .firestore();
        await assertFails(getDoc(doc(old, 'users', uid)));
        await assertFails(getDoc(doc(old, 'appointments', 'a-1')));
      }
      const current = testEnv
        .authenticatedContext(uid, { roles: [Role.Admin], sessionRevision })
        .firestore();
      await assertSucceeds(getDoc(doc(current, 'users', uid)));
      await assertSucceeds(getDoc(doc(current, 'appointments', 'a-1')));
      await assertFails(
        updateDoc(doc(current, 'users', uid), { sessionRevision: null }),
      );
      const readAs = {
        roles: [Role.Admin],
        imp: 'read-1',
        impScope: 'READ',
        impBy: uid,
        impExp: 4_000_000_000_000,
      };
      const stale = testEnv.authenticatedContext('target', readAs);
      await assertFails(getDoc(doc(stale.firestore(), 'appointments', 'a-1')));
      const fresh = testEnv.authenticatedContext('target', {
        ...readAs,
        impByRevision: sessionRevision,
      });
      await assertSucceeds(
        getDoc(doc(fresh.firestore(), 'appointments', 'a-1')),
      );
    });

    it('lets a signed-in user read their own doc', async () => {
      const uid = 'user-1';
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', uid), registeredUser());
      });
      const alice = testEnv.authenticatedContext(uid);
      await assertSucceeds(getDoc(doc(alice.firestore(), 'users', uid)));
    });

    it('denies a signed-in user reading someone else’s doc', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'user-1'), registeredUser());
      });
      const bob = testEnv.authenticatedContext('user-2');
      await assertFails(getDoc(doc(bob.firestore(), 'users', 'user-1')));
    });

    it('denies an anonymous (unauthenticated) read', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'user-1'), registeredUser());
      });
      const anon = testEnv.unauthenticatedContext();
      await assertFails(getDoc(doc(anon.firestore(), 'users', 'user-1')));
    });

    it('lets the front desk read any client profile', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'users', 'user-1'), registeredUser());
      });
      const receptionist = testEnv.authenticatedContext('staff-1', {
        roles: ['receptionist'],
      });
      await assertSucceeds(
        getDoc(doc(receptionist.firestore(), 'users', 'user-1')),
      );
    });

    it('denies self-registration with a non-client role', async () => {
      const uid = 'user-4';
      const alice = testEnv.authenticatedContext(uid);
      await assertFails(
        setDoc(doc(alice.firestore(), 'users', uid), { roles: ['admin'] }),
      );
    });

    it('denies a client self-granting an extra role via update', async () => {
      const uid = 'user-5';
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), 'users', uid),
          registeredUser({ firstName: 'Alice' }),
        );
      });
      const alice = testEnv.authenticatedContext(uid);
      await assertFails(
        updateDoc(doc(alice.firestore(), 'users', uid), {
          roles: ['client', 'admin'],
        }),
      );
    });

    // Phase 4a 4A-3 (3): the owner's direct update closed with the
    // `updateProfile` callable — every users write is the Admin SDK's.
    it('refuses a client updating their own first name — `updateProfile` is the one door', async () => {
      const uid = 'user-6';
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), 'users', uid),
          registeredUser({ firstName: 'Alice' }),
        );
      });
      const alice = testEnv.authenticatedContext(uid);
      await assertFails(
        updateDoc(doc(alice.firestore(), 'users', uid), {
          firstName: 'Alicia',
        }),
      );
    });
  });

  // ── client details P0: FIX 1, 2, 3, 5 and the client's statistics ─────

  describe('users/{uid} — who may GET a profile (FIX 5)', () => {
    beforeEach(async () => {
      await seed('users/client-1', registeredUser());
      await seed(
        'users/copy-1',
        registeredUser({ roles: ['content_manager'] }),
      );
    });

    it('lets the owner and a barber read the profile — the barber sees who is in the chair', async () => {
      await assertSucceeds(
        getDoc(doc(signedIn('client-1').firestore(), 'users', 'client-1')),
      );
      await assertSucceeds(
        getDoc(
          doc(signedIn('staff-1', 'barber').firestore(), 'users', 'client-1'),
        ),
      );
    });

    it("refuses a content manager another user's profile, and still lets them read their own", async () => {
      const copy = signedIn('copy-1', 'content_manager');
      await assertFails(getDoc(doc(copy.firestore(), 'users', 'client-1')));
      await assertSucceeds(getDoc(doc(copy.firestore(), 'users', 'copy-1')));
    });

    it('keeps LISTING to the front desk: a barber is refused, a receptionist admitted', async () => {
      await assertFails(
        getDocs(collection(signedIn('staff-1', 'barber').firestore(), 'users')),
      );
      await assertSucceeds(
        getDocs(
          collection(signedIn('staff-2', 'receptionist').firestore(), 'users'),
        ),
      );
    });
  });

  /**
   * FIX 2's allowlist is gone with the write it guarded (Phase 4a 4A-3 (3)):
   * the owner's names and birth date move only through `updateProfile`. The
   * cases the allowlist admitted are DENIED now; the ones it refused stay
   * refused.
   */
  describe('users/{uid} — the owner writes nothing directly (FIX 2 → 4A-3 (3))', () => {
    const uid = 'client-1';

    beforeEach(async () => {
      await seed(`users/${uid}`, registeredUser());
    });

    it('refuses the owner changing their names, birth date and the search keys in one write', async () => {
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          firstName: 'Ivo',
          lastName: 'Ivanov',
          birthDate: '1990-05-01',
          searchName: 'ivo ivanov',
          searchPrefixes: ['i', 'iv', 'ivo', 'iva', 'ivan', 'ivano', 'ivanov'],
        }),
      );
    });

    it.each<[string, unknown]>([
      ['roles', ['client', 'admin']],
      ['accountStatus', AccountStatus.Blocked],
      ['phone', '+359888000000'],
      ['email', 'someone-else@example.com'],
      // A key no one has allowlisted yet — the field a later phase adds is
      // closed the day it lands, which is the whole point of FIX 2.
      ['loyaltyTier', 'gold'],
    ])('refuses the owner writing %s', async (field, value) => {
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          [field]: value,
        }),
      );
    });

    it('refuses a name edit that smuggles a phone change into the same write', async () => {
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          firstName: 'Ivo',
          phone: '+359888000000',
        }),
      );
    });

    it('refuses the owner lifting a status the server wrote', async () => {
      await seed(`users/${uid}`, registeredUser(SERVER_BLOCK));
      // The whole transition: the active tag, the block's keys deleted.
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          ...AccountLifecycle.unblock(),
          blockReason: deleteField(),
          blockedUntilUtcMs: deleteField(),
        }),
      );
    });

    it("refuses the owner's name save, and leaves the server-written document as it was", async () => {
      const serverBlock = AccountLifecycle.block(
        BlockReason.Manual,
        utcMs('2026-10-12T00:00:00.000+03:00'),
      );
      await seed(`users/${uid}`, registeredUser(serverBlock));

      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          firstName: 'Ivo',
          searchName: 'ivo petrov',
        }),
      );

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const snapshot = await getDoc(doc(ctx.firestore(), 'users', uid));
        expect(snapshot.data()?.['firstName']).toBe('Ivan');
        expect(snapshot.data()).toMatchObject(serverBlock);
      });
    });

    it('refuses a whole-document save of the owner’s own profile', async () => {
      await seed(`users/${uid}`, registeredUser(SERVER_BLOCK));
      await assertFails(
        setDoc(
          doc(signedIn(uid).firestore(), 'users', uid),
          registeredUser({ firstName: 'Ivo' }),
        ),
      );
    });
  });

  describe('users/{uid} — no client-side admin write (FIX 3)', () => {
    beforeEach(async () => {
      await seed('users/client-1', registeredUser());
    });

    it.each(['admin', 'sysadmin'])(
      "refuses a %s writing another user's roles, status or names from the client SDK",
      async (role) => {
        const actor = signedIn('staff-1', role);
        const target = doc(actor.firestore(), 'users', 'client-1');
        await assertFails(updateDoc(target, { roles: ['client', 'barber'] }));
        await assertFails(updateDoc(target, { ...SERVER_BLOCK }));
        await assertFails(updateDoc(target, { firstName: 'Forged' }));
      },
    );

    it('refuses an admin widening their own roles through the owner path', async () => {
      await seed('users/staff-1', registeredUser({ roles: ['admin'] }));
      await assertFails(
        updateDoc(
          doc(signedIn('staff-1', 'admin').firestore(), 'users', 'staff-1'),
          {
            roles: ['admin', 'sysadmin'],
          },
        ),
      );
    });
  });

  /**
   * Registration is the `completeRegistration` callable on the Admin SDK,
   * and `verifyOtp` creates the provisioned stub before it — no client
   * creates this document, not even the plainest active `client` profile.
   */
  describe('users/{uid} — no client creates a profile', () => {
    it.each<[string, Record<string, unknown>]>([
      ['the full profile document', registeredUser()],
      ['a bare client role', { roles: ['client'] }],
      ['the contact-only stub', provisionedStub('user-10').body],
    ])('refuses the owner creating %s', async (_, data) => {
      await assertFails(
        setDoc(doc(signedIn('user-10').firestore(), 'users', 'user-10'), data),
      );
    });

    it('refuses the front desk and an admin creating one for someone else', async () => {
      for (const role of ['receptionist', 'admin', 'sysadmin']) {
        await assertFails(
          setDoc(
            doc(signedIn('staff-1', role).firestore(), 'users', 'user-11'),
            registeredUser(),
          ),
        );
      }
    });
  });

  /**
   * The owner's name edit needs a STORED first name. The rules read a
   * non-blank `firstName` as "registration completed", so an onboarding
   * user writing one onto `verifyOtp`'s stub (`firstName: null`) would
   * register themselves past `completeRegistration`.
   */
  describe('users/{uid} — only a registered owner edits their names', () => {
    const uid = 'client-2';
    const stub = provisionedStub(uid);

    it('refuses the owner of a contact-only stub adding a first and last name', async () => {
      await seed(stub.path, stub.body);
      const owner = doc(signedIn(uid).firestore(), 'users', uid);

      await assertFails(
        updateDoc(owner, {
          firstName: 'Ivan',
          lastName: 'Petrov',
          searchName: 'ivan petrov',
          searchPrefixes: ['i', 'iv', 'iva', 'ivan'],
        }),
      );
      await assertFails(updateDoc(owner, { firstName: 'Ivan' }));
      await assertFails(updateDoc(owner, { lastName: 'Petrov' }));
    });

    it('refuses the owner filling in a blank stored first name', async () => {
      await seed(stub.path, { ...stub.body, firstName: '  ', lastName: '' });
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          firstName: 'Ivan',
        }),
      );
    });

    it('leaves the stub exactly as the server wrote it', async () => {
      await seed(stub.path, stub.body);
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          firstName: 'Ivan',
        }),
      );

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const snapshot = await getDoc(doc(ctx.firestore(), 'users', uid));
        expect(snapshot.data()).toEqual(stub.body);
      });
    });

    it('refuses a registered owner’s name edit too — the callable is the one door', async () => {
      await seed(`users/${uid}`, registeredUser());
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), {
          firstName: 'Ivo',
          lastName: 'Ivanov',
          searchName: 'ivo ivanov',
          searchPrefixes: ['i', 'iv', 'ivo', 'iva', 'ivan', 'ivano', 'ivanov'],
        }),
      );
    });
  });

  /**
   * A blanked first name reads as UNregistered server-side, which would
   * send the owner back through `completeRegistration`. The values the old
   * allowlist judged are `updateProfile`'s to judge now
   * (`ProfileEditSystem.decide`); the rules refuse every one of them,
   * well-formed or not.
   */
  describe('users/{uid} — the owner cannot unregister themselves', () => {
    const uid = 'client-3';

    beforeEach(async () => {
      await seed(`users/${uid}`, registeredUser());
    });

    it.each<[string, Record<string, unknown>]>([
      ['a blank first name', { firstName: '' }],
      ['a whitespace first name', { firstName: '   ' }],
      ['a one-letter first name', { firstName: 'I' }],
      ['a first name that is not a string', { firstName: 42 }],
      ['a deleted first name', { firstName: deleteField() }],
      ['a blank last name', { lastName: ' ' }],
      ['a one-letter last name', { lastName: 'P' }],
      ['a deleted last name', { lastName: deleteField() }],
      ['a birth date that is not a calendar date', { birthDate: '01.05.1990' }],
      ['a birth date that is not a string', { birthDate: 19900501 }],
      ['search keys of the wrong type', { searchPrefixes: 'ivan' }],
    ])('refuses %s', async (_label, patch) => {
      await assertFails(
        updateDoc(doc(signedIn(uid).firestore(), 'users', uid), patch),
      );
    });

    it.each<[string, Record<string, unknown>]>([
      ['a two-letter first name', { firstName: 'Iv' }],
      ['a cleared birth date', { birthDate: null }],
      ['an ISO birth date', { birthDate: '1990-05-01' }],
    ])(
      'refuses %s as well — a well-formed value is the callable’s',
      async (_label, patch) => {
        await assertFails(
          updateDoc(doc(signedIn(uid).firestore(), 'users', uid), patch),
        );
      },
    );
  });

  describe('programs (positions/courses/events) — public read, content-manager write', () => {
    it.each(['positions', 'courses', 'events'])(
      'lets an anonymous, unauthenticated visitor read %s',
      async (collectionName) => {
        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          await setDoc(doc(ctx.firestore(), collectionName, 'doc-1'), {
            title: { en: 'Title', bg: 'Заглавие' },
          });
        });
        const anon = testEnv.unauthenticatedContext();
        await assertSucceeds(
          getDoc(doc(anon.firestore(), collectionName, 'doc-1')),
        );
      },
    );

    it.each(['positions', 'courses', 'events'])(
      'denies a plain client from writing %s',
      async (collectionName) => {
        const client = testEnv.authenticatedContext('client-1', {
          roles: ['client'],
        });
        await assertFails(
          setDoc(doc(client.firestore(), collectionName, 'doc-2'), {
            title: { en: 'Title', bg: 'Заглавие' },
          }),
        );
      },
    );

    // DEP-7 (pass E, E-15): the write is the entity body the live writer
    // saves — a `{ title }`-only body is refused by the shape check now.
    it.each(PROGRAMS)(
      'lets a content_manager write %s',
      async (collectionName, body) => {
        const manager = testEnv.authenticatedContext('manager-1', {
          roles: ['content_manager'],
        });
        await assertSucceeds(
          setDoc(doc(manager.firestore(), collectionName, 'doc-3'), body),
        );
      },
    );

    it.each(PROGRAMS)(
      'lets shop administrators replace a stored %s even with a support role, and keeps support read-only',
      async (collectionName, body, filled) => {
        // The filled event is at `loc-center`, and an event's shop must
        // exist (OR-37) — so the shop is seeded first.
        await seed('locations/loc-center', LOCATION_BODY);
        await seed(`${collectionName}/doc-4`, body);
        for (const support of supportSessions('support')) {
          const db = support.firestore();
          await assertSucceeds(getDoc(doc(db, collectionName, 'doc-4')));
          await assertFails(setDoc(doc(db, collectionName, 'doc-new'), filled));
          await assertFails(setDoc(doc(db, collectionName, 'doc-4'), filled));
        }
        for (const admin of [
          signedIn('admin', Role.Admin),
          signedIn('both', Role.Admin, Role.Sysadmin),
        ]) {
          await assertSucceeds(
            setDoc(doc(admin.firestore(), collectionName, 'doc-4'), filled),
          );
        }
      },
    );

    /**
     * Each malformed body differs from its valid fixture in ONE way. The
     * same manager first writes the valid body (so the refusal is the
     * shape's, never the role's), then is refused the malformed one both as
     * a create and as an update over the stored valid document.
     */
    const position = (change: Record<string, unknown>) =>
      ['positions', POSITION_BODY, { ...POSITION_BODY, ...change }] as const;
    const course = (change: Record<string, unknown>) =>
      ['courses', COURSE_BODY, { ...COURSE_BODY, ...change }] as const;
    const event = (change: Record<string, unknown>) =>
      ['events', EVENT_BODY, { ...EVENT_BODY, ...change }] as const;
    it.each<
      readonly [
        string,
        string,
        Record<string, unknown>,
        Record<string, unknown>,
      ]
    >([
      ['a key its entity does not declare', ...position({ featured: true })],
      [
        'a zone field — the zone is the location’s (Law 7.2)',
        ...event({ timeZone: FIXTURE_TIME_ZONE }),
      ],
      [
        'a missing key — startsLabel absent, not null',
        'courses',
        COURSE_BODY,
        withoutKey(COURSE_BODY, 'startsLabel'),
      ],
      [
        'a position tag outside PositionStatus',
        ...position({ positionStatus: 'open' }),
      ],
      [
        'a workplace tag outside WorkplaceMode',
        ...position({ workplaceMode: 'remote' }),
      ],
      [
        'a remote role that names a shop',
        ...position({ workplaceMode: 'REMOTE', locationIds: ['loc-center'] }),
      ],
      [
        'a missing key — workplaceMode absent',
        'positions',
        POSITION_BODY,
        withoutKey(POSITION_BODY, 'workplaceMode'),
      ],
      [
        'an enrollment tag outside EnrollmentStatus',
        ...course({ enrollmentStatus: 'PAUSED' }),
      ],
      [
        'a title without en',
        ...event({ title: { bg: 'Ден на отворените столове' } }),
      ],
      [
        'a summary with an empty locale',
        ...position({ summary: { bg: 'Пълен работен ден', en: '' } }),
      ],
      [
        'a starts label with a third locale',
        ...course({
          startsLabel: { bg: 'Пролет', en: 'Spring', de: 'Frühling' },
        }),
      ],
      ['a startMinutes of 1440', ...event({ startMinutes: 1440 })],
      ['a startMinutes that is no integer', ...event({ startMinutes: 1140.5 })],
      [
        'a localDate not spelled YYYY-MM-DD',
        ...event({ localDate: '5.10.2026' }),
      ],
      [
        'a utcEpochMs that is no integer',
        ...event({ utcEpochMs: String(shopEventOf('doc-3').utcEpochMs) }),
      ],
      ['a locationId holding a slash', ...event({ locationId: 'loc/center' })],
      [
        'locationIds that are no list',
        ...position({ locationIds: 'loc-center' }),
      ],
      ['contacts that are no list', ...course({ contacts: null })],
      [
        'a contact tag outside ContactMethod',
        ...course({
          contacts: [{ contactMethod: 'FAX', contactValue: '+35929800000' }],
        }),
      ],
      [
        'a contact with an empty value',
        ...position({
          contacts: [{ contactMethod: 'EMAIL', contactValue: '' }],
        }),
      ],
      [
        'a contact with a key of its own',
        ...event({
          contacts: [
            { contactMethod: 'LINK', contactValue: 'https://x.test', note: 1 },
          ],
        }),
      ],
      [
        'more contacts than there are methods',
        ...position({
          contacts: [1, 2, 3, 4, 5].map((n) => ({
            contactMethod: 'LINK',
            contactValue: `https://x.test/${n}`,
          })),
        }),
      ],
      ['a string sortOrder', ...course({ sortOrder: '0' })],
      ['a negative sortOrder', ...position({ sortOrder: -1 })],
    ])(
      'refuses a content_manager %s (%s)',
      async (_shape, collectionName, valid, malformed) => {
        const db = signedIn('manager-1', 'content_manager').firestore();
        await assertSucceeds(setDoc(doc(db, collectionName, 'doc-ok'), valid));

        await assertFails(
          setDoc(doc(db, collectionName, 'doc-bad'), malformed),
        );
        await assertFails(setDoc(doc(db, collectionName, 'doc-ok'), malformed));
      },
    );

    it.each(PROGRAMS)(
      'refuses every delete of %s — the content_manager’s and the admin pair’s (no client deletes one)',
      async (collectionName, body) => {
        await seed(`${collectionName}/doc-1`, body);
        for (const role of CATALOGUE_ROLES) {
          await assertFails(
            deleteDoc(
              doc(
                signedIn(`actor-${role}`, role).firestore(),
                collectionName,
                'doc-1',
              ),
            ),
          );
        }
        await assertSucceeds(
          getDoc(
            doc(
              testEnv.unauthenticatedContext().firestore(),
              collectionName,
              'doc-1',
            ),
          ),
        );
      },
    );

    it.each(PROGRAMS)(
      'refuses a whole, valid %s to everyone but a catalogue manager — the role, not the shape',
      async (collectionName, body) => {
        const outsiders = [
          signedIn('client-1', 'client'),
          signedIn('staff-1', 'barber'),
          signedIn('desk-1', 'receptionist'),
          testEnv.unauthenticatedContext(),
        ];
        for (const outsider of outsiders) {
          await assertFails(
            setDoc(doc(outsider.firestore(), collectionName, 'doc-5'), body),
          );
        }
      },
    );

    // OR-37/OR-38: an event names an existing shop or none — the refusal
    // `ProgramsSystem.zoneOf` answers, repeated by the rules' `exists()`.
    describe('events — the shop an event names must exist (OR-37)', () => {
      const atShop = (locationId: string | null) => ({
        ...EVENT_BODY,
        locationId,
      });

      it('refuses an event naming a shop with no locations document, as a create and as an update', async () => {
        const db = signedIn('manager-1', 'content_manager').firestore();
        await seed('events/doc-ok', EVENT_BODY);

        await assertFails(
          setDoc(doc(db, 'events/doc-new'), atShop('loc-nowhere')),
        );
        await assertFails(
          setDoc(doc(db, 'events/doc-ok'), atShop('loc-nowhere')),
        );
      });

      it('admits an event at no specific shop — `null` is the default shop, no read needed', async () => {
        const db = signedIn('manager-1', 'content_manager').firestore();

        await assertSucceeds(setDoc(doc(db, 'events/doc-new'), atShop(null)));
      });

      it('admits an event at a shop that exists — a hidden one included — and refuses it again once the shop is gone', async () => {
        const db = signedIn('manager-1', 'content_manager').firestore();
        await seed('locations/loc-center', LOCATION_BODY);
        await seed('locations/loc-old', {
          ...LOCATION_BODY,
          locationStatus: LocationStatus.Hidden,
        });

        await assertSucceeds(
          setDoc(doc(db, 'events/doc-new'), atShop('loc-center')),
        );
        // A hidden shop still exists: an edited event keeps it (OR-37).
        await assertSucceeds(
          setDoc(doc(db, 'events/doc-old'), atShop('loc-old')),
        );

        await testEnv.withSecurityRulesDisabled(async (ctx) => {
          await deleteDoc(doc(ctx.firestore(), 'locations/loc-center'));
        });
        await assertFails(
          setDoc(doc(db, 'events/doc-new'), {
            ...atShop('loc-center'),
            sortOrder: 2,
          }),
        );
      });
    });
  });

  describe('the bodies (positionBodies/courseBodies/eventBodies) — public read, the thing’s writers, { body } within the size limit (rich text, 2026-11-27)', () => {
    /** Each body collection, its parent collection and the parent's stored body. */
    const BODIES = [
      ['positionBodies', 'positions', POSITION_BODY],
      ['courseBodies', 'courses', COURSE_BODY],
      ['eventBodies', 'events', EVENT_BODY],
    ] as const;
    const BODY = { body: { en: '# Role\n\nWords.', bg: '# Роля\n\nДуми.' } };
    /** The longest text one language may hold (`RichText.BODY_MAX_CHARS`). */
    const longest = 'я'.repeat(RichText.BODY_MAX_CHARS);

    it.each(BODIES)(
      'lets an anonymous visitor read a %s document',
      async (collectionName) => {
        await seed(`${collectionName}/doc-1`, BODY);
        const anon = testEnv.unauthenticatedContext();
        await assertSucceeds(
          getDoc(doc(anon.firestore(), collectionName, 'doc-1')),
        );
      },
    );

    it.each(BODIES)(
      'reserves %s writes for content editors and shop administrators',
      async (collectionName, parent, parentBody) => {
        await seed(`${parent}/doc-1`, parentBody);
        for (const support of supportSessions('support')) {
          await assertFails(
            setDoc(doc(support.firestore(), collectionName, 'doc-1'), BODY),
          );
        }
        for (const writer of [
          signedIn('editor', Role.ContentManager),
          signedIn('admin', Role.Admin),
          signedIn('both', Role.Admin, Role.Sysadmin),
        ]) {
          await assertSucceeds(
            setDoc(doc(writer.firestore(), collectionName, 'doc-1'), BODY),
          );
        }
        for (const support of supportSessions('support')) {
          const ref = doc(support.firestore(), collectionName, 'doc-1');
          await assertSucceeds(getDoc(ref));
          await assertFails(setDoc(ref, BODY));
          await assertFails(deleteDoc(ref));
        }
        await assertSucceeds(
          setDoc(
            doc(
              signedIn('manager-1', 'content_manager').firestore(),
              collectionName,
              'doc-1',
            ),
            { body: { en: longest, bg: longest } },
          ),
        );
      },
    );

    it.each(BODIES)(
      'refuses a %s document of a thing that does not exist',
      async (collectionName) => {
        const db = signedIn('manager-1', 'content_manager').firestore();
        await assertFails(setDoc(doc(db, collectionName, 'doc-none'), BODY));
      },
    );

    it.each(BODIES)(
      'refuses everyone else a %s write: a visitor, a client, a barber, a receptionist, a read-as session',
      async (collectionName, parent, parentBody) => {
        await seed(`${parent}/doc-1`, parentBody);
        await assertFails(
          setDoc(
            doc(
              testEnv.unauthenticatedContext().firestore(),
              collectionName,
              'doc-1',
            ),
            BODY,
          ),
        );
        for (const role of ['client', 'barber', 'receptionist']) {
          await assertFails(
            setDoc(
              doc(
                signedIn(`actor-${role}`, role).firestore(),
                collectionName,
                'doc-1',
              ),
              BODY,
            ),
          );
        }
        const readAs = testEnv.authenticatedContext('support-1', {
          roles: ['admin'],
          imp: 'imp-1',
        });
        await assertFails(
          setDoc(doc(readAs.firestore(), collectionName, 'doc-1'), BODY),
        );
      },
    );

    it.each([
      [
        'one character over the limit in one language',
        { body: { en: 'Words.', bg: longest + 'я' } },
      ],
      [
        'one character over the limit in the other',
        { body: { en: longest + 'a', bg: 'Думи.' } },
      ],
      ['a language left empty', { body: { en: '', bg: 'Думи.' } }],
      ['a language missing', { body: { bg: 'Думи.' } }],
      ['a third language', { body: { en: 'a', bg: 'б', de: 'c' } }],
      ['a body that is one string', { body: '# Role' }],
      ['a body that is not text', { body: { en: 1, bg: 2 } }],
      ['a field beside the body', { ...BODY, title: 'x' }],
      ['no body at all', {}],
    ])('refuses %s, as a create and as an update', async (_what, malformed) => {
      await seed('positions/doc-1', POSITION_BODY);
      await seed('positions/doc-2', POSITION_BODY);
      await seed('positionBodies/doc-2', BODY);
      const db = signedIn('manager-1', 'content_manager').firestore();

      await assertFails(setDoc(doc(db, 'positionBodies/doc-1'), malformed));
      await assertFails(setDoc(doc(db, 'positionBodies/doc-2'), malformed));
    });

    it.each(BODIES)(
      'lets the thing’s writers remove a %s document, and nobody else',
      async (collectionName, parent, parentBody) => {
        await seed(`${parent}/doc-1`, parentBody);
        for (const role of ['client', 'barber', 'receptionist']) {
          await seed(`${collectionName}/doc-1`, BODY);
          await assertFails(
            deleteDoc(
              doc(
                signedIn(`actor-${role}`, role).firestore(),
                collectionName,
                'doc-1',
              ),
            ),
          );
        }
        await assertFails(
          deleteDoc(
            doc(
              testEnv.unauthenticatedContext().firestore(),
              collectionName,
              'doc-1',
            ),
          ),
        );
        await assertFails(
          deleteDoc(
            doc(
              testEnv
                .authenticatedContext('support-1', {
                  roles: ['admin'],
                  imp: 'imp-1',
                })
                .firestore(),
              collectionName,
              'doc-1',
            ),
          ),
        );
        for (const writer of [
          signedIn('editor', Role.ContentManager),
          signedIn('admin', Role.Admin),
          signedIn('both', Role.Admin, Role.Sysadmin),
        ]) {
          await seed(`${collectionName}/doc-1`, BODY);
          await assertSucceeds(
            deleteDoc(doc(writer.firestore(), collectionName, 'doc-1')),
          );
        }
      },
    );
  });

  describe('server-only collections and unmatched paths', () => {
    // Both identity collections have explicit denies. Retired `rewardPrograms` and a
    // collection no rule names fall through to the default deny.
    it.each([
      'otps',
      'contactTransfers',
      'bookingLinkAttempts',
      'prepaidVouchers',
      'prepaidMovements',
      'prepaidOperations',
      'visitFeedback',
      'feedbackLeads',
      'bookingLinkDays',
      'bookingLinkCredits',
      'waitlistOutcomes',
      'rewardPrograms',
      'noSuchCollection',
    ])('denies every client read/write on %s', async (collectionName) => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), collectionName, 'doc-1'), {
          any: 'value',
        });
      });
      const admin = testEnv.authenticatedContext('admin-1', {
        roles: ['admin'],
      });
      await assertFails(
        getDoc(doc(admin.firestore(), collectionName, 'doc-1')),
      );
      await assertFails(
        setDoc(doc(admin.firestore(), collectionName, 'doc-2'), {
          any: 'value',
        }),
      );
    });

    it('keeps reminder consent and trial membership behind authenticated callables', async () => {
      const path = 'rebookTrials/client-record';
      await seed(path, { reminderEnabled: true });
      for (const ctx of [
        signedIn('client-record'),
        signedIn('barber-1', 'barber'),
        signedIn('admin-1', 'admin'),
      ]) {
        const client = ctx.firestore();
        const trial = doc(client, path);
        await assertFails(getDoc(trial));
        await assertFails(getDocs(collection(client, 'rebookTrials')));
        await assertFails(
          setDoc(doc(client, 'rebookTrials/new'), { reminderEnabled: true }),
        );
        await assertFails(updateDoc(trial, { reminderEnabled: false }));
        await assertFails(deleteDoc(trial));
      }
    });

    it('requires the intake callable for every read and change, even for the owner and staff', async () => {
      const path = 'clientIntakes/client-record';
      await seed(path, { sideCut: 'FADE' });
      for (const ctx of [
        signedIn('client-record'),
        signedIn('barber-1', 'barber'),
        signedIn('admin-1', 'admin'),
      ]) {
        const client = ctx.firestore();
        const receipt = doc(client, path);
        await assertFails(getDoc(receipt));
        await assertFails(getDocs(collection(client, 'clientIntakes')));
        await assertFails(
          setDoc(doc(client, 'clientIntakes/new'), { sideCut: 'FADE' }),
        );
        await assertFails(updateDoc(receipt, { sideCut: 'CLIPPERS' }));
        await assertFails(deleteDoc(receipt));
      }
    });

    it('denies access to the private contact rollback marker even for its own uid', async () => {
      const path = 'contactTransfers/u-1';
      await seed(path, { currentId: 'private' });
      for (const ctx of [signedIn('u-1'), signedIn('u-1', 'admin')]) {
        const client = ctx.firestore();
        const marker = doc(client, path);
        await assertFails(getDoc(marker));
        await assertFails(getDocs(collection(client, 'contactTransfers')));
        await assertFails(updateDoc(marker, { recoveryAtUtcMs: 1 }));
        await assertFails(deleteDoc(marker));
      }
    });

    it('closes the retired users/{uid}/rewardProgress to its owner too', async () => {
      await seed('users/u-1/rewardProgress/p-1', { any: 'value' });
      const owner = signedIn('u-1').firestore();

      await assertFails(getDoc(doc(owner, 'users/u-1/rewardProgress/p-1')));
      await assertFails(
        setDoc(doc(owner, 'users/u-1/rewardProgress/p-2'), { any: 'value' }),
      );
    });
  });

  describe('barberLeadTimeSamples — staff read, server-only write', () => {
    const sampleId = 'ivan__2026-08-05';

    async function seedSample(): Promise<void> {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'barberLeadTimeSamples', sampleId), {
          barberId: BarberId.of('ivan'),
          localDate: localDate('2026-08-05'),
          firstAvailableLocalDate: localDate('2026-08-07'),
          leadTimeDays: 2,
          freeMinutesOnFirstDay: minuteCount(120),
          horizonDayCount: 60,
          sampledAtUtcMs: utcMs('2026-08-05T03:30:00.000+03:00'),
        } satisfies Omit<BarberLeadTimeSample, 'id'>);
      });
    }

    it('lets a staff member read a sample', async () => {
      await seedSample();
      const barber = testEnv.authenticatedContext('staff-1', {
        roles: ['barber'],
      });
      await assertSucceeds(
        getDoc(doc(barber.firestore(), 'barberLeadTimeSamples', sampleId)),
      );
    });

    /**
     * Unlike the `capacity` rollup it is derived from, this is NOT public. A
     * lead-time series says how heavily booked the shop is and which way that
     * is trending — commercial intelligence a competitor would price against,
     * and nothing a client needs in order to book.
     */
    it('denies an anonymous visitor and a plain client', async () => {
      await seedSample();
      const anon = testEnv.unauthenticatedContext();
      await assertFails(
        getDoc(doc(anon.firestore(), 'barberLeadTimeSamples', sampleId)),
      );
      const client = testEnv.authenticatedContext('client-1', {
        roles: ['client'],
      });
      await assertFails(
        getDoc(doc(client.firestore(), 'barberLeadTimeSamples', sampleId)),
      );
    });

    it('refuses every client write, staff and admin included', async () => {
      for (const roles of [['barber'], ['admin']]) {
        const actor = testEnv.authenticatedContext(`actor-${roles[0]}`, {
          roles,
        });
        await assertFails(
          setDoc(
            doc(actor.firestore(), 'barberLeadTimeSamples', 'ivan__2026-08-06'),
            { barberId: 'ivan', localDate: '2026-08-06', leadTimeDays: 0 },
          ),
        );
      }
    });
  });

  describe('analyticsDays — server-only, no client read (staff-analytics-v2 PR 4a)', () => {
    const dayId = 'ivan__2026-08-05';

    async function seedDay(): Promise<void> {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'analyticsDays', dayId), {
          barberId: 'ivan',
          localDate: '2026-08-05',
          dayRosteredMinutes: 540,
          dayWorkedMinutes: 270,
          dayTakingsCents: 4550,
          currency: 'EUR',
        });
      });
    }

    /**
     * A past barber-day's figures carry a barber's money: only the
     * `staffAnalytics` callable reads them, judging the caller's scope
     * itself. Nobody reads the collection directly — a barber, an admin or
     * a client with the key would otherwise read any colleague's takings.
     */
    it('denies every direct read — anonymous, client, barber and admin', async () => {
      await seedDay();
      await assertFails(
        getDoc(
          doc(
            testEnv.unauthenticatedContext().firestore(),
            'analyticsDays',
            dayId,
          ),
        ),
      );
      for (const roles of [['client'], ['barber'], ['admin']]) {
        const actor = testEnv.authenticatedContext(`reader-${roles[0]}`, {
          roles,
        });
        await assertFails(
          getDoc(doc(actor.firestore(), 'analyticsDays', dayId)),
        );
      }
    });

    it('refuses every client write, staff and admin included', async () => {
      for (const roles of [['barber'], ['admin']]) {
        const actor = testEnv.authenticatedContext(`writer-${roles[0]}`, {
          roles,
        });
        await assertFails(
          setDoc(doc(actor.firestore(), 'analyticsDays', 'ivan__2026-08-06'), {
            barberId: 'ivan',
            localDate: '2026-08-06',
            dayTakingsCents: 0,
          }),
        );
      }
    });
  });

  describe('analyticsGoals — server-only, no client read or write (staff-analytics-v2 PR 6)', () => {
    const goalId = 'ivan__2026-11';
    const body = {
      barberId: 'ivan',
      goalMonth: '2026-11',
      goalLowCents: 180000,
      goalHighCents: 220000,
      currency: 'EUR',
      goalSetByUserId: 'u-ivan',
      goalSetAtUtcMs: 1_762_700_000_000,
    };

    async function seedGoal(): Promise<void> {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'analyticsGoals', goalId), body);
      });
    }

    /**
     * A goal is a barber's money target: only the `staffAnalytics` callable
     * reads it, judging the caller's scope itself — the barber whose record
     * it is, or the admin on that barber's scope. Nobody reads the collection
     * directly — a colleague with the key (the barber id and the month are
     * public knowledge) would otherwise read another's goal.
     */
    it('denies every direct read — anonymous, client, barber (the owner included) and admin', async () => {
      await seedGoal();
      await assertFails(
        getDoc(
          doc(
            testEnv.unauthenticatedContext().firestore(),
            'analyticsGoals',
            goalId,
          ),
        ),
      );
      for (const [uid, roles] of [
        ['reader-client', ['client']],
        ['u-ivan', ['barber']],
        ['reader-admin', ['admin']],
      ] as const) {
        const actor = testEnv.authenticatedContext(uid, { roles });
        await assertFails(
          getDoc(doc(actor.firestore(), 'analyticsGoals', goalId)),
        );
      }
    });

    it('refuses every client write — the barber’s own goal included, and the admin’s', async () => {
      for (const [uid, roles] of [
        ['u-ivan', ['barber']],
        ['writer-admin', ['admin']],
      ] as const) {
        const actor = testEnv.authenticatedContext(uid, { roles });
        await assertFails(
          setDoc(doc(actor.firestore(), 'analyticsGoals', goalId), body),
        );
        await assertFails(
          setDoc(doc(actor.firestore(), 'analyticsGoals', 'shop__2026-11'), {
            ...body,
            barberId: null,
          }),
        );
      }
    });
  });

  // ── the booking-critical rules the audit found untested (F26) ─────────

  // DEP-6 (pass E, E-16): the admin grant is closed — no client writes the
  // settings; the two cases below are unchanged, the admin's refusal is new.
  describe('settings — public read, no client write', () => {
    it('lets an anonymous visitor read the booking policy', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'settings', 'bookingPolicy'), {
          horizonMonths: 2,
        });
      });
      const anon = testEnv.unauthenticatedContext();
      await assertSucceeds(
        getDoc(doc(anon.firestore(), 'settings', 'bookingPolicy')),
      );
    });

    it('refuses a non-admin write to settings', async () => {
      const barber = testEnv.authenticatedContext('staff-1', {
        roles: ['barber'],
      });
      await assertFails(
        setDoc(doc(barber.firestore(), 'settings', 'bookingPolicy'), {
          horizonMonths: 12,
        }),
      );
    });

    it("refuses an admin's write to settings", async () => {
      await seed('settings/bookingPolicy', { horizonMonths: 2 });
      for (const role of ['admin', 'sysadmin']) {
        const db = signedIn(`actor-${role}`, role).firestore();

        await assertFails(
          setDoc(doc(db, 'settings', 'bookingPolicy'), { horizonMonths: 12 }),
        );
        await assertFails(
          setDoc(doc(db, 'settings', 'nextPolicy'), { horizonMonths: 12 }),
        );
        await assertFails(deleteDoc(doc(db, 'settings', 'bookingPolicy')));
      }
    });
  });

  // Staff permissions stage A (exit test 6): the ONE settings document
  // carved out of the public read — who may do what is no client's
  // business — while the booking policy stays public for `/book`.
  describe('settings/staffPermissions — staff read it, no client reads or writes it (staff permissions P5)', () => {
    const CELLS = { receptionistHoursScope: 'NONE', writeOperationId: null };
    const permissions = (db: ReturnType<RulesTestContext['firestore']>) =>
      doc(db, 'settings', 'staffPermissions');

    it('restricts the group directory to the admin and each projection to its own staff account', async () => {
      const directory = 'settings/staffPermissions/staffPolicy/current';
      const projection = 'settings/staffPermissions/memberScopes/staff-1';
      const policy = {
        policyRevision: 'operation-perm-0000000001',
        policies: [
          {
            groupName: 'Senior',
            memberUserIds: ['staff-1'],
            grants: [
              {
                staffCapability: StaffCapability.Analytics,
                accessScope: AccessScope.All,
              },
            ],
          },
        ],
      };
      const scopes = {
        ...StaffPermissions.UNSET,
        barberAnalyticsScope: AccessScope.All,
      };
      await seed(directory, policy);
      await seed(projection, scopes);
      const admin = signedIn('owner-1', Role.Admin).firestore();
      const barber = signedIn('staff-1', Role.Barber).firestore();
      expect(
        (await assertSucceeds(getDoc(doc(admin, directory)))).data(),
      ).toEqual(policy);
      expect(
        (await assertSucceeds(getDoc(doc(barber, projection)))).data(),
      ).toEqual(scopes);
      await assertFails(getDoc(doc(admin, projection)));
      await assertFails(getDoc(doc(barber, directory)));
      for (const db of [
        testEnv.unauthenticatedContext().firestore(),
        signedIn('staff-1', Role.Client).firestore(),
        signedIn('staff-2', Role.Barber).firestore(),
        signedIn('staff-3', Role.Receptionist).firestore(),
        signedIn('support', Role.Sysadmin).firestore(),
      ]) {
        await assertFails(getDoc(doc(db, directory)));
        await assertFails(getDoc(doc(db, projection)));
      }
      for (const db of [admin, barber]) {
        await assertFails(
          getDocs(collection(db, 'settings/staffPermissions/memberScopes')),
        );
        await assertFails(
          getDocs(collection(db, 'settings/staffPermissions/staffPolicy')),
        );
        await assertFails(setDoc(doc(db, directory), policy));
        await assertFails(
          updateDoc(doc(db, projection), {
            barberAnalyticsScope: AccessScope.None,
          }),
        );
        await assertFails(deleteDoc(doc(db, projection)));
        await assertFails(deleteDoc(doc(db, directory)));
      }
    });

    it('refuses an anonymous visitor and a signed-in client — stored or not', async () => {
      const anon = testEnv.unauthenticatedContext().firestore();
      const client = signedIn('client-1', 'client').firestore();
      const noClaim = testEnv.authenticatedContext('client-2').firestore();
      // No document yet: a refusal all the same, never "not found".
      for (const db of [anon, client, noClaim]) {
        await assertFails(getDoc(permissions(db)));
      }
      await seed('settings/staffPermissions', CELLS);
      for (const db of [anon, client, noClaim]) {
        await assertFails(getDoc(permissions(db)));
      }
    });

    it('lets every staff role read it — a barber, the front desk, the content editor, the admin pair', async () => {
      await seed('settings/staffPermissions', CELLS);
      for (const role of [
        'barber',
        'receptionist',
        'content_manager',
        'admin',
        'sysadmin',
      ]) {
        const snap = await assertSucceeds(
          getDoc(permissions(signedIn(`staff-${role}`, role).firestore())),
        );
        expect(snap.data(), role).toEqual(CELLS);
      }
    });

    it('answers staff an absent document as absent — every cell at its default, no refusal to retry on', async () => {
      const snap = await assertSucceeds(
        getDoc(permissions(signedIn('staff-1', 'barber').firestore())),
      );
      expect(snap.exists()).toBe(false);
    });

    it('keeps the booking policy public: the carve-out is this one document', async () => {
      await seed('settings/bookingPolicy', { horizonMonths: 2 });
      await seed('settings/staffPermissions', CELLS);
      const anon = testEnv.unauthenticatedContext().firestore();
      await assertSucceeds(getDoc(doc(anon, 'settings', 'bookingPolicy')));
      await assertSucceeds(
        getDoc(
          doc(
            signedIn('client-1', 'client').firestore(),
            'settings',
            'bookingPolicy',
          ),
        ),
      );
      // Listing the collection would hand a client the document it may not get.
      await assertFails(getDocs(collection(anon, 'settings')));
      await assertSucceeds(
        getDocs(
          collection(signedIn('staff-1', 'barber').firestore(), 'settings'),
        ),
      );
    });

    it('refuses every client write — the admin’s included: the callable is the one writer', async () => {
      await seed('settings/staffPermissions', CELLS);
      for (const role of ['barber', 'receptionist', 'admin', 'sysadmin']) {
        const db = signedIn(`actor-${role}`, role).firestore();
        await assertFails(
          setDoc(permissions(db), { receptionistHoursScope: 'ALL' }),
        );
        await assertFails(
          updateDoc(permissions(db), { barberHoursScope: 'ALL' }),
        );
        await assertFails(deleteDoc(permissions(db)));
      }
    });
  });

  // DEP-6 (pass E, E-16): the catalogue (once a catalogue manager's) and the
  // roster (once a roster editor's) have no client writer — the Admin SDK
  // (the dev seed, Cloud Functions) is the one; `/book` still reads them.
  describe('the catalogue and the rosters — public read, no client write', () => {
    const closed: ReadonlyArray<
      readonly [string, Record<string, unknown>, readonly string[]]
    > = [
      ['serviceCategories', CATEGORY_BODY, CATALOGUE_ROLES],
      ['services', SERVICE_BODY, CATALOGUE_ROLES],
      ['barbers', BARBER_BODY, CATALOGUE_ROLES],
      ['locations', LOCATION_BODY, CATALOGUE_ROLES],
      ['barberSchedules', SCHEDULE_BODY, ROSTER_ROLES],
    ];

    it.each(closed.map(([path, body]) => [path, body] as const))(
      'lets an anonymous visitor read %s — the reads are unchanged',
      async (path, body) => {
        await seed(`${path}/doc-1`, body);

        await assertSucceeds(
          getDoc(
            doc(testEnv.unauthenticatedContext().firestore(), path, 'doc-1'),
          ),
        );
      },
    );

    it.each(
      closed.flatMap(([path, body, roles]) =>
        roles.map((role) => [path, role, body] as const),
      ),
    )(
      'refuses every write to %s by a %s it once admitted — create, replace and delete',
      async (path, role, body) => {
        await seed(`${path}/doc-1`, body);
        const db = signedIn(`actor-${role}`, role).firestore();

        await assertFails(setDoc(doc(db, path, 'doc-2'), body));
        await assertFails(setDoc(doc(db, path, 'doc-1'), body));
        await assertFails(deleteDoc(doc(db, path, 'doc-1')));
      },
    );
  });

  // «Drafts and scheduled changes» (owner, 2026-12-17): a service's private
  // draft is the catalogue staff's alone — no client, barber or front desk
  // reads it, and only `editCatalog` writes it.
  describe('serviceDrafts — the catalogue staff read them, no client writes', () => {
    const DRAFT_BODY = {
      ...SERVICE_BODY,
      priceCents: 3200,
      draftedByUserId: 'actor-admin',
      draftedAtUtcMs: 1_790_000_000_000,
    };

    it.each(CATALOGUE_ROLES)(
      'a %s reads a draft and the list of them',
      async (role) => {
        await seed('serviceDrafts/svc-1', DRAFT_BODY);
        const db = signedIn(`actor-${role}`, role).firestore();

        await assertSucceeds(getDoc(doc(db, 'serviceDrafts', 'svc-1')));
        await assertSucceeds(getDocs(collection(db, 'serviceDrafts')));
      },
    );

    it.each(['barber', 'receptionist', 'client'])(
      'a %s reads no draft',
      async (role) => {
        await seed('serviceDrafts/svc-1', DRAFT_BODY);
        const db = signedIn(`actor-${role}`, role).firestore();

        await assertFails(getDoc(doc(db, 'serviceDrafts', 'svc-1')));
        await assertFails(getDocs(collection(db, 'serviceDrafts')));
      },
    );

    it('an anonymous visitor reads no draft', async () => {
      await seed('serviceDrafts/svc-1', DRAFT_BODY);
      const anon = testEnv.unauthenticatedContext().firestore();

      await assertFails(getDoc(doc(anon, 'serviceDrafts', 'svc-1')));
    });

    it.each(CATALOGUE_ROLES)(
      'refuses every write by a %s — create, replace and delete',
      async (role) => {
        await seed('serviceDrafts/svc-1', DRAFT_BODY);
        const db = signedIn(`actor-${role}`, role).firestore();

        await assertFails(
          setDoc(doc(db, 'serviceDrafts', 'svc-2'), DRAFT_BODY),
        );
        await assertFails(
          setDoc(doc(db, 'serviceDrafts', 'svc-1'), DRAFT_BODY),
        );
        await assertFails(deleteDoc(doc(db, 'serviceDrafts', 'svc-1')));
      },
    );
  });

  // A new service before it is published (2026-12-18 ADR): a `DRAFT` or
  // `UPCOMING` service is the catalogue staff's alone — no client, barber or
  // front desk reads it until it is `ACTIVE`.
  describe('services — public once published, a new one kept back is staff’s', () => {
    const withStatus = (serviceStatus: string, extra = {}) => ({
      ...SERVICE_BODY,
      serviceStatus,
      ...extra,
    });
    const seedEvery = async () => {
      await seed('services/live', withStatus(ServiceStatus.Active));
      await seed('services/retired', withStatus(ServiceStatus.Archived));
      await seed('services/kept', withStatus(ServiceStatus.Draft));
      await seed(
        'services/soon',
        withStatus(ServiceStatus.Upcoming, { launchLocalDate: '2027-03-01' }),
      );
    };

    it('lets anyone list the ACTIVE services — the query /book runs — and get a published one', async () => {
      await seedEvery();
      for (const db of [
        testEnv.unauthenticatedContext().firestore(),
        signedIn('client-1', 'client').firestore(),
        signedIn('staff-1', 'barber').firestore(),
      ]) {
        await assertSucceeds(
          getDocs(
            query(
              collection(db, 'services'),
              where('serviceStatus', '==', ServiceStatus.Active),
            ),
          ),
        );
        await assertSucceeds(getDoc(doc(db, 'services', 'live')));
        await assertSucceeds(getDoc(doc(db, 'services', 'retired')));
      }
    });

    it.each(['anonymous', 'client', 'barber', 'receptionist'])(
      'a %s reads no draft and no upcoming service, and lists no unfiltered catalogue',
      async (role) => {
        await seedEvery();
        const db =
          role === 'anonymous'
            ? testEnv.unauthenticatedContext().firestore()
            : signedIn(`actor-${role}`, role).firestore();

        await assertFails(getDoc(doc(db, 'services', 'kept')));
        await assertFails(getDoc(doc(db, 'services', 'soon')));
        await assertFails(getDocs(collection(db, 'services')));
        await assertFails(
          getDocs(
            query(
              collection(db, 'services'),
              where('serviceStatus', '==', ServiceStatus.Draft),
            ),
          ),
        );
      },
    );

    it.each(CATALOGUE_ROLES)(
      'a %s reads every service — the Services page lists them all',
      async (role) => {
        await seedEvery();
        const db = signedIn(`actor-${role}`, role).firestore();

        await assertSucceeds(getDoc(doc(db, 'services', 'kept')));
        await assertSucceeds(getDoc(doc(db, 'services', 'soon')));
        const every = await assertSucceeds(getDocs(collection(db, 'services')));
        expect(every.size).toBe(4);
      },
    );
  });

  describe('barbers — public unless DRAFT (team onboarding D3)', () => {
    const withStatus = (barberStatus: string) => ({
      ...BARBER_BODY,
      barberStatus,
    });

    it('lets anyone list the PUBLIC barbers — the query /book runs', async () => {
      await seed('barbers/ivan', withStatus(BarberStatus.Public));
      await seed('barbers/new', withStatus(BarberStatus.Draft));

      await assertSucceeds(
        getDocs(
          query(
            collection(testEnv.unauthenticatedContext().firestore(), 'barbers'),
            where('barberStatus', '==', BarberStatus.Public),
          ),
        ),
      );
    });

    it('hides a DRAFT from a visitor and a client, and shows it to staff', async () => {
      await seed('barbers/new', withStatus(BarberStatus.Draft));

      await assertFails(
        getDoc(
          doc(testEnv.unauthenticatedContext().firestore(), 'barbers/new'),
        ),
      );
      await assertFails(
        getDoc(doc(signedIn('client-1', 'client').firestore(), 'barbers/new')),
      );
      await assertSucceeds(
        getDoc(doc(signedIn('staff-1', 'barber').firestore(), 'barbers/new')),
      );
      await assertSucceeds(
        getDoc(
          doc(signedIn('desk-1', 'receptionist').firestore(), 'barbers/new'),
        ),
      );
    });

    it('keeps a STAFF_ONLY and a DEPARTED barber readable — names on past visits', async () => {
      await seed('barbers/student', withStatus(BarberStatus.StaffOnly));
      await seed('barbers/gone', withStatus(BarberStatus.Departed));
      const client = signedIn('client-1', 'client').firestore();

      await assertSucceeds(getDoc(doc(client, 'barbers/student')));
      await assertSucceeds(getDoc(doc(client, 'barbers/gone')));
    });

    it('lets staff list every barber, a DRAFT included — the team read', async () => {
      await seed('barbers/ivan', withStatus(BarberStatus.Public));
      await seed('barbers/new', withStatus(BarberStatus.Draft));

      await assertSucceeds(
        getDocs(
          collection(signedIn('staff-1', 'barber').firestore(), 'barbers'),
        ),
      );
    });

    it('refuses an unfiltered barber list to a visitor — it could reach a DRAFT', async () => {
      await seed('barbers/new', withStatus(BarberStatus.Draft));

      await assertFails(
        getDocs(
          collection(testEnv.unauthenticatedContext().firestore(), 'barbers'),
        ),
      );
    });
  });

  describe('servicePhotos — anyone reads a PUBLISHED photo, staff every one, nobody writes (the service gallery)', () => {
    const PHOTO_BODY = {
      serviceId: 'svc-cut',
      sortOrder: 0,
      addedByUserId: 'staff-1',
      addedByBarberId: 'ivan',
      addedAtUtcMs: 1_760_000_000_000,
      photoMediaPath: 'media/services/svc-cut/gallery/photo-shown',
      photoMediaWidth: 1200,
      photoMediaHeight: 1500,
      photoMediaBlurhash: null,
      photoMediaFocalX: 0.5,
      photoMediaFocalY: 0.5,
      sourceAppointmentId: 'appt-1',
      sourceAppointmentPhotoId: 'photo-1',
      subjectCustomerId: 'cus-1',
    };
    const shown = {
      ...PHOTO_BODY,
      servicePhotoStatus: 'PUBLISHED',
      publishedAtUtcMs: 1_760_000_000_000,
    };
    const waiting = {
      ...PHOTO_BODY,
      photoMediaPath: 'appointmentPhotos/appt-1/photo-2',
      sourceAppointmentPhotoId: 'photo-2',
      servicePhotoStatus: 'AWAITING_CONSENT',
      consentAwaitedSinceUtcMs: 1_760_000_000_000,
    };

    it('lets anyone list a service’s PUBLISHED photos in order — the query the service sheet runs', async () => {
      await seed('servicePhotos/photo-shown', shown);
      await seed('servicePhotos/photo-waiting', waiting);

      await assertSucceeds(
        getDocs(
          query(
            collection(
              testEnv.unauthenticatedContext().firestore(),
              'servicePhotos',
            ),
            where('serviceId', '==', 'svc-cut'),
            where('servicePhotoStatus', '==', 'PUBLISHED'),
            orderBy('sortOrder'),
            limit(12),
          ),
        ),
      );
    });

    it('hides a photo waiting for consent from a visitor and a client, and shows it to staff', async () => {
      await seed('servicePhotos/photo-waiting', waiting);
      const path = 'servicePhotos/photo-waiting';

      await assertFails(
        getDoc(doc(testEnv.unauthenticatedContext().firestore(), path)),
      );
      await assertFails(
        getDoc(doc(signedIn('client-1', 'client').firestore(), path)),
      );
      for (const role of [
        'barber',
        'receptionist',
        'content_manager',
        'admin',
      ]) {
        await assertSucceeds(
          getDoc(doc(signedIn('staff-1', role).firestore(), path)),
        );
      }
    });

    it('lets staff list a whole gallery, a waiting photo included; refuses that list to a client — it could reach one', async () => {
      await seed('servicePhotos/photo-shown', shown);
      await seed('servicePhotos/photo-waiting', waiting);
      const gallery = (ctx: RulesTestContext) =>
        query(
          collection(ctx.firestore(), 'servicePhotos'),
          where('serviceId', '==', 'svc-cut'),
          orderBy('sortOrder'),
          limit(13),
        );

      await assertSucceeds(getDocs(gallery(signedIn('staff-1', 'barber'))));
      await assertFails(getDocs(gallery(signedIn('client-1', 'client'))));
    });

    it('refuses every client write — staff and the admin included: callable-only', async () => {
      await seed('servicePhotos/photo-shown', shown);
      for (const ctx of [
        signedIn('client-1', 'client'),
        signedIn('staff-1', 'barber'),
        signedIn('owner-1', 'admin'),
      ]) {
        const db = ctx.firestore();
        await assertFails(setDoc(doc(db, 'servicePhotos/new-one'), shown));
        await assertFails(
          updateDoc(doc(db, 'servicePhotos/photo-shown'), { sortOrder: 3 }),
        );
        await assertFails(deleteDoc(doc(db, 'servicePhotos/photo-shown')));
      }
    });
  });

  describe('scheduleExceptions — public read, no client write (team onboarding O4)', () => {
    /** A day off as `scheduleExceptions/{BusyKey}` stores it — geometry only, no zone (Law 7.2). */
    const closedDay = (day: string): Omit<ScheduleException, 'id'> =>
      ({
        barberId: BarberId.of('ivan'),
        localDate: localDate(day),
        utcEpochMs: utcMs(`${day}T00:00:00.000+03:00`),
        locationId: LocationId.of('loc-center'),
        ...ExceptionEffectRule.closed(),
        dayBreakRanges: null,
      }) satisfies Omit<ScheduleException, 'id'>;

    it('lets an anonymous visitor read an exception', async () => {
      await seed(
        'scheduleExceptions/ivan__2026-09-01',
        closedDay('2026-09-01'),
      );
      await assertSucceeds(
        getDoc(
          doc(
            testEnv.unauthenticatedContext().firestore(),
            'scheduleExceptions',
            'ivan__2026-09-01',
          ),
        ),
      );
    });

    // The `setDayExceptions` callable is the one door: it judges the
    // caller's stored roles and barber link, which no rule can read.
    it.each(['client', ...ROSTER_ROLES, 'content_manager'] as const)(
      'refuses a %s every write — create, update and delete',
      async (role) => {
        const path = 'scheduleExceptions/ivan__2026-09-03';
        const db = signedIn('user-1', role).firestore();
        await assertFails(setDoc(doc(db, path), closedDay('2026-09-03')));

        await seed(path, closedDay('2026-09-03'));
        await assertFails(
          setDoc(doc(db, path), {
            ...closedDay('2026-09-03'),
            ...unwrapOk(
              ExceptionEffectRule.blocked([
                MinuteRange.of(minute(10 * 60), endMinute(11 * 60)),
              ]),
            ),
          }),
        );
        await assertFails(deleteDoc(doc(db, path)));
      },
    );
  });

  describe('couponGrants — the holder, and the book (2026-09-10)', () => {
    beforeEach(async () => {
      await seed('couponGrants/grant-1', grantBody('client-1'));
      await seed(
        'couponGrants/grant-used',
        grantBody(
          'client-1',
          GrantLifecycle.used(
            SINGLE_USE_TERMS,
            utcMs('2026-09-10T12:00:00.000+03:00'),
            'seed',
          ),
        ),
      );
    });

    it('lets the holder and a barber read a grant — the barber honours it at the chair', async () => {
      const owner = testEnv.authenticatedContext('client-1');
      await assertSucceeds(
        getDoc(doc(owner.firestore(), 'couponGrants', 'grant-1')),
      );
      // The holder's own list, pinned to the account key the rule reads.
      await assertSucceeds(
        getDocs(
          query(
            collection(owner.firestore(), 'couponGrants'),
            where('holderUserId', '==', 'client-1'),
          ),
        ),
      );
      const barber = testEnv.authenticatedContext('staff-1', {
        roles: ['barber'],
      });
      await assertSucceeds(
        getDoc(doc(barber.firestore(), 'couponGrants', 'grant-1')),
      );
      // The visit sheet lists a client's grants by their RECORD (D29).
      await assertSucceeds(
        getDocs(
          query(
            collection(barber.firestore(), 'couponGrants'),
            where('customerId', '==', recordOf('client-1')),
          ),
        ),
      );
    });

    it("denies another client, a content manager and an anonymous visitor someone else's grant", async () => {
      const other = testEnv.authenticatedContext('client-2');
      await assertFails(
        getDoc(doc(other.firestore(), 'couponGrants', 'grant-1')),
      );
      // A list not pinned to the caller's own account is refused whole.
      await assertFails(
        getDocs(
          query(
            collection(other.firestore(), 'couponGrants'),
            where('holderUserId', '==', 'client-1'),
          ),
        ),
      );
      const copy = testEnv.authenticatedContext('staff-2', {
        roles: ['content_manager'],
      });
      await assertFails(
        getDoc(doc(copy.firestore(), 'couponGrants', 'grant-1')),
      );
      const anon = testEnv.unauthenticatedContext();
      await assertFails(
        getDoc(doc(anon.firestore(), 'couponGrants', 'grant-1')),
      );
    });

    it('refuses a walk-in’s grant (no holder account) to every client, and lets the book read it', async () => {
      await seed('couponGrants/grant-walk-in', grantBody(null));
      await assertFails(
        getDoc(
          doc(
            signedIn('client-1', 'client').firestore(),
            'couponGrants',
            'grant-walk-in',
          ),
        ),
      );
      await assertSucceeds(
        getDoc(
          doc(
            signedIn('staff-1', 'barber').firestore(),
            'couponGrants',
            'grant-walk-in',
          ),
        ),
      );
    });

    /**
     * TIGHTENED in flip 1 (blueprint §3.2): `allow update: if false`. The
     * owner's exclusion-list update let a client move its own grant's
     * lifecycle — a used grant back to active included — and no sanctioned
     * client path ever needed it.
     */
    it('refuses the holder flipping their used grant back to active', async () => {
      const owner = signedIn('client-1', 'client').firestore();
      const active = GrantLifecycle.active(
        GrantCapacityTerms.singleUse(),
        GrantExpiryTerms.none(),
      );
      await assertFails(
        updateDoc(doc(owner, 'couponGrants', 'grant-used'), {
          ...active,
          usedAtUtcMs: deleteField(),
          usedNote: deleteField(),
        }),
      );
      await assertFails(
        setDoc(
          doc(owner, 'couponGrants', 'grant-used'),
          grantBody('client-1', active),
        ),
      );
    });

    it('refuses every other client-side update of a grant — the holder’s, the book’s and the admin’s', async () => {
      const used = GrantLifecycle.used(
        SINGLE_USE_TERMS,
        utcMs('2026-09-12T12:00:00.000+03:00'),
        'client',
      );
      for (const [uid, role] of [
        ['client-1', 'client'],
        ['staff-1', 'barber'],
        ['staff-2', 'receptionist'],
        ['staff-3', 'admin'],
        ['staff-4', 'sysadmin'],
      ] as const) {
        const db = signedIn(uid, role).firestore();
        // The lifecycle a redemption would move — never from a client.
        await assertFails(
          updateDoc(doc(db, 'couponGrants', 'grant-1'), { ...used }),
        );
        // Nor a key the old exclusion list left open.
        await assertFails(
          updateDoc(doc(db, 'couponGrants', 'grant-1'), {
            grantedAtUtcMs: utcMs('2026-09-02T09:00:00.000+03:00'),
          }),
        );
      }
    });

    it('refuses minting or deleting a grant from a client, whoever signs in', async () => {
      for (const [uid, role] of [
        ['client-1', 'client'],
        ['staff-3', 'admin'],
      ] as const) {
        const db = signedIn(uid, role).firestore();
        await assertFails(
          setDoc(doc(db, 'couponGrants', 'grant-new'), grantBody(uid)),
        );
        await assertFails(deleteDoc(doc(db, 'couponGrants', 'grant-1')));
      }
    });
  });

  describe('giftVouchers — the holder, the book, and nobody writes (2026-09-10)', () => {
    beforeEach(async () => {
      await seed('giftVouchers/v1', voucherBody('client-1', 'GIFT2025'));
    });

    it('lets the holder and a barber read a voucher, by id and by code', async () => {
      const holder = testEnv.authenticatedContext('client-1');
      await assertSucceeds(
        getDoc(doc(holder.firestore(), 'giftVouchers', 'v1')),
      );
      const barber = testEnv.authenticatedContext('staff-1', {
        roles: ['barber'],
      });
      await assertSucceeds(
        getDoc(doc(barber.firestore(), 'giftVouchers', 'v1')),
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(barber.firestore(), 'giftVouchers'),
            where('code', '==', 'GIFT2025'),
          ),
        ),
      );
    });

    it("denies another client, an anonymous visitor, and every client-side write — even the book's", async () => {
      const other = testEnv.authenticatedContext('client-2');
      await assertFails(getDoc(doc(other.firestore(), 'giftVouchers', 'v1')));
      const anon = testEnv.unauthenticatedContext();
      await assertFails(getDoc(doc(anon.firestore(), 'giftVouchers', 'v1')));
      const admin = testEnv.authenticatedContext('staff-2', {
        roles: ['admin'],
      });
      await assertFails(
        updateDoc(doc(admin.firestore(), 'giftVouchers', 'v1'), {
          balanceCents: cents(0),
        }),
      );
    });
  });

  describe('waitlistRequests — callable-only writes', () => {
    it('refuses the owner direct status flip the callable replaced', async () => {
      const opened = utcMs('2026-08-31T21:10:00.000+03:00');
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'waitlistRequests', 'wl-1'), {
          offerLocationId: null,
          offerLocalDate: null,
          offerExpiresAtUtcMs: null,
          offerSeats: [],
          ownerUserId: UserId.of('user-1'),
          locationId: LocationId.of('loc-center'),
          localDates: [localDate('2026-09-01')],
          utcEpochMs: utcMs('2026-09-01T00:00:00.000+03:00'),
          createdAtUtcMs: opened,
          cartSeats: [],
          cartNextSequence: 0,
          flexibleDays: [
            DayWindows.of(localDate('2026-09-01'), [
              MinuteRange.of(minute(14 * 60), endMinute(17 * 60)),
            ]),
          ],
          ...WaitlistLifecycle.open(opened),
        } satisfies Omit<WaitlistRequest, 'id'>);
      });
      const owner = testEnv.authenticatedContext('user-1', {
        roles: ['client'],
      });
      await assertFails(
        updateDoc(doc(owner.firestore(), 'waitlistRequests', 'wl-1'), {
          waitlistStatus: 'CANCELLED',
        }),
      );
    });
  });

  describe('users/{uid}/notifications — the recipient may stamp the read once, and nothing else', () => {
    const inboxPath = 'users/client-1/notifications/n1';
    const sent = utcMs('2026-09-01T09:00:00.000+03:00');
    const readAt = utcMs('2026-09-01T10:00:00.000+03:00');

    beforeEach(async () => {
      await seed(inboxPath, {
        sentAtUtcMs: sent,
        readAtUtcMs: null,
        ...NotificationPayload.waitlistMatch(
          WaitlistRequestId.of('wl-1'),
          localDate('2026-09-04'),
          minute(15 * 60),
        ),
      } satisfies Omit<InboxNotification, 'id'>);
    });

    it.each([Role.Client, Role.Sysadmin])(
      'lets a %s recipient read their personal inbox and mark a notification as read',
      async (role) => {
        const owner = signedIn('client-1', role).firestore();
        await assertSucceeds(getDoc(doc(owner, inboxPath)));
        await assertSucceeds(
          updateDoc(doc(owner, inboxPath), { readAtUtcMs: readAt }),
        );
      },
    );

    // OR-19 / DEP-F14: the stamp is one-shot and never predates its message.
    it('admits a stamp at the very instant the notification was sent — the clamp’s floor', async () => {
      const owner = signedIn('client-1', 'client').firestore();

      await assertSucceeds(
        updateDoc(doc(owner, inboxPath), { readAtUtcMs: sent }),
      );
    });

    it('refuses a stamp before the notification was sent, and one that is no integer instant', async () => {
      const owner = signedIn('client-1', 'client').firestore();

      await assertFails(
        updateDoc(doc(owner, inboxPath), {
          readAtUtcMs: utcMs('2026-09-01T08:59:59.999+03:00'),
        }),
      );
      await assertFails(
        updateDoc(doc(owner, inboxPath), { readAtUtcMs: readAt + 0.5 }),
      );
      await assertFails(
        updateDoc(doc(owner, inboxPath), { readAtUtcMs: String(readAt) }),
      );

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const snapshot = await getDoc(doc(ctx.firestore(), inboxPath));
        expect(snapshot.data()?.['readAtUtcMs']).toBeNull();
      });
    });

    it('refuses a re-stamp of a notification already read, and un-reading it', async () => {
      const owner = signedIn('client-1', 'client').firestore();
      await assertSucceeds(
        updateDoc(doc(owner, inboxPath), { readAtUtcMs: readAt }),
      );

      await assertFails(
        updateDoc(doc(owner, inboxPath), {
          readAtUtcMs: utcMs('2026-09-02T10:00:00.000+03:00'),
        }),
      );
      await assertFails(
        updateDoc(doc(owner, inboxPath), { readAtUtcMs: null }),
      );

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const snapshot = await getDoc(doc(ctx.firestore(), inboxPath));
        expect(snapshot.data()?.['readAtUtcMs']).toBe(readAt);
      });
    });

    it('refuses the retired ISO read stamp, and any write beside the stamp', async () => {
      const owner = signedIn('client-1', 'client').firestore();
      // The key the rules allowed before flip 1 (`readAt` + `Iso`), spelled
      // indirectly: the flip's grep gate refuses the retired name, and this
      // is the one place that must still write it — to prove it is denied.
      const retiredReadStamp = ['readAt', 'Iso'].join('');
      await assertFails(
        updateDoc(doc(owner, inboxPath), {
          [retiredReadStamp]: '2026-09-01T10:00:00.000+03:00',
        }),
      );
      await assertFails(
        updateDoc(doc(owner, inboxPath), {
          readAtUtcMs: readAt,
          startMinutes: minute(9 * 60),
        }),
      );
      await assertFails(
        updateDoc(doc(owner, inboxPath), {
          notificationTopic: NotificationTopic.Announcement,
        }),
      );
    });

    it('refuses another account, the book, and every create or delete from a client', async () => {
      for (const db of [
        signedIn('client-2', 'client').firestore(),
        signedIn('staff-1', 'admin').firestore(),
      ]) {
        await assertFails(getDoc(doc(db, inboxPath)));
        await assertFails(
          updateDoc(doc(db, inboxPath), { readAtUtcMs: readAt }),
        );
      }
      const owner = signedIn('client-1', 'client').firestore();
      await assertFails(
        setDoc(doc(owner, 'users/client-1/notifications/n2'), {
          sentAtUtcMs: sent,
          readAtUtcMs: null,
          notificationTopic: NotificationTopic.RewardGranted,
        }),
      );
      await assertFails(deleteDoc(doc(owner, inboxPath)));
    });
  });

  describe('customers — the book reads the records, an account reads its own, only the server writes (D29, OR-25)', () => {
    const ownPath = `customers/${recordOf('client-1')}`;
    const walkInPath = 'customers/cus_walkin0000000000000';

    /** A client record as `customers/{customerId}` stores it (`Customer`). */
    const customerBody = (userId: string | null): Omit<Customer, 'id'> =>
      ({
        userId: userId === null ? null : UserId.of(userId),
        displayName: 'Иван Петров',
        phone: null,
        email: null,
        searchName: 'иван петров',
        searchPrefixes: ['и', 'ив', 'ива', 'иван', 'п', 'пе', 'пет'],
        createdAtUtcMs: SEPT_FIRST,
        customerOrigin:
          userId === null ? CustomerOrigin.StaffWalkIn : CustomerOrigin.Seed,
        ...WriteProvenance.NONE,
        ...ErasureLifecycle.none(),
        ...CustomerPhotoConsent.NONE,
      }) satisfies Omit<Customer, 'id'>;

    beforeEach(async () => {
      await seed(ownPath, customerBody('client-1'));
      await seed(walkInPath, customerBody(null));
    });

    /** The three questions the web asks of the whole clientele: the list page, the search, a record by its account. */
    const wholeClientele = (db: ReturnType<RulesTestContext['firestore']>) => [
      query(
        collection(db, 'customers'),
        where('searchName', '>', ''),
        orderBy('searchName'),
        limit(20),
      ),
      query(
        collection(db, 'customers'),
        where('searchPrefixes', 'array-contains', 'ива'),
        orderBy('searchName'),
        limit(20),
      ),
      query(
        collection(db, 'customers'),
        where('userId', '==', 'client-1'),
        limit(1),
      ),
    ];

    it.each(['barber', 'receptionist', 'admin', 'sysadmin'])(
      'lets a %s read client records, one and all, while the owner has set nothing',
      async (role) => {
        const db = signedIn('staff-1', role).firestore();
        await assertSucceeds(getDoc(doc(db, ownPath)));
        await assertSucceeds(getDoc(doc(db, walkInPath)));
        for (const asked of wholeClientele(db)) {
          await assertSucceeds(getDocs(asked));
        }
      },
    );

    /*
     * `CLIENT_SEARCH` (staff permissions P7, stage C): the owner's cell for
     * a level decides who goes through the whole clientele; one record, by
     * the id a visit's seat names, stays the book's.
     */
    it.each([
      ['barber', 'barberClientSearchScope', 'receptionist'],
      ['receptionist', 'receptionistClientSearchScope', 'barber'],
    ])(
      'closes the clientele to a %s the owner switched off — one record still opens, and the other level keeps it',
      async (role, field, other) => {
        await seed('settings/staffPermissions', {
          [field]: 'NONE',
          writeOperationId: null,
        });
        const db = signedIn('staff-1', role).firestore();
        for (const asked of wholeClientele(db)) {
          await assertFails(getDocs(asked));
        }
        await assertFails(getDocs(query(collection(db, 'users'), limit(5))));
        await assertSucceeds(getDoc(doc(db, walkInPath)));
        for (const asked of wholeClientele(
          signedIn('staff-2', other).firestore(),
        )) {
          await assertSucceeds(getDocs(asked));
        }
        // Whoever holds both levels reaches as far as the wider one (P3).
        const both = signedIn('staff-3', role, other).firestore();
        for (const asked of wholeClientele(both)) {
          await assertSucceeds(getDocs(asked));
        }
        // The owner asks no cell, and may be a barber beside it.
        const owner = signedIn('owner-1', role, 'admin').firestore();
        for (const asked of wholeClientele(owner)) {
          await assertSucceeds(getDocs(asked));
        }
      },
    );

    it('applies individual client search restrictions and grants on the next query for that member only', async () => {
      const path = 'settings/staffPermissions/memberScopes/staff-1';
      const staff = signedIn(
        'staff-1',
        Role.Barber,
        Role.Receptionist,
      ).firestore();
      const peer = signedIn('staff-2', Role.Barber).firestore();
      const search = wholeClientele(staff);
      const other = wholeClientele(peer);
      const deny = {
        ...StaffPermissions.UNSET,
        barberClientSearchScope: AccessScope.None,
        receptionistClientSearchScope: AccessScope.None,
      };
      await seed(path, deny);
      for (const request of search) await assertFails(getDocs(request));
      for (const request of other) await assertSucceeds(getDocs(request));
      await assertFails(getDocs(query(collection(staff, 'users'), limit(5))));
      await assertSucceeds(getDoc(doc(staff, walkInPath)));

      await seed('settings/staffPermissions', deny);
      await seed(path, {
        ...deny,
        receptionistClientSearchScope: AccessScope.All,
      });
      for (const request of search) await assertSucceeds(getDocs(request));
      for (const request of other) await assertFails(getDocs(request));
      await assertSucceeds(
        getDocs(query(collection(staff, 'users'), limit(5))),
      );

      await seed(path, { ...StaffPermissions.UNSET });
      for (const request of search) await assertFails(getDocs(request));
      await seed('settings/staffPermissions', { ...StaffPermissions.UNSET });
      await seed(path, { ...deny, barberClientSearchScope: 'EVERYONE' });
      for (const request of search) await assertFails(getDocs(request));
    });

    it('follows the default for a cell that is null or not there, and opens on ALL', async () => {
      for (const cells of [
        { writeOperationId: null },
        { barberClientSearchScope: null },
        { barberClientSearchScope: 'ALL' },
      ]) {
        await seed('settings/staffPermissions', cells);
        for (const asked of wholeClientele(
          signedIn('staff-1', 'barber').firestore(),
        )) {
          await assertSucceeds(getDocs(asked));
        }
      }
    });

    it('grants nothing on a stored value that is not ALL — never the default (O11)', async () => {
      for (const bad of ['OWN', 'all', 'EVERYONE', '', 7, true, ['ALL']]) {
        await seed('settings/staffPermissions', {
          barberClientSearchScope: bad,
        });
        const db = signedIn('staff-1', 'barber').firestore();
        for (const asked of wholeClientele(db)) {
          await assertFails(getDocs(asked));
        }
      }
    });

    it('never opens it to a content manager, whatever the document says', async () => {
      await seed('settings/staffPermissions', {
        contentManagerClientSearchScope: 'ALL',
      });
      const db = signedIn('copy-1', 'content_manager').firestore();
      for (const asked of wholeClientele(db)) {
        await assertFails(getDocs(asked));
      }
      await assertFails(getDocs(query(collection(db, 'users'), limit(5))));
    });

    it('cuts the next question at once — no new sign-in between', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      const [everyone] = wholeClientele(db);
      if (everyone === undefined) throw new Error('no question');
      await assertSucceeds(getDocs(everyone));
      await seed('settings/staffPermissions', {
        barberClientSearchScope: 'NONE',
      });
      await assertFails(getDocs(everyone));
    });

    // OR-25 (DEP-F19): the desk's unchecked grant could point a record's
    // `userId` at another account and hand it the record. The booking, edit
    // and registration callables (Admin SDK) are the only writers now.
    it.each(['barber', 'receptionist', 'admin', 'sysadmin'])(
      'refuses the %s creating or updating a record — a walk-in’s included',
      async (role) => {
        const db = signedIn('staff-1', role).firestore();

        await assertFails(
          setDoc(
            doc(db, 'customers/cus_walkin0000000000001'),
            customerBody(null),
          ),
        );
        await assertFails(
          updateDoc(doc(db, walkInPath), { displayName: 'Борис' }),
        );
        await assertFails(
          updateDoc(doc(db, walkInPath), { userId: UserId.of('client-2') }),
        );
        await assertFails(
          setDoc(doc(db, ownPath), {
            ...customerBody('client-1'),
            phone: E164.of('+359888000111'),
          }),
        );
      },
    );

    it('leaves a record exactly as the server wrote it after the book’s refused re-link', async () => {
      await assertFails(
        updateDoc(
          doc(signedIn('desk-1', 'receptionist').firestore(), walkInPath),
          { userId: UserId.of('client-2') },
        ),
      );

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const snapshot = await getDoc(doc(ctx.firestore(), walkInPath));
        expect(snapshot.data()).toEqual(customerBody(null));
      });
      await assertFails(
        getDoc(doc(signedIn('client-2', 'client').firestore(), walkInPath)),
      );
    });

    it('lets an account read its own record, by id and by the one-record query', async () => {
      const owner = signedIn('client-1', 'client').firestore();
      await assertSucceeds(getDoc(doc(owner, ownPath)));
      await assertSucceeds(
        getDocs(
          query(
            collection(owner, 'customers'),
            where('userId', '==', 'client-1'),
            limit(1),
          ),
        ),
      );
    });

    it('refuses another client, a content manager and an anonymous visitor', async () => {
      for (const db of [
        signedIn('client-2', 'client').firestore(),
        signedIn('copy-1', 'content_manager').firestore(),
        testEnv.unauthenticatedContext().firestore(),
      ]) {
        await assertFails(getDoc(doc(db, ownPath)));
        await assertFails(getDoc(doc(db, walkInPath)));
      }
      await assertFails(
        getDocs(
          query(
            collection(signedIn('client-2', 'client').firestore(), 'customers'),
            where('userId', '==', 'client-1'),
          ),
        ),
      );
    });

    it('refuses a client writing a record — their own included — and everyone deleting one', async () => {
      const owner = signedIn('client-1', 'client').firestore();
      await assertFails(updateDoc(doc(owner, ownPath), { displayName: 'X' }));
      await assertFails(
        setDoc(
          doc(owner, `customers/${recordOf('client-9')}`),
          customerBody('client-9'),
        ),
      );
      for (const role of ['client', 'barber', 'admin', 'sysadmin']) {
        await assertFails(
          deleteDoc(doc(signedIn('user-1', role).firestore(), ownPath)),
        );
      }
    });
  });

  describe('appointmentPhotos — the book’s pictures of a visit, staff-only both ways', () => {
    const photoPath = 'appointmentPhotos/photo-1';

    /**
     * The `n`th photo id a create under test uses — UUID-shaped, as the one
     * minter's `crypto.randomUUID()` (security hardening S-DEP-5): the rules
     * refuse any other id on a create. The seeded `photo-1` keeps its legacy
     * id — it is only read, rewritten (refused anyway) and deleted.
     */
    const uuidOf = (n: number): string =>
      `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

    /**
     * A photo as `appointmentPhotos/{id}` stores it (`AppointmentPhoto`,
     * `clientCustomerId`) — taken by `takenBy` at `takenAtUtcMs`, a `SHOT`
     * whose object path is the one `uploadPhotoBytes` mints for `photoId`
     * on `appt-1`. The seeded one keeps the flat fixtures' `SEPT_FIRST`; a
     * WRITE under test is built for its caller with a fresh stamp (DEP-15)
     * and a UUID id on a seeded appointment (S-DEP-5), so each refusal
     * below is for its stated reason only.
     */
    const photoBody = (
      takenBy: string | null = 'staff-1',
      takenAtUtcMs: UtcEpochMs = SEPT_FIRST,
      photoId = 'photo-1',
    ): Omit<AppointmentPhoto, 'id'> =>
      ({
        appointmentId: AppointmentId.of('appt-1'),
        barberId: BarberId.of('ivan'),
        clientCustomerId: recordOf('client-1'),
        clientLabel: 'Иван Петров',
        takenByUserId: takenBy === null ? null : UserId.of(takenBy),
        takenAtUtcMs,
        path: `appointmentPhotos/appt-1/${photoId}`,
        url: `https://example.test/${photoId}.jpg`,
        width: 1100,
        height: 1400,
        photoOrigin: PhotoOrigin.Shot,
        label: null,
      }) satisfies Omit<AppointmentPhoto, 'id'>;

    beforeEach(async () => {
      await seed('users/staff-1', {
        linkedBarberId: appointmentFixture().barberIds[0],
      });
      await seed(photoPath, photoBody());
      await seedAppointments('appt-1', 'appt-2');
    });

    it('checks the current grant again after reserving a shot and on deletion', async () => {
      const uid = 'staff-1';
      const db = signedIn(uid, Role.Barber).firestore();
      const id = uuidOf(53);
      const shot = {
        ...photoBody(uid, await emulatorNowMs(), id),
        clientCustomerId: null,
      };
      const { appointmentId, takenByUserId, takenAtUtcMs, clientCustomerId } =
        shot;
      const upload = {
        appointmentId,
        takenByUserId,
        takenAtUtcMs,
        clientCustomerId,
      };
      const reservation = doc(db, 'appointmentPhotoUploads', id);
      const publish = () => {
        const batch = writeBatch(db);
        batch.set(doc(db, 'appointmentPhotos', id), shot);
        batch.delete(reservation);
        return batch.commit();
      };
      await assertSucceeds(setDoc(reservation, upload));
      const path = 'settings/staffPermissions/memberScopes/' + uid;
      await seed(path, { barberAppointmentEditScope: AccessScope.None });
      await assertFails(publish());
      await assertFails(
        setDoc(doc(db, 'appointmentPhotoUploads', uuidOf(54)), upload),
      );
      await assertFails(deleteDoc(doc(db, photoPath)));
      await assertSucceeds(getDoc(doc(db, photoPath)));
      await seed(path, { barberAppointmentEditScope: AccessScope.Own });
      await assertSucceeds(publish());
      await assertSucceeds(deleteDoc(doc(db, photoPath)));
    });

    it('allows support to inspect photos while restricting reservations, publication and removal to shop writers', async () => {
      const uid = 'support';
      const id = uuidOf(52);
      const shot = {
        ...photoBody(uid, await emulatorNowMs(), id),
        clientCustomerId: null,
      };
      const { appointmentId, takenByUserId, takenAtUtcMs, clientCustomerId } =
        shot;
      const upload = {
        appointmentId,
        takenByUserId,
        takenAtUtcMs,
        clientCustomerId,
      };
      const reservation = 'appointmentPhotoUploads/' + id;
      const publication = 'appointmentPhotos/' + id;
      const publish = (db: ReturnType<RulesTestContext['firestore']>) => {
        const batch = writeBatch(db);
        batch.set(doc(db, publication), shot);
        batch.delete(doc(db, reservation));
        return batch.commit();
      };
      const sessions = supportSessions(uid).map((ctx) => ctx.firestore());
      for (const db of sessions) {
        await assertSucceeds(getDoc(doc(db, photoPath)));
        await assertFails(setDoc(doc(db, reservation), upload));
        await assertFails(setDoc(doc(db, publication), shot));
        await assertFails(deleteDoc(doc(db, photoPath)));
      }
      const admin = signedIn(uid, Role.Admin, Role.Sysadmin).firestore();
      await assertSucceeds(setDoc(doc(admin, reservation), upload));
      for (const db of sessions) await assertFails(publish(db));
      await assertSucceeds(publish(admin));
      await assertSucceeds(deleteDoc(doc(admin, publication)));
    });

    it('keeps an interrupted upload discoverable, rejects swaps, and blocks replay after sealing', async () => {
      const db = signedIn('staff-1', Role.Barber).firestore();
      const id = uuidOf(50);
      const original = photoBody('staff-1', await emulatorNowMs(), id);
      const shot = { ...original, clientCustomerId: null };
      const { appointmentId, takenByUserId, takenAtUtcMs, clientCustomerId } =
        shot;
      const upload = {
        appointmentId,
        takenByUserId,
        takenAtUtcMs,
        clientCustomerId,
      };
      const reservation = doc(db, 'appointmentPhotoUploads', id);
      const photo = doc(db, 'appointmentPhotos', id);
      const finish = (body: Omit<AppointmentPhoto, 'id'>) => {
        const batch = writeBatch(db);
        batch.set(photo, body);
        batch.delete(reservation);
        return batch.commit();
      };
      await assertFails(
        setDoc(reservation, { ...upload, takenByUserId: 'other' }),
      );
      await assertFails(
        setDoc(reservation, { ...upload, clientCustomerId: 'not-seated' }),
      );
      await assertFails(
        setDoc(reservation, { ...upload, path: 'media/library' }),
      );
      await assertSucceeds(setDoc(reservation, upload));
      await assertFails(getDoc(reservation));
      await assertFails(deleteDoc(reservation));
      await assertFails(setDoc(photo, shot));
      await assertFails(finish(original));
      await seed(
        'appointments/appt-1',
        bodyOf(appointmentFixture({ attachmentsClosed: true })),
      );
      await assertFails(finish(shot));
      await assertFails(
        setDoc(doc(db, 'appointmentPhotoUploads', uuidOf(51)), upload),
      );
    });

    it('refuses queued camera and library photos once erasure closes the visit, while allowing cleanup', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      const queued = photoBody('staff-1', await emulatorNowMs(), uuidOf(48));
      await seed(
        'appointments/appt-1',
        bodyOf(appointmentFixture({ attachmentsClosed: true })),
      );
      await assertFails(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(48)}`), queued),
      );
      await assertFails(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(49)}`), {
          ...queued,
          clientCustomerId: null,
          photoOrigin: PhotoOrigin.Library,
          path: '/work/fade.jpg',
        }),
      );
      await assertSucceeds(deleteDoc(doc(db, photoPath)));
    });

    it('lets the book read a client’s photos by their record, newest first, and save one', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertSucceeds(getDoc(doc(db, photoPath)));
      // The strip's own query (`listClientPhotos`, index #22): shots only.
      await assertSucceeds(
        getDocs(
          query(
            collection(db, 'appointmentPhotos'),
            where('clientCustomerId', '==', recordOf('client-1')),
            where('photoOrigin', '==', PhotoOrigin.Shot),
            orderBy('takenAtUtcMs', 'desc'),
          ),
        ),
      );
      await assertSucceeds(
        setDoc(
          doc(db, `appointmentPhotos/${uuidOf(2)}`),
          photoBody('staff-1', await emulatorNowMs(), uuidOf(2)),
        ),
      );
    });

    it('refuses the client in the picture, a content manager and an anonymous visitor', async () => {
      for (const [uid, db] of [
        ['client-1', signedIn('client-1', 'client').firestore()],
        ['copy-1', signedIn('copy-1', 'content_manager').firestore()],
        [null, testEnv.unauthenticatedContext().firestore()],
      ] as const) {
        await assertFails(getDoc(doc(db, photoPath)));
        // A body that names THIS caller with a fresh stamp: the role refuses it.
        await assertFails(
          setDoc(
            doc(db, `appointmentPhotos/${uuidOf(3)}`),
            photoBody(uid, await emulatorNowMs(), uuidOf(3)),
          ),
        );
      }
    });

    it('admits a photo stamped now and 240 s either side of the emulator’s clock (WS-3.4, DEP-15)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      for (const [id, seconds] of [
        [uuidOf(10), 0],
        [uuidOf(11), -240],
        [uuidOf(12), 240],
      ] as const) {
        await assertSucceeds(
          setDoc(
            doc(db, `appointmentPhotos/${id}`),
            photoBody('staff-1', shifted(await emulatorNowMs(), seconds), id),
          ),
        );
      }
    });

    it('refuses a forged taker and a photo with no taker (WS-3.4, DEP-15)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertFails(
        setDoc(
          doc(db, `appointmentPhotos/${uuidOf(20)}`),
          photoBody('staff-2', await emulatorNowMs(), uuidOf(20)),
        ),
      );
      await assertFails(
        setDoc(
          doc(db, `appointmentPhotos/${uuidOf(21)}`),
          photoBody(null, await emulatorNowMs(), uuidOf(21)),
        ),
      );
    });

    it('refuses a stamp 301 s and 360 s from the emulator’s clock either way, and a stamp that is no integer (WS-3.4, DEP-15)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      for (const [id, seconds] of [
        [uuidOf(30), -301],
        [uuidOf(31), 301],
        [uuidOf(32), -360],
        [uuidOf(33), 360],
      ] as const) {
        await assertFails(
          setDoc(
            doc(db, `appointmentPhotos/${id}`),
            photoBody('staff-1', shifted(await emulatorNowMs(), seconds), id),
          ),
        );
      }
      const now = await emulatorNowMs();
      for (const [id, stamp] of [
        [uuidOf(34), now + 0.5],
        [uuidOf(35), String(now)],
        [uuidOf(36), null],
      ] as const) {
        await assertFails(
          setDoc(doc(db, `appointmentPhotos/${id}`), {
            ...photoBody('staff-1', now, id),
            takenAtUtcMs: stamp,
          }),
        );
      }
    });

    it('admits a UUID id on an existing appointment, and refuses a `photo-1`-style id and an appointment that does not exist (S-DEP-5)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertSucceeds(
        setDoc(
          doc(db, `appointmentPhotos/${uuidOf(40)}`),
          photoBody('staff-1', await emulatorNowMs(), uuidOf(40)),
        ),
      );
      // Every other fact true of `photo-9`: only its id is refused.
      await assertFails(
        setDoc(
          doc(db, 'appointmentPhotos/photo-9'),
          photoBody('staff-1', await emulatorNowMs(), 'photo-9'),
        ),
      );
      // The id, path and stamp hold; the visit it names does not exist.
      await assertFails(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(41)}`), {
          ...photoBody('staff-1', await emulatorNowMs(), uuidOf(41)),
          appointmentId: AppointmentId.of('appt-absent'),
          path: `appointmentPhotos/appt-absent/${uuidOf(41)}`,
        }),
      );
    });

    it('refuses a photo carrying a key its entity does not store (S-DEP-5)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertFails(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(42)}`), {
          ...photoBody('staff-1', await emulatorNowMs(), uuidOf(42)),
          clientPhone: '+359888123456',
        }),
      );
    });

    it('refuses an unknown origin, and a SHOT whose path names another appointment or another photo (Phase 3 flag 26, S-DEP-5)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertFails(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(43)}`), {
          ...photoBody('staff-1', await emulatorNowMs(), uuidOf(43)),
          photoOrigin: 'UPLOAD',
        }),
      );
      // `appt-2` exists: the path is refused for naming it, not for absence.
      await assertFails(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(44)}`), {
          ...photoBody('staff-1', await emulatorNowMs(), uuidOf(44)),
          path: `appointmentPhotos/appt-2/${uuidOf(44)}`,
        }),
      );
      await assertFails(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(45)}`), {
          ...photoBody('staff-1', await emulatorNowMs(), uuidOf(45)),
          path: `appointmentPhotos/appt-1/${uuidOf(46)}`,
        }),
      );
    });

    it('admits a LIBRARY photo whose path is the shop’s library object (S-DEP-5: its path stays free)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertSucceeds(
        setDoc(doc(db, `appointmentPhotos/${uuidOf(47)}`), {
          ...photoBody('staff-1', await emulatorNowMs(), uuidOf(47)),
          path: '/work/fade.jpg',
          url: 'https://media.test/work/fade.jpg',
          width: null,
          height: null,
          photoOrigin: PhotoOrigin.Library,
          label: 'Фейд · витрина',
        }),
      );
    });

    it('refuses every update — no update path exists (RU-19), the taker’s own fresh one included', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertFails(
        setDoc(doc(db, photoPath), photoBody('staff-1', await emulatorNowMs())),
      );
      await assertFails(updateDoc(doc(db, photoPath), { label: 'Фейд' }));
    });

    it('lets anyone who works the book delete a photo, not only its taker', async () => {
      const db = signedIn('staff-2', 'receptionist').firestore();
      await assertSucceeds(deleteDoc(doc(db, photoPath)));
    });
  });

  it('denies direct access to private earning, queue and till records even for desk users', async () => {
    for (const path of [
      'loyaltyPolicies/visitPoints',
      'calendarImports/barber-1',
      'walkInQueues/loc-1',
      'deposits/appt-1',
      'depositAttempts/attempt-1',
      'depositSimulator/attempt-1',
      'depositEvents/event-1',
      'prepaidVouchers/voucher-1',
      'prepaidMovements/receipt-1',
      'prepaidOperations/op-1',
      'tillShifts/loc-1/retailStock/EUR',
      'tillShifts/loc-1/retailStock/EUR/retailMovements/op-1',
      'tillShifts/loc-1/retailStock/EUR/retailReturns/op-1',
      'tillRecords/appt-1',
      'tillRecords/appt-1/tillChanges/op-1',
      'tillShifts/loc-1/tillDrawers/EUR',
      'tillShifts/loc-1/tillDrawers/EUR/tillClosings/op-2',
    ]) {
      await seed(path, { tillAction: 'CASH' });
      for (const role of ['client', 'receptionist', 'admin'] as const) {
        const ref = doc(signedIn('desk-1', role).firestore(), path);
        await assertFails(getDoc(ref));
        await assertFails(setDoc(ref, { tillAction: 'EXTERNAL_CARD' }));
        await assertFails(deleteDoc(ref));
      }
    }
  });

  describe('appointmentNotes — the team’s note on a visit, staff-only, its author and instant truthful (WS-3.4, DEP-15)', () => {
    const notePath = 'appointmentNotes/appt-1';

    /** A note as `appointmentNotes/{appointmentId}` stores it (`AppointmentNote` minus `id`). */
    const noteBody = (
      authorUserId: string | null,
      writtenAtUtcMs: UtcEpochMs,
      text = 'Иска същото като миналия път.',
    ): Omit<AppointmentNote, 'id'> =>
      ({
        text,
        authorUserId: authorUserId === null ? null : UserId.of(authorUserId),
        writtenAtUtcMs,
      }) satisfies Omit<AppointmentNote, 'id'>;

    beforeEach(async () => {
      await seed('users/staff-1', {
        linkedBarberId: appointmentFixture().barberIds[0],
      });
      await seed(notePath, noteBody('staff-1', SEPT_FIRST));
      await seedAppointments(
        'appt-1',
        'appt-2',
        'appt-new0',
        'appt-new-240',
        'appt-new240',
      );
    });

    it('requires every chair for a shared note and checks individual restrictions at save', async () => {
      const uid = 'staff-1';
      const db = signedIn(uid, Role.Barber).firestore();
      const ref = doc(db, notePath);
      const note = noteBody(uid, await emulatorNowMs());
      await assertSucceeds(setDoc(ref, note));
      const visit = appointmentFixture();
      for (const barberIds of [[], ['other'], [...visit.barberIds, 'other']]) {
        await seed('appointments/appt-1', { ...bodyOf(visit), barberIds });
        await assertFails(setDoc(ref, note));
        await assertFails(deleteDoc(ref));
      }
      await seed('settings/staffPermissions', {
        barberAppointmentEditScope: AccessScope.All,
      });
      await assertSucceeds(setDoc(ref, note));
      await seed('settings/staffPermissions/memberScopes/' + uid, {
        barberAppointmentEditScope: AccessScope.None,
        barberAppointmentCancelScope: AccessScope.All,
      });
      await assertFails(setDoc(ref, note));
      await assertFails(deleteDoc(ref));
      await assertSucceeds(getDoc(ref));
      const desk = signedIn('desk-1', Role.Receptionist).firestore();
      await assertSucceeds(
        setDoc(doc(desk, notePath), noteBody('desk-1', await emulatorNowMs())),
      );
      await seed('settings/staffPermissions', {
        receptionistAppointmentEditScope: AccessScope.Own,
      });
      await assertFails(deleteDoc(doc(desk, notePath)));
      await assertSucceeds(
        deleteDoc(doc(signedIn('owner', Role.Admin).firestore(), notePath)),
      );
    });

    it('keeps appointment notes read-only for support unless the caller also holds shop admin', async () => {
      const uid = 'support';
      const create = 'appointmentNotes/appt-2';
      const body = noteBody(uid, await emulatorNowMs());
      for (const ctx of supportSessions(uid)) {
        const db = ctx.firestore();
        await assertSucceeds(getDoc(doc(db, notePath)));
        await assertFails(setDoc(doc(db, create), body));
        await assertFails(setDoc(doc(db, notePath), body));
        await assertFails(deleteDoc(doc(db, notePath)));
      }
      const admin = signedIn(uid, Role.Sysadmin, Role.Admin).firestore();
      await assertSucceeds(setDoc(doc(admin, create), body));
      await assertSucceeds(setDoc(doc(admin, notePath), body));
      await assertSucceeds(deleteDoc(doc(admin, notePath)));
    });

    it('refuses both a late note and an overwrite on a sealed visit while allowing deletion', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      const queued = noteBody('staff-1', await emulatorNowMs());
      await seed(
        'appointments/appt-1',
        bodyOf(appointmentFixture({ attachmentsClosed: true })),
      );
      const ref = doc(db, notePath);
      await assertFails(setDoc(ref, queued));
      await assertSucceeds(deleteDoc(ref));
      await assertFails(setDoc(ref, queued));
    });

    it('lets the book read a note, and its author create and rewrite one stamped now and 240 s either side', async () => {
      const db = signedIn('staff-2', 'receptionist').firestore();
      await assertSucceeds(getDoc(doc(db, notePath)));
      for (const seconds of [0, -240, 240]) {
        // An update of the seeded note by a new author …
        await assertSucceeds(
          setDoc(
            doc(db, notePath),
            noteBody('staff-2', shifted(await emulatorNowMs(), seconds)),
          ),
        );
        // … and a create of a note that does not exist yet.
        await assertSucceeds(
          setDoc(
            doc(db, `appointmentNotes/appt-new${seconds}`),
            noteBody('staff-2', shifted(await emulatorNowMs(), seconds)),
          ),
        );
      }
    });

    it('refuses a forged author and a note with no author, on create and on update', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      for (const path of [notePath, 'appointmentNotes/appt-2']) {
        await assertFails(
          setDoc(doc(db, path), noteBody('staff-2', await emulatorNowMs())),
        );
        await assertFails(
          setDoc(doc(db, path), noteBody(null, await emulatorNowMs())),
        );
      }
    });

    it('refuses a stamp 301 s and 360 s from the emulator’s clock either way, and a stamp that is no integer', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      for (const path of [notePath, 'appointmentNotes/appt-2']) {
        for (const seconds of [-301, 301, -360, 360]) {
          await assertFails(
            setDoc(
              doc(db, path),
              noteBody('staff-1', shifted(await emulatorNowMs(), seconds)),
            ),
          );
        }
        const now = await emulatorNowMs();
        for (const stamp of [now + 0.5, String(now), null]) {
          await assertFails(
            setDoc(doc(db, path), {
              ...noteBody('staff-1', now),
              writtenAtUtcMs: stamp,
            }),
          );
        }
      }
    });

    it('admits a note on an appointment that exists, and refuses one whose appointment id names no appointment (S-DEP-5)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertSucceeds(
        setDoc(
          doc(db, 'appointmentNotes/appt-2'),
          noteBody('staff-1', await emulatorNowMs()),
        ),
      );
      await assertFails(
        setDoc(
          doc(db, 'appointmentNotes/appt-absent'),
          noteBody('staff-1', await emulatorNowMs()),
        ),
      );
    });

    it('refuses a note carrying a key its entity does not store, on create and on update (S-DEP-5)', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      for (const path of [notePath, 'appointmentNotes/appt-2']) {
        await assertFails(
          setDoc(doc(db, path), {
            ...noteBody('staff-1', await emulatorNowMs()),
            clientName: 'Иван Петров',
          }),
        );
      }
    });

    it('lets the book delete a stray note whose appointment does not exist (S-DEP-5: deletes unchanged)', async () => {
      await seed(
        'appointmentNotes/appt-absent',
        noteBody('staff-1', SEPT_FIRST),
      );
      const db = signedIn('staff-2', 'receptionist').firestore();
      await assertSucceeds(deleteDoc(doc(db, 'appointmentNotes/appt-absent')));
    });

    it('lets anyone who works the book delete a note — an empty note deletes it — not only its author', async () => {
      const db = signedIn('staff-2', 'receptionist').firestore();
      await assertSucceeds(deleteDoc(doc(db, notePath)));
    });

    it('refuses a content manager, the client and an anonymous visitor both ways', async () => {
      for (const [uid, db] of [
        ['copy-1', signedIn('copy-1', 'content_manager').firestore()],
        ['client-1', signedIn('client-1', 'client').firestore()],
        [null, testEnv.unauthenticatedContext().firestore()],
      ] as const) {
        await assertFails(getDoc(doc(db, notePath)));
        // A body that names THIS caller with a fresh stamp: the role refuses it.
        await assertFails(
          setDoc(doc(db, notePath), noteBody(uid, await emulatorNowMs())),
        );
        await assertFails(deleteDoc(doc(db, notePath)));
      }
    });
  });

  describe('auditLog — admins read, only the server writes (FIX 1)', () => {
    // The flat row a booking act commits with itself (`AuditEntry`, WS-1):
    // the actor, the context and the CUSTOMER target slices at the root
    // (D29); a system actor's row names no operation (WS-4.4).
    const row = {
      recordedAtUtcMs: utcMs('2026-09-25T13:00:00.000+03:00'),
      resourceId: AuditResourceId.forAppointment(AppointmentId.of('appt-1')),
      auditOperationId: null,
      ...Actor.system(SystemSource.FirestoreSystem),
      ...AuditContext.cancelled('CLIENT_CHANGED_PLANS', {
        cancellationFromBookingStatus: 'CONFIRMED',
        cancellationFromStatusAtUtcMs: utcMs('2026-09-24T10:00:00.000+03:00'),
      }),
      ...AuditTargetRef.customer(recordOf('client-1')),
    } satisfies Omit<AuditEntry, 'id'>;

    it.each(['admin', 'sysadmin'])(
      'refuses a %s client appending an audit row',
      async (role) => {
        await assertFails(
          setDoc(
            doc(signedIn('staff-1', role).firestore(), 'auditLog', 'row-2'),
            row,
          ),
        );
      },
    );

    it("lets an admin read a client's trail, by id and by the per-client query", async () => {
      await seed('auditLog/row-1', row);
      const admin = signedIn('staff-1', 'admin');
      await assertSucceeds(getDoc(doc(admin.firestore(), 'auditLog', 'row-1')));
      await assertSucceeds(
        getDocs(
          query(
            collection(admin.firestore(), 'auditLog'),
            where('targetCustomerId', '==', recordOf('client-1')),
          ),
        ),
      );
    });

    it.each(['receptionist', 'barber', 'content_manager', 'client'])(
      'refuses a %s reading the trail',
      async (role) => {
        await seed('auditLog/row-1', row);
        await assertFails(
          getDoc(
            doc(signedIn('user-1', role).firestore(), 'auditLog', 'row-1'),
          ),
        );
      },
    );

    it('refuses an admin rewriting or deleting a row', async () => {
      await seed('auditLog/row-1', row);
      const target = doc(
        signedIn('staff-1', 'admin').firestore(),
        'auditLog',
        'row-1',
      );
      await assertFails(
        updateDoc(target, { auditAction: AuditAction.BookingCommitted }),
      );
      await assertFails(deleteDoc(target));
    });
  });

  describe('triggerFailures — the admin pair reads the dead letters, no client writes one (WS-6, DEP-23)', () => {
    // The flat `TriggerFailure` minus its id — the event id IS the document id.
    const DEAD_LETTER = 'triggerFailures/evt-1';
    const deadLetterBody = {
      fn: 'dispatchClientProjections',
      documentPath: 'appointments/appt-1',
      attemptOutcome: 'PERMANENT',
      failureCode: 'invalid-argument',
      recordedAtUtcMs: SEPT_FIRST,
      writeOperationId: null,
    };

    beforeEach(async () => {
      await seed(DEAD_LETTER, deadLetterBody);
    });

    it.each(['admin', 'sysadmin'])(
      'lets %s read a dead letter, by id and by list',
      async (role) => {
        const db = signedIn('staff-1', role).firestore();
        await assertSucceeds(getDoc(doc(db, DEAD_LETTER)));
        await assertSucceeds(getDocs(collection(db, 'triggerFailures')));
      },
    );

    it.each(['receptionist', 'barber', 'content_manager', 'client'])(
      'refuses a %s reading the dead letters',
      async (role) => {
        const db = signedIn('user-1', role).firestore();
        await assertFails(getDoc(doc(db, DEAD_LETTER)));
        await assertFails(getDocs(collection(db, 'triggerFailures')));
      },
    );

    it('refuses an anonymous visitor the read', async () => {
      const db = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(db, DEAD_LETTER)));
      await assertFails(getDocs(collection(db, 'triggerFailures')));
    });

    it.each([
      'admin',
      'sysadmin',
      'receptionist',
      'barber',
      'content_manager',
      'client',
    ])(
      'refuses a %s creating, rewriting or deleting a dead letter',
      async (role) => {
        const db = signedIn('staff-1', role).firestore();
        await assertFails(
          setDoc(doc(db, 'triggerFailures', 'evt-2'), deadLetterBody),
        );
        await assertFails(
          updateDoc(doc(db, DEAD_LETTER), { failureCode: 'unavailable' }),
        );
        await assertFails(deleteDoc(doc(db, DEAD_LETTER)));
      },
    );

    it('refuses an anonymous visitor every write', async () => {
      const db = testEnv.unauthenticatedContext().firestore();
      await assertFails(
        setDoc(doc(db, 'triggerFailures', 'evt-2'), deadLetterBody),
      );
      await assertFails(deleteDoc(doc(db, DEAD_LETTER)));
    });
  });

  describe('clientStats — the book reads, only the server writes', () => {
    // Keyed by the client RECORD (D29): `clientStats/{customerId}`.
    const statsPath = `clientStats/${recordOf('client-1')}`;

    beforeEach(async () => {
      await seed(statsPath, statsBody('client-1'));
    });

    it.each(['barber', 'receptionist', 'admin', 'sysadmin'])(
      "lets a %s read a client's statistics",
      async (role) => {
        await assertSucceeds(
          getDoc(doc(signedIn('staff-1', role).firestore(), statsPath)),
        );
      },
    );

    it('refuses the client they describe, a content manager and an anonymous visitor', async () => {
      await assertFails(
        getDoc(doc(signedIn('client-1', 'client').firestore(), statsPath)),
      );
      await assertFails(
        getDoc(
          doc(signedIn('copy-1', 'content_manager').firestore(), statsPath),
        ),
      );
      await assertFails(
        getDoc(doc(testEnv.unauthenticatedContext().firestore(), statsPath)),
      );
    });

    it.each<[string, string]>([
      ['client-1', 'client'],
      ['staff-1', 'barber'],
      ['staff-2', 'receptionist'],
      ['staff-3', 'admin'],
      ['staff-4', 'sysadmin'],
    ])('refuses a client-side write by %s (%s)', async (uid, role) => {
      const db = signedIn(uid, role).firestore();
      await assertFails(
        setDoc(doc(db, statsPath), { ...statsBody('client-1'), version: 5 }),
      );
      await assertFails(
        setDoc(
          doc(db, `clientStats/${recordOf('client-2')}`),
          statsBody('client-2'),
        ),
      );
    });
  });

  describe('clientStats/{customerId}/restricted — lifetime spend is the shop admin’s alone', () => {
    const moneyPath = `clientStats/${recordOf('client-1')}/restricted/money`;

    beforeEach(async () => {
      await seed(moneyPath, moneyBody('client-1', 64_000));
    });

    it('lets the shop admin read lifetime spend', async () => {
      await assertSucceeds(
        getDoc(doc(signedIn('staff-1', 'admin').firestore(), moneyPath)),
      );
    });

    /**
     * Rules do not cascade: the parent's `worksTheBook()` read does not reach
     * this subcollection, so a barber who reads the stats whole still never
     * sees the spend — and sysadmin, a support role, is left out on purpose.
     */
    it.each<[string, string]>([
      ['staff-2', 'barber'],
      ['staff-3', 'receptionist'],
      ['staff-4', 'sysadmin'],
      ['copy-1', 'content_manager'],
      ['client-1', 'client'],
    ])('refuses %s (%s)', async (uid, role) => {
      await assertFails(
        getDoc(doc(signedIn(uid, role).firestore(), moneyPath)),
      );
    });

    it('refuses every client-side write, the admin’s included', async () => {
      for (const role of ['admin', 'sysadmin']) {
        await assertFails(
          setDoc(
            doc(signedIn('staff-1', role).firestore(), moneyPath),
            moneyBody('client-1', 0),
          ),
        );
      }
    });
  });

  describe('barbers/{barberId}/restricted — the account lock is callable-only (staff analytics)', () => {
    const lockPath = 'barbers/ivan/restricted/link';

    beforeEach(async () => {
      await seed(lockPath, { linkedUserId: 'staff-1' });
    });

    /**
     * `barbers/*` is public, and rules do not cascade: the record's public
     * read never reaches its lock, so no uid is published — not even to the
     * shop admin, who links accounts through `setRoles` alone.
     */
    it.each<[string, string]>([
      ['staff-1', 'admin'],
      ['staff-2', 'barber'],
      ['staff-3', 'receptionist'],
      ['staff-4', 'sysadmin'],
      ['client-1', 'client'],
    ])('refuses %s (%s) a read and a write', async (uid, role) => {
      const db = signedIn(uid, role).firestore();
      await assertFails(getDoc(doc(db, lockPath)));
      await assertFails(setDoc(doc(db, lockPath), { linkedUserId: uid }));
    });

    it('refuses an anonymous visitor, who may read the barber record itself', async () => {
      const anon = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(anon, lockPath)));
    });
  });

  describe('the loyalty catalogue — anyone signed in reads, nobody writes (2026-09-28)', () => {
    // Trimmed documents (flat root keys, flip 3): rules check who, never the shape.
    const catalogue = [
      [
        'badgeCategories/cat-mastery',
        { badgeCategoryKind: BadgeCategoryKind.Mastery, order: 2 },
      ],
      ['badgeSeries/series-svc-fade', { categoryId: 'cat-mastery', order: 7 }],
      [
        'seasons/season-2026-autumn',
        { seasonKind: SeasonKind.Season, version: 1 },
      ],
      ['tierDefinitions/gold', { rank: 2, version: 1 }],
      ['rewardsCatalog/reward-beard', { cost: 120, enabled: true }],
      ['streakDefinitions/cadence', { rules: [], updatedAtUtcMs: 0 }],
    ] as const;

    beforeEach(async () => {
      for (const [path, data] of catalogue) await seed(path, data);
    });

    it.each(catalogue.map(([path]) => path))(
      'lets a client and a barber read %s, and refuses an anonymous visitor',
      async (path) => {
        await assertSucceeds(
          getDoc(doc(signedIn('client-1', 'client').firestore(), path)),
        );
        await assertSucceeds(
          getDoc(doc(signedIn('staff-1', 'barber').firestore(), path)),
        );
        await assertFails(
          getDoc(doc(testEnv.unauthenticatedContext().firestore(), path)),
        );
      },
    );

    it('lets a signed-in client list a whole catalogue collection', async () => {
      await assertSucceeds(
        getDocs(
          collection(signedIn('client-1', 'client').firestore(), 'badgeSeries'),
        ),
      );
    });

    it.each(catalogue.map(([path]) => path))(
      'refuses a client-side write to %s, the admin’s included',
      async (path) => {
        await assertFails(
          setDoc(doc(signedIn('staff-1', 'admin').firestore(), path), {
            order: 0,
          }),
        );
        await assertFails(
          deleteDoc(doc(signedIn('staff-2', 'sysadmin').firestore(), path)),
        );
      },
    );
  });

  describe('loyaltyAccounts — the book and the client they describe read it, only the server writes it (2026-09-28, 2026-12-23)', () => {
    // Keyed by the client RECORD (D29, flip 3): `loyaltyAccounts/{customerId}`.
    const accountPath = `loyaltyAccounts/${recordOf('client-1')}`;
    const progressPath = `${accountPath}/badgeProgress/series-svc-fade`;
    const trackPath = `${accountPath}/seasonProgress/season-2026-autumn`;

    beforeEach(async () => {
      await seed(accountPath, {
        customerId: recordOf('client-1'),
        balance: 358,
        seq: 35,
      } satisfies Partial<Omit<LoyaltyAccount, 'id'>>);
      await seed(progressPath, { value: 24, earned: [] });
      await seed(trackPath, { trackValue: 2, trackLevel: 2 });
    });

    it.each(['barber', 'receptionist', 'admin', 'sysadmin'])(
      "lets a %s read a client's account, progress and season track",
      async (role) => {
        const db = signedIn('staff-1', role).firestore();
        await assertSucceeds(getDoc(doc(db, accountPath)));
        await assertSucceeds(getDoc(doc(db, progressPath)));
        await assertSucceeds(getDoc(doc(db, trackPath)));
        await assertSucceeds(
          getDocs(collection(db, accountPath, 'badgeProgress')),
        );
      },
    );

    /** Links client records to accounts, as the server writes them (D29). */
    const linkRecord = (record: string, userId: string | null) =>
      seed(`customers/${record}`, {
        userId: userId === null ? null : UserId.of(userId),
      } satisfies Partial<Omit<Customer, 'id'>>);

    it('lets the client they describe read their own account and medals, one by one and as a list', async () => {
      await linkRecord(recordOf('client-1'), 'client-1');
      const db = signedIn('client-1', 'client').firestore();

      const own = await assertSucceeds(getDoc(doc(db, accountPath)));
      expect(own.data()?.['balance']).toBe(358);
      await assertSucceeds(getDoc(doc(db, progressPath)));
      const medals = await assertSucceeds(
        getDocs(collection(db, accountPath, 'badgeProgress')),
      );
      expect(medals.size).toBe(1);
    });

    it('keeps the season track the book’s — no client page reads it', async () => {
      await linkRecord(recordOf('client-1'), 'client-1');
      const db = signedIn('client-1', 'client').firestore();

      await assertFails(getDoc(doc(db, trackPath)));
      await assertFails(getDocs(collection(db, accountPath, 'seasonProgress')));
    });

    it('refuses another client, a content manager and an anonymous visitor', async () => {
      await linkRecord(recordOf('client-1'), 'client-1');
      // The other client is a client of the shop too, with a record and an
      // account of their own: having one opens nobody else's.
      await linkRecord(recordOf('client-2'), 'client-2');
      await seed(`loyaltyAccounts/${recordOf('client-2')}`, {
        customerId: recordOf('client-2'),
        balance: 10,
        seq: 1,
      } satisfies Partial<Omit<LoyaltyAccount, 'id'>>);

      for (const db of [
        signedIn('client-2', 'client').firestore(),
        signedIn('copy-1', 'content_manager').firestore(),
        testEnv.unauthenticatedContext().firestore(),
      ]) {
        await assertFails(getDoc(doc(db, accountPath)));
        await assertFails(getDoc(doc(db, progressPath)));
        await assertFails(getDoc(doc(db, trackPath)));
        await assertFails(
          getDocs(collection(db, accountPath, 'badgeProgress')),
        );
      }
    });

    it('refuses a client every list of accounts — the one naming their own record included', async () => {
      await linkRecord(recordOf('client-1'), 'client-1');
      const db = signedIn('client-1', 'client').firestore();

      await assertFails(getDocs(collection(db, 'loyaltyAccounts')));
      await assertFails(
        getDocs(
          query(
            collection(db, 'loyaltyAccounts'),
            where('balance' satisfies keyof LoyaltyAccount, '>', 0),
          ),
        ),
      );
    });

    // The link is the RECORD's `userId` and nothing else: the id's text (a
    // digest of the uid) proves nothing, and neither does a body's own key.
    it('refuses everyone but the book where the record names no account, another one, or is not there', async () => {
      const db = signedIn('client-1', 'client').firestore();
      const barber = signedIn('staff-1', 'barber').firestore();

      // No `customers` document at all.
      await assertFails(getDoc(doc(db, accountPath)));
      await assertSucceeds(getDoc(doc(barber, accountPath)));

      // A walk-in's: no account.
      await linkRecord(recordOf('client-1'), null);
      await assertFails(getDoc(doc(db, accountPath)));
      await assertFails(getDoc(doc(db, progressPath)));

      // Another account's.
      await linkRecord(recordOf('client-1'), 'client-9');
      await assertFails(getDoc(doc(db, accountPath)));
      await assertFails(getDoc(doc(db, progressPath)));
    });

    it.each<[string, string]>([
      ['client-1', 'client'],
      ['staff-1', 'barber'],
      ['staff-2', 'admin'],
      ['staff-3', 'sysadmin'],
    ])('refuses a client-side write by %s (%s)', async (uid, role) => {
      const db = signedIn(uid, role).firestore();
      await assertFails(setDoc(doc(db, accountPath), { balance: 9999 }));
      await assertFails(
        setDoc(doc(db, progressPath), { value: 25, earned: [] }),
      );
      await assertFails(
        setDoc(doc(db, trackPath), { trackValue: 5, trackLevel: 5 }),
      );
    });
  });

  describe('clientJournal — the book reads client-visible rows only (2026-09-28)', () => {
    // Keyed by the client RECORD (D29, flip 3): `{customerId}_{seq:06}`, the
    // flat root keys the rule and the ledger query read.
    const record = recordOf('client-1');
    const rowPath = (seq: number) =>
      `clientJournal/${JournalEntryId.forEntry(record, seq)}`;
    const pointRow = {
      customerId: record,
      seq: 1,
      journalVisibility: JournalVisibility.Client,
      journalEffect: JournalEffect.Points,
      pointsDelta: 17,
    } satisfies Partial<JournalEntry>;
    const staffRow = {
      customerId: record,
      seq: 2,
      journalVisibility: JournalVisibility.Staff,
      journalEffect: JournalEffect.Pause,
    } satisfies Partial<JournalEntry>;

    beforeEach(async () => {
      await seed(rowPath(1), pointRow);
      await seed(rowPath(2), staffRow);
    });

    it('lets the book read a client-visible row, and never a staff row', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertSucceeds(getDoc(doc(db, rowPath(1))));
      await assertFails(getDoc(doc(db, rowPath(2))));
    });

    it('lets the ledger query through only with its visibility filter', async () => {
      const db = signedIn('staff-1', 'receptionist').firestore();
      await assertSucceeds(
        getDocs(
          query(
            collection(db, 'clientJournal'),
            where('customerId' satisfies keyof JournalEntry, '==', record),
            where(
              'journalVisibility' satisfies keyof JournalEntry,
              '==',
              JournalVisibility.Client,
            ),
            where(
              'journalEffect' satisfies keyof JournalEntry,
              '==',
              JournalEffect.Points,
            ),
          ),
        ),
      );
      await assertFails(
        getDocs(
          query(
            collection(db, 'clientJournal'),
            where('customerId' satisfies keyof JournalEntry, '==', record),
          ),
        ),
      );
    });

    // Their own rows included: a row carries the staff account that wrote it
    // (the `Actor` slice), and no client page reads the ledger.
    it('refuses the client they are about, a content manager and an anonymous visitor', async () => {
      await seed(`customers/${record}`, {
        userId: UserId.of('client-1'),
      } satisfies Partial<Omit<Customer, 'id'>>);
      for (const db of [
        signedIn('client-1', 'client').firestore(),
        signedIn('copy-1', 'content_manager').firestore(),
        testEnv.unauthenticatedContext().firestore(),
      ]) {
        await assertFails(getDoc(doc(db, rowPath(1))));
      }
    });

    it('rejects a client awarding or reversing their own visit points, including a direct balance edit', async () => {
      await seed(`customers/${record}`, { userId: UserId.of('client-1') });
      const account = `loyaltyAccounts/${record}`;
      await seed(account, { customerId: record, balance: 17, seq: 1 });
      const db = signedIn('client-1', 'client').firestore();
      await assertSucceeds(getDoc(doc(db, account)));
      await assertFails(updateDoc(doc(db, account), { balance: 34, seq: 2 }));
      await assertFails(updateDoc(doc(db, rowPath(1)), { pointsDelta: 34 }));
      for (const delta of [17, -17]) {
        await assertFails(
          setDoc(doc(db, rowPath(3)), {
            ...pointRow,
            seq: 3,
            pointsDelta: delta,
            appointmentId: AppointmentId.of('visit'),
            reverses: delta < 0 ? JournalEntryId.forEntry(record, 1) : null,
          }),
        );
      }
    });

    it('refuses every client-side write — the journal is append-only, and the server’s', async () => {
      for (const role of ['barber', 'admin', 'sysadmin']) {
        const db = signedIn('staff-1', role).firestore();
        await assertFails(
          setDoc(doc(db, rowPath(3)), {
            ...pointRow,
            seq: 3,
          }),
        );
        await assertFails(deleteDoc(doc(db, rowPath(1))));
      }
    });
  });

  describe('streakDefinitions — staff read the rule, the admin pair reads its history, the server publishes (2026-09-29)', () => {
    const headPath = 'streakDefinitions/cadence';
    const versionsPath = `${headPath}/versions`;
    const firstPath = `${versionsPath}/${StreakDefinitionVersionId.forVersion(1)}`;
    const secondPath = `${versionsPath}/${StreakDefinitionVersionId.forVersion(2)}`;

    /**
     * The rule's documents as the callable leaves them: the seeded head
     * and its first version, then one publish that waits (grace from 7
     * days to 10, from 5.10) — the flat bodies (`StreakDefinition`,
     * `StreakDefinitionVersion` minus `id`, flip 3), built from the shared
     * rhythm fixtures of `@creativo/domains/<owner>/testing`, so the rules are held to the
     * documents the server writes.
     */
    async function published(): Promise<{
      head: Omit<StreakDefinition, 'id'>;
      versions: Readonly<Record<string, object>>;
    }> {
      const publishedAtUtcMs = utcMs('2026-09-29T10:00:00+03:00');
      const wider = {
        ...StreakRule.DEFAULT,
        version: 2,
        effectiveFromLocalDate: localDate('2026-10-05'),
        graceDays: 10,
      };
      const { id: headId, ...head } = streakDefinitionFixture({
        rules: [
          {
            ...StreakRule.DEFAULT,
            headRole: HeadRole.Current,
            streakTransition: null,
          },
          {
            ...wider,
            headRole: HeadRole.Scheduled,
            streakTransition: StreakTransition.Grandfather,
          },
        ],
        updatedAtUtcMs: publishedAtUtcMs,
      });
      const { id: firstId, ...first } = streakDefinitionVersionFixture();
      const { id: secondId, ...second } = streakDefinitionVersionFixture({
        ...wider,
        id: StreakDefinitionVersionId.forVersion(2),
        publishedAtUtcMs,
        publishedByUserId: UserId.of('staff-2'),
        streakTransition: StreakTransition.Grandfather,
        streakRuleDirection: StreakRuleDirection.Looser,
        changed: [StreakRuleParameter.GraceDays],
        requestId: PublishRequestId.of('req-wider-grace'),
        withdrawnAtUtcMs: null,
      } satisfies Partial<StreakDefinitionVersion>);
      expect(headId).toBe('cadence');
      return { head, versions: { [firstId]: first, [secondId]: second } };
    }

    /** The newest versions first, as the repository asks for the history. */
    const history = (db: ReturnType<RulesTestContext['firestore']>) =>
      getDocs(
        query(
          collection(db, versionsPath),
          orderBy('version', 'desc'),
          limit(20),
        ),
      );

    beforeEach(async () => {
      const { head, versions } = await published();
      await seed(headPath, { ...head });
      for (const [id, version] of Object.entries(versions)) {
        await seed(`${versionsPath}/${id}`, { ...version });
      }
    });

    // §4.3, case 1.
    it('lets a barber read the head, and refuses them a version', async () => {
      const db = signedIn('staff-1', 'barber').firestore();
      await assertSucceeds(getDoc(doc(db, headPath)));
      await assertFails(getDoc(doc(db, firstPath)));
      await assertFails(getDoc(doc(db, secondPath)));
      await assertFails(history(db));
      await assertFails(getDocs(collection(db, versionsPath)));
    });

    // §4.3, case 2.
    it.each(['admin', 'sysadmin'])(
      'lets an %s read a version, and the history newest first',
      async (role) => {
        const db = signedIn('staff-2', role).firestore();
        await assertSucceeds(getDoc(doc(db, headPath)));
        await assertSucceeds(getDoc(doc(db, firstPath)));
        const listed = await assertSucceeds(history(db));
        expect(listed.docs.map((entry) => entry.id)).toEqual([
          '000002',
          '000001',
        ]);
        expect(listed.docs[0]?.data()).toMatchObject({
          version: 2,
          graceDays: 10,
          effectiveFromLocalDate: '2026-10-05',
          requestId: 'req-wider-grace',
          withdrawnAtUtcMs: null,
        });
      },
    );

    // §4.3, case 3.
    it.each(['admin', 'sysadmin'])(
      'refuses an %s’s CLIENT write, to the head and to a version: a rule is published by the callable',
      async (role) => {
        const db = signedIn('staff-2', role).firestore();
        const { head, versions } = await published();
        await assertFails(setDoc(doc(db, headPath), { ...head }));
        await assertFails(updateDoc(doc(db, headPath), { rules: [] }));
        await assertFails(deleteDoc(doc(db, headPath)));
        await assertFails(
          setDoc(doc(db, 'streakDefinitions/another'), { ...head }),
        );
        await assertFails(
          setDoc(doc(db, `${versionsPath}/000003`), {
            ...versions['000002'],
            version: 3,
          }),
        );
        // The one field of a version that is ever set later is the server's too.
        await assertFails(
          updateDoc(doc(db, secondPath), {
            withdrawnAtUtcMs: utcMs('2026-09-29T11:00:00+03:00'),
          }),
        );
        await assertFails(deleteDoc(doc(db, firstPath)));
      },
    );

    // §4.3, case 4.
    it('refuses an anonymous read, of the head and of a version', async () => {
      const db = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(db, headPath)));
      await assertFails(getDoc(doc(db, firstPath)));
      await assertFails(history(db));
    });

    it('lets the rest of the staff and a client read the head, and none of them a version', async () => {
      for (const [uid, role] of [
        ['staff-3', 'receptionist'],
        ['copy-1', 'content_manager'],
        ['client-1', 'client'],
      ] as const) {
        const db = signedIn(uid, role).firestore();
        await assertSucceeds(getDoc(doc(db, headPath)));
        await assertFails(getDoc(doc(db, firstPath)));
        await assertFails(history(db));
      }
    });

    it('refuses every other client-side write, whoever signs in', async () => {
      for (const [uid, role] of [
        ['staff-1', 'barber'],
        ['staff-3', 'receptionist'],
        ['client-1', 'client'],
      ] as const) {
        const db = signedIn(uid, role).firestore();
        await assertFails(updateDoc(doc(db, headPath), { rules: [] }));
        await assertFails(
          updateDoc(doc(db, firstPath), { publishedByUserId: uid }),
        );
      }
    });
  });

  describe('coupons — every signed-in account reads one; no client writes one, the admin included (OR-58)', () => {
    const couponPath = 'coupons/coupon-birthday';

    /**
     * The birthday coupon as `coupons/{id}` stores it (`Coupon`, flip 1):
     * the value, the expiry and the occasion slices at the root — what the
     * seed writes through the Admin SDK.
     */
    function birthday(percent: number): Omit<Coupon, 'id'> {
      return {
        name: 'Рожден ден',
        code: null,
        combinability: Combinability.Exclusive,
        usageLimit: null,
        couponStatus: CouponStatus.Enabled,
        couponOccasion: CouponOccasion.Birthday,
        ...unwrapOk(CouponValue.percentOff(percent)),
        ...unwrapOk(CouponExpiryRule.days(30)),
      } satisfies Omit<Coupon, 'id'>;
    }

    it('reads the coupon as stored — its occasion, or the field as `null` when it is tied to none', async () => {
      await seed(couponPath, birthday(20));
      for (const [uid, role] of [
        ['staff-1', 'barber'],
        ['client-1', 'client'],
      ] as const) {
        const snapshot = await assertSucceeds(
          getDoc(doc(signedIn(uid, role).firestore(), couponPath)),
        );
        expect(snapshot.data()).toEqual(birthday(20));
      }
      await seed(couponPath, { ...birthday(20), couponOccasion: null });
      const snapshot = await assertSucceeds(
        getDoc(doc(signedIn('client-1', 'client').firestore(), couponPath)),
      );
      expect(snapshot.data()).toHaveProperty('couponOccasion', null);
    });

    it('refuses every write to every role — the admin pair included', async () => {
      await seed(couponPath, birthday(20));
      for (const [uid, role] of [
        ['staff-2', 'admin'],
        ['staff-4', 'sysadmin'],
        ['staff-1', 'barber'],
        ['staff-3', 'receptionist'],
        ['client-1', 'client'],
      ] as const) {
        const db = signedIn(uid, role).firestore();
        await assertFails(setDoc(doc(db, couponPath), birthday(25)));
        await assertFails(
          updateDoc(doc(db, couponPath), { couponOccasion: null }),
        );
        await assertFails(deleteDoc(doc(db, couponPath)));
        await assertFails(setDoc(doc(db, 'coupons/coupon-new'), birthday(10)));
      }
    });
  });

  describe('the card’s new reads: a holder’s vouchers, the activity, the shop’s statistics (2026-09-29)', () => {
    /** A trimmed flat row (flip 3): the root keys the rule and the query read. */
    const record = recordOf('client-1');
    const journalRow = (
      seq: number,
      journalEffect: JournalEffect,
      journalVisibility: JournalVisibility = JournalVisibility.Client,
    ) =>
      ({
        customerId: record,
        seq,
        journalVisibility,
        journalEffect,
      }) satisfies Partial<JournalEntry>;
    const rowPath = (seq: number) =>
      `clientJournal/${JournalEntryId.forEntry(record, seq)}`;

    beforeEach(async () => {
      await seed('giftVouchers/v-georgi', voucherBody('client-1', 'GIFT50'));
      await seed('giftVouchers/v-martin', voucherBody('client-2', 'GIFT2025'));
      await seed('giftVouchers/v-paper', voucherBody(null, 'GIFT5'));
      await seed(rowPath(1), journalRow(1, JournalEffect.Points));
      await seed(rowPath(2), journalRow(2, JournalEffect.Tier));
      await seed(rowPath(3), journalRow(3, JournalEffect.Reward));
      await seed(rowPath(4), journalRow(4, JournalEffect.Redemption));
      await seed(rowPath(5), journalRow(5, JournalEffect.Achievement));
      await seed(rowPath(6), journalRow(6, JournalEffect.Streak));
      await seed(
        rowPath(7),
        journalRow(7, JournalEffect.Pause, JournalVisibility.Staff),
      );
      for (const uid of ['client-1', 'client-2', 'client-3']) {
        await seed(`clientStats/${recordOf(uid)}`, statsBody(uid));
        await seed(
          `clientStats/${recordOf(uid)}/restricted/money`,
          moneyBody(uid, 12_000),
        );
      }
    });

    const heldBy = (
      db: ReturnType<RulesTestContext['firestore']>,
      holder: string,
    ) =>
      getDocs(
        query(
          collection(db, 'giftVouchers'),
          where('holderUserId' satisfies keyof GiftVoucher, '==', holder),
        ),
      );

    it('lets the book list the vouchers a client holds, and the client their own', async () => {
      const barber = await assertSucceeds(
        heldBy(signedIn('staff-1', 'barber').firestore(), 'client-1'),
      );
      expect(barber.docs.map((entry) => entry.id)).toEqual(['v-georgi']);

      const holder = await assertSucceeds(
        heldBy(signedIn('client-1', 'client').firestore(), 'client-1'),
      );
      expect(holder.docs.map((entry) => entry.id)).toEqual(['v-georgi']);
    });

    it('refuses a client the list of somebody else’s vouchers, and an anonymous visitor any', async () => {
      await assertFails(
        heldBy(signedIn('client-1', 'client').firestore(), 'client-2'),
      );
      await assertFails(
        heldBy(testEnv.unauthenticatedContext().firestore(), 'client-1'),
      );
    });

    /**
     * The activity's query for one pill, given as the effects the pill
     * holds (`JournalFeed.effectsOf`) — the journal port's own query: the
     * record, the client-visible rows, the pill's effects, newest first,
     * older than the cursor's `seq`.
     */
    const activity = (
      db: ReturnType<RulesTestContext['firestore']>,
      effects: readonly JournalEffect[],
      beforeSeq: number | null = null,
    ) =>
      getDocs(
        query(
          collection(db, 'clientJournal'),
          where('customerId' satisfies keyof JournalEntry, '==', record),
          where(
            'journalVisibility' satisfies keyof JournalEntry,
            '==',
            JournalVisibility.Client,
          ),
          where('journalEffect' satisfies keyof JournalEntry, 'in', [
            ...effects,
          ]),
          ...(beforeSeq === null ? [] : [where('seq', '<', beforeSeq)]),
          orderBy('seq', 'desc'),
          limit(3),
        ),
      );

    it('lets the activity’s query through: every pill, newest first, older than the cursor', async () => {
      const db = signedIn('staff-1', 'barber').firestore();

      const all = JournalFeed.effectsOf(JournalFeed.All);
      const rewards = JournalFeed.effectsOf(JournalFeed.Rewards);
      const status = JournalFeed.effectsOf(JournalFeed.Status);

      const newest = await assertSucceeds(activity(db, all));
      expect(newest.docs.map((entry) => entry.data()['seq'])).toEqual([
        5, 4, 3,
      ]);
      const older = await assertSucceeds(activity(db, all, 3));
      expect(older.docs.map((entry) => entry.data()['seq'])).toEqual([2, 1]);
      const given = await assertSucceeds(activity(db, rewards));
      expect(given.docs.map((entry) => entry.data()['seq'])).toEqual([4, 3]);
      const tier = await assertSucceeds(activity(db, status));
      expect(tier.docs.map((entry) => entry.data()['seq'])).toEqual([2]);
    });

    it('refuses the activity’s query without its visibility filter, and to the client', async () => {
      await assertFails(
        getDocs(
          query(
            collection(
              signedIn('staff-1', 'barber').firestore(),
              'clientJournal',
            ),
            where('customerId' satisfies keyof JournalEntry, '==', record),
            where('journalEffect' satisfies keyof JournalEntry, 'in', [
              ...JournalFeed.effectsOf(JournalFeed.All),
            ]),
            orderBy('seq', 'desc'),
          ),
        ),
      );
      await assertFails(
        activity(
          signedIn('client-1', 'client').firestore(),
          JournalFeed.effectsOf(JournalFeed.All),
        ),
      );
    });

    const statsPage = (
      db: ReturnType<RulesTestContext['firestore']>,
      after: string | null,
    ) =>
      getDocs(
        query(
          collection(db, 'clientStats'),
          orderBy(documentId()),
          ...(after === null ? [] : [startAfter(after)]),
          limit(2),
        ),
      );

    it.each(['barber', 'receptionist', 'admin', 'sysadmin'])(
      'lets a %s walk the shop’s statistics a page at a time, and never meets the spend',
      async (role) => {
        const db = signedIn('staff-1', role).firestore();

        // The records in document-id order, as the walk pages them.
        const [one, two, three] = ['client-1', 'client-2', 'client-3']
          .map(recordOf)
          .sort();
        const first = await assertSucceeds(statsPage(db, null));
        expect(first.docs.map((entry) => entry.id)).toEqual([one, two]);
        const second = await assertSucceeds(statsPage(db, two ?? ''));
        expect(second.docs.map((entry) => entry.id)).toEqual([three]);
        expect(
          [...first.docs, ...second.docs].every(
            (entry) => entry.ref.parent.path === 'clientStats',
          ),
        ).toBe(true);
      },
    );

    it('refuses the walk to a client, a content manager and an anonymous visitor', async () => {
      for (const db of [
        signedIn('client-1', 'client').firestore(),
        signedIn('copy-1', 'content_manager').firestore(),
        testEnv.unauthenticatedContext().firestore(),
      ]) {
        await assertFails(statsPage(db, null));
      }
    });
  });

  // ── Phase 4a 4A-3 (4), (5): the callables took the client writes ──────

  describe('impersonationSessions — the admin pair reads, only the callables write (4A-3 (4))', () => {
    const SESSION = 'impersonationSessions/imp-1';
    const sessionBody = {
      adminUserId: 'staff-1',
      targetUserId: 'client-1',
      impersonationScope: 'READ',
      reason: 'support ticket 42',
      impersonationStatus: 'ACTIVE',
      startedAtUtcMs: SEPT_FIRST,
      expiresAtUtcMs: SEPT_FIRST + 3_600_000,
    };

    beforeEach(async () => {
      await seed(SESSION, sessionBody);
    });

    it.each(['admin', 'sysadmin'])(
      'lets %s read a session, by id and by list — the read is unchanged',
      async (role) => {
        const db = signedIn('staff-1', role).firestore();
        await assertSucceeds(getDoc(doc(db, SESSION)));
        await assertSucceeds(getDocs(collection(db, 'impersonationSessions')));
      },
    );

    it('refuses a client, a barber and an anonymous visitor the read', async () => {
      for (const db of [
        signedIn('client-1', 'client').firestore(),
        signedIn('staff-2', 'barber').firestore(),
        testEnv.unauthenticatedContext().firestore(),
      ]) {
        await assertFails(getDoc(doc(db, SESSION)));
      }
    });

    it.each(['admin', 'sysadmin'])(
      'refuses %s opening, ending or deleting a session from the client SDK',
      async (role) => {
        const db = signedIn('staff-1', role).firestore();
        await assertFails(
          setDoc(doc(db, 'impersonationSessions', 'imp-2'), sessionBody),
        );
        await assertFails(
          updateDoc(doc(db, SESSION), {
            impersonationStatus: 'ENDED',
            endedAtUtcMs: SEPT_FIRST + 600_000,
          }),
        );
        await assertFails(deleteDoc(doc(db, SESSION)));
      },
    );
  });

  it('only a callable may read or change private staff invitations, including for the owner', async () => {
    const path = 'staffInvites/offer';
    const body = { inviteeEmail: 'colleague@example.test' };
    await seed(path, body);
    for (const context of [
      testEnv.unauthenticatedContext(),
      signedIn('client-1', 'client'),
      signedIn('staff-1', 'barber'),
      signedIn('owner', 'admin'),
    ]) {
      const store = context.firestore();
      await assertFails(getDoc(doc(store, path)));
      await assertFails(getDocs(collection(store, 'staffInvites')));
      await assertFails(setDoc(doc(store, 'staffInvites/new'), body));
      await assertFails(
        updateDoc(doc(store, path), { grantedRoles: ['admin'] }),
      );
      await assertFails(deleteDoc(doc(store, path)));
    }
  });

  describe('refer a friend — the server writes all of it, the inviter reads their own copy', () => {
    const INVITATION = 'invitations/inv-1';
    const REFERRAL = 'referrals/cus-friend';
    const COPY = 'users/client-1/invitedFriends/inv-1_000001';
    const invitationBody = {
      inviterUserId: 'client-1',
      inviterName: 'Мария',
      redemptionCount: 1,
      inviterRewardPoints: 30,
      friendRewardPoints: 20,
    };
    const copyBody = {
      friendFirstName: 'Георги',
      friendJoinedAtUtcMs: SEPT_FIRST,
      referralStep: 'JOINED',
      inviterRewardPoints: 30,
      friendRewardPoints: 20,
    };

    beforeEach(async () => {
      await seed(INVITATION, invitationBody);
      await seed(REFERRAL, {
        inviterUserId: 'client-1',
        invitedFriendId: 'inv-1_000001',
        referralStep: 'JOINED',
      });
      await seed(COPY, copyBody);
    });

    it('an invitation is the staff’s to read; no client gets or lists one, the inviter included', async () => {
      const staff = signedIn('staff-1', 'barber').firestore();
      await assertSucceeds(getDoc(doc(staff, INVITATION)));
      await assertSucceeds(getDocs(collection(staff, 'invitations')));
      for (const uid of ['client-1', 'client-2']) {
        const client = signedIn(uid, 'client').firestore();
        await assertFails(getDoc(doc(client, INVITATION)));
        await assertFails(getDocs(collection(client, 'invitations')));
      }
      await assertFails(
        getDoc(doc(testEnv.unauthenticatedContext().firestore(), INVITATION)),
      );
    });

    it('no client makes an invitation, raises its reward or counts it', async () => {
      const inviter = signedIn('client-1', 'client').firestore();
      await assertFails(
        setDoc(doc(inviter, 'invitations', 'inv-2'), {
          ...invitationBody,
          inviterRewardPoints: 5000,
        }),
      );
      for (const change of [
        { redemptionCount: 2 },
        { inviterRewardPoints: 5000 },
      ]) {
        await assertFails(updateDoc(doc(inviter, INVITATION), change));
      }
    });

    it('a referral is nobody’s to read or write — the inviter, the friend and the staff alike', async () => {
      for (const context of [
        signedIn('client-1', 'client'),
        signedIn('client-2', 'client'),
        signedIn('staff-1', 'barber'),
      ]) {
        const db = context.firestore();
        await assertFails(getDoc(doc(db, REFERRAL)));
        await assertFails(getDocs(collection(db, 'referrals')));
        await assertFails(
          updateDoc(doc(db, REFERRAL), { referralStep: 'COMPLETED' }),
        );
      }
    });

    it('the inviter reads and lists their invited friends; nobody else does, the staff included', async () => {
      const own = signedIn('client-1', 'client').firestore();
      await assertSucceeds(getDoc(doc(own, COPY)));
      await assertSucceeds(
        getDocs(collection(own, 'users/client-1/invitedFriends')),
      );
      for (const context of [
        signedIn('client-2', 'client'),
        signedIn('staff-1', 'barber'),
      ]) {
        const db = context.firestore();
        await assertFails(getDoc(doc(db, COPY)));
        await assertFails(
          getDocs(collection(db, 'users/client-1/invitedFriends')),
        );
      }
    });

    it('the inviter moves no friend along, adds none and removes none', async () => {
      const own = signedIn('client-1', 'client').firestore();
      await assertFails(
        updateDoc(doc(own, COPY), {
          referralStep: 'COMPLETED',
          referralRewardOutcome: 'PAID',
        }),
      );
      await assertFails(
        setDoc(
          doc(own, 'users/client-1/invitedFriends/inv-1_000002'),
          copyBody,
        ),
      );
      await assertFails(deleteDoc(doc(own, COPY)));
    });
  });

  describe('a support read-as (OR-24) — reads what its target reads, writes nothing, is nobody past impExp', () => {
    const notePath = 'appointmentNotes/appt-1';
    const moneyPath = `clientStats/${recordOf('client-1')}/restricted/money`;

    /** The target's own role claims and the four read-as claims, `impExp` as given. */
    function readAs(
      uid: string,
      impExp: unknown,
      ...roles: string[]
    ): RulesTestContext {
      return testEnv.authenticatedContext(uid, {
        roles,
        imp: 'imp-1',
        impBy: 'u-support',
        impScope: 'READ',
        impExp,
      });
    }

    /** A note as `appointmentNotes/{appointmentId}` stores it. */
    const note = (authorUserId: string, writtenAtUtcMs: UtcEpochMs) => ({
      text: 'Иска същото като миналия път.',
      authorUserId,
      writtenAtUtcMs,
    });

    beforeEach(async () => {
      await seedAppointments('appt-1', 'appt-2');
      await seed(notePath, note('staff-1', SEPT_FIRST));
      await seed(moneyPath, moneyBody('client-1', 64_000));
    });

    it('keeps the private group directory closed even when reading as a shop admin', async () => {
      const path = 'settings/staffPermissions/staffPolicy/current';
      await seed(path, {
        policyRevision: 'operation-perm-0000000001',
        policies: [],
      });
      const db = readAs(
        'owner-1',
        (await emulatorNowMs()) + 600_000,
        Role.Admin,
      ).firestore();
      await assertSucceeds(getDoc(doc(db, 'settings/staffPermissions')));
      await assertFails(getDoc(doc(db, path)));
    });

    it('reads what its target reads while its window is open', async () => {
      const now = await emulatorNowMs();
      const db = readAs(
        'staff-1',
        now + 10 * 60_000,
        'barber',
        'admin',
      ).firestore();
      await assertSucceeds(getDoc(doc(db, notePath)));
    });

    it('writes nothing — a note its target may write is refused to it, and so is a delete', async () => {
      const own = signedIn('staff-1', 'barber', 'admin').firestore();
      await assertSucceeds(
        setDoc(
          doc(own, 'appointmentNotes/appt-2'),
          note('staff-1', await emulatorNowMs()),
        ),
      );
      const now = await emulatorNowMs();
      const db = readAs(
        'staff-1',
        now + 10 * 60_000,
        'barber',
        'admin',
      ).firestore();
      await assertFails(setDoc(doc(db, notePath), note('staff-1', now)));
      await assertFails(deleteDoc(doc(db, notePath)));
    });

    it('is nobody past its window — even its reads are refused', async () => {
      const now = await emulatorNowMs();
      const db = readAs('staff-1', now - 60_000, 'barber', 'admin').firestore();
      await assertFails(getDoc(doc(db, notePath)));
    });

    it('reads a client’s own loyalty as that client while its window is open, and nobody’s past it', async () => {
      const accountPath = `loyaltyAccounts/${recordOf('client-1')}`;
      await seed(`customers/${recordOf('client-1')}`, {
        userId: UserId.of('client-1'),
      } satisfies Partial<Omit<Customer, 'id'>>);
      await seed(accountPath, {
        customerId: recordOf('client-1'),
        balance: 358,
      } satisfies Partial<Omit<LoyaltyAccount, 'id'>>);

      const now = await emulatorNowMs();
      const open = readAs('client-1', now + 10 * 60_000, 'client').firestore();
      await assertSucceeds(getDoc(doc(open, accountPath)));
      const past = readAs('client-1', now - 60_000, 'client').firestore();
      await assertFails(getDoc(doc(past, accountPath)));
    });

    it('is nobody when its window does not read', async () => {
      const db = readAs('staff-1', 'soon', 'barber', 'admin').firestore();
      await assertFails(getDoc(doc(db, notePath)));
    });

    it('keeps the owner’s walls — a read-as of the admin never reads a client’s spend (ruling 2026-11-24)', async () => {
      await assertSucceeds(
        getDoc(doc(signedIn('staff-1', 'admin').firestore(), moneyPath)),
      );
      const now = await emulatorNowMs();
      await assertFails(
        getDoc(
          doc(
            readAs('staff-1', now + 10 * 60_000, 'admin').firestore(),
            moneyPath,
          ),
        ),
      );
    });
  });
});
