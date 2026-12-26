import {
  AnalyticsComparison,
  AnalyticsSpan,
} from '@creativo/domains/analytics/components';
import { AccessError } from '@creativo/domains/identity/errors';
import { AnalyticsError } from '@creativo/domains/analytics/errors';
import {
  BarberId,
  LocalDate,
  LocationId,
  MonthKey,
  PriceCents,
  Result,
} from '@creativo/domains/foundation/primitives';
import type {
  SetAnalyticsGoalCommand,
  StaffAnalyticsCommand,
} from '@creativo/domains/analytics/pipelines';
import type { EdgeError } from '../edge';
import { callerIsStaff, callerUserId } from '../lib/booking/caller-roles';
import { operationIdOf, payloadOf, type WireRequest } from './wire-read';
import { decodeFields, optId, optWhole, reqId, reqIds, reqTag } from './decode';

/** At most this many barber records or locations in one scope — a shop's whole roster, with room. */
const SCOPE_MAX = 64;

/**
 * THE STAFF ANALYTICS WIRE (`docs/designs/staff-analytics-v2.md`, The
 * callable v2 contract) — `staffAnalytics` `{ scopeBarberIds: string[],
 * scopeLocationIds: string[] (sets since the owner's review 2026-11-09;
 * absent reads as none, at most 64 each),
 * fromLocalDate, toLocalDate: string | null, analyticsSpan: 'DAY' | 'WEEK' |
 * 'MONTH' | 'YEAR' | 'CUSTOM', analyticsComparison: 'PREVIOUS' }` → the
 * report. A signed-in caller (`ANALYTICS_UNAUTHENTICATED`) whose TOKEN
 * claims a staff role (the cheap first gate, else `ACCESS_NOT_STAFF`); the
 * pipeline judges the STORED roles and link against the owner's
 * permissions after it (`ANALYTICS`, staff permissions P6), so a demoted
 * or blocked account is refused there whatever its token still says, and
 * an owner linked as a barber reads their own numbers before their token
 * refreshes. Every field is re-read through its smart
 * constructor, the first unreadable one named (`ANALYTICS_INVALID_INPUT`):
 * `toLocalDate` is a day or `null` (an absent field reads as `null`) —
 * whether a `to` belongs to the span, like whether the first day is its
 * span's first, is the pipeline's question (`AnalyticsPeriod.of`);
 * `SAME_LAST_YEAR` is named by the contract and refused the same way in v2,
 * and so is an absent comparison (the web always sends one). The transport
 * operation id the web adds is not read: a report changes nothing.
 */
export function decodeStaffAnalytics(
  request: WireRequest,
): Result<StaffAnalyticsCommand, EdgeError> {
  const caller = callerUserId(request);
  if (caller === null) {
    return Result.err(AnalyticsError.unauthenticated());
  }
  if (!callerIsStaff(request)) return Result.err(AccessError.notStaff());
  const payload = payloadOf(request);
  const fields = decodeFields(
    payload,
    {
      scopeBarberIds: reqIds(BarberId.parse, SCOPE_MAX),
      scopeLocationIds: reqIds(LocationId.parse, SCOPE_MAX),
      fromLocalDate: reqId(LocalDate.parse),
      toLocalDate: optId(LocalDate.parse),
      analyticsSpan: reqTag(AnalyticsSpan),
      analyticsComparison: (raw) =>
        raw === AnalyticsComparison.Previous ? raw : undefined,
    },
    AnalyticsError.invalidInput,
  );
  if (!fields.ok) return fields;
  return Result.ok({ callerUserId: caller, ...fields.value });
}

/**
 * THE GOAL WIRE (staff analytics v2 PR 6) — `setAnalyticsGoal`
 * `{ scopeBarberId: string | null, goalMonth: 'YYYY-MM', goalLowCents,
 * goalHighCents, operationId }` → `{ goalKey, goalSetAtUtcMs }`. The same
 * two gates as the report's (signed in, a token role that reads analytics —
 * the pipeline judges the STORED roles and the scope after it), then every
 * field through its primitive's guard, the first unreadable one named
 * (`ANALYTICS_INVALID_INPUT`): the month through `MonthKey.parse`, each
 * bound a price (`PriceCents.is` — a whole number of cents, `0` included:
 * whether the range IS a range is the pipeline's question,
 * `AnalyticsGoal.rangeOf`, answered `ANALYTICS_GOAL_INVALID_RANGE`). The
 * transport operation id is read (`operationIdOf`) — a goal is written and
 * its audit row is keyed by it; absent or malformed is `null`, never refused.
 */
export function decodeSetAnalyticsGoal(
  request: WireRequest,
): Result<SetAnalyticsGoalCommand, EdgeError> {
  const caller = callerUserId(request);
  if (caller === null) {
    return Result.err(AnalyticsError.unauthenticated());
  }
  if (!callerIsStaff(request)) return Result.err(AccessError.notStaff());
  const payload = payloadOf(request);
  const fields = decodeFields(
    payload,
    {
      scopeBarberId: optId(BarberId.parse),
      goalMonth: reqId(MonthKey.parse),
      goalLowCents: optWhole(PriceCents.of),
      goalHighCents: optWhole(PriceCents.of),
    },
    AnalyticsError.invalidInput,
  );
  if (!fields.ok) return fields;
  return Result.ok({
    callerUserId: caller,
    ...fields.value,
    operationId: operationIdOf(payload, 'operationId'),
  });
}
