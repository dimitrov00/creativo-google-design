import type { InjectionToken, Provider } from '@angular/core';
import { BehaviorSubject, NEVER, isObservable, of } from 'rxjs';
import { AuthDeployment, Roles, TenantConfig } from '@core/components';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@core/errors';
import type { User } from '@core/entities';
import { staffAnalytics } from '@core/pipelines';
import type {
  AnalyticsCallPorts,
  AppointmentNotePorts,
  BarberAheadPorts,
  BookingDraftPorts,
  ProgramImageResolvePorts,
  ReadAsSessionPorts,
  StagedUploadPorts,
  TeamBarberPorts,
} from '@core/ports';
import { Result } from '@core/primitives';
import { TeamRosterSystem } from '@core/systems';
import {
  FIXTURE_NOW_UTC_MS,
  analyticsFixturePorts,
  customerOf,
  loyaltyAccountFixtures,
  loyaltyCatalogFixture,
  memoryAnalyticsCachePorts,
  memoryAppointmentPhotoPorts,
  memoryAppointmentReadPorts,
  memoryAuditReadPorts,
  memoryAuthSessionPorts,
  memoryAvatarPorts,
  memoryCatalogReadPorts,
  memoryClientJournalPorts,
  memoryClientStatsReadPorts,
  memoryClockPorts,
  memoryCouponVoucherPorts,
  memoryCustomerPorts,
  memoryCustomerSearchPorts,
  memoryFlagsPorts,
  memoryInboxPorts,
  memoryLocationLoadPorts,
  memoryLoyaltyAccountReadPorts,
  memoryLoyaltyCatalogReadPorts,
  memoryLoyaltyWorld,
  memoryMediaResolvePorts,
  memoryOtpChallengePorts,
  memoryProfileLoadPorts,
  memoryProfilePorts,
  memoryProgramsPorts,
  memoryProgramsWorld,
  memoryCourseReadPorts,
  memoryCourseBodyReadPorts,
  memoryPositionReadPorts,
  memoryPositionBodyReadPorts,
  memoryShopEventReadPorts,
  memoryShopEventBodyReadPorts,
  memorySchedulingReadPorts,
  memoryStaffPermissionsStreamPorts,
  memoryStreakDefinitionPorts,
  memoryStreakPublishGatewayPorts,
  memoryStreakWorld,
  memoryUserSearchPorts,
  memoryWaitlistReadPorts,
  scriptedGatewayPorts,
} from '@core/testing';
import {
  ANALYTICS_CACHE_PORTS,
  ANALYTICS_CALL_PORTS,
  APPOINTMENT_NOTE_PORTS,
  APPOINTMENT_PHOTO_PORTS,
  APPOINTMENT_READ_PORTS,
  AUDIT_READ_PORTS,
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  BARBER_AHEAD_PORTS,
  BOOKING_DRAFT_PORTS,
  CATALOG_PORTS,
  CLIENT_ISSUE_PORTS,
  CLIENT_ISSUE_REPORTER,
  CLIENT_JOURNAL_PORTS,
  CLIENT_PRIVACY_PORTS,
  CLIENT_STATS_READ_PORTS,
  CLOCK_PORTS,
  COUPON_VOUCHER_PORTS,
  COURSE_BODY_READ_PORTS,
  COURSE_READ_PORTS,
  CUSTOMER_PORTS,
  CUSTOMER_SEARCH_PORTS,
  DEFAULT_LOCATION_PORTS,
  FLAGS_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  INBOX_PORTS,
  LOCATION_LOAD_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
  MEDIA_RESOLVE_PORTS,
  OTP_CHALLENGE_PORTS,
  POSITION_BODY_READ_PORTS,
  POSITION_READ_PORTS,
  PROFILE_PORTS,
  PROGRAMS_PORTS,
  PROGRAM_IMAGE_CALL_PORTS,
  PROGRAM_IMAGE_RESOLVE_PORTS,
  READ_AS_CALL_PORTS,
  READ_AS_SESSION_PORTS,
  ROLES_ADMIN_PORTS,
  SCHEDULING_READ_PORTS,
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
} from '@creativo/infrastructure/port-tokens';
import {
  browserIdPorts,
  browserTimerPorts,
} from '@creativo/infrastructure/clock';
import {
  clientPrivacyPorts,
  programImageCallPorts,
  readAsCallPorts,
  rolesAdminPorts,
  teamAdminPorts,
} from '@creativo/infrastructure/functions-client';
import { DataState, type FrameSettings } from '../world/frame-settings';
import { PEOPLE, permissionsOf, storedUsers } from '../world/people';
import { shopOf } from '../world/shop';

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
 * Every port the app's routes reach, bound for one frame: the shop of the
 * data state, the session of the persona, the owner's cells of the
 * permission preset, and the fixture month's "now" (Monday 28 September
 * 2026, 09:00 in Sofia). The server's callables answer through a scripted
 * gateway: the figures by the real analytics pipeline over the same month,
 * and every write `PIPELINE_UNKNOWN` until it is scripted.
 */
export function framePorts(settings: FrameSettings): Provider[] {
  const { data } = settings;
  const shop = shopOf(data);
  const person = PEOPLE[settings.persona];
  const users = storedUsers();
  const usersById = new Map<User['id'], User>(
    users.map((user) => [user.id, user]),
  );
  const permissions = permissionsOf(settings.permissions);
  const lived = data !== DataState.Empty;

  // The server's answers the screens read through callables, computed by
  // the same pure systems the functions run. A call not listed answers
  // `PIPELINE_UNKNOWN`: an act the showcase does not perform yet.
  const gateway = scriptedGatewayPorts({
    listTeam: () =>
      Result.ok({
        members: TeamRosterSystem.membersOf({
          barbers: shop.barbers,
          accounts: users.filter((user) => Roles.isStaff(user.roles)),
          services: shop.services,
          schedules: shop.schedules,
        }),
      }),
  });

  const callerUserId = person.user?.id ?? null;
  const analytics = staffAnalytics({
    ...analyticsFixturePorts({ permissions }),
    ...memoryProfileLoadPorts(users),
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
    positions: shop.positions,
    courses: shop.courses,
    events: shop.events,
    locations: shop.locations,
  });
  const streaks = memoryStreakWorld();
  const client = PEOPLE.client.user;
  const loyalty = memoryLoyaltyWorld(
    lived && client !== null
      ? [
          {
            ...loyaltyAccountFixtures.georgi,
            uid: client.id,
            customerId: customerOf(client.id),
          },
        ]
      : [],
  );

  const teamBarbers: TeamBarberPorts = {
    observeTeamBarbers: () => of(Result.ok(shop.barbers)),
    loadBarbers: async (ids) =>
      Result.ok(shop.barbers.filter((barber) => ids.includes(barber.id))),
  };

  const appointments = memoryAppointmentReadPorts(shop.visits);
  const barberAhead: BarberAheadPorts = {
    loadBusyDaysFrom: async (barberId, fromLocalDate) =>
      Result.ok(
        shop.busyDays.filter(
          (day) => day.barberId === barberId && day.localDate >= fromLocalDate,
        ),
      ),
    loadBarberDay: async (key) =>
      Result.ok(shop.visits.filter((visit) => visit.busyKeys.includes(key))),
  };

  const notes: AppointmentNotePorts = {
    observeAppointmentNote: () => of(Result.ok(null)),
    saveAppointmentNote: async () => Result.ok(undefined),
    updateAppointmentNote: async (_id, decide) => Result.ok(decide(null)),
  };

  const readAs: ReadAsSessionPorts = {
    observeReadAs: () => of(null),
    signInWithReadAsToken: async () => Result.ok(undefined),
  };

  const staged: StagedUploadPorts = {
    stageUpload: async () => Result.ok(undefined),
  };
  const programImages: ProgramImageResolvePorts = {
    resolveProgramImage: async () => Result.ok(''),
  };

  const bind = <T>(token: InjectionToken<T>, value: T): Provider => ({
    provide: token,
    useValue: value,
  });
  const read = <T extends object>(token: InjectionToken<T>, value: T) =>
    bind(token, drawn(value, data));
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
    bind(CLOCK_PORTS, memoryClockPorts(FIXTURE_NOW_UTC_MS)),
    bind(ID_PORTS, browserIdPorts()),
    bind(TIMER_PORTS, browserTimerPorts()),
    bind(FLAGS_PORTS, memoryFlagsPorts()),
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
    bind(PROFILE_PORTS, memoryProfilePorts(usersById)),
    bind(
      STAFF_PERMISSIONS_PORTS,
      memoryStaffPermissionsStreamPorts(permissions),
    ),

    // ── The server's callables ──
    bind(GATEWAY_PORTS, gateway),
    call(ANALYTICS_CALL_PORTS, analyticsCalls),
    call(TEAM_ADMIN_PORTS, teamAdminPorts(gateway)),
    call(ROLES_ADMIN_PORTS, rolesAdminPorts(gateway)),
    call(READ_AS_CALL_PORTS, readAsCallPorts(gateway)),
    call(CLIENT_PRIVACY_PORTS, clientPrivacyPorts(gateway)),
    call(PROGRAM_IMAGE_CALL_PORTS, programImageCallPorts(gateway)),

    // ── The shop's reads ──
    read(
      CATALOG_PORTS,
      memoryCatalogReadPorts({
        services: shop.services,
        barbers: shop.barbers,
        categories: shop.categories,
        locations: shop.locations,
      }),
    ),
    read(
      SCHEDULING_READ_PORTS,
      memorySchedulingReadPorts({
        busyDays: shop.busyDays,
        exceptions: shop.exceptions,
        schedules: shop.schedules,
        locations: shop.locations,
        policy: shop.policy,
      }),
    ),
    read(
      LOCATION_LOAD_PORTS,
      memoryLocationLoadPorts({
        locations: new Map(shop.locations.map((l) => [l.id, l])),
      }),
    ),
    read(APPOINTMENT_READ_PORTS, appointments),
    read(BARBER_AHEAD_PORTS, barberAhead),
    read(WAITLIST_READ_PORTS, memoryWaitlistReadPorts([])),
    read(CLIENT_STATS_READ_PORTS, memoryClientStatsReadPorts()),
    read(AUDIT_READ_PORTS, memoryAuditReadPorts([])),
    read(TEAM_BARBER_PORTS, teamBarbers),
    read(APPOINTMENT_NOTE_PORTS, notes),
    read(APPOINTMENT_PHOTO_PORTS, memoryAppointmentPhotoPorts([])),
    read(CUSTOMER_PORTS, memoryCustomerPorts(shop.customers)),
    read(USER_SEARCH_PORTS, memoryUserSearchPorts(users)),
    read(CUSTOMER_SEARCH_PORTS, memoryCustomerSearchPorts(shop.customers)),
    read(INBOX_PORTS, memoryInboxPorts(new Map())),
    read(COUPON_VOUCHER_PORTS, memoryCouponVoucherPorts()),
    read(LOYALTY_ACCOUNT_READ_PORTS, memoryLoyaltyAccountReadPorts(loyalty)),
    read(
      LOYALTY_CATALOG_READ_PORTS,
      memoryLoyaltyCatalogReadPorts(loyaltyCatalogFixture()),
    ),
    read(CLIENT_JOURNAL_PORTS, memoryClientJournalPorts([])),
    read(STREAK_DEFINITION_PORTS, memoryStreakDefinitionPorts(streaks)),
    read(STREAK_PUBLISH_PORTS, memoryStreakPublishGatewayPorts(streaks)),
    read(PROGRAMS_PORTS, memoryProgramsPorts(programs)),
    read(POSITION_READ_PORTS, memoryPositionReadPorts(programs)),
    read(POSITION_BODY_READ_PORTS, memoryPositionBodyReadPorts(programs)),
    read(COURSE_READ_PORTS, memoryCourseReadPorts(programs)),
    read(COURSE_BODY_READ_PORTS, memoryCourseBodyReadPorts(programs)),
    read(SHOP_EVENT_READ_PORTS, memoryShopEventReadPorts(programs)),
    read(SHOP_EVENT_BODY_READ_PORTS, memoryShopEventBodyReadPorts(programs)),
    read(AVATAR_PORTS, memoryAvatarPorts()),
    read(MEDIA_RESOLVE_PORTS, memoryMediaResolvePorts()),
    read(STAGED_UPLOAD_PORTS, staged),
    read(PROGRAM_IMAGE_RESOLVE_PORTS, programImages),
  ];
}
