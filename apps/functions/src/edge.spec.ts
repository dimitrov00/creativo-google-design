import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { type CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import { AppCheckMode } from '@creativo/domains/identity/primitives';
import { Role } from '@creativo/domains/identity/components';
import { FeedbackAction } from '@creativo/domains/customers/components';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import {
  AppointmentId,
  BarberId,
  CourseId,
  EndMinute,
  EventId,
  InvitationId,
  LocalDate,
  LocationId,
  MinuteCount,
  MinuteOfDay,
  OperationId,
  OtpId,
  PositionId,
  PrimitiveErrorCode,
  Result,
  SeatId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  AccessError,
  AccountsError,
  CompleteRegistrationRefusalCode,
  IdentityError,
  IdentityErrorCode,
} from '@creativo/domains/identity/errors';
import { AnalyticsErrorCode } from '@creativo/domains/analytics/errors';
import {
  BookingError,
  BookingErrorCode,
  CancellationRefusal,
  CarriedSeatRefusal,
  type MoveCarriedSeatUnplaceable,
  MoveErrorCode,
  ShopUnavailableReason,
  StaffEditError,
  StaffEditErrorCode,
} from '@creativo/domains/booking/errors';
import {
  CatalogError,
  CatalogErrorCode,
} from '@creativo/domains/catalog/errors';
import {
  ClientIssueBatchRefusedReason,
  ClientIssueError,
  ClientIssueErrorCode,
} from '@creativo/domains/customers/errors';
import {
  EngagementError,
  EngagementErrorCode,
  StreakPublishError,
  StreakPublishErrorCode,
} from '@creativo/domains/loyalty/errors';
import {
  GovernanceError,
  GovernanceErrorCode,
  PrivacyError,
  PrivacyErrorCode,
} from '@creativo/domains/governance/errors';
import {
  HttpsStatus,
  RepositoryError,
  WIRE_PARAM_ALLOWLIST,
} from '@creativo/domains/contracts/errors';
import {
  PhoneError,
  PhoneInvalidReason,
  TimeError,
  TimeErrorCode,
} from '@creativo/domains/foundation/errors';
import { SchedulingErrorCode } from '@creativo/domains/scheduling/errors';
import { TeamErrorCode } from '@creativo/domains/team/errors';
import { WaitlistError } from '@creativo/domains/waitlist/errors';
import { AttemptOutcome } from '@creativo/domains/contracts/components';
import {
  Placement,
  PrepaidAction,
  ResizeEdge,
} from '@creativo/domains/booking/components';
import type { Firestore } from 'firebase-admin/firestore';
import type { TriggerFailure } from '@creativo/domains/governance/entities';
import {
  type CallableName,
  Callables,
  type LogContext,
  type TelemetryPorts,
} from '@creativo/domains/contracts/ports';
import type {
  TriggerFailurePorts,
  WriteTriggerFailure,
} from '@creativo/domains/governance/ports';
import {
  type AttemptLine,
  TriggerAttemptSystem,
} from '@creativo/domains/governance/systems';
import { WorkBudgetSystem } from '@creativo/domains/contracts/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  attemptLineFields,
  attemptProvenanceOf,
  type CallableEdgePorts,
  EDGE_DICTIONARIES,
  EDGE_WIRE,
  type EdgeError,
  NamedField,
  PLATFORM_TIMEOUT_SECONDS,
  type ThrottleRate,
  type TokenBucket,
  WireShape,
  callableEdge,
  fullBucket,
  isAnswered,
  projected,
  retryingTrigger,
  takeToken,
  throttledCallable,
  toHttpsError,
  tokenBucket,
  wireDetails,
  wireRuleOf,
  workBudget,
} from './edge';
import { firestoreTriggerFailurePorts } from './adapters/firestore-trigger-failures.adapter';
import { createProjectionFirestore } from './test-support/fake-projection-firestore';

/** A literal instant as the brand — specs only. */
function utc(ms: number): UtcEpochMs {
  const instant = UtcEpochMs.of(ms);
  if (!instant.ok) throw new Error(`a broken fixture: ${ms}`);
  return instant.value;
}

/** A branded literal — a bad one is a broken fixture. */
function sure<T>(
  result: { readonly ok: true; readonly value: T } | { readonly ok: false },
): T {
  if (!result.ok) throw new Error('a broken fixture');
  return result.value;
}
const day = (raw: string): LocalDate => sure(LocalDate.parse(raw));
const at = (minute: number): MinuteOfDay => sure(MinuteOfDay.of(minute));
const until = (minute: number): EndMinute => sure(EndMinute.of(minute));
const IVAN = BarberId.of('b_ivan');
const FIXTURE_APPOINTMENT = AppointmentId.of('apt-1');

const SRC = resolve(__dirname);
const ECS_CORE = resolve(__dirname, '../../../libs/domains/src');

/** The shared allowlist, read by code — no dynamic index. */
const ALLOWLIST = new Map<string, readonly string[]>(
  Object.entries(WIRE_PARAM_ALLOWLIST),
);

const ALL_CODES: readonly string[] = Object.values(EDGE_DICTIONARIES).flatMap(
  (dictionary) => Object.values(dictionary),
);

/** The answer `toHttpsError` gives, as plain data. */
function wire(error: EdgeError) {
  const thrown = toHttpsError(error);
  return {
    status: thrown.code,
    message: thrown.message,
    details: thrown.details,
  };
}

// ── Today's handlers, read from their source ──────────────────────────────

function tsFiles(dir: string): string[] {
  // A handler directory a flip deleted whole (`use-cases/`, flip 3) holds nothing.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- this workspace's own sources, found by listing them.
  if (!existsSync(dir)) return [];
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- this workspace's own sources, found by listing them.
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return tsFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- this workspace's own sources, found by listing them.
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
}

function isHttpsErrorNew(node: ts.Node): node is ts.NewExpression {
  return ts.isNewExpression(node) && node.expression.getText() === 'HttpsError';
}

function literalStatus(node: ts.NewExpression): string | null {
  const first = node.arguments?.[0];
  return first !== undefined && ts.isStringLiteral(first) ? first.text : null;
}

function literalDetailsCode(node: ts.NewExpression): string | null {
  const details = node.arguments?.[2];
  if (details === undefined || !ts.isObjectLiteralExpression(details)) {
    return null;
  }
  for (const property of details.properties) {
    if (
      ts.isPropertyAssignment(property) &&
      property.name.getText() === 'code' &&
      ts.isStringLiteral(property.initializer)
    ) {
      return property.initializer.text;
    }
  }
  return null;
}

function firstHttpsError(node: ts.Node): ts.NewExpression | null {
  if (isHttpsErrorNew(node)) return node;
  return ts.forEachChild(node, firstHttpsError) ?? null;
}

type ThrowSite = {
  readonly code: string;
  readonly status: string;
  readonly at: string;
};

/**
 * Every (code, status) pair today's handlers put on the wire: the inline
 * `new HttpsError('status', …, { code: '…' })` throws, the `switch
 * (error.code)` mappers (case labels falling through to one `new
 * HttpsError`) and the `if (error.code === '…')` mapper.
 */
function todaysThrowSites(): readonly ThrowSite[] {
  const sites: ThrowSite[] = [];
  for (const file of [
    ...tsFiles(join(SRC, 'lib')),
    ...tsFiles(join(SRC, 'use-cases')),
  ]) {
    const source = parse(file);
    const at = (node: ts.Node): string =>
      `${relative(SRC, file)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
    const add = (code: string, thrown: ts.NewExpression): void => {
      const status = literalStatus(thrown);
      if (status !== null) sites.push({ code, status, at: at(thrown) });
    };
    const visit = (node: ts.Node): void => {
      if (isHttpsErrorNew(node)) {
        const code = literalDetailsCode(node);
        if (code !== null) add(code, node);
      }
      if (
        ts.isSwitchStatement(node) &&
        node.expression.getText().endsWith('.code')
      ) {
        let labels: string[] = [];
        for (const clause of node.caseBlock.clauses) {
          if (ts.isDefaultClause(clause)) {
            labels = [];
            continue;
          }
          if (ts.isStringLiteral(clause.expression)) {
            labels.push(clause.expression.text);
          }
          if (clause.statements.length === 0) continue;
          const thrown = firstHttpsError(clause);
          if (thrown !== null) for (const code of labels) add(code, thrown);
          labels = [];
        }
      }
      if (
        ts.isIfStatement(node) &&
        ts.isBinaryExpression(node.expression) &&
        node.expression.operatorToken.kind ===
          ts.SyntaxKind.EqualsEqualsEqualsToken &&
        node.expression.left.getText().endsWith('.code') &&
        ts.isStringLiteral(node.expression.right)
      ) {
        const thrown = firstHttpsError(node.thenStatement);
        if (thrown !== null) add(node.expression.right.text, thrown);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return sites;
}

/** Every `readonly code = '…' as const` of the use-case error classes the handlers throw. */
function todaysErrorClassCodes(): readonly {
  readonly code: string;
  readonly at: string;
}[] {
  const codes: { code: string; at: string }[] = [];
  for (const file of tsFiles(join(SRC, 'use-cases')).filter((f) =>
    f.endsWith('.errors.ts'),
  )) {
    const source = parse(file);
    const visit = (node: ts.Node): void => {
      if (
        ts.isPropertyDeclaration(node) &&
        node.name.getText() === 'code' &&
        node.initializer !== undefined
      ) {
        const init = ts.isAsExpression(node.initializer)
          ? node.initializer.expression
          : node.initializer;
        if (ts.isStringLiteral(init)) {
          codes.push({ code: init.text, at: relative(SRC, file) });
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return codes;
}

/**
 * The domain error dictionaries (`…ErrorCode` / `…RefusalCode`) live in
 * each owner's errors directory and in foundation/primitives/primitive.error.ts.
 * `creativo/error-dictionary-home` keeps a dictionary out of every other file.
 */
function ecsErrorDictionaryNames(): readonly string[] {
  const names = new Set<string>();
  for (const file of tsFiles(ECS_CORE)) {
    if (!file.endsWith('.error.ts')) continue;
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- domain sources, found by listing them.
    for (const match of readFileSync(file, 'utf8').matchAll(
      /export const (\w+(?:ErrorCode|RefusalCode)) = \{/g,
    )) {
      if (match[1] !== undefined) names.add(match[1]);
    }
  }
  return [...names].sort();
}

/**
 * Codes the callables RETURN — never thrown: the streak publish's rule
 * refusals and its caller who is no admin, read from their ONE spelling
 * (`StreakPublishError.ANSWERED_CODES`, `@creativo/domains/<owner>/errors`). A caller without a
 * session is THROWN `unauthenticated` (`CallerUnauthenticated` is not there).
 */
const ANSWERED: ReadonlySet<string> = new Set(
  StreakPublishError.ANSWERED_CODES,
);

/** What must stay on the server unless a code's own allowlist names it (R14). */
const SERVER_ONLY = ['detail', 'reason', 'path', 'violations', 'junk'] as const;

/**
 * A struct of `code` holding EVERY field a row could name and every field
 * that must never leave — what the projection is proved against.
 */
function everything(code: string): EdgeError {
  const fields = new Map<string, unknown>([
    ['errorCode', code],
    ['field', 'f'],
    ['refusal', 'r'],
    ['detail', 'account:u-2'],
    ['reason', 'internal-reason'],
    ['path', 'appointments/a1'],
    ['violations', [{ errorCode: 'x' }]],
    ['junk', 1],
  ]);
  for (const name of ALLOWLIST.get(code) ?? []) {
    if (!fields.has(name) || name === 'reason') fields.set(name, `v:${name}`);
  }
  return Object.fromEntries(fields) as EdgeError;
}

const THROWN_CODES = Object.entries(EDGE_WIRE)
  .filter(([, rule]) => rule.wireShape === WireShape.Fields)
  .map(([code]) => code)
  .sort();

describe('edge — the wire table', () => {
  describe('totality', () => {
    it('maps every code of every covered dictionary to a rule an HttpsError can be built from', () => {
      expect(ALL_CODES.length).toBeGreaterThan(250);
      for (const code of ALL_CODES) {
        expect(Object.hasOwn(EDGE_WIRE, code), code).toBe(true);
        const rule = wireRuleOf(code);
        if (rule.wireShape === WireShape.Answered) continue;
        expect(Object.values(HttpsStatus), code).toContain(rule.httpsStatus);
        expect(() =>
          toHttpsError({ errorCode: code } as EdgeError),
        ).not.toThrow();
      }
    });

    it('holds exactly one rule per code — no code is spelled by two dictionaries', () => {
      expect(new Set(ALL_CODES).size).toBe(ALL_CODES.length);
      expect(Object.keys(EDGE_WIRE).sort()).toEqual([...ALL_CODES].sort());
    });

    it('covers every domain error dictionary and excludes legacy codes', () => {
      const declared = ecsErrorDictionaryNames();
      expect(declared.length).toBeGreaterThanOrEqual(19);
      expect(Object.keys(EDGE_DICTIONARIES).sort()).toEqual([...declared]);
      for (const code of ALL_CODES) {
        // Every code on the wire is SCREAMING (Phase 4a 4A-4: the legacy
        // dotted and undotted codes are gone with `LegacyWireCode`).
        expect(code).toMatch(/^[A-Z][A-Z0-9_]+$/);
      }
    });

    it('holds no row for a code its dictionary retired with its producer (owner rulings 2026-10-26) — such a code leaves `internal`, as any unknown one', () => {
      for (const retired of [
        // OR-28: no producer.
        'ENGAGEMENT_BADGE_CATEGORY_ORDER_NEGATIVE',
        // OR-13: no expiry job, no admin revoke.
        'ENGAGEMENT_COUPON_GRANT_NOT_EXPIRING',
        'ENGAGEMENT_COUPON_GRANT_EMPTY_REASON',
        // OR-14: no voucher is issued here.
        'ENGAGEMENT_GIFT_VOUCHER_INVALID_VALUE',
        // OR-19: the receipt is clamped, never refused.
        'ENGAGEMENT_NOTIFICATION_READ_BEFORE_SENT',
        // OR-22: the catalogue's dead guards.
        'CATALOG_SERVICE_EMPTY_BUNDLE_INCLUDES',
        'CATALOG_LOCATION_INVALID_TIMEZONE',
      ]) {
        expect(Object.hasOwn(EDGE_WIRE, retired), retired).toBe(false);
        expect(wireRuleOf(retired)).toMatchObject({
          httpsStatus: 'internal',
          wireFields: [],
        });
      }
    });

    it('answers — never throws — exactly the streak publish’s refusals', () => {
      expect(Object.keys(EDGE_WIRE).filter(isAnswered).sort()).toEqual(
        [...ANSWERED].sort(),
      );
    });

    it('lists, per code, exactly its row’s named fields and its allowlist — the ONE table the web reads too', () => {
      for (const [code, rule] of Object.entries(EDGE_WIRE)) {
        if (rule.wireShape === WireShape.Answered) continue;
        const named = rule.wireFields.filter(
          (name) => name === NamedField.Field || name === NamedField.Refusal,
        );
        expect(rule.wireFields, code).toEqual([
          ...named,
          ...(ALLOWLIST.get(code) ?? []),
        ]);
      }
      // `field` and `refusal` leave exactly where the legacy rows named them
      // — and, since audit-hardening Phase 3 (P3-DEP-9), where a privacy
      // request names the payload field it refused; staff analytics'
      // malformed request names its field the same way.
      const namedBy = (name: string) =>
        Object.entries(EDGE_WIRE)
          .filter(
            ([, rule]) =>
              rule.wireShape !== WireShape.Answered &&
              rule.wireFields.includes(name),
          )
          .map(([code]) => code)
          .sort();
      expect(namedBy(NamedField.Field)).toEqual(
        [
          BookingErrorCode.InvalidInput,
          StaffEditErrorCode.InvalidCommand,
          'BOOKING_WAITLIST_INVALID_REQUEST',
          StreakPublishErrorCode.InvalidInput,
          IdentityErrorCode.RegistrationFieldMissing,
          PrivacyErrorCode.InvalidInput,
          AnalyticsErrorCode.InvalidInput,
          AnalyticsErrorCode.GoalInvalidRange,
          TeamErrorCode.InvalidInput,
          GovernanceErrorCode.PermissionsInvalid,
          EngagementErrorCode.ProgramImageInvalidInput,
          CatalogErrorCode.EditInvalidInput,
        ].sort(),
      );
      expect(namedBy(NamedField.Refusal)).toEqual([
        MoveErrorCode.CarriedSeatUnplaceable,
      ]);
    });
  });

  describe('today’s statuses, read from today’s handlers', () => {
    // 0 since flip 3 — every callable answers through its wire. A handler
    // that throws its own HttpsError again fails here.
    it('finds no handler that throws its own HttpsError — every callable answers through its wire', () => {
      expect(todaysThrowSites()).toEqual([]);
    });

    it('finds no use-case error class — every refusal is a domain struct', () => {
      expect(todaysErrorClassCodes()).toEqual([]);
    });
  });

  describe('details — the projected struct (Phase 4a 4A-4)', () => {
    // One case per code (R14): with every field a struct could hold present,
    // exactly `errorCode` and the code's listed fields leave — never a person
    // key, an internal reason, a repository path or a violation list unless
    // the code's own allowlist names it.
    it.each(THROWN_CODES)(
      '%s leaves as its errorCode and its listed fields alone',
      (code) => {
        const rule = wireRuleOf(code);
        if (rule.wireShape === WireShape.Answered) return;
        const details = wireDetails(everything(code));
        expect(Object.keys(details).sort()).toEqual(
          ['errorCode', ...rule.wireFields].sort(),
        );
        for (const name of SERVER_ONLY) {
          if (!rule.wireFields.includes(name)) {
            expect(details, `${code} leaked ${name}`).not.toHaveProperty(name);
          }
        }
        const thrown = toHttpsError(everything(code));
        expect(thrown.code).toBe(rule.httpsStatus);
        expect(thrown.message).toBe(code);
      },
    );

    it('carries the struct’s figures as it holds them — no stringified params', () => {
      expect(wire(BookingError.tooSoon(sure(MinuteCount.of(30))))).toEqual({
        status: 'failed-precondition',
        message: 'BOOKING_TOO_SOON',
        details: { errorCode: 'BOOKING_TOO_SOON', minLeadMinutes: 30 },
      });
      expect(wireDetails(BookingError.partyTooLarge(4))).toEqual({
        errorCode: 'BOOKING_PARTY_TOO_LARGE',
        maxPartySize: 4,
      });
      expect(wire(WaitlistError.tooManyDays(7)).details).toEqual({
        errorCode: 'BOOKING_WAITLIST_TOO_MANY_DAYS',
        max: 7,
      });
    });

    it('a refusal with nothing to say leaves as its code alone', () => {
      expect(wire(BookingError.unauthenticated())).toEqual({
        status: 'unauthenticated',
        message: 'BOOKING_UNAUTHENTICATED',
        details: { errorCode: 'BOOKING_UNAUTHENTICATED' },
      });
      expect(wire(WaitlistError.alreadyWatching())).toEqual({
        status: 'already-exists',
        message: 'BOOKING_WAITLIST_ALREADY_WATCHING',
        details: { errorCode: 'BOOKING_WAITLIST_ALREADY_WATCHING' },
      });
    });

    it('keeps what must stay on the server off the wire — a person key, a shop’s reason, the violations, a repository cause', () => {
      expect(
        wireDetails(BookingError.personDoubleBooked('account:u-2')),
      ).toEqual({
        errorCode: 'BOOKING_INVALID_INPUT',
        field: 'person_overlap',
      });
      expect(
        wireDetails(
          BookingError.shopUnavailable('loc-1', ShopUnavailableReason.Unlisted),
        ),
      ).toEqual({ errorCode: 'BOOKING_INVALID_INPUT', field: 'locationId' });
      expect(
        wire(BookingError.invariantViolated([{ errorCode: 'x' } as never])),
      ).toEqual({
        status: 'invalid-argument',
        message: 'BOOKING_INVARIANT_VIOLATED',
        details: { errorCode: 'BOOKING_INVARIANT_VIOLATED' },
      });
      expect(
        wire(RepositoryError.writeFailed('appointments/a1', 'deadline')),
      ).toEqual({
        status: 'internal',
        message: 'REPOSITORY_WRITE_FAILED',
        details: { errorCode: 'REPOSITORY_WRITE_FAILED' },
      });
    });

    it('a lost race is `aborted`, its wall clock as the struct holds it — `localDate` + `startMinutes`, no rendered instant', () => {
      expect(
        wire(BookingError.slotUnavailable(IVAN, day('2026-10-07'), at(600), 1)),
      ).toEqual({
        status: 'aborted',
        message: 'BOOKING_SLOT_UNAVAILABLE',
        details: {
          errorCode: 'BOOKING_SLOT_UNAVAILABLE',
          barberId: 'b_ivan',
          localDate: '2026-10-07',
          startMinutes: 600,
          seatIndex: 1,
        },
      });
      // A barber not on the roster names its day by the struct's own name.
      expect(
        wireDetails(BookingError.barberNotRostered(IVAN, day('2026-10-07'))),
      ).toEqual({
        errorCode: 'BOOKING_BARBER_NOT_ROSTERED',
        barberId: 'b_ivan',
        localDate: '2026-10-07',
      });
    });

    it('an availability refusal carries no busy body (OR-12): exactly `{ errorCode, barberId, localDate, startMinutes, seatIndex }` — the live listeners redraw the day', () => {
      const refusal = BookingError.slotUnavailable(
        IVAN,
        day('2026-10-07'),
        at(600),
        2,
      );
      // Even a struct that somehow held the day leaves without it: an error
      // carries scalars and brands only, never a data channel (Law 7.5).
      const details = wireDetails({
        ...refusal,
        barberBusy: { blocks: [{ startMinutes: 600, endMinutes: 660 }] },
      } as EdgeError);
      expect(Object.keys(details).sort()).toEqual(
        [
          'barberId',
          'errorCode',
          'localDate',
          'seatIndex',
          'startMinutes',
        ].sort(),
      );
      expect(details).toEqual({
        errorCode: 'BOOKING_SLOT_UNAVAILABLE',
        barberId: 'b_ivan',
        localDate: '2026-10-07',
        startMinutes: 600,
        seatIndex: 2,
      });
    });

    it('a throttled code request carries the seconds left on the resend window (OR-9) — `resource-exhausted`, `retryAfterSeconds` as the struct holds it', () => {
      expect(wire(IdentityError.otpRateLimited(42))).toEqual({
        status: 'resource-exhausted',
        message: 'IDENTITY_OTP_RATE_LIMITED',
        details: {
          errorCode: 'IDENTITY_OTP_RATE_LIMITED',
          retryAfterSeconds: 42,
        },
      });
    });

    it('a refused client issue batch leaves as its code alone (OR-34) — why, which issue and which field stay in the sink’s log', () => {
      expect(
        wire(
          ClientIssueError.batchRefused(
            ClientIssueBatchRefusedReason.Shape,
            3,
            'scrubbedMessage',
          ),
        ),
      ).toEqual({
        status: 'invalid-argument',
        message: ClientIssueErrorCode.BatchRefused,
        details: { errorCode: ClientIssueErrorCode.BatchRefused },
      });
    });

    it('a refused time and a refused primitive leave as themselves — a gap is the owner-locked `DST_GAP_INVALID_TIME`, naming its wall clock and zone', () => {
      const zone = ZonedTimeSystem.checkZone('Europe/Sofia');
      const gapDay = LocalDate.parse('2026-03-29');
      const minute = MinuteOfDay.of(210);
      if (!zone.ok || !gapDay.ok || !minute.ok) throw new Error('fixture');
      // The copy names the erased wall clock and the shop's zone — both leave.
      expect(
        wire(TimeError.dstGap(gapDay.value, minute.value, zone.value)),
      ).toEqual({
        status: 'invalid-argument',
        message: TimeErrorCode.DstGap,
        details: {
          errorCode: TimeErrorCode.DstGap,
          localDate: '2026-03-29',
          minute: 210,
          timeZone: 'Europe/Sofia',
        },
      });
      expect(wire(TimeError.invalidTimeZone('Not/AZone'))).toEqual({
        status: 'internal',
        message: TimeErrorCode.InvalidTimeZone,
        details: { errorCode: TimeErrorCode.InvalidTimeZone },
      });
      expect(
        wire({
          errorCode: PrimitiveErrorCode.IdEmpty,
          raw: '',
          brand: 'AppointmentId',
        }),
      ).toEqual({
        status: 'invalid-argument',
        message: 'PRIMITIVE_ID_EMPTY',
        details: { errorCode: 'PRIMITIVE_ID_EMPTY' },
      });
    });

    it('the identity callables’ own faults keep the legacy statuses — internal, the reason for an invalid input', () => {
      expect(wire(IdentityError.tokenMintingFailure())).toEqual({
        status: 'internal',
        message: 'IDENTITY_TOKEN_MINTING_FAILURE',
        details: { errorCode: 'IDENTITY_TOKEN_MINTING_FAILURE' },
      });
      expect(wire(IdentityError.claimsPromotionFailure()).status).toBe(
        'internal',
      );
      expect(wire(IdentityError.invalidInput('challengeId')).details).toEqual({
        errorCode: 'IDENTITY_INVALID_INPUT',
        reason: 'challengeId',
      });
    });

    it('the OTP codes keep their statuses — the lockout is `resource-exhausted`, a forbidden registration never `permission-denied`', () => {
      expect(wire(IdentityError.otpExpired())).toEqual({
        status: 'deadline-exceeded',
        message: 'IDENTITY_OTP_EXPIRED',
        details: { errorCode: 'IDENTITY_OTP_EXPIRED' },
      });
      expect(wire(IdentityError.otpLockedOut()).status).toBe(
        'resource-exhausted',
      );
      expect(wire(IdentityError.registrationForbidden()).status).toBe(
        'failed-precondition',
      );
    });

    it('the deployed sender’s refusal is `failed-precondition`, its code alone — never the lockout’s `permission-denied`, never a retryable `internal` (WS-0)', () => {
      expect(wire(IdentityError.otpSendUnavailable())).toEqual({
        status: 'failed-precondition',
        message: 'IDENTITY_OTP_SEND_UNAVAILABLE',
        details: { errorCode: 'IDENTITY_OTP_SEND_UNAVAILABLE' },
      });
    });

    it('the erasure’s refusals are `failed-precondition`, each its code alone — the listed count and the person stay on the server (P3-DEP-13, P3-DEP-15)', () => {
      for (const error of [
        PrivacyError.erasureStaffAccount(),
        PrivacyError.accountLinkMismatch(),
        PrivacyError.erasureTooLarge(5_001),
        BookingError.clientErased(),
      ]) {
        expect(wire(error)).toEqual({
          status: 'failed-precondition',
          message: error.errorCode,
          details: { errorCode: error.errorCode },
        });
      }
    });

    it('both waitlist doors answer the shared WaitlistError shape', () => {
      expect(wire(WaitlistError.unauthenticated())).toEqual({
        status: 'unauthenticated',
        message: 'BOOKING_WAITLIST_UNAUTHENTICATED',
        details: { errorCode: 'BOOKING_WAITLIST_UNAUTHENTICATED' },
      });
      expect(wire(WaitlistError.invalidRequest('requestId'))).toEqual({
        status: 'invalid-argument',
        message: 'BOOKING_WAITLIST_INVALID_REQUEST',
        details: {
          errorCode: 'BOOKING_WAITLIST_INVALID_REQUEST',
          field: 'requestId',
        },
      });
      // A `field` names the payload field, or the refusal one level down, as
      // the struct holds it — no legacy rename, no dotted code.
      expect(
        wireDetails(
          WaitlistError.invalidRequest(SchedulingErrorCode.WaitlistNoDays),
        ),
      ).toEqual({
        errorCode: 'BOOKING_WAITLIST_INVALID_REQUEST',
        field: SchedulingErrorCode.WaitlistNoDays,
      });
    });

    it('the cancel callable’s refusals: a window carries its hours, its deadline stays on the server', () => {
      expect(
        wire(CancellationRefusal.notCancellable(BookingStatus.Completed)),
      ).toEqual({
        status: 'failed-precondition',
        message: 'BOOKING_CANCEL_NOT_CANCELLABLE',
        details: { errorCode: 'BOOKING_CANCEL_NOT_CANCELLABLE' },
      });
      expect(wire(CancellationRefusal.policyUnavailable()).status).toBe(
        'unavailable',
      );
      expect(wireDetails(CancellationRefusal.windowClosed(24, utc(1)))).toEqual(
        { errorCode: 'BOOKING_CANCEL_WINDOW_CLOSED', windowHours: 24 },
      );
      expect(wire(CancellationRefusal.notFound(FIXTURE_APPOINTMENT))).toEqual({
        status: 'not-found',
        message: 'BOOKING_CANCEL_NOT_FOUND',
        details: { errorCode: 'BOOKING_CANCEL_NOT_FOUND' },
      });
    });

    it('the booking callables’ own refusals keep the legacy statuses, the lifecycle’s two states SCREAMING', () => {
      expect(wire(BookingError.bare(BookingErrorCode.CommitForbidden))).toEqual(
        {
          status: 'permission-denied',
          message: 'BOOKING_COMMIT_FORBIDDEN',
          details: { errorCode: 'BOOKING_COMMIT_FORBIDDEN' },
        },
      );
      expect(
        wire(BookingError.bare(BookingErrorCode.ArrivedForbidden)).status,
      ).toBe('permission-denied');
      expect(
        wire(
          BookingError.statusMove(
            BookingErrorCode.TransitionNotAllowed,
            BookingStatus.Completed,
            BookingStatus.Cancelled,
          ),
        ),
      ).toEqual({
        status: 'failed-precondition',
        message: 'BOOKING_TRANSITION_NOT_ALLOWED',
        details: {
          errorCode: 'BOOKING_TRANSITION_NOT_ALLOWED',
          fromBookingStatus: 'COMPLETED',
          toBookingStatus: 'CANCELLED',
        },
      });
      expect(
        wireDetails(
          BookingError.callNotFound(
            BookingErrorCode.TipNotFound,
            FIXTURE_APPOINTMENT,
          ),
        ),
      ).toEqual({ errorCode: 'BOOKING_TIP_NOT_FOUND' });
      expect(
        wire({ errorCode: 'OPS_BACKFILL_INVALID_INPUT' } as EdgeError),
      ).toMatchObject({ status: 'invalid-argument' });
    });

    it('a move and a staff edit say what they said: seat ids as a list, wall clocks as the struct holds them', () => {
      const carried: MoveCarriedSeatUnplaceable = {
        errorCode: MoveErrorCode.CarriedSeatUnplaceable,
        refusal: CarriedSeatRefusal.BarberUnavailable,
        seatIds: [SeatId.of('s1'), SeatId.of('s2')],
      };
      expect(wire(carried)).toEqual({
        status: 'failed-precondition',
        message: MoveErrorCode.CarriedSeatUnplaceable,
        details: {
          errorCode: MoveErrorCode.CarriedSeatUnplaceable,
          refusal: CarriedSeatRefusal.BarberUnavailable,
          seatIds: ['s1', 's2'],
        },
      });
      expect(
        wireDetails(
          StaffEditError.overlaps(IVAN, day('2026-10-07'), at(660), null),
        ),
      ).toEqual({
        errorCode: StaffEditErrorCode.Overlaps,
        barberId: 'b_ivan',
        localDate: '2026-10-07',
        startMinutes: 660,
        resizeEdge: null,
      });
      expect(
        wireDetails(
          StaffEditError.overlaps(
            IVAN,
            day('2026-10-07'),
            at(660),
            ResizeEdge.End,
          ),
        ),
      ).toMatchObject({ resizeEdge: 'END' });
      expect(
        wireDetails(
          StaffEditError.beforeArrival(
            day('2026-10-07'),
            until(720),
            day('2026-10-07'),
            at(780),
          ),
        ),
      ).toEqual({
        errorCode: StaffEditErrorCode.BeforeArrival,
        localDate: '2026-10-07',
        finishMinutes: 720,
        arrivalLocalDate: '2026-10-07',
        arrivalMinutes: 780,
      });
      expect(wire(StaffEditError.stale(3, 4))).toMatchObject({
        status: 'failed-precondition',
        details: { expected: 3, actual: 4 },
      });
      expect(wire(StaffEditError.forbidden()).status).toBe('permission-denied');
    });

    it('staff access (staff permissions P6): every refusal is `permission-denied`, naming the capability the caller lacks and nothing else', () => {
      expect(wire(AccessError.notStaff())).toEqual({
        status: 'permission-denied',
        message: 'ACCESS_NOT_STAFF',
        details: { errorCode: 'ACCESS_NOT_STAFF' },
      });
      expect(wire(AccessError.denied(StaffCapability.Hours))).toEqual({
        status: 'permission-denied',
        message: 'ACCESS_DENIED',
        details: { errorCode: 'ACCESS_DENIED', staffCapability: 'HOURS' },
      });
      expect(wire(AccessError.ownOnly(StaffCapability.TimeOff))).toEqual({
        status: 'permission-denied',
        message: 'ACCESS_OWN_ONLY',
        details: { errorCode: 'ACCESS_OWN_ONLY', staffCapability: 'TIME_OFF' },
      });
    });

    it('the permissions save (staff permissions P6): the caller’s uid stays on the server, a bad save names its field, a cell not on offer names itself', () => {
      expect(wire(GovernanceError.permissionsUnauthenticated())).toEqual({
        status: 'unauthenticated',
        message: 'GOVERNANCE_PERMISSIONS_UNAUTHENTICATED',
        details: { errorCode: 'GOVERNANCE_PERMISSIONS_UNAUTHENTICATED' },
      });
      expect(
        wire(GovernanceError.permissionsForbidden(UserId.of('u-1'))),
      ).toEqual({
        status: 'permission-denied',
        message: 'GOVERNANCE_PERMISSIONS_FORBIDDEN',
        details: { errorCode: 'GOVERNANCE_PERMISSIONS_FORBIDDEN' },
      });
      expect(wire(GovernanceError.permissionsInvalid('changes'))).toEqual({
        status: 'invalid-argument',
        message: 'GOVERNANCE_PERMISSIONS_INVALID',
        details: {
          errorCode: 'GOVERNANCE_PERMISSIONS_INVALID',
          field: 'changes',
        },
      });
      expect(
        wire(
          GovernanceError.permissionsNotOffered(
            StaffCapability.Hours,
            'receptionist',
            AccessScope.Own,
          ),
        ),
      ).toEqual({
        status: 'failed-precondition',
        message: 'GOVERNANCE_PERMISSIONS_NOT_OFFERED',
        details: {
          errorCode: 'GOVERNANCE_PERMISSIONS_NOT_OFFERED',
          staffCapability: 'HOURS',
          role: 'receptionist',
          accessScope: 'OWN',
        },
      });
    });

    it('the programs refusals no callable returns yet (flip 4, D9(b)) leave by their kind — a missing program `not-found`, an event no zone places or whose shop is gone `failed-precondition`', () => {
      expect(
        wire(
          EngagementError.programNotFound(
            EngagementErrorCode.PositionNotFound,
            PositionId.of('p-1'),
          ),
        ),
      ).toEqual({
        status: 'not-found',
        message: 'ENGAGEMENT_POSITION_NOT_FOUND',
        details: { errorCode: 'ENGAGEMENT_POSITION_NOT_FOUND' },
      });
      expect(
        wire(
          EngagementError.programNotFound(
            EngagementErrorCode.CourseNotFound,
            CourseId.of('c-1'),
          ),
        ).status,
      ).toBe('not-found');
      expect(
        wire(
          EngagementError.programNotFound(
            EngagementErrorCode.ShopEventNotFound,
            EventId.of('e-1'),
          ),
        ).status,
      ).toBe('not-found');
      expect(
        wire(EngagementError.shopEventZoneUnknown(LocationId.of('loc-center')))
          .status,
      ).toBe('failed-precondition');
      // OR-38: an event naming no stored shop is refused, its id kept on the server.
      expect(
        wire(
          EngagementError.shopEventLocationUnknown(LocationId.of('loc-gone')),
        ),
      ).toEqual({
        status: 'failed-precondition',
        message: 'ENGAGEMENT_SHOP_EVENT_LOCATION_UNKNOWN',
        details: { errorCode: 'ENGAGEMENT_SHOP_EVENT_LOCATION_UNKNOWN' },
      });
      expect(
        wire(CatalogError.locationZoneUnknown(LocationId.of('loc-center')))
          .status,
      ).toBe('failed-precondition');
    });

    it('the new callables’ refusals (Phase 4a 4A-3): the impersonation gate and the invitation’s', () => {
      expect(wire(GovernanceError.impersonationUnauthenticated())).toEqual({
        status: 'unauthenticated',
        message: 'GOVERNANCE_IMPERSONATION_UNAUTHENTICATED',
        details: { errorCode: 'GOVERNANCE_IMPERSONATION_UNAUTHENTICATED' },
      });
      // The caller's uid stays on the server.
      expect(
        wire(GovernanceError.impersonationForbidden(UserId.of('u-1'))),
      ).toEqual({
        status: 'permission-denied',
        message: 'GOVERNANCE_IMPERSONATION_FORBIDDEN',
        details: { errorCode: 'GOVERNANCE_IMPERSONATION_FORBIDDEN' },
      });
      const invitation = InvitationId.of('inv-1');
      expect(wire(EngagementError.invitationNotFound(invitation)).status).toBe(
        'not-found',
      );
      expect(
        wire(EngagementError.invitationAlreadyRedeemed(invitation)).status,
      ).toBe('already-exists');
      expect(wire(EngagementError.invitationUnauthenticated()).status).toBe(
        'unauthenticated',
      );
      expect(wire(EngagementError.invitationSelfRedemption()).status).toBe(
        'failed-precondition',
      );
    });

    it('`{ errors: [...] }` for an aggregate — no top-level code, each nested refusal projected by its own row', () => {
      expect(
        wire({
          errorCode: CompleteRegistrationRefusalCode.ProfileInvalid,
          errors: [
            AccountsError.firstNameTooShort('A', 2),
            PhoneError.invalid('12', PhoneInvalidReason.TooShort),
          ],
        }),
      ).toEqual({
        status: 'invalid-argument',
        message: CompleteRegistrationRefusalCode.ProfileInvalid,
        details: {
          errors: [
            {
              errorCode: 'ACCOUNTS_FIRST_NAME_TOO_SHORT',
              attempted: 'A',
              minLength: 2,
            },
            {
              errorCode: 'PHONE_INVALID',
              attempted: '12',
              reason: 'too-short',
            },
          ],
        },
      });
    });

    it('`{ errorCode, errors }` for a wrapper and its cause', () => {
      expect(
        wireDetails(
          IdentityError.registrationBirthDateInvalid([
            IdentityError.birthDateTooYoung(14, 16),
          ]),
        ),
      ).toEqual({
        errorCode: 'IDENTITY_REGISTRATION_BIRTH_DATE_INVALID',
        errors: [
          { errorCode: 'IDENTITY_BIRTH_DATE_TOO_YOUNG', age: 14, minAge: 16 },
        ],
      });
    });

    it('an answered refusal that reaches the throw path is `internal`, never a status to act on', () => {
      expect(wire(StreakPublishError.previewStale())).toEqual({
        status: 'internal',
        message: 'LOYALTY_STREAK_PUBLISH_PREVIEW_STALE',
        details: { errorCode: 'LOYALTY_STREAK_PUBLISH_PREVIEW_STALE' },
      });
    });

    it('a code the table does not know is `internal`, its code alone', () => {
      expect(wireRuleOf('NOT_A_CODE')).toMatchObject({
        httpsStatus: 'internal',
        wireFields: [],
      });
      expect(
        wire({ errorCode: 'NOT_A_CODE', detail: 'x' } as unknown as EdgeError),
      ).toEqual({
        status: 'internal',
        message: 'NOT_A_CODE',
        details: { errorCode: 'NOT_A_CODE' },
      });
    });

    it('projects a struct to a list — present fields as held, `null` kept, `undefined` left out', () => {
      expect(
        projected(
          {
            errorCode: StaffEditErrorCode.Overlaps,
            barberId: 'b_ivan',
            resizeEdge: null,
          } as EdgeError,
          ['barberId', 'resizeEdge', 'startMinutes'],
        ),
      ).toEqual({
        errorCode: StaffEditErrorCode.Overlaps,
        barberId: 'b_ivan',
        resizeEdge: null,
      });
    });
  });
});

describe('edge — the attempt line (Phase 4a 4A-2 (c))', () => {
  it('speaks the flipped vocabulary: the SCREAMING outcome, the failure’s code as `errorCode`', () => {
    const line: AttemptLine = {
      fn: 'dispatchClientProjections',
      eventId: 'evt-1' as AttemptLine['eventId'],
      attemptOutcome: AttemptOutcome.Transient,
      failureCode: 'unavailable',
      ageMs: 1_500,
      documentPath: 'appointments/apt-1',
      writeOperationId: OperationId.of('op-00000000000001'),
    };
    expect(attemptLineFields(line)).toEqual({
      fn: 'dispatchClientProjections',
      eventId: 'evt-1',
      outcome: 'TRANSIENT',
      errorCode: 'unavailable',
      ageMs: 1_500,
      documentPath: 'appointments/apt-1',
      writeOperationId: 'op-00000000000001',
    });
  });
});

describe('edge — what a delivery says about the write (WS-4.3, DEP-19)', () => {
  const snapshot = (body: Record<string, unknown> | undefined) => ({
    exists: body !== undefined,
    data: () => body,
  });

  it('reads the written path and the after-image’s operation id', () => {
    expect(
      attemptProvenanceOf({
        id: 'evt-1',
        document: 'appointments/apt-1',
        data: {
          before: snapshot({ writeOperationId: 'op-before-000000001' }),
          after: snapshot({ writeOperationId: 'op-after-0000000001' }),
        },
      }),
    ).toEqual({
      documentPath: 'appointments/apt-1',
      writeOperationId: 'op-after-0000000001',
    });
  });

  it('reads the before-image on a delete, and nothing from a tick', () => {
    expect(
      attemptProvenanceOf({
        document: 'customers/cus-1',
        data: {
          before: snapshot({ writeOperationId: 'op-before-000000001' }),
          after: snapshot(undefined),
        },
      }),
    ).toEqual({
      documentPath: 'customers/cus-1',
      writeOperationId: 'op-before-000000001',
    });
    expect(attemptProvenanceOf({ id: 'run', time: 'x' })).toEqual({
      documentPath: null,
      writeOperationId: null,
    });
    expect(attemptProvenanceOf(null)).toEqual({
      documentPath: null,
      writeOperationId: null,
    });
  });

  it('reads a malformed stored id as null — the stamped shape, never a cast — and never refuses', () => {
    for (const raw of [
      'a/b',
      '__x__',
      '',
      42,
      { id: 'x' },
      null,
      // Free text, an over-length value and a short one — none the shape the
      // server stamps (`[A-Za-z0-9_-]{16,64}`, review round 2, DEP-19).
      'Георги Иванов 0888123456 georgi@mail.bg',
      'x'.repeat(100_000),
      'x'.repeat(65),
      'short-op-id',
    ]) {
      expect(
        attemptProvenanceOf({
          document: 'appointments/apt-1',
          data: { after: snapshot({ writeOperationId: raw }) },
        }),
        String(raw),
      ).toEqual({ documentPath: 'appointments/apt-1', writeOperationId: null });
    }
  });
});

// ── The wrappers ───────────────────────────────────────────────────────────

type Tracked = { readonly error: unknown; readonly context: unknown };
type Logged = {
  readonly level: string;
  readonly msg: string;
  readonly fields: unknown;
};

function edgePorts(start = 1_000) {
  let now = start;
  const tracked: Tracked[] = [];
  const logged: Logged[] = [];
  /** Every scope bound (a copy), and every field added to one. */
  const bound: LogContext[] = [];
  const added: LogContext[] = [];
  const telemetry: TelemetryPorts = {
    log: (level, msg, fields) => logged.push({ level, msg, fields }),
    trackError: (error, context) => tracked.push({ error, context }),
  };
  /** Every dead letter the edge asked to write (WS-6), and how the next write answers. */
  const deadLetters: TriggerFailure[] = [];
  const writer: { write: WriteTriggerFailure } = {
    write: async () => Result.ok(undefined),
  };
  /** The App Check switch the edge reads per call (S-RU-17) — OFF, as shipped, unless a case flips it. */
  const appCheck: { mode: AppCheckMode } = { mode: AppCheckMode.Off };
  const ports: CallableEdgePorts & TriggerFailurePorts = {
    ...telemetry,
    appCheckMode: () => appCheck.mode,
    loadProfile: async () => Result.ok(null),
    nowUtcMs: () => utc(now),
    writeTriggerFailure: async (failure) => {
      deadLetters.push(failure);
      return writer.write(failure);
    },
    bindLogContext: (context, run) => {
      bound.push({ ...context });
      return run();
    },
    addLogContext: (context) => {
      added.push({ ...context });
    },
    logDigest: (input) => `digest(${input})`,
  };
  return {
    ports,
    tracked,
    logged,
    bound,
    added,
    deadLetters,
    writer,
    appCheck,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const request = (
  data: unknown,
  auth: {
    readonly uid: string;
    readonly roles: readonly unknown[];
    readonly extraClaims?: Record<string, unknown>;
  } | null = null,
): CallableRequest<unknown> =>
  ({
    data,
    ...(auth === null
      ? {}
      : {
          auth: {
            uid: auth.uid,
            token: { roles: auth.roles, ...auth.extraClaims },
          },
        }),
    rawRequest: {},
    acceptsStreaming: false,
  }) as unknown as CallableRequest<unknown>;

async function rejection(promise: Promise<unknown>): Promise<HttpsError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpsError) return error;
    throw error;
  }
  throw new Error('expected a rejection');
}

describe('edge — the wrappers', () => {
  describe('callableEdge', () => {
    const spec = {
      callable: Callables.CommitBooking,
      failureCode: BookingErrorCode.CommitStoreFailed,
      timeoutSeconds: null,
      traced: true,
    } as const;

    it('answers Result.ok with its value', async () => {
      const { ports } = edgePorts();
      const handler = callableEdge(spec, ports, async () =>
        Result.ok({ appointmentId: 'a1' }),
      );
      await expect(handler(request({}))).resolves.toEqual({
        appointmentId: 'a1',
      });
    });

    it('throws Result.err exactly as the table says', async () => {
      const { ports, tracked } = edgePorts();
      const handler = callableEdge(spec, ports, async () =>
        Result.err(BookingError.tooSoon(sure(MinuteCount.of(30)))),
      );
      const thrown = await rejection(handler(request({})));
      expect(thrown.code).toBe('failed-precondition');
      expect(thrown.details).toEqual({
        errorCode: 'BOOKING_TOO_SOON',
        minLeadMinutes: 30,
      });
      expect(tracked).toEqual([]);
    });

    it('throws an ANSWERED code that reaches it as a Result.err as `internal` — a callable answers its own refusal as Result.ok', async () => {
      const { ports } = edgePorts();
      const handler = callableEdge(
        {
          callable: Callables.PublishStreakDefinition,
          failureCode: StreakPublishErrorCode.StoreFailed,
          timeoutSeconds: null,
          traced: true,
        },
        ports,
        async () => Result.err(StreakPublishError.stale(2, 3)),
      );
      const thrown = await rejection(handler(request({})));
      expect(thrown.code).toBe('internal');
      expect(thrown.details).toEqual({
        errorCode: 'LOYALTY_STREAK_PUBLISH_STALE',
      });
    });

    it('passes a decoder’s own HttpsError through untouched, untracked', async () => {
      const { ports, tracked } = edgePorts();
      const own = new HttpsError('permission-denied', 'Sysadmin only', {
        errorCode: 'OPS_BACKFILL_FORBIDDEN',
      });
      const handler = callableEdge(spec, ports, async () => {
        throw own;
      });
      expect(await rejection(handler(request({})))).toBe(own);
      expect(tracked).toEqual([]);
    });

    it('answers an infrastructure throw with the callable’s coded failure, tracked once', async () => {
      const { ports, tracked } = edgePorts();
      const boom = Object.assign(new Error('deadline'), { code: 4 });
      const handler = callableEdge(spec, ports, async () => {
        throw boom;
      });
      const thrown = await rejection(handler(request({})));
      expect(thrown.code).toBe('internal');
      expect(thrown.message).toBe('BOOKING_COMMIT_STORE_FAILED');
      expect(thrown.details).toEqual({
        errorCode: 'BOOKING_COMMIT_STORE_FAILED',
      });
      expect(tracked).toEqual([
        { error: boom, context: { callable: 'commitBooking' } },
      ]);
    });

    it('answers it with the platform’s bare INTERNAL when the callable names no failure code', async () => {
      const { ports, tracked } = edgePorts();
      const boom = new Error('boom');
      const handler = callableEdge(
        { ...spec, failureCode: null },
        ports,
        async () => {
          throw boom;
        },
      );
      const thrown = await rejection(handler(request({})));
      expect(thrown.toJSON()).toEqual({
        message: 'INTERNAL',
        status: 'INTERNAL',
      });
      expect(tracked).toEqual([
        { error: boom, context: { callable: 'commitBooking' } },
      ]);
    });

    it('hands the handler a budget: a share of the platform timeout or the client’s wait, whichever is shorter', async () => {
      const { ports, advance } = edgePorts();
      const seen: {
        limitMs: number;
        spentAtStart: boolean;
        spentLater: boolean;
      }[] = [];
      const handler = callableEdge(
        { ...spec, timeoutSeconds: 540 },
        ports,
        async (_request, budget) => {
          const spentAtStart = budget.spent();
          advance(budget.limitMs);
          seen.push({
            limitMs: budget.limitMs,
            spentAtStart,
            spentLater: budget.spent(),
          });
          return Result.ok(null);
        },
      );
      await handler(request({}));
      expect(seen).toEqual([
        {
          limitMs: WorkBudgetSystem.callableBudgetMs(540),
          spentAtStart: false,
          spentLater: true,
        },
      ]);
      expect(WorkBudgetSystem.callableBudgetMs(540)).toBe(49_000);
    });
  });

  describe('callableEdge — traced: the scope and ONE outcome line (WS-4.2, DEP-18)', () => {
    const spec = {
      callable: Callables.CancelAppointment,
      failureCode: null,
      timeoutSeconds: null,
      traced: true,
    } as const;
    const OP = 'op-0000000000000001';
    const STAFF = { uid: 'u-staff', roles: ['barber', 'not-a-role'] } as const;
    const SCOPE = {
      callable: 'cancelAppointment',
      operationId: OP,
      uid: 'u-staff',
      roles: ['barber'],
      // The switch is OFF (as shipped): no App Check outcome is reported (S-DEP-9).
      appCheckOutcome: null,
    } as const;

    it('refuses staff operations for direct support, including mixed staff roles, before any handler runs', async () => {
      const { ports } = edgePorts();
      const permitted: readonly CallableName[] = [
        Callables.RequestOtpChallenge,
        Callables.VerifyOtpChallenge,
        Callables.ReportClientIssues,
        Callables.CompleteRegistration,
        Callables.UpdateProfile,
        Callables.RequestContactChange,
        Callables.ConfirmContactChange,
        Callables.StartImpersonation,
        Callables.EndImpersonation,
        Callables.RunBackfill,
        Callables.StaffAnalytics,
        Callables.ListTeam,
        Callables.CancelAppointment,
        Callables.RescheduleAppointment,
        Callables.RequestWaitlist,
        Callables.CancelWaitlist,
        Callables.RebookReminder,
        Callables.TrackBookingLink,
        Callables.CreateInvitation,
        Callables.RedeemInvitation,
        Callables.LoadRewardWallet,
        Callables.RedeemReward,
        Callables.ReadServiceRatings,
      ];
      const data = {
        placement: Placement.Staff,
        customerId: 'cus-other',
        prepaidAction: PrepaidAction.Sell,
        feedbackAction: FeedbackAction.Review,
      };
      for (const roles of [
        [Role.Sysadmin],
        [Role.Sysadmin, Role.Receptionist, Role.Barber, Role.ContentManager],
      ]) {
        const passed: CallableName[] = [];
        for (const callable of Object.values(Callables)) {
          const handler = callableEdge(
            { ...spec, callable },
            {
              ...ports,
              loadProfile: async (id) =>
                Result.ok(registeredUserFixture({ id, roles })),
            },
            async () => {
              passed.push(callable);
              return Result.ok(true);
            },
          );
          const result = handler(request(data, { uid: STAFF.uid, roles }));
          if (permitted.includes(callable))
            await expect(result).resolves.toBe(true);
          else
            expect((await rejection(result)).code, callable).toBe(
              'permission-denied',
            );
        }
        expect(passed.sort()).toEqual([...permitted].sort());
      }
    });

    it('requires an independent shop Admin grant on the token and live account and never extends it into read-as', async () => {
      const { ports } = edgePorts();
      const combined = [Role.Admin, Role.Sysadmin];
      let accepted = 0;
      const attempt = (
        claims: readonly Role[],
        roles: readonly Role[],
        extraClaims = {},
      ) =>
        callableEdge(
          { ...spec, callable: Callables.SetLocationHours },
          {
            ...ports,
            loadProfile: async (id) =>
              Result.ok(registeredUserFixture({ id, roles })),
          },
          async () => Result.ok(++accepted),
        )(request({}, { uid: STAFF.uid, roles: claims, extraClaims }));
      await expect(attempt(combined, combined)).resolves.toBe(1);
      for (const other of [[Role.Sysadmin], [Role.Barber], [Role.Client]]) {
        expect((await rejection(attempt(combined, other))).code).toBe(
          'permission-denied',
        );
        expect((await rejection(attempt(other, combined))).code).toBe(
          'permission-denied',
        );
      }
      expect(
        (await rejection(attempt([Role.Admin], [Role.Sysadmin]))).code,
      ).toBe('permission-denied');
      const delegated = await rejection(
        attempt(combined, combined, {
          imp: 'imp-1',
          impBy: 'u-operator',
          impScope: 'READ',
          impExp: 9_000,
        }),
      );
      expect(delegated.details).toEqual({
        errorCode: GovernanceErrorCode.ImpersonationReadOnly,
      });
      expect(accepted).toBe(1);
    });

    it('allows only the personal branch of endpoints also used by staff', async () => {
      const { ports } = edgePorts();
      const auth = {
        uid: STAFF.uid,
        roles: [Role.Sysadmin, Role.Receptionist],
      };
      const pairs: readonly [CallableName, unknown, unknown][] = [
        [
          Callables.CommitBooking,
          { onBehalfOfUserId: null },
          { placement: Placement.Staff },
        ],
        [Callables.CommitBooking, {}, { onBehalfOfUserId: 'u-other' }],
        [Callables.SetPhotoConsent, {}, { customerId: 'cus-other' }],
        [
          Callables.VisitFeedback,
          { feedbackAction: FeedbackAction.Save },
          { feedbackAction: FeedbackAction.Claim },
        ],
        [
          Callables.ManagePrepaid,
          { prepaidAction: PrepaidAction.Wallet, customerId: null },
          { prepaidAction: PrepaidAction.Wallet, customerId: 'cus-other' },
        ],
      ];
      for (const [callable, personal, staff] of pairs) {
        let accepted = 0;
        const handler = callableEdge({ ...spec, callable }, ports, async () =>
          Result.ok(++accepted),
        );
        await expect(handler(request(personal, auth))).resolves.toBe(1);
        expect((await rejection(handler(request(staff, auth)))).code).toBe(
          'permission-denied',
        );
        expect(accepted).toBe(1);
      }
    });

    it('rejects sessions minted before a transfer, including custom tokens exchanged afterward', async () => {
      const { ports } = edgePorts();
      const sessionRevision = OtpId.of('current-proof');
      let accepted = 0;
      const handler = callableEdge(
        spec,
        {
          ...ports,
          loadProfile: async (id) =>
            Result.ok(registeredUserFixture({ id, sessionRevision })),
        },
        async () => Result.ok(++accepted),
      );
      for (const extraClaims of [
        {},
        { sessionRevision: 'old-proof' },
        { auth_time: 2_000_000_000 },
      ]) {
        const error = await rejection(
          handler(request({}, { ...STAFF, extraClaims })),
        );
        expect(error.code).toBe('unauthenticated');
      }
      expect(accepted).toBe(0);
      await expect(
        handler(request({}, { ...STAFF, extraClaims: { sessionRevision } })),
      ).resolves.toBe(1);
    });

    it('does not read a profile for anonymous calls, sign-in or the issue sink', async () => {
      const { ports } = edgePorts();
      let reads = 0;
      const profile = {
        ...ports,
        loadProfile: async () => {
          reads++;
          return Result.ok(null);
        },
      };
      for (const callable of [
        Callables.RequestOtpChallenge,
        Callables.VerifyOtpChallenge,
        Callables.ReportClientIssues,
      ]) {
        const handler = callableEdge({ ...spec, callable }, profile, async () =>
          Result.ok(true),
        );
        await handler(request({}, STAFF));
      }
      await callableEdge(spec, profile, async () => Result.ok(true))(
        request({}),
      );
      expect(reads).toBe(0);
    });

    it('binds the invocation’s scope once — callable, operation id, uid, known roles — and logs callable.completed', async () => {
      const { ports, logged, bound, added, advance } = edgePorts();
      const handler = callableEdge(spec, ports, async (_r, _b, trace) => {
        trace.noteInputDigest('0123456789abcdef');
        advance(42);
        return Result.ok({ cancelled: true });
      });
      await expect(
        handler(request({ operationId: OP, appointmentId: 'a-1' }, STAFF)),
      ).resolves.toEqual({ cancelled: true });
      expect(bound).toEqual([SCOPE]);
      expect(added).toEqual([{ inputDigest: '0123456789abcdef' }]);
      expect(logged).toEqual([
        {
          level: 'info',
          msg: 'callable.completed',
          fields: {
            ...SCOPE,
            errorCode: null,
            wireStatus: 'ok',
            durationMs: 42,
            inputDigest: '0123456789abcdef',
          },
        },
      ]);
    });

    it('reads the operation id only when the payload’s field passes ClientOperationId — never refusing the call', async () => {
      for (const data of [
        { operationId: 'short' },
        { operationId: 'has/slash-00000000000' },
        { operationId: 42 },
        { attemptId: OP },
        null,
        'text',
      ]) {
        const { ports, bound } = edgePorts();
        const handler = callableEdge(spec, ports, async () => Result.ok(1));
        await expect(handler(request(data, null))).resolves.toBe(1);
        expect(bound, JSON.stringify(data)).toEqual([
          {
            callable: 'cancelAppointment',
            operationId: null,
            uid: null,
            roles: [],
            appCheckOutcome: null,
          },
        ]);
      }
      // The booking calls' id rides in `attemptId` (OPERATION_ID_FIELD).
      const { ports, bound } = edgePorts();
      await callableEdge(
        { ...spec, callable: Callables.CommitBooking },
        ports,
        async () => Result.ok(1),
      )(request({ attemptId: OP }, null));
      expect(bound[0]).toMatchObject({ operationId: OP });
    });

    it('logs a thrown refusal as callable.refused at warn, with its status — the answer unchanged', async () => {
      const { ports, logged } = edgePorts();
      const handler = callableEdge(spec, ports, async () =>
        Result.err(BookingError.tooSoon(sure(MinuteCount.of(30)))),
      );
      const thrown = await rejection(handler(request({}, STAFF)));
      expect(thrown.code).toBe('failed-precondition');
      expect(logged).toEqual([
        {
          level: 'warn',
          msg: 'callable.refused',
          fields: {
            ...SCOPE,
            operationId: null,
            errorCode: 'BOOKING_TOO_SOON',
            wireStatus: 'failed-precondition',
            durationMs: 0,
            inputDigest: null,
          },
        },
      ]);
    });

    it('names the capability on a staff-access refusal’s line — and on no other line (staff permissions P11)', async () => {
      const { ports, logged } = edgePorts();
      const refused = callableEdge(spec, ports, async () =>
        Result.err(AccessError.denied(StaffCapability.Hours)),
      );
      const thrown = await rejection(refused(request({}, STAFF)));
      expect(thrown.code).toBe('permission-denied');
      expect(logged).toEqual([
        {
          level: 'warn',
          msg: 'callable.refused',
          fields: {
            ...SCOPE,
            operationId: null,
            errorCode: 'ACCESS_DENIED',
            staffCapability: 'HOURS',
            wireStatus: 'permission-denied',
            durationMs: 0,
            inputDigest: null,
          },
        },
      ]);
      // A refusal that names none carries no such field at all.
      const plain = edgePorts();
      await rejection(
        callableEdge(spec, plain.ports, async () =>
          Result.err(AccessError.notStaff()),
        )(request({}, STAFF)),
      );
      expect(plain.logged[0]?.fields).not.toHaveProperty('staffCapability');
      expect(plain.logged[0]?.fields).toMatchObject({
        errorCode: 'ACCESS_NOT_STAFF',
        wireStatus: 'permission-denied',
      });
    });

    it('logs a refusal the callable answers itself (returned as Result.ok) as callable.completed, wireStatus ok', async () => {
      const { ports, logged } = edgePorts();
      const handler = callableEdge(
        { ...spec, callable: Callables.PublishStreakDefinition },
        ports,
        async () =>
          Result.ok({
            streakPublishOutcome: 'REFUSED',
            errorCode: 'LOYALTY_STREAK_PUBLISH_STALE',
          }),
      );
      await expect(handler(request({}))).resolves.toEqual({
        streakPublishOutcome: 'REFUSED',
        errorCode: 'LOYALTY_STREAK_PUBLISH_STALE',
      });
      expect(logged).toHaveLength(1);
      expect(logged[0]).toMatchObject({
        level: 'info',
        msg: 'callable.completed',
        fields: { errorCode: null, wireStatus: 'ok' },
      });
    });

    it('logs a decoder’s own HttpsError as callable.refused — its status and its code — untracked', async () => {
      const { ports, logged, tracked } = edgePorts();
      const own = new HttpsError('permission-denied', 'Sysadmin only', {
        errorCode: 'OPS_BACKFILL_FORBIDDEN',
      });
      const handler = callableEdge(spec, ports, async () => {
        throw own;
      });
      expect(await rejection(handler(request({})))).toBe(own);
      expect(tracked).toEqual([]);
      expect(logged).toHaveLength(1);
      expect(logged[0]).toMatchObject({
        level: 'warn',
        msg: 'callable.refused',
        fields: {
          errorCode: 'OPS_BACKFILL_FORBIDDEN',
          wireStatus: 'permission-denied',
        },
      });
    });

    it('logs an unexpected throw as callable.failed at error — the coded failure — tracked exactly once', async () => {
      const { ports, logged, tracked } = edgePorts();
      const boom = new Error('boom');
      const coded = callableEdge(
        { ...spec, failureCode: BookingErrorCode.CommitStoreFailed },
        ports,
        async () => {
          throw boom;
        },
      );
      const thrown = await rejection(coded(request({}, STAFF)));
      expect(thrown.message).toBe('BOOKING_COMMIT_STORE_FAILED');
      const bare = callableEdge(spec, ports, async () => {
        throw boom;
      });
      expect((await rejection(bare(request({})))).message).toBe('INTERNAL');
      expect(tracked).toHaveLength(2);
      expect(logged.map((line) => [line.level, line.msg])).toEqual([
        ['error', 'callable.failed'],
        ['error', 'callable.failed'],
      ]);
      expect(logged[0]?.fields).toMatchObject({
        errorCode: 'BOOKING_COMMIT_STORE_FAILED',
        wireStatus: 'internal',
      });
      expect(logged[1]?.fields).toMatchObject({
        errorCode: null,
        wireStatus: 'internal',
      });
    });

    it('an untraced callable (the sink, RU-24) binds no scope, logs no line and is handed a trace that records nothing', async () => {
      const { ports, logged, bound, added } = edgePorts();
      const handler = callableEdge(
        { ...spec, callable: Callables.ReportClientIssues, traced: false },
        ports,
        async (_r, _b, trace) => {
          trace.noteInputDigest('ignored');
          return Result.ok({ loggedCount: 1 });
        },
      );
      await expect(handler(request([], STAFF))).resolves.toEqual({
        loggedCount: 1,
      });
      expect(bound).toEqual([]);
      expect(added).toEqual([]);
      expect(logged).toEqual([]);
    });
  });

  describe('callableEdge — App Check FIRST: the switch, the verdict and the tag (security hardening S-RU-17, S-DEP-9, S-DEP-10)', () => {
    const STAFF_AUTH = { uid: 'u-staff', token: { roles: ['barber'] } };
    /** The request facts the platform leaves on a callable request, by outcome — never a real token. */
    const FACTS = {
      MISSING: { header: false, app: null },
      INVALID: { header: true, app: null },
      VALID: { header: true, app: { appId: 'app-1', token: {} } },
      REPLAYED: {
        header: true,
        app: { appId: 'app-1', token: {}, alreadyConsumed: true },
      },
    } as const;
    type Facts = (typeof FACTS)[keyof typeof FACTS];

    /** A signed-in barber's request carrying `facts`; its payload's one field throws when read. */
    function appCheckRequest(
      facts: Facts,
      data: unknown = payloadThatThrows(),
    ): CallableRequest<unknown> {
      return {
        data,
        auth: STAFF_AUTH,
        rawRequest: {
          headers: facts.header
            ? { 'x-firebase-appcheck': 'opaque-placeholder' }
            : {},
        },
        ...(facts.app === null ? {} : { app: facts.app }),
        acceptsStreaming: false,
      } as unknown as CallableRequest<unknown>;
    }

    /** A payload no reader may decode: reading `appointmentId` throws. */
    function payloadThatThrows(): object {
      return Object.defineProperty({}, 'appointmentId', {
        enumerable: true,
        get: () => {
          throw new Error('the payload was decoded');
        },
      });
    }

    const traced = (callable: CallableName) =>
      ({
        callable,
        failureCode: null,
        timeoutSeconds: null,
        traced: true,
      }) as const;

    it('OFF (as shipped) reports nothing and refuses nothing: the handler runs, the line carries appCheckOutcome null — whatever the facts', async () => {
      for (const facts of Object.values(FACTS)) {
        const { ports, logged } = edgePorts();
        const handle = vi.fn(async () => Result.ok({ cancelled: true }));
        await expect(
          callableEdge(
            traced(Callables.EraseClient),
            ports,
            handle,
          )(appCheckRequest(facts, {})),
        ).resolves.toEqual({ cancelled: true });
        expect(handle).toHaveBeenCalledTimes(1);
        expect(logged).toHaveLength(1);
        expect(logged[0]).toMatchObject({
          msg: 'callable.completed',
          fields: { appCheckOutcome: null, wireStatus: 'ok' },
        });
      }
    });

    it.each([
      ['MISSING', FACTS.MISSING],
      ['INVALID', FACTS.INVALID],
      ['VALID', FACTS.VALID],
      ['REPLAYED', FACTS.REPLAYED],
    ] as const)(
      'MONITOR never refuses — %s: answered, callable.completed carrying the tag, in the scope too',
      async (outcome, facts) => {
        const { ports, logged, bound, appCheck } = edgePorts();
        appCheck.mode = AppCheckMode.Monitor;
        const handle = vi.fn(async () => Result.ok({ cancelled: true }));
        await expect(
          callableEdge(
            traced(Callables.EraseClient),
            ports,
            handle,
          )(appCheckRequest(facts, {})),
        ).resolves.toEqual({ cancelled: true });
        expect(handle).toHaveBeenCalledTimes(1);
        expect(bound).toEqual([
          {
            callable: 'eraseClient',
            operationId: null,
            uid: 'u-staff',
            roles: ['barber'],
            appCheckOutcome: outcome,
          },
        ]);
        expect(logged).toEqual([
          {
            level: 'info',
            msg: 'callable.completed',
            fields: {
              callable: 'eraseClient',
              operationId: null,
              uid: 'u-staff',
              roles: ['barber'],
              appCheckOutcome: outcome,
              errorCode: null,
              wireStatus: 'ok',
              durationMs: 0,
              inputDigest: null,
            },
          },
        ]);
      },
    );

    it.each([
      ['MISSING', FACTS.MISSING],
      ['INVALID', FACTS.INVALID],
    ] as const)(
      'ENFORCE refuses %s before anything is decoded: failed-precondition / APP_CHECK_REQUIRED, ONE callable.refused line with the tag, the handler never run',
      async (outcome, facts) => {
        const { ports, logged, tracked, appCheck } = edgePorts();
        appCheck.mode = AppCheckMode.Enforce;
        const handle = vi.fn(async () => Result.ok({ cancelled: true }));
        const thrown = await rejection(
          callableEdge(
            traced(Callables.CancelAppointment),
            ports,
            handle,
          )(appCheckRequest(facts)),
        );
        expect(thrown.code).toBe('failed-precondition');
        expect(thrown.details).toEqual({ errorCode: 'APP_CHECK_REQUIRED' });
        expect(handle).not.toHaveBeenCalled();
        expect(tracked).toEqual([]);
        expect(logged).toEqual([
          {
            level: 'warn',
            msg: 'callable.refused',
            fields: {
              callable: 'cancelAppointment',
              operationId: null,
              uid: 'u-staff',
              roles: ['barber'],
              appCheckOutcome: outcome,
              errorCode: 'APP_CHECK_REQUIRED',
              wireStatus: 'failed-precondition',
              durationMs: 0,
              inputDigest: null,
            },
          },
        ]);
      },
    );

    it('ENFORCE refuses a REPLAYED token on a limited-use callable (eraseClient) — APP_CHECK_REPLAYED — and answers it on a standard one (cancelAppointment)', async () => {
      const limited = edgePorts();
      limited.appCheck.mode = AppCheckMode.Enforce;
      const erase = vi.fn(async () => Result.ok({ erasureDone: true }));
      const thrown = await rejection(
        callableEdge(
          traced(Callables.EraseClient),
          limited.ports,
          erase,
        )(appCheckRequest(FACTS.REPLAYED)),
      );
      expect(thrown.code).toBe('failed-precondition');
      expect(thrown.details).toEqual({ errorCode: 'APP_CHECK_REPLAYED' });
      expect(erase).not.toHaveBeenCalled();
      expect(limited.logged).toHaveLength(1);
      expect(limited.logged[0]).toMatchObject({
        level: 'warn',
        msg: 'callable.refused',
        fields: {
          appCheckOutcome: 'REPLAYED',
          errorCode: 'APP_CHECK_REPLAYED',
          wireStatus: 'failed-precondition',
        },
      });

      const standard = edgePorts();
      standard.appCheck.mode = AppCheckMode.Enforce;
      await expect(
        callableEdge(
          traced(Callables.CancelAppointment),
          standard.ports,
          async () => Result.ok({ cancelled: true }),
        )(appCheckRequest(FACTS.REPLAYED, {})),
      ).resolves.toEqual({ cancelled: true });
      expect(standard.logged[0]).toMatchObject({
        msg: 'callable.completed',
        fields: { appCheckOutcome: 'REPLAYED', errorCode: null },
      });
    });

    it('ENFORCE answers a verified token: the handler runs, the line carries VALID', async () => {
      const { ports, logged, appCheck } = edgePorts();
      appCheck.mode = AppCheckMode.Enforce;
      await expect(
        callableEdge(traced(Callables.EraseClient), ports, async () =>
          Result.ok({ erasureDone: true }),
        )(appCheckRequest(FACTS.VALID, {})),
      ).resolves.toEqual({ erasureDone: true });
      expect(logged[0]).toMatchObject({
        msg: 'callable.completed',
        fields: { appCheckOutcome: 'VALID', errorCode: null },
      });
    });

    it('the untraced sink (RU-24) under ENFORCE: a missing token is refused with no scope and no line; a verified one is answered', async () => {
      const sink = traced(Callables.ReportClientIssues);
      const refused = edgePorts();
      refused.appCheck.mode = AppCheckMode.Enforce;
      const handle = vi.fn(async () => Result.ok({ loggedCount: 1 }));
      const thrown = await rejection(
        callableEdge(
          { ...sink, traced: false },
          refused.ports,
          handle,
        )(appCheckRequest(FACTS.MISSING)),
      );
      expect(thrown.code).toBe('failed-precondition');
      expect(thrown.details).toEqual({ errorCode: 'APP_CHECK_REQUIRED' });
      expect(handle).not.toHaveBeenCalled();
      expect(refused.bound).toEqual([]);
      expect(refused.logged).toEqual([]);

      const answered = edgePorts();
      answered.appCheck.mode = AppCheckMode.Enforce;
      await expect(
        callableEdge({ ...sink, traced: false }, answered.ports, async () =>
          Result.ok({ loggedCount: 1 }),
        )(appCheckRequest(FACTS.VALID, [])),
      ).resolves.toEqual({ loggedCount: 1 });
      expect(answered.logged).toEqual([]);
    });

    it('reads the switch at every call, never once — a flip applies to the next request', async () => {
      const { ports, appCheck } = edgePorts();
      const handler = callableEdge(
        traced(Callables.CancelAppointment),
        ports,
        async () => Result.ok({ cancelled: true }),
      );
      await expect(
        handler(appCheckRequest(FACTS.MISSING, {})),
      ).resolves.toEqual({ cancelled: true });
      appCheck.mode = AppCheckMode.Enforce;
      expect(
        (await rejection(handler(appCheckRequest(FACTS.MISSING, {})))).details,
      ).toEqual({ errorCode: 'APP_CHECK_REQUIRED' });
      appCheck.mode = AppCheckMode.Off;
      await expect(
        handler(appCheckRequest(FACTS.MISSING, {})),
      ).resolves.toEqual({ cancelled: true });
    });
  });

  describe('the throttle — a per-instance token bucket (OR-34)', () => {
    /** The sink's rate: twenty a second (one per 50 ms), a burst of twenty. */
    const RATE: ThrottleRate = { capacity: 20, refillMsPerCall: 50 };

    /** `n` turns at one instant, each on the bucket the last one left. */
    function turns(
      bucket: TokenBucket,
      n: number,
      nowUtcMs: UtcEpochMs,
    ): { readonly admitted: readonly boolean[]; readonly bucket: TokenBucket } {
      const admitted: boolean[] = [];
      let current = bucket;
      for (let i = 0; i < n; i++) {
        const turn = takeToken(RATE, current, nowUtcMs);
        admitted.push(turn.admitted);
        current = turn.bucket;
      }
      return { admitted, bucket: current };
    }

    it('starts full — a burst of exactly its capacity, then a refusal', () => {
      const start = utc(1_000);
      expect(fullBucket(RATE, start)).toEqual({
        creditMs: 1_000,
        filledAtUtcMs: start,
      });
      const burst = turns(fullBucket(RATE, start), 21, start);
      expect(burst.admitted.filter(Boolean)).toHaveLength(20);
      expect(burst.admitted[20]).toBe(false);
      // A refused turn takes nothing: the bucket stays empty, not below.
      expect(burst.bucket).toEqual({ creditMs: 0, filledAtUtcMs: start });
    });

    it('refills at its rate — one call per 50 ms at twenty a second, never a fraction early', () => {
      const empty: TokenBucket = { creditMs: 0, filledAtUtcMs: utc(1_000) };
      expect(takeToken(RATE, empty, utc(1_049)).admitted).toBe(false);
      expect(takeToken(RATE, empty, utc(1_050))).toEqual({
        admitted: true,
        bucket: { creditMs: 0, filledAtUtcMs: utc(1_050) },
      });
      // A refused turn keeps what had accrued: 49 ms + 1 ms is one call.
      const partial = takeToken(RATE, empty, utc(1_049)).bucket;
      expect(partial).toEqual({ creditMs: 49, filledAtUtcMs: utc(1_049) });
      expect(takeToken(RATE, partial, utc(1_050)).admitted).toBe(true);
    });

    it('refills slower than a call a second — one call per 20 s, as the code request does, never a millisecond early', () => {
      const slow: ThrottleRate = { capacity: 10, refillMsPerCall: 20_000 };
      const empty: TokenBucket = { creditMs: 0, filledAtUtcMs: utc(1_000) };
      expect(takeToken(slow, empty, utc(20_999)).admitted).toBe(false);
      expect(takeToken(slow, empty, utc(21_000))).toEqual({
        admitted: true,
        bucket: { creditMs: 0, filledAtUtcMs: utc(21_000) },
      });
      // A day of a full flood on one instance: the burst, then one per 20 s.
      let bucket = fullBucket(slow, utc(0));
      let admitted = 0;
      for (let at = 0; at < 86_400_000; at += 1_000) {
        const turn = takeToken(slow, bucket, utc(at));
        bucket = turn.bucket;
        if (turn.admitted) admitted++;
      }
      expect(admitted).toBe(10 + 4_319);
    });

    it('never holds more than its capacity, however long it idled', () => {
      const empty: TokenBucket = { creditMs: 0, filledAtUtcMs: utc(1_000) };
      const later = utc(1_000 + 3_600_000);
      const idled = turns(empty, 21, later);
      expect(idled.admitted.filter(Boolean)).toHaveLength(20);
      expect(idled.admitted[20]).toBe(false);
    });

    it('refills nothing on a clock that stepped back, and re-anchors on now', () => {
      const bucket: TokenBucket = {
        creditMs: 25,
        filledAtUtcMs: utc(5_000),
      };
      expect(takeToken(RATE, bucket, utc(4_000))).toEqual({
        admitted: false,
        bucket: { creditMs: 25, filledAtUtcMs: utc(4_000) },
      });
    });

    it('is pure: the same turn answers the same, its bucket untouched', () => {
      const bucket: TokenBucket = Object.freeze({
        creditMs: 75,
        filledAtUtcMs: utc(2_000),
      });
      const rate = Object.freeze({ ...RATE });
      const once = takeToken(rate, bucket, utc(2_010));
      expect(takeToken(rate, bucket, utc(2_010))).toEqual(once);
      expect(bucket).toEqual({ creditMs: 75, filledAtUtcMs: utc(2_000) });
    });

    it('tokenBucket keeps one bucket over the clock it is given — full at its first call', () => {
      const { ports, advance } = edgePorts();
      const admit = tokenBucket(RATE, ports.nowUtcMs);
      const burst: boolean[] = [];
      for (let i = 0; i < 21; i++) burst.push(admit());
      expect(burst.filter(Boolean)).toHaveLength(20);
      expect(burst[20]).toBe(false);
      advance(50);
      expect(admit()).toBe(true);
      expect(admit()).toBe(false);
    });

    it('throttledCallable runs an admitted call as it is, and answers a refused one `resource-exhausted` before the handler', async () => {
      let admitting = true;
      const handled: unknown[] = [];
      const handler = throttledCallable(
        () => admitting,
        async (call: CallableRequest<unknown>) => {
          handled.push(call.data);
          return { loggedCount: 1 };
        },
      );
      await expect(handler(request(['issue']))).resolves.toEqual({
        loggedCount: 1,
      });
      admitting = false;
      const thrown = await rejection(handler(request(['flood'])));
      expect(thrown.code).toBe('resource-exhausted');
      expect(thrown.toJSON()).toEqual({
        message: 'RESOURCE_EXHAUSTED',
        status: 'RESOURCE_EXHAUSTED',
      });
      expect(handled).toEqual([['issue']]);
    });
  });

  describe('retryingTrigger', () => {
    const event = { id: 'evt-1', time: new Date(500).toISOString() };

    it('logs nothing when the attempt succeeds', async () => {
      const { ports, logged } = edgePorts();
      await retryingTrigger(
        { fn: 'dispatchClientProjections', timeoutSeconds: null },
        ports,
        async () => undefined,
      )(event);
      expect(logged).toEqual([]);
    });

    it('logs the one attempt line and rethrows what a redelivery could fix', async () => {
      const { ports, logged, deadLetters } = edgePorts(2_000);
      const transient = Object.assign(new Error('unavailable'), { code: 14 });
      const trigger = retryingTrigger(
        { fn: 'dispatchClientProjections', timeoutSeconds: null },
        ports,
        async () => {
          throw transient;
        },
      );
      await expect(trigger(event)).rejects.toBe(transient);
      expect(logged).toEqual([
        {
          level: 'error',
          msg: 'trigger attempt failed',
          fields: {
            fn: 'dispatchClientProjections',
            eventId: 'evt-1',
            outcome: 'TRANSIENT',
            errorCode: 'unavailable',
            ageMs: 1_500,
            documentPath: null,
            writeOperationId: null,
          },
        },
      ]);
      // An early transient failure earns its redelivery, not a dead letter (WS-6).
      expect(deadLetters).toEqual([]);
    });

    it('logs and drops what would fail the same way for the whole window', async () => {
      const { ports, logged } = edgePorts();
      const trigger = retryingTrigger(
        { fn: 'auditProfileChanges', timeoutSeconds: null },
        ports,
        async () => {
          throw Object.assign(new Error('bad'), { code: 3 });
        },
      );
      await expect(
        trigger({ id: 'evt-2', time: 'not a time' }),
      ).resolves.toBeUndefined();
      expect(logged[0]?.fields).toMatchObject({
        outcome: 'PERMANENT',
        errorCode: 'invalid-argument',
        ageMs: null,
      });
    });

    describe('the dead letter (audit-hardening WS-6, DEP-23)', () => {
      const FINAL_AGE_MS =
        TriggerAttemptSystem.RETRY_WINDOW_MS -
        TriggerAttemptSystem.LAST_ATTEMPT_MARGIN_MS;
      const written = {
        id: 'evt-w',
        time: new Date(500).toISOString(),
        document: 'appointments/apt-1',
        data: {
          before: { exists: false, data: () => undefined },
          after: {
            exists: true,
            data: () => ({ writeOperationId: 'op-0000000000000001' }),
          },
        },
      };

      it('writes exactly one dead letter for a PERMANENT failure, after its line — the event id its id — and drops the delivery', async () => {
        const { ports, logged, deadLetters } = edgePorts(2_000);
        const trigger = retryingTrigger(
          { fn: 'rebuildBusyOnAppointmentChange', timeoutSeconds: null },
          ports,
          async () => {
            throw Object.assign(new Error('bad'), { code: 3 });
          },
        );
        await expect(trigger(written)).resolves.toBeUndefined();
        expect(deadLetters).toEqual([
          {
            id: 'evt-w',
            fn: 'rebuildBusyOnAppointmentChange',
            documentPath: 'appointments/apt-1',
            attemptOutcome: AttemptOutcome.Permanent,
            failureCode: 'invalid-argument',
            recordedAtUtcMs: 2_000,
            writeOperationId: 'op-0000000000000001',
          },
        ]);
        expect(logged.map((line) => line.msg)).toEqual([
          'trigger attempt failed',
        ]);
      });

      it('leaves one dead letter when the same event fails twice — the adapter creates it once', async () => {
        const fake = createProjectionFirestore();
        const { ports, logged } = edgePorts(2_000);
        const trigger = retryingTrigger(
          { fn: 'auditProfileChanges', timeoutSeconds: null },
          {
            ...ports,
            ...firestoreTriggerFailurePorts(fake.db as unknown as Firestore),
          },
          async () => {
            throw Object.assign(new Error('bad'), { code: 3 });
          },
        );
        await trigger(event);
        await trigger(event);
        expect([...fake.docs.keys()]).toEqual(['triggerFailures/evt-1']);
        expect(fake.docs.get('triggerFailures/evt-1')).toMatchObject({
          fn: 'auditProfileChanges',
          attemptOutcome: AttemptOutcome.Permanent,
          recordedAtUtcMs: 2_000,
        });
        expect(
          logged.filter((line) => line.msg === 'trigger.failure_not_recorded'),
        ).toEqual([]);
      });

      it('logs a second trigger’s dead letter for the same event as not recorded — the first record stands, the verdicts and the rethrow unchanged (review round 2)', async () => {
        const fake = createProjectionFirestore();
        const { ports, logged } = edgePorts(500 + FINAL_AGE_MS);
        const writer = {
          ...ports,
          ...firestoreTriggerFailurePorts(fake.db as unknown as Firestore),
        };
        const capacity = retryingTrigger(
          { fn: 'rebuildCapacityOnSettingsChange', timeoutSeconds: null },
          writer,
          async () => {
            throw Object.assign(new Error('bad'), { code: 15 });
          },
        );
        const transient = Object.assign(new Error('unavailable'), { code: 14 });
        const stats = retryingTrigger(
          { fn: 'recomputeClientStatsOnPolicyChange', timeoutSeconds: null },
          writer,
          async () => {
            throw transient;
          },
        );
        await expect(capacity(event)).resolves.toBeUndefined();
        await expect(stats(event)).rejects.toBe(transient);
        expect([...fake.docs.keys()]).toEqual(['triggerFailures/evt-1']);
        expect(fake.docs.get('triggerFailures/evt-1')).toMatchObject({
          fn: 'rebuildCapacityOnSettingsChange',
          attemptOutcome: AttemptOutcome.Permanent,
          failureCode: 'data-loss',
        });
        expect(
          logged.filter((line) => line.msg === 'trigger.failure_not_recorded'),
        ).toEqual([
          {
            level: 'error',
            msg: 'trigger.failure_not_recorded',
            fields: {
              fn: 'recomputeClientStatsOnPolicyChange',
              eventId: 'evt-1',
              errorCode: 'already-exists',
            },
          },
        ]);
        expect(logged.map((line) => line.msg)).toEqual([
          'trigger attempt failed',
          'trigger attempt failed',
          'trigger.failure_not_recorded',
        ]);
      });

      it('carries no free text a browser writer put on a governed document into the line or the dead letter (review round 2, DEP-19)', async () => {
        const { ports, logged, deadLetters } = edgePorts(2_000);
        const planted = {
          id: 'evt-x',
          time: new Date(500).toISOString(),
          document: 'scheduleExceptions/b1__2026-11-03',
          data: {
            before: { exists: false, data: () => undefined },
            after: {
              exists: true,
              data: () => ({
                barberId: 'b1',
                localDate: '2026-11-03',
                exceptionEffect: 'BLOCKED',
                exceptionRanges: null,
                writeOperationId: 'Георги Иванов 0888123456 georgi@mail.bg',
              }),
            },
          },
        };
        await expect(
          retryingTrigger(
            { fn: 'rebuildCapacityOnExceptionChange', timeoutSeconds: null },
            ports,
            async () => {
              throw new TypeError(
                "Cannot read properties of null (reading 'length')",
              );
            },
          )(planted),
        ).resolves.toBeUndefined();
        expect(logged).toHaveLength(1);
        expect(logged[0]).toMatchObject({
          msg: 'trigger attempt failed',
          fields: {
            fn: 'rebuildCapacityOnExceptionChange',
            outcome: 'PERMANENT',
            documentPath: 'scheduleExceptions/b1__2026-11-03',
            writeOperationId: null,
          },
        });
        expect(deadLetters).toHaveLength(1);
        expect(deadLetters[0]).toMatchObject({
          documentPath: 'scheduleExceptions/b1__2026-11-03',
          attemptOutcome: AttemptOutcome.Permanent,
          writeOperationId: null,
        });
        expect(JSON.stringify(logged)).not.toContain('georgi');
        expect(JSON.stringify(deadLetters)).not.toContain('georgi');
      });

      it('writes none for a TRANSIENT failure one ms before the last stretch, and rethrows it', async () => {
        const { ports, deadLetters } = edgePorts(500 + FINAL_AGE_MS - 1);
        const transient = Object.assign(new Error('unavailable'), { code: 14 });
        const trigger = retryingTrigger(
          { fn: 'dispatchClientProjections', timeoutSeconds: null },
          ports,
          async () => {
            throw transient;
          },
        );
        await expect(trigger(event)).rejects.toBe(transient);
        expect(deadLetters).toEqual([]);
      });

      it('writes one for a TRANSIENT failure in the window’s last stretch — the redelivery may never come — and still rethrows it', async () => {
        const { ports, logged, deadLetters } = edgePorts(500 + FINAL_AGE_MS);
        const transient = Object.assign(new Error('unavailable'), { code: 14 });
        const trigger = retryingTrigger(
          { fn: 'dispatchClientProjections', timeoutSeconds: null },
          ports,
          async () => {
            throw transient;
          },
        );
        await expect(trigger(event)).rejects.toBe(transient);
        expect(deadLetters).toEqual([
          {
            id: 'evt-1',
            fn: 'dispatchClientProjections',
            documentPath: null,
            attemptOutcome: AttemptOutcome.Transient,
            failureCode: 'unavailable',
            recordedAtUtcMs: 500 + FINAL_AGE_MS,
            writeOperationId: null,
          },
        ]);
        expect(logged[0]?.fields).toMatchObject({ ageMs: FINAL_AGE_MS });
      });

      it('logs a refused write once and changes nothing else — the PERMANENT delivery still drops, the TRANSIENT one still rethrows', async () => {
        const permanent = edgePorts(2_000);
        permanent.writer.write = async () =>
          Result.err(
            RepositoryError.writeFailed('triggerFailures/evt-1', 'unavailable'),
          );
        await expect(
          retryingTrigger(
            { fn: 'auditProfileChanges', timeoutSeconds: null },
            permanent.ports,
            async () => {
              throw Object.assign(new Error('bad'), { code: 3 });
            },
          )(event),
        ).resolves.toBeUndefined();
        expect(permanent.logged).toEqual([
          expect.objectContaining({ msg: 'trigger attempt failed' }),
          {
            level: 'error',
            msg: 'trigger.failure_not_recorded',
            fields: {
              fn: 'auditProfileChanges',
              eventId: 'evt-1',
              errorCode: 'unavailable',
            },
          },
        ]);
        expect(permanent.tracked).toEqual([]);

        const transient = edgePorts(500 + FINAL_AGE_MS);
        transient.writer.write = async () => {
          throw Object.assign(new Error('7 PERMISSION_DENIED'), { code: 7 });
        };
        const thrown = Object.assign(new Error('aborted'), { code: 10 });
        await expect(
          retryingTrigger(
            { fn: 'dispatchClientProjections', timeoutSeconds: null },
            transient.ports,
            async () => {
              throw thrown;
            },
          )(event),
        ).rejects.toBe(thrown);
        expect(transient.deadLetters).toHaveLength(1);
        expect(transient.logged.map((line) => line.fields)).toEqual([
          expect.objectContaining({ outcome: 'TRANSIENT' }),
          {
            fn: 'dispatchClientProjections',
            eventId: 'evt-1',
            errorCode: 'permission-denied',
          },
        ]);
      });

      it('writes none when the attempt succeeds', async () => {
        const { ports, deadLetters } = edgePorts(500 + FINAL_AGE_MS);
        await retryingTrigger(
          { fn: 'dispatchClientProjections', timeoutSeconds: null },
          ports,
          async () => undefined,
        )(event);
        expect(deadLetters).toEqual([]);
      });
    });

    it('budgets a share of the definition’s timeout', async () => {
      const { ports } = edgePorts();
      const limits: number[] = [];
      await retryingTrigger(
        { fn: 'continueClientStatsPolicyRecompute', timeoutSeconds: 540 },
        ports,
        async (_event, budget) => {
          limits.push(budget.limitMs);
        },
      )(event);
      await retryingTrigger(
        { fn: 'rebuildBusyOnAppointmentChange', timeoutSeconds: null },
        ports,
        async (_event, budget) => {
          limits.push(budget.limitMs);
        },
      )(event);
      expect(limits).toEqual([
        WorkBudgetSystem.budgetMsFor(540),
        WorkBudgetSystem.budgetMsFor(PLATFORM_TIMEOUT_SECONDS),
      ]);
    });
  });

  it('workBudget starts on the clock it is given and is spent at its limit', () => {
    let now = 10;
    const budget = workBudget(() => utc(now), 100);
    expect(budget).toMatchObject({ startedAtUtcMs: 10, limitMs: 100 });
    now = 109;
    expect(budget.spent()).toBe(false);
    now = 110;
    expect(budget.spent()).toBe(true);
  });
});
