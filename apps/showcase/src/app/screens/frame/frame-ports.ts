import type { InjectionToken, Provider } from '@angular/core';
import {
  BehaviorSubject,
  NEVER,
  type Observable,
  defer,
  distinctUntilChanged,
  isObservable,
  of,
  switchMap,
} from 'rxjs';
import { AuthDeployment, Roles } from '@creativo/domains/identity/components';
import {
  type DocBody,
  FlagName,
  TenantConfig,
} from '@creativo/domains/contracts/components';
import { PushSupport } from '@creativo/domains/notifications/components';
import {
  type StaffPermissions,
  StaffInviteAnswer,
} from '@creativo/domains/team/components';
import { StreakRule } from '@creativo/domains/loyalty/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import {
  type StaffAnalyticsPorts,
  staffAnalytics,
} from '@creativo/domains/analytics/pipelines';
import type { AnalyticsCallPorts } from '@creativo/domains/analytics/ports';
import type { AppointmentPhotoPorts } from '@creativo/domains/customers/ports';
import type {
  BarberAheadPorts,
  GatewayPorts,
  StaffPermissionsStreamPorts,
} from '@creativo/domains/scheduling/ports';
import {
  type BookingDraftPorts,
  type CallableName,
  Callables,
  type ProgramImageResolvePorts,
} from '@creativo/domains/contracts/ports';
import type {
  ProfilePorts,
  ReadAsSessionPorts,
} from '@creativo/domains/identity/ports';
import type { TeamBarberPorts } from '@creativo/domains/catalog/ports';
import { Result } from '@creativo/domains/foundation/primitives';
import {
  ANALYTICS_FIXTURE_BARBERS,
  analyticsFixturePorts,
  memoryAnalyticsCachePorts,
  memoryAnalyticsReadPorts,
} from '@creativo/domains/analytics/testing';
import {
  memoryAvatarPorts,
  memoryClockPorts,
  memoryFlagsPorts,
  memoryMediaResolvePorts,
} from '@creativo/domains/contracts/testing';
import {
  loyaltyCatalogFixture,
  memoryClientJournalPorts,
  memoryCouponVoucherPorts,
  memoryInvitedFriendsPorts,
  memoryLoyaltyAccountReadPorts,
  memoryLoyaltyCatalogReadPorts,
  memoryLoyaltyWorld,
  memoryStreakDefinitionPorts,
  memoryStreakPublishGatewayPorts,
  memoryStreakWorld,
} from '@creativo/domains/loyalty/testing';
import { memoryAppointmentPhotoPorts } from '@creativo/domains/customers/testing';
import {
  memoryAppointmentReadPorts,
  memoryClientStatsReadPorts,
  memorySchedulingReadPorts,
  memoryShopDayReadPorts,
  memoryWaitlistReadPorts,
  memoryScheduleWaitlistPorts,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import { memoryAuditReadPorts } from '@creativo/domains/governance/testing';
import {
  memoryAuthSessionPorts,
  memoryCustomerListPorts,
  memoryCustomerPorts,
  memoryCustomerSearchPorts,
  memoryOtpChallengePorts,
  memoryProfileLoadPorts,
  memoryUserSearchPorts,
} from '@creativo/domains/identity/testing';
import {
  memoryCatalogEditorReadPorts,
  memoryCatalogReadPorts,
  memoryLocationLoadPorts,
  memoryServiceGalleryReadPorts,
  memoryServiceGalleryStaffReadPorts,
} from '@creativo/domains/catalog/testing';
import {
  memoryCourseBodyReadPorts,
  memoryCourseReadPorts,
  memoryPositionBodyReadPorts,
  memoryPositionReadPorts,
  memoryProgramsPorts,
  memoryArticlePorts,
  memoryProgramsWorld,
  memoryShopEventBodyReadPorts,
  memoryShopEventReadPorts,
} from '@creativo/domains/marketing/testing';
import {
  memoryPushDeviceWritePorts,
  pushChannelInputFixture,
  scriptedPushBrowserPorts,
} from '@creativo/domains/notifications/testing';
import {
  ANALYTICS_CACHE_PORTS,
  ANALYTICS_CALL_PORTS,
  REBOOK_TRIAL_CALL_PORTS,
  FEEDBACK_CALL_PORTS,
  BOOKING_LINK_CALL_PORTS,
  APPOINTMENT_NOTE_PORTS,
  APPOINTMENT_PHOTO_PORTS,
  APPOINTMENT_READ_PORTS,
  AUDIT_READ_PORTS,
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  BARBER_AHEAD_PORTS,
  BOOKING_DRAFT_PORTS,
  CATALOG_EDIT_PORTS,
  CATALOG_EDITOR_READ_PORTS,
  CATALOG_PORTS,
  CLIENT_ISSUE_PORTS,
  CLIENT_JOURNAL_PORTS,
  CLIENT_PRIVACY_PORTS,
  CLIENT_STATS_READ_PORTS,
  CLOCK_PORTS,
  COUPON_VOUCHER_PORTS,
  COURSE_BODY_READ_PORTS,
  COURSE_READ_PORTS,
  CUSTOMER_LIST_PORTS,
  CUSTOMER_PORTS,
  CUSTOMER_SEARCH_PORTS,
  DEFAULT_LOCATION_PORTS,
  FLAGS_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  INBOX_PORTS,
  INVITED_FRIENDS_PORTS,
  LOCATION_LOAD_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
  MEDIA_RESOLVE_PORTS,
  OTP_CHALLENGE_PORTS,
  PHOTO_CONSENT_PORTS,
  IMPORT_CLIENTS_CALL_PORTS,
  POSITION_BODY_READ_PORTS,
  POSITION_READ_PORTS,
  PROFILE_PORTS,
  PROGRAM_IMAGE_CALL_PORTS,
  PROGRAM_IMAGE_RESOLVE_PORTS,
  PROGRAMS_PORTS,
  ARTICLE_PORTS,
  PUSH_BROWSER_PORTS,
  PUSH_DEVICE_PORTS,
  READ_AS_CALL_PORTS,
  READ_AS_SESSION_PORTS,
  ROLES_ADMIN_PORTS,
  STAFF_INVITE_PORTS,
  SCHEDULING_READ_PORTS,
  SERVICE_GALLERY_EDIT_PORTS,
  SERVICE_GALLERY_READ_PORTS,
  SERVICE_GALLERY_STAFF_READ_PORTS,
  SHOP_EVENT_BODY_READ_PORTS,
  SHOP_EVENT_READ_PORTS,
  STAFF_PERMISSIONS_PORTS,
  STAGED_UPLOAD_PORTS,
  STREAK_DEFINITION_PORTS,
  STREAK_PUBLISH_PORTS,
  TEAM_ADMIN_PORTS,
  TEAM_BARBER_PORTS,
  TIMER_PORTS,
  USER_SEARCH_PORTS,
  WAITLIST_READ_PORTS,
  SCHEDULE_WAITLIST_PORTS,
} from '@creativo/infrastructure/ports';
import { CLIENT_ISSUE_REPORTER } from '@creativo/infrastructure/diagnostics';
import {
  browserIdPorts,
  browserTimerPorts,
} from '@creativo/infrastructure/browser';
import {
  clientPrivacyPorts,
  catalogEditPorts,
  photoConsentPorts,
  importClientsCallPorts,
  programImageCallPorts,
  readAsCallPorts,
  rolesAdminPorts,
  serviceGalleryEditPorts,
  teamAdminPorts,
  rebookTrialCallPorts,
  feedbackCallPorts,
  bookingLinkCallPorts,
} from '@creativo/infrastructure/callables';
import {
  DataState,
  type FrameSettings,
  Persona,
} from '../world/frame-settings';
import { livedInvitedFriends } from '../world/invited-friends';
import { PEOPLE, permissionsOf, storedUsers } from '../world/people';
import { SHOWCASE_CLOCK, onShowcaseDay } from '../world/showcase-clock';
import { shopFigures } from '../world/shop';
import { ShopBucket } from '../world/shop-bucket';
import { keeps } from '../world/shop-server';
import { SAMPLE_REWARD_COUPON, withSampleReward } from '../world/sample-reward';
import { directoryIn, loyaltyOf, permissionsIn } from '../world/shop-store';
import type { FrameShop } from './frame-shop';

/**
 * A port bundle as the data state draws it. Lived-in and empty answer as the
 * doubles do. Loading answers nothing: every stream stays silent and every
 * promise pending, so the screen shows what it shows while it waits. Error
 * answers every read and write with `failure`: the store's «unavailable»
 * for a read port, the callable edge's for a server call — each the error
 * its contract names, so the screen words it as it would in the app.
 * Members that answer at once (a draft in storage, a flag) are left alone.
 */
function drawn<T extends object>(
  bundle: T,
  data: DataState,
  failure: RepositoryError | PipelineError = RepositoryError.unavailable(),
): T {
  if (data === DataState.LivedIn || data === DataState.Empty) return bundle;
  const failed = Result.err(failure);
  const wrapped: Record<string, unknown> = {};
  for (const [name, member] of Object.entries(bundle)) {
    wrapped[name] =
      typeof member !== 'function'
        ? member
        : (...args: unknown[]) => {
            const answer: unknown = member(...args);
            if (isObservable(answer)) {
              return data === DataState.Loading ? NEVER : of(failed);
            }
            if (answer instanceof Promise) {
              return data === DataState.Loading
                ? new Promise<never>(() => undefined)
                : Promise.resolve(failed);
            }
            return answer;
          };
  }
  return wrapped as T;
}

/** Two answers of a read port are the same answer: the same data, whoever built it. */
const sameAnswer = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * A read bundle over the shop's tables, live: each stream is read again
 * after every act that changed the shop, and speaks only when its answer
 * did — as a Firestore listener hears a write to what it watches.
 */
function live<T extends object>(bundle: T, changes: Observable<number>): T {
  const wrapped: Record<string, unknown> = {};
  for (const [name, member] of Object.entries(bundle)) {
    wrapped[name] =
      typeof member !== 'function'
        ? member
        : (...args: unknown[]) => {
            const answer: unknown = member(...args);
            return isObservable(answer)
              ? changes.pipe(
                  switchMap(() => answer),
                  distinctUntilChanged(sameAnswer),
                )
              : answer;
          };
  }
  return wrapped as T;
}

/** A booking draft kept in memory, so two phones on one page never share one. */
function memoryBookingDraftPorts(): BookingDraftPorts {
  let draft: Parameters<BookingDraftPorts['saveBookingDraft']>[0] | null = null;
  return {
    loadBookingDraft: () => Result.ok(draft),
    saveBookingDraft: (next) => {
      draft = next;
      return Result.ok(undefined);
    },
    clearBookingDraft: () => {
      draft = null;
      return Result.ok(undefined);
    },
  };
}

/**
 * The fixtures' published loyalty catalogue on the showcase's day: its
 * seasons, ladders and rhythm, every date moved as the shop's are.
 */
const LOYALTY_CATALOG = onShowcaseDay(loyaltyCatalogFixture());

/**
 * The analytics pipeline's ports for a frame: the fixture month's, with
 * every read of a dated table, the clients' first visits and the clock
 * answered by the lived-in shop on the showcase's day (`shopFigures`).
 */
export function shopAnalyticsPorts(
  permissions: StaffPermissions,
  users: readonly User[],
): StaffAnalyticsPorts {
  const { ivan, niko, maria } = ANALYTICS_FIXTURE_BARBERS;
  const figures = shopFigures();
  return {
    ...analyticsFixturePorts({ permissions }),
    ...memoryAnalyticsReadPorts({
      visits: figures.visits,
      departures: figures.departures,
      barberIds: [ivan, maria, niko],
      locations: figures.locations,
      clientStats: figures.clientStats,
    }).ports,
    ...memoryShopDayReadPorts(figures.rosters),
    ...memoryClockPorts(SHOWCASE_CLOCK.nowUtcMs),
    ...memoryProfileLoadPorts(users),
  };
}

/**
 * Every port the app's routes reach, bound for one frame: the shop of the
 * data state (`frame-shop.ts`, its acts replayed), the session of the
 * persona, the owner's cells of the permission preset, and the showcase's
 * "now" (`showcase-clock.ts`: 09:00 today in Sofia, the fixtures' Monday
 * moved to today). The server's callables answer through the shop's server
 * (`shop-server.ts`): the server's own pipelines over the shop, so a save
 * lands where the next screen reads it; the figures through the real
 * analytics pipeline over the same month, on the same day.
 */
export function framePorts(
  settings: FrameSettings,
  shop: FrameShop,
): Provider[] {
  const { data } = settings;
  const { tables, base, changes } = shop;
  const person = PEOPLE[settings.persona];
  const users = storedUsers();
  const permissions = permissionsOf(settings.permissions);
  const lived = data !== DataState.Empty;
  const asClient = settings.persona === Persona.Client;

  // The server's callables: each one the showcase keeps runs its pipeline
  // over the shop (`SHOP_SERVER`); the rest answer `PIPELINE_UNKNOWN`, an
  // act the showcase does not perform. A loading shop's calls never
  // answer, a failing shop's fail as an unreachable server does.
  const answerOf = <N extends CallableName>(
    callable: N,
    input: Parameters<ReturnType<GatewayPorts['callableClient']>>[0],
  ) => {
    if (data === DataState.Loading) return new Promise<never>(() => undefined);
    if (data === DataState.Error) {
      return Promise.resolve(
        Result.err(PipelineError.bare(PipelineErrorCode.Unavailable)),
      );
    }
    return shop.call(callable, input as never);
  };
  const script: Record<string, (input: never) => unknown> = {};
  for (const callable of Object.values(Callables)) {
    if (keeps(callable)) {
      script[callable] = (input) => answerOf(callable, input);
    }
  }
  const gateway = scriptedGatewayPorts(
    script as Parameters<typeof scriptedGatewayPorts>[0],
  );

  const callerUserId = person.user?.id ?? null;
  const analytics = staffAnalytics({
    ...shopAnalyticsPorts(permissions, users),
    loadStaffPermissions: async (member) =>
      Result.ok(permissionsIn(shop.store, member)),
  });
  // The server's refusal, as the callable edge words it: the domain's
  // `errorCode` rides as the server's code.
  const refused = (errorCode: string) =>
    Result.err(
      PipelineError.of(PipelineErrorCode.InvalidRequest, errorCode, null, null),
    );
  const analyticsCalls: AnalyticsCallPorts = {
    requestReport: async (call) => {
      if (callerUserId === null) {
        return Result.err(
          PipelineError.bare(PipelineErrorCode.Unauthenticated),
        );
      }
      const report = await analytics({ ...call, callerUserId });
      return report.ok ? report : refused(report.error.errorCode);
    },
    setAnalyticsGoal: async () =>
      Result.err(PipelineError.bare(PipelineErrorCode.Unavailable)),
  };

  const programs = memoryProgramsWorld({
    positions: base.positions,
    courses: base.courses,
    events: base.events,
    locations: base.locations,
  });
  const streaks = memoryStreakWorld();
  const client = PEOPLE.client.user;
  const holder = loyaltyOf(base);
  const loyalty = memoryLoyaltyWorld(holder ? [holder] : []);

  const teamBarbers: TeamBarberPorts = {
    observeTeamBarbers: () => defer(() => of(Result.ok([...tables.barbers]))),
    loadBarbers: async (ids) =>
      Result.ok(tables.barbers.filter((barber) => ids.includes(barber.id))),
  };

  const profiles: ProfilePorts = {
    observeProfile: (userId) =>
      defer(() =>
        of(Result.ok(tables.users.find((user) => user.id === userId) ?? null)),
      ),
    loadProfile: async (userId) =>
      Result.ok(tables.users.find((user) => user.id === userId) ?? null),
  };
  const roles = person.user?.roles ?? [];
  const denied = Result.err(
    RepositoryError.readFailed(null, 'permission-denied'),
  );
  const cells: StaffPermissionsStreamPorts = {
    observeStaffDirectory: () =>
      defer(() =>
        of(Roles.assignsRoles(roles) ? directoryIn(shop.store) : denied),
      ),
    observeStaffPermissions: (member) =>
      defer(() =>
        of(
          Roles.isStaff(roles) && (member === null || member === callerUserId)
            ? Result.ok(permissionsIn(shop.store, member))
            : denied,
        ),
      ),
  };

  const appointments = memoryAppointmentReadPorts(tables.visits);
  const barberAhead: BarberAheadPorts = {
    loadBusyDaysFrom: async (barberId, fromLocalDate) =>
      Result.ok(
        tables.busyDays.filter(
          (day) => day.barberId === barberId && day.localDate >= fromLocalDate,
        ),
      ),
    loadBarberDay: async (key) =>
      Result.ok(tables.visits.filter((visit) => visit.busyKeys.includes(key))),
  };

  const readAs: ReadAsSessionPorts = {
    observeReadAs: () => of(null),
    signInWithReadAsToken: async () => Result.ok(undefined),
  };

  // A visit's photos, as the shop's store holds them: the lived-in ones
  // (`shop-gallery.ts`) and every one taken here — a browser write in
  // production, kept in the store so the gallery's server finds it.
  const visitPhotos: AppointmentPhotoPorts = {
    ...memoryAppointmentPhotoPorts(tables.appointmentPhotos),
    saveAppointmentPhoto: async (photo) => {
      const { id, ...body } = photo;
      shop.keep(`${Collections.AppointmentPhotos}/${id}`, body as DocBody);
      return Result.ok(undefined);
    },
    deleteAppointmentPhoto: async (photo) => {
      shop.keep(`${Collections.AppointmentPhotos}/${photo.id}`, null);
      return Result.ok(undefined);
    },
  };

  // The tab's pictures (`shop-bucket.ts`): an upload lands where the shop's
  // server copies it from, and every phone draws what it copied.
  const staged = ShopBucket.stagedUploadPorts(sessionStorage);
  const programImages: ProgramImageResolvePorts = {
    resolveProgramImage: async () => Result.ok(''),
  };

  const bind = <T>(token: InjectionToken<T>, value: T): Provider => ({
    provide: token,
    useValue: value,
  });
  const read = <T extends object>(token: InjectionToken<T>, value: T) =>
    bind(token, drawn(live(value, changes), data));
  /** A bundle of the server's callables: it fails as a callable does. */
  const call = <T extends object>(token: InjectionToken<T>, value: T) =>
    bind(
      token,
      drawn(value, data, PipelineError.bare(PipelineErrorCode.Unavailable)),
    );

  return [
    // ── The session, the clock and the device ──
    bind(
      AUTH_SESSION_PORTS,
      memoryAuthSessionPorts({
        principals$: new BehaviorSubject(person.principal),
        displayName:
          person.user === null
            ? null
            : `${person.user.firstName} ${person.user.lastName}`,
      }),
    ),
    bind(AUTH_DEPLOYMENT_PORTS, { authDeployment: AuthDeployment.DEFAULT }),
    bind(OTP_CHALLENGE_PORTS, memoryOtpChallengePorts()),
    bind(READ_AS_SESSION_PORTS, readAs),
    bind(CLOCK_PORTS, { nowUtcMs: shop.nowUtcMs }),
    bind(ID_PORTS, browserIdPorts()),
    bind(TIMER_PORTS, browserTimerPorts()),
    // Referrals are offered here, so their card and page have something to
    // draw; they ask for the points too, as in the app. The client's own
    // loyalty is shown, as in development. The client card is on in every
    // environment.
    bind(
      FLAGS_PORTS,
      memoryFlagsPorts([
        FlagName.WaitlistTimedOffers,
        FlagName.ClientProfile,
        FlagName.ReferralsInvitations,
        FlagName.LoyaltyPoints,
        FlagName.LoyaltySelfView,
        // A client's wallet and the reward their points lead to. The staff
        // card would offer an exchange the showcase does not perform.
        ...(asClient ? [FlagName.DiscountsGrants] : []),
      ]),
    ),
    bind(BOOKING_DRAFT_PORTS, memoryBookingDraftPorts()),
    bind(ANALYTICS_CACHE_PORTS, memoryAnalyticsCachePorts()),
    bind(DEFAULT_LOCATION_PORTS, {
      defaultLocationId: TenantConfig.DEFAULT.defaultLocationId,
    }),
    bind(CLIENT_ISSUE_REPORTER, {
      reportClientIssues: () => undefined,
      connect: () => undefined,
    }),
    bind(CLIENT_ISSUE_PORTS, { reportClientIssues: () => undefined }),

    // ── Who the guards ask about: always answered, so a route opens ──
    bind(PROFILE_PORTS, live(profiles, changes)),
    bind(STAFF_PERMISSIONS_PORTS, live(cells, changes)),

    // ── The server's callables ──
    bind(GATEWAY_PORTS, gateway),
    call(ANALYTICS_CALL_PORTS, analyticsCalls),
    call(REBOOK_TRIAL_CALL_PORTS, rebookTrialCallPorts(gateway)),
    call(FEEDBACK_CALL_PORTS, feedbackCallPorts(gateway)),
    call(BOOKING_LINK_CALL_PORTS, bookingLinkCallPorts(gateway)),
    call(TEAM_ADMIN_PORTS, teamAdminPorts(gateway)),
    call(ROLES_ADMIN_PORTS, rolesAdminPorts(gateway)),
    call(STAFF_INVITE_PORTS, {
      staffInvite: async () =>
        Result.ok({ staffInviteAnswer: StaffInviteAnswer.None }),
    }),
    call(READ_AS_CALL_PORTS, readAsCallPorts(gateway)),
    call(CLIENT_PRIVACY_PORTS, clientPrivacyPorts(gateway)),
    call(PROGRAM_IMAGE_CALL_PORTS, programImageCallPorts(gateway)),
    call(CATALOG_EDIT_PORTS, catalogEditPorts(gateway)),
    call(SERVICE_GALLERY_EDIT_PORTS, serviceGalleryEditPorts(gateway)),
    call(PHOTO_CONSENT_PORTS, photoConsentPorts(gateway)),
    call(IMPORT_CLIENTS_CALL_PORTS, importClientsCallPorts(gateway)),

    // ── The shop's reads ──
    read(
      CATALOG_PORTS,
      memoryCatalogReadPorts({
        services: tables.services,
        barbers: tables.barbers,
        categories: tables.categories,
        locations: tables.locations,
      }),
    ),
    read(
      CATALOG_EDITOR_READ_PORTS,
      memoryCatalogEditorReadPorts({
        services: tables.services,
        drafts: tables.serviceDrafts,
      }),
    ),
    read(
      SERVICE_GALLERY_READ_PORTS,
      memoryServiceGalleryReadPorts({ servicePhotos: tables.servicePhotos }),
    ),
    read(
      SERVICE_GALLERY_STAFF_READ_PORTS,
      memoryServiceGalleryStaffReadPorts({
        servicePhotos: tables.servicePhotos,
      }),
    ),
    read(
      SCHEDULING_READ_PORTS,
      memorySchedulingReadPorts({
        busyDays: tables.busyDays,
        exceptions: tables.exceptions,
        schedules: tables.schedules,
        locations: tables.locations,
        policy: base.policy,
        capacityMonths: tables.capacityMonths,
      }),
    ),
    read(
      LOCATION_LOAD_PORTS,
      memoryLocationLoadPorts({
        locations: new Map(tables.locations.map((l) => [l.id, l])),
      }),
    ),
    read(APPOINTMENT_READ_PORTS, appointments),
    read(BARBER_AHEAD_PORTS, barberAhead),
    read(WAITLIST_READ_PORTS, memoryWaitlistReadPorts(tables.waitlist)),
    read(SCHEDULE_WAITLIST_PORTS, memoryScheduleWaitlistPorts(tables.waitlist)),
    read(
      CLIENT_STATS_READ_PORTS,
      memoryClientStatsReadPorts({
        stats: lived ? shopFigures().clientStats : [],
      }),
    ),
    read(
      AUDIT_READ_PORTS,
      memoryAuditReadPorts(
        Roles.isAdmin(person.user?.roles ?? []) ? tables.audit : [],
      ),
    ),
    read(TEAM_BARBER_PORTS, teamBarbers),
    read(APPOINTMENT_NOTE_PORTS, shop.notes),
    read(APPOINTMENT_PHOTO_PORTS, visitPhotos),
    read(CUSTOMER_PORTS, memoryCustomerPorts(tables.customers)),
    read(USER_SEARCH_PORTS, memoryUserSearchPorts(tables.users)),
    read(CUSTOMER_LIST_PORTS, memoryCustomerListPorts(tables.customers)),
    read(CUSTOMER_SEARCH_PORTS, memoryCustomerSearchPorts(tables.customers)),
    read(INBOX_PORTS, shop.inbox),
    // This device's push, in memory: the switch turns on and off as on a
    // phone that allows notices; nothing is ever sent.
    bind(
      PUSH_BROWSER_PORTS,
      scriptedPushBrowserPorts({
        support: PushSupport.Available,
        channel: null,
        subscribeAnswer: Result.ok(pushChannelInputFixture()),
      }),
    ),
    read(PUSH_DEVICE_PORTS, memoryPushDeviceWritePorts(new Map())),
    read(
      COUPON_VOUCHER_PORTS,
      memoryCouponVoucherPorts(
        asClient ? { coupons: [SAMPLE_REWARD_COUPON] } : {},
      ),
    ),
    read(LOYALTY_ACCOUNT_READ_PORTS, memoryLoyaltyAccountReadPorts(loyalty)),
    read(
      LOYALTY_CATALOG_READ_PORTS,
      memoryLoyaltyCatalogReadPorts(
        asClient ? withSampleReward(LOYALTY_CATALOG) : LOYALTY_CATALOG,
      ),
    ),
    read(CLIENT_JOURNAL_PORTS, memoryClientJournalPorts([])),
    read(
      INVITED_FRIENDS_PORTS,
      memoryInvitedFriendsPorts(
        new Map(
          lived && client !== null
            ? [[client.id, livedInvitedFriends(SHOWCASE_CLOCK.nowUtcMs)]]
            : [],
        ),
      ),
    ),
    read(STREAK_DEFINITION_PORTS, memoryStreakDefinitionPorts(streaks)),
    read(
      STREAK_PUBLISH_PORTS,
      // The server answers by the same flag the admin's page reads.
      memoryStreakPublishGatewayPorts(streaks, {
        policy: {
          clientsSeeRhythm: true,
          noticeDays: StreakRule.RULE_CHANGE_NOTICE_DAYS,
        },
      }),
    ),
    read(PROGRAMS_PORTS, memoryProgramsPorts(programs)),
    read(ARTICLE_PORTS, memoryArticlePorts()),
    read(POSITION_READ_PORTS, memoryPositionReadPorts(programs)),
    read(POSITION_BODY_READ_PORTS, memoryPositionBodyReadPorts(programs)),
    read(COURSE_READ_PORTS, memoryCourseReadPorts(programs)),
    read(COURSE_BODY_READ_PORTS, memoryCourseBodyReadPorts(programs)),
    read(SHOP_EVENT_READ_PORTS, memoryShopEventReadPorts(programs)),
    read(SHOP_EVENT_BODY_READ_PORTS, memoryShopEventBodyReadPorts(programs)),
    read(AVATAR_PORTS, memoryAvatarPorts()),
    read(
      MEDIA_RESOLVE_PORTS,
      ShopBucket.mediaResolvePorts(sessionStorage, memoryMediaResolvePorts()),
    ),
    read(STAGED_UPLOAD_PORTS, staged),
    read(PROGRAM_IMAGE_RESOLVE_PORTS, programImages),
  ];
}
