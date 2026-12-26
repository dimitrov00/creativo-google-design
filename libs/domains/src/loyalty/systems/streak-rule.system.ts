import {
  Result,
  defect,
  LocalDate,
  type ServiceCategoryId,
  type ServiceId,
  Tag,
} from '@creativo/domains/foundation/primitives';
import {
  EngagementError,
  type StreakScheduleError,
  StreakRuleField,
} from '@creativo/domains/loyalty/errors';
import {
  StreakInterval,
  StreakIntervalRule,
  StreakIntervalSource,
  QualifierComparison,
  StreakQualifier,
  StreakQualifierRule,
  HeadRole,
  StreakOnBreak,
  StreakPublishConsent,
  StreakRule,
  StreakRuleDirection,
  StreakRuleParameter,
  StreakTransition,
  type ScheduledStreakRule,
  type StreakExcuse,
  type StreakHeadRule,
  type StreakPeriodTerms,
} from '@creativo/domains/loyalty/components';
import type { StreakDefinition } from '@creativo/domains/loyalty/entities';

/*
 * THE RHYTHM'S RULE, OVER TIME (client-card revision 3 §4.1, §4.4) — the
 * math of `streak-schedule.ts` (the head: which version a day is judged by,
 * what waits, the earliest day a change may start) and of the rule's own
 * comparisons in `streak-definition.ts` (`changeFrom`, `summary`). The
 * edge guard of one version is the component's (`StreakRule.parse`);
 * everything here takes rules already parsed — flat (Law 6), the qualifier
 * and the interval variant slices of the rule.
 *
 * The head is the 1-to-N `rules` list (F-9): one `CURRENT` element, at most
 * one `SCHEDULED`, sorted by `effectiveFromLocalDate`. The head's id is not
 * checked against its versions: the bodies carry no id, and the business
 * has one constant rhythm (`StreakRule.DEFAULT_DEFINITION_ID`) —
 * engagement Q8 retired `streak_schedule.id_mismatch`.
 */

/**
 * The rule in force and at most ONE that waits for its day — the head's
 * `rules` list, so the head entity is handed in as it is (Law 3).
 */
export type StreakSchedule = Pick<StreakDefinition, 'rules'>;

/** When a change may take effect: whether clients see the rhythm yet, and the notice they are owed (R29). */
export type StreakNoticePolicy = {
  readonly clientsSeeRhythm: boolean;
  readonly noticeDays: number;
};

/** A change, by whom it favours, and the parameters that moved, in the rule's own order. */
export type StreakRuleChange = {
  readonly direction: StreakRuleDirection;
  /** Never a version's identity (`version`, `effectiveFromLocalDate`): every revision changes that. */
  readonly changed: readonly StreakRuleParameter[];
};

/**
 * The rule as the card and the editor word it: structure, never copy — a
 * system value (F-8): the interval and the qualifier are slices of their
 * own. A part is `null` when the rule has nothing to say about it, so a
 * sentence is printed only for what holds.
 */
export type StreakRuleSummary = {
  readonly enabled: boolean;
  readonly interval: StreakIntervalRule;
  readonly graceDays: number;
  /** `null`: protections are off, or the reserve holds none. */
  readonly protections: {
    readonly maxBanked: number;
    readonly earnEvery: number;
  } | null;
  /** Every visit the shop calls off is excused: all of `StreakRule.SHOP_EXCUSES`. */
  readonly shopExcuses: boolean;
  /** `null`: off, or no day past the due date is held. */
  readonly hold: { readonly maxDaysPastDue: number } | null;
  /** `null`: off, or a miss holds the count and there is nothing to restore. */
  readonly repair: { readonly windowDays: number } | null;
  /** A miss does not reset the count. */
  readonly holdsCount: boolean;
  readonly qualifier: StreakQualifierRule;
};

/**
 * Which interval the rule's sentence states, and its figures: the rule's
 * one number (`FIXED`), the person's own (`PERSONAL`, with the habit it
 * came from), or the rule's figure for someone it does not know yet
 * (`FALLBACK`).
 */
export type StreakStatedInterval = {
  readonly streakIntervalSource: StreakIntervalSource;
  readonly intervalDays: number;
  /** The person's habit, in days; `null` unless `PERSONAL`. */
  readonly habitDays: number | null;
};

/** How many excuses a rule names, of every excuse there is. */
export type StreakExcuseCount = {
  readonly on: number;
  readonly all: number;
};

/** Every transition, dictionary order — what an unknown one is refused against. */
const STREAK_TRANSITIONS: readonly StreakTransition[] =
  Tag.values(StreakTransition);

/** A part's direction: never `switch`, which only the rule as a whole takes. */
type PartDirection =
  | typeof StreakRuleDirection.Looser
  | typeof StreakRuleDirection.Stricter
  | typeof StreakRuleDirection.Mixed
  | typeof StreakRuleDirection.Neutral;

/** Which way a figure moved, given which way is the client's. */
function moved(
  before: number,
  after: number,
  more: typeof StreakRuleDirection.Looser | typeof StreakRuleDirection.Stricter,
): PartDirection {
  if (after === before) return StreakRuleDirection.Neutral;
  const less =
    more === StreakRuleDirection.Looser
      ? StreakRuleDirection.Stricter
      : StreakRuleDirection.Looser;
  return after > before ? more : less;
}

function blend(parts: readonly PartDirection[]): PartDirection {
  let looser = false;
  let stricter = false;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i] as PartDirection;
    if (part === StreakRuleDirection.Mixed) return StreakRuleDirection.Mixed;
    if (part === StreakRuleDirection.Looser) looser = true;
    if (part === StreakRuleDirection.Stricter) stricter = true;
  }
  if (looser && stricter) return StreakRuleDirection.Mixed;
  if (looser) return StreakRuleDirection.Looser;
  return stricter ? StreakRuleDirection.Stricter : StreakRuleDirection.Neutral;
}

function qualifierFrom(after: StreakRule, before: StreakRule): PartDirection {
  switch (StreakQualifierRule.compare(after, before)) {
    case QualifierComparison.Same:
      return StreakRuleDirection.Neutral;
    case QualifierComparison.Wider:
      return StreakRuleDirection.Looser;
    case QualifierComparison.Narrower:
      return StreakRuleDirection.Stricter;
    default:
      return StreakRuleDirection.Mixed;
  }
}

/**
 * Two intervals of one kind are compared figure by figure: every figure of
 * an interval lengthens a period as it grows. Across kinds they are
 * compared by the periods they can open: a personal interval whose
 * shortest period is the fixed one's length favours everyone.
 */
function intervalFrom(after: StreakRule, before: StreakRule): PartDirection {
  if (
    after.streakInterval === StreakInterval.Fixed &&
    before.streakInterval === StreakInterval.Fixed
  ) {
    return moved(
      before.intervalDays,
      after.intervalDays,
      StreakRuleDirection.Looser,
    );
  }
  if (
    after.streakInterval === StreakInterval.Personal &&
    before.streakInterval === StreakInterval.Personal
  ) {
    return blend([
      moved(
        before.intervalTolerancePct,
        after.intervalTolerancePct,
        StreakRuleDirection.Looser,
      ),
      moved(
        before.intervalMinDays,
        after.intervalMinDays,
        StreakRuleDirection.Looser,
      ),
      moved(
        before.intervalMaxDays,
        after.intervalMaxDays,
        StreakRuleDirection.Looser,
      ),
      moved(
        before.intervalFallbackDays,
        after.intervalFallbackDays,
        StreakRuleDirection.Looser,
      ),
    ]);
  }
  const longer =
    StreakIntervalRule.shortestDays(after) >=
    StreakIntervalRule.longestDays(before);
  const shorter =
    StreakIntervalRule.longestDays(after) <=
    StreakIntervalRule.shortestDays(before);
  if (longer && shorter) return StreakRuleDirection.Neutral;
  if (longer) return StreakRuleDirection.Looser;
  return shorter ? StreakRuleDirection.Stricter : StreakRuleDirection.Mixed;
}

/** What the reserve can hold: nothing when protections are off. */
const reserveOf = (rule: StreakRule): number =>
  rule.protectionsEnabled ? rule.protectionsMaxBanked : 0;

/** The days past the due date a booking holds: none when the hold is off. */
const heldDays = (rule: StreakRule): number =>
  rule.bookingHoldEnabled ? rule.bookingHoldMaxDaysPastDue : 0;

/** The days a year a client may pause: none when the pause is off. */
const pauseDays = (rule: StreakRule): number =>
  rule.clientPauseEnabled ? rule.clientPauseMaxDaysPerYear : 0;

function protectionsFrom(after: StreakRule, before: StreakRule): PartDirection {
  const a = reserveOf(after);
  const b = reserveOf(before);
  if (a === 0 || b === 0) return moved(b, a, StreakRuleDirection.Looser);
  return blend([
    moved(b, a, StreakRuleDirection.Looser),
    moved(
      before.protectionsEarnEvery,
      after.protectionsEarnEvery,
      StreakRuleDirection.Stricter,
    ),
    moved(
      before.protectionsStartWith,
      after.protectionsStartWith,
      StreakRuleDirection.Looser,
    ),
  ]);
}

/** The way back matters only where a miss breaks the run: under `HOLD` nothing is broken, before or after. */
function repairFrom(after: StreakRule, before: StreakRule): PartDirection {
  if (
    after.onBreak === StreakOnBreak.Hold ||
    before.onBreak === StreakOnBreak.Hold
  ) {
    return StreakRuleDirection.Neutral;
  }
  if (!after.repairEnabled || !before.repairEnabled) {
    return moved(
      Number(before.repairEnabled),
      Number(after.repairEnabled),
      StreakRuleDirection.Looser,
    );
  }
  return blend([
    moved(
      before.repairWindowDays,
      after.repairWindowDays,
      StreakRuleDirection.Looser,
    ),
    moved(
      before.repairPerYear,
      after.repairPerYear,
      StreakRuleDirection.Looser,
    ),
  ]);
}

function includes(
  excuses: readonly StreakExcuse[],
  excuse: StreakExcuse,
): boolean {
  for (let i = 0; i < excuses.length; i++)
    if (excuses[i] === excuse) return true;
  return false;
}

/** Any excuse of `a` that `b` does not name. */
function addsAny(
  a: readonly StreakExcuse[],
  b: readonly StreakExcuse[],
): boolean {
  for (let i = 0; i < a.length; i++) {
    if (!includes(b, a[i] as StreakExcuse)) return true;
  }
  return false;
}

/** The same excuses in the same order — the stored list is in the vocabulary's order. */
function sameList(
  a: readonly StreakExcuse[],
  b: readonly StreakExcuse[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The head's element in one role, or `null` — a linear scan of a list of at most two. */
function inRole(head: StreakSchedule, role: HeadRole): StreakHeadRule | null {
  for (let i = 0; i < head.rules.length; i++) {
    const rule = head.rules[i] as StreakHeadRule;
    if (rule.headRole === role) return rule;
  }
  return null;
}

/**
 * The head's element in force today's role holds — the `CURRENT` one, the
 * rule in force since its day (a head always holds one, F-9).
 */
function current(head: StreakSchedule): StreakHeadRule {
  return (
    inRole(head, HeadRole.Current) ??
    defect('a streak head holds no CURRENT rule')
  );
}

export const StreakRuleSystem = {
  /**
   * A head as a model: the rule in force and at most ONE that waits — a
   * later version (a withdrawn number may be skipped), from a later day, by
   * a transition the vocabulary knows. Every fault at once, in that order.
   * The answer is the head's `rules` list (F-9), sorted by day: the rule in
   * force first, then what waits — each element the rule alone (whatever
   * else the struct handed in carried is not copied) and its role.
   */
  schedule(
    current: StreakRule,
    scheduled: ScheduledStreakRule | null,
  ): Result<StreakSchedule, readonly StreakScheduleError[]> {
    const inForce: StreakHeadRule = {
      ...StreakRule.sliceOf(current),
      headRole: HeadRole.Current,
      streakTransition: null,
    };
    if (scheduled === null) return Result.ok({ rules: [inForce] });
    const errors: StreakScheduleError[] = [];
    if (scheduled.version <= current.version) {
      errors.push(
        EngagementError.streakScheduleVersionNotRising(
          current.version,
          scheduled.version,
        ),
      );
    }
    if (scheduled.effectiveFromLocalDate <= current.effectiveFromLocalDate) {
      errors.push(
        EngagementError.streakScheduleNotAfterCurrent(
          current.effectiveFromLocalDate,
          scheduled.effectiveFromLocalDate,
        ),
      );
    }
    if (!Tag.has(StreakTransition, scheduled.streakTransition)) {
      errors.push(
        EngagementError.streakUnknownOption(
          StreakRuleField.ScheduledTransition,
          scheduled.streakTransition,
          STREAK_TRANSITIONS,
        ),
      );
    }
    return errors.length > 0
      ? Result.err(errors)
      : Result.ok({
          rules: [
            inForce,
            {
              ...StreakRule.sliceOf(scheduled),
              headRole: HeadRole.Scheduled,
              streakTransition: scheduled.streakTransition,
            },
          ],
        });
  },

  current,

  /** The head's waiting element, its day come or not, or `null` when nothing waits. */
  scheduled(head: StreakSchedule): StreakHeadRule | null {
    return inRole(head, HeadRole.Scheduled);
  },

  /** The rule a shop day is judged by: what waits, from its own day on. A reader resolves BY DATE, so nothing flips at midnight. */
  inForceOn(head: StreakSchedule, today: LocalDate): StreakHeadRule {
    const scheduled = inRole(head, HeadRole.Scheduled);
    return scheduled !== null && today >= scheduled.effectiveFromLocalDate
      ? scheduled
      : current(head);
  },

  /** What still waits on a shop day, or `null` once its day has come. */
  upcomingOn(head: StreakSchedule, today: LocalDate): StreakHeadRule | null {
    const scheduled = inRole(head, HeadRole.Scheduled);
    return scheduled !== null && today < scheduled.effectiveFromLocalDate
      ? scheduled
      : null;
  },

  /**
   * Whether the rhythm counts on a shop day: the caller's flag allows it,
   * there is a head, and the rule in force that day ({@link inForceOn}) is
   * switched on. The flag can only switch the rhythm off — `true` never
   * turns on a rule that is off. A reader whose store already folded the
   * `loyalty.streaks` flag into a `null` head passes `true`. Which account
   * state belongs to the head is not asked here: that is the component
   * lookup `StreakState.find`.
   */
  isOnOn(
    head: StreakSchedule | null,
    today: LocalDate,
    flag: boolean,
  ): boolean {
    return (
      flag && head !== null && StreakRuleSystem.inForceOn(head, today).enabled
    );
  },

  /**
   * The earliest day a change may take effect. What only moves the staff's
   * cue may start today. What favours the client, and the rule going on or
   * off, starts tomorrow: a day is judged by ONE rule. What takes something
   * away starts tomorrow while no client can see the rhythm, and a notice
   * period ahead once one can. Shop-day arithmetic (T8).
   */
  earliestEffectiveDay(
    direction: StreakRuleDirection,
    today: LocalDate,
    policy: StreakNoticePolicy,
  ): LocalDate {
    switch (direction) {
      case StreakRuleDirection.Neutral:
        return today;
      case StreakRuleDirection.Looser:
      case StreakRuleDirection.Switch:
        return LocalDate.addDays(today, 1);
      default:
        return LocalDate.addDays(
          today,
          policy.clientsSeeRhythm ? Math.max(1, policy.noticeDays) : 1,
        );
    }
  },

  /**
   * What «Запази» owes the admin before a change of this direction goes
   * out (client-card revision 3 §2.6.4): a looser or neutral change is
   * saved at once; a stricter or mixed one asks first; the rule going on or
   * off asks first with the switch's own question.
   */
  publishConsent(direction: StreakRuleDirection): StreakPublishConsent {
    switch (direction) {
      case StreakRuleDirection.Switch:
        return StreakPublishConsent.AskSwitch;
      case StreakRuleDirection.Stricter:
      case StreakRuleDirection.Mixed:
        return StreakPublishConsent.Ask;
      case StreakRuleDirection.Looser:
      case StreakRuleDirection.Neutral:
        return StreakPublishConsent.AtOnce;
    }
  },

  /**
   * What moved from `before` to `after`, and whom it favours. A part is
   * judged by what it DOES: a figure of a part that is off, before and
   * after, is listed as changed and moves nothing (`NEUTRAL`). The name is
   * the head's, not a version's: `nameChanged` says whether it moved.
   */
  changeFrom(
    after: StreakRule,
    before: StreakRule,
    nameChanged: boolean,
  ): StreakRuleChange {
    const changed: StreakRuleParameter[] = [];
    const parts: PartDirection[] = [];
    const part = (
      parameter: StreakRuleParameter,
      differs: boolean,
      direction: () => PartDirection,
    ): void => {
      if (!differs) return;
      changed.push(parameter);
      parts.push(direction());
    };
    const neutral = (): PartDirection => StreakRuleDirection.Neutral;

    part(StreakRuleParameter.Name, nameChanged, neutral);
    part(
      StreakRuleParameter.Enabled,
      after.enabled !== before.enabled,
      neutral,
    );
    part(
      StreakRuleParameter.Qualifier,
      !StreakQualifierRule.equals(after, before),
      () => qualifierFrom(after, before),
    );
    part(
      StreakRuleParameter.MinGapDays,
      after.minGapDays !== before.minGapDays,
      () =>
        moved(
          before.minGapDays,
          after.minGapDays,
          StreakRuleDirection.Stricter,
        ),
    );
    part(
      StreakRuleParameter.BookingHold,
      after.bookingHoldEnabled !== before.bookingHoldEnabled ||
        after.bookingHoldMaxDaysPastDue !== before.bookingHoldMaxDaysPastDue,
      () =>
        moved(heldDays(before), heldDays(after), StreakRuleDirection.Looser),
    );
    part(
      StreakRuleParameter.Interval,
      !StreakIntervalRule.equals(after, before),
      () => intervalFrom(after, before),
    );
    part(
      StreakRuleParameter.GraceDays,
      after.graceDays !== before.graceDays,
      () =>
        moved(before.graceDays, after.graceDays, StreakRuleDirection.Looser),
    );
    part(
      StreakRuleParameter.RiskLeadDays,
      after.riskLeadDays !== before.riskLeadDays,
      neutral,
    );
    part(
      StreakRuleParameter.Protections,
      after.protectionsEnabled !== before.protectionsEnabled ||
        after.protectionsMaxBanked !== before.protectionsMaxBanked ||
        after.protectionsEarnEvery !== before.protectionsEarnEvery ||
        after.protectionsStartWith !== before.protectionsStartWith,
      () => protectionsFrom(after, before),
    );
    part(
      StreakRuleParameter.Excuses,
      !sameList(after.excuses, before.excuses),
      () =>
        blend([
          addsAny(after.excuses, before.excuses)
            ? StreakRuleDirection.Looser
            : StreakRuleDirection.Neutral,
          addsAny(before.excuses, after.excuses)
            ? StreakRuleDirection.Stricter
            : StreakRuleDirection.Neutral,
        ]),
    );
    part(
      StreakRuleParameter.ClientPause,
      after.clientPauseEnabled !== before.clientPauseEnabled ||
        after.clientPauseMaxDaysPerYear !== before.clientPauseMaxDaysPerYear,
      () =>
        moved(pauseDays(before), pauseDays(after), StreakRuleDirection.Looser),
    );
    part(
      StreakRuleParameter.Repair,
      after.repairEnabled !== before.repairEnabled ||
        after.repairWindowDays !== before.repairWindowDays ||
        after.repairPerYear !== before.repairPerYear,
      () => repairFrom(after, before),
    );
    part(StreakRuleParameter.OnBreak, after.onBreak !== before.onBreak, () =>
      after.onBreak === StreakOnBreak.Hold
        ? StreakRuleDirection.Looser
        : StreakRuleDirection.Stricter,
    );

    return {
      direction:
        after.enabled !== before.enabled
          ? StreakRuleDirection.Switch
          : blend(parts),
      changed,
    };
  },

  /** The rule as structure for its sentences; the interval and the qualifier are fresh slices of their own. */
  summary(rule: StreakRule): StreakRuleSummary {
    // The one coverage rule the excuses sheet warns by too.
    const shopExcuses = StreakRule.coversShopExcuses(rule.excuses);
    return {
      enabled: rule.enabled,
      interval: StreakIntervalRule.sliceOf(rule),
      graceDays: rule.graceDays,
      protections:
        rule.protectionsEnabled && rule.protectionsMaxBanked > 0
          ? {
              maxBanked: rule.protectionsMaxBanked,
              earnEvery: rule.protectionsEarnEvery,
            }
          : null,
      shopExcuses,
      hold:
        rule.bookingHoldEnabled && rule.bookingHoldMaxDaysPastDue > 0
          ? { maxDaysPastDue: rule.bookingHoldMaxDaysPastDue }
          : null,
      repair:
        rule.repairEnabled && rule.onBreak === StreakOnBreak.Restart
          ? { windowDays: rule.repairWindowDays }
          : null,
      holdsCount: rule.onBreak === StreakOnBreak.Hold,
      qualifier: StreakQualifierRule.sliceOf(rule),
    };
  },

  /**
   * Which interval the rule's sentence states (`rhythm-rule.words.ts`): a
   * fixed interval states its one number, whatever a person's period still
   * holds. A personal interval states the person's own period only where
   * its length CAME from a measured habit (`period.source` `PERSONAL` with
   * a habit above zero); a newcomer, a period an older fixed rule opened,
   * no open period and the admin's draft (`period` `null`) all state the
   * rule's own figure for someone it does not know yet (`FALLBACK`).
   */
  statedInterval(
    interval: StreakIntervalRule,
    period: StreakPeriodTerms | null,
  ): StreakStatedInterval {
    if (interval.streakInterval === StreakInterval.Fixed) {
      return {
        streakIntervalSource: StreakIntervalSource.Fixed,
        intervalDays: interval.intervalDays,
        habitDays: null,
      };
    }
    if (
      period !== null &&
      period.source === StreakIntervalSource.Personal &&
      period.habitDays !== null &&
      period.habitDays > 0
    ) {
      return {
        streakIntervalSource: StreakIntervalSource.Personal,
        intervalDays: period.intervalDays,
        habitDays: period.habitDays,
      };
    }
    return {
      streakIntervalSource: StreakIntervalSource.Fallback,
      intervalDays: interval.intervalFallbackDays,
      habitDays: null,
    };
  },

  /**
   * The parameters a stored version lists as changed, in the order its
   * history names them (`StreakRule.PARAMETER_ORDER`: the rule's parts,
   * the name last), each once. What is no parameter — a version's identity
   * (`version`, `effectiveFromLocalDate`), a word nobody knows — is no
   * change and is left out.
   */
  changesInRuleOrder(
    changed: readonly string[],
  ): readonly StreakRuleParameter[] {
    const out: StreakRuleParameter[] = [];
    for (let i = 0; i < StreakRule.PARAMETER_ORDER.length; i++) {
      const parameter = StreakRule.PARAMETER_ORDER[i] as StreakRuleParameter;
      for (let j = 0; j < changed.length; j++) {
        if (changed[j] === parameter) {
          out.push(parameter);
          break;
        }
      }
    }
    return out;
  },

  /** The excuses a rule names, of every excuse the vocabulary holds («3 от 4»). */
  excuseCount(rule: {
    readonly excuses: readonly StreakExcuse[];
  }): StreakExcuseCount {
    return { on: rule.excuses.length, all: StreakRule.EXCUSES.length };
  },

  /**
   * Does a visit of these services (in these categories) keep the rhythm
   * under the rule's qualifier? It must hold a service — a visit of none
   * keeps nothing. `ANY_VISIT` takes every visit that does; with a list,
   * one of the visit's services (`SERVICES`) or of their categories
   * (`CATEGORIES`) must be on it. Brands compared with `===`, linear scans,
   * no allocation. The one home of the qualification the seed's fold and a
   * future projector share (law-fix wave B, B8).
   */
  qualifies(
    qualifier: StreakQualifierRule,
    serviceIds: readonly ServiceId[],
    categoryIds: readonly ServiceCategoryId[],
  ): boolean {
    if (serviceIds.length === 0) return false;
    switch (qualifier.streakQualifier) {
      case StreakQualifier.AnyVisit:
        return true;
      case StreakQualifier.Services: {
        const listed = qualifier.qualifierServiceIds;
        for (let i = 0; i < serviceIds.length; i++) {
          for (let j = 0; j < listed.length; j++) {
            if (serviceIds[i] === listed[j]) return true;
          }
        }
        return false;
      }
      case StreakQualifier.Categories: {
        const listed = qualifier.qualifierCategoryIds;
        for (let i = 0; i < categoryIds.length; i++) {
          for (let j = 0; j < listed.length; j++) {
            if (categoryIds[i] === listed[j]) return true;
          }
        }
        return false;
      }
    }
  },
} as const;
