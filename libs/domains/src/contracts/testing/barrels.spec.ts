import { describe, expect, it } from 'vitest';
import * as analyticsComponents from '@creativo/domains/analytics/components';
import * as analyticsEntities from '@creativo/domains/analytics/entities';
import * as analyticsErrors from '@creativo/domains/analytics/errors';
import * as analyticsPipelines from '@creativo/domains/analytics/pipelines';
import * as analyticsPorts from '@creativo/domains/analytics/ports';
import * as analyticsSystems from '@creativo/domains/analytics/systems';
import * as bookingComponents from '@creativo/domains/booking/components';
import * as bookingEntities from '@creativo/domains/booking/entities';
import * as bookingErrors from '@creativo/domains/booking/errors';
import * as bookingIndexing from '@creativo/domains/booking/indexing';
import * as bookingPipelines from '@creativo/domains/booking/pipelines';
import * as bookingPorts from '@creativo/domains/booking/ports';
import * as bookingPrimitives from '@creativo/domains/booking/primitives';
import * as bookingSystems from '@creativo/domains/booking/systems';
import * as catalogComponents from '@creativo/domains/catalog/components';
import * as catalogEntities from '@creativo/domains/catalog/entities';
import * as catalogErrors from '@creativo/domains/catalog/errors';
import * as catalogPipelines from '@creativo/domains/catalog/pipelines';
import * as catalogPorts from '@creativo/domains/catalog/ports';
import * as catalogSystems from '@creativo/domains/catalog/systems';
import * as contractsComponents from '@creativo/domains/contracts/components';
import * as contractsEntities from '@creativo/domains/contracts/entities';
import * as contractsErrors from '@creativo/domains/contracts/errors';
import * as contractsPorts from '@creativo/domains/contracts/ports';
import * as contractsPrimitives from '@creativo/domains/contracts/primitives';
import * as contractsSystems from '@creativo/domains/contracts/systems';
import * as customersComponents from '@creativo/domains/customers/components';
import * as customersEntities from '@creativo/domains/customers/entities';
import * as customersErrors from '@creativo/domains/customers/errors';
import * as customersPipelines from '@creativo/domains/customers/pipelines';
import * as customersPorts from '@creativo/domains/customers/ports';
import * as customersRecords from '@creativo/domains/customers/records';
import * as customersStatistics from '@creativo/domains/customers/statistics';
import * as customersSystems from '@creativo/domains/customers/systems';
import * as foundationComponents from '@creativo/domains/foundation/components';
import * as foundationErrors from '@creativo/domains/foundation/errors';
import * as foundationPrimitives from '@creativo/domains/foundation/primitives';
import * as foundationSystems from '@creativo/domains/foundation/systems';
import * as governanceAudit from '@creativo/domains/governance/audit';
import * as governanceComponents from '@creativo/domains/governance/components';
import * as governanceEntities from '@creativo/domains/governance/entities';
import * as governanceErrors from '@creativo/domains/governance/errors';
import * as governancePipelines from '@creativo/domains/governance/pipelines';
import * as governancePorts from '@creativo/domains/governance/ports';
import * as governanceSystems from '@creativo/domains/governance/systems';
import * as identityComponents from '@creativo/domains/identity/components';
import * as identityEntities from '@creativo/domains/identity/entities';
import * as identityErrors from '@creativo/domains/identity/errors';
import * as identityPipelines from '@creativo/domains/identity/pipelines';
import * as identityPorts from '@creativo/domains/identity/ports';
import * as identityPrimitives from '@creativo/domains/identity/primitives';
import * as identitySystems from '@creativo/domains/identity/systems';
import * as loyaltyComponents from '@creativo/domains/loyalty/components';
import * as loyaltyEntities from '@creativo/domains/loyalty/entities';
import * as loyaltyErrors from '@creativo/domains/loyalty/errors';
import * as loyaltyPipelines from '@creativo/domains/loyalty/pipelines';
import * as loyaltyPorts from '@creativo/domains/loyalty/ports';
import * as loyaltyPrimitives from '@creativo/domains/loyalty/primitives';
import * as loyaltyRedemption from '@creativo/domains/loyalty/redemption';
import * as loyaltySystems from '@creativo/domains/loyalty/systems';
import * as marketingComponents from '@creativo/domains/marketing/components';
import * as marketingEntities from '@creativo/domains/marketing/entities';
import * as marketingPipelines from '@creativo/domains/marketing/pipelines';
import * as marketingPorts from '@creativo/domains/marketing/ports';
import * as marketingSystems from '@creativo/domains/marketing/systems';
import * as notificationsComponents from '@creativo/domains/notifications/components';
import * as notificationsEntities from '@creativo/domains/notifications/entities';
import * as notificationsErrors from '@creativo/domains/notifications/errors';
import * as notificationsPipelines from '@creativo/domains/notifications/pipelines';
import * as notificationsPorts from '@creativo/domains/notifications/ports';
import * as notificationsSystems from '@creativo/domains/notifications/systems';
import * as schedulingComponents from '@creativo/domains/scheduling/components';
import * as schedulingEntities from '@creativo/domains/scheduling/entities';
import * as schedulingErrors from '@creativo/domains/scheduling/errors';
import * as schedulingPipelines from '@creativo/domains/scheduling/pipelines';
import * as schedulingPorts from '@creativo/domains/scheduling/ports';
import * as schedulingPrimitives from '@creativo/domains/scheduling/primitives';
import * as schedulingSystems from '@creativo/domains/scheduling/systems';
import * as schedulingZone from '@creativo/domains/scheduling/zone';
import * as teamComponents from '@creativo/domains/team/components';
import * as teamEntities from '@creativo/domains/team/entities';
import * as teamErrors from '@creativo/domains/team/errors';
import * as teamPipelines from '@creativo/domains/team/pipelines';
import * as teamPrimitives from '@creativo/domains/team/primitives';
import * as teamSystems from '@creativo/domains/team/systems';
import * as waitlistComponents from '@creativo/domains/waitlist/components';
import * as waitlistEntities from '@creativo/domains/waitlist/entities';
import * as waitlistErrors from '@creativo/domains/waitlist/errors';
import * as waitlistPipelines from '@creativo/domains/waitlist/pipelines';
import * as waitlistPrimitives from '@creativo/domains/waitlist/primitives';
import * as waitlistSystems from '@creativo/domains/waitlist/systems';

const entries = {
  analyticsComponents,
  analyticsEntities,
  analyticsErrors,
  analyticsPipelines,
  analyticsPorts,
  analyticsSystems,
  bookingComponents,
  bookingEntities,
  bookingErrors,
  bookingIndexing,
  bookingPipelines,
  bookingPorts,
  bookingPrimitives,
  bookingSystems,
  catalogComponents,
  catalogEntities,
  catalogErrors,
  catalogPipelines,
  catalogPorts,
  catalogSystems,
  contractsComponents,
  contractsEntities,
  contractsErrors,
  contractsPorts,
  contractsPrimitives,
  contractsSystems,
  customersComponents,
  customersEntities,
  customersErrors,
  customersPipelines,
  customersPorts,
  customersRecords,
  customersStatistics,
  customersSystems,
  foundationComponents,
  foundationErrors,
  foundationPrimitives,
  foundationSystems,
  governanceAudit,
  governanceComponents,
  governanceEntities,
  governanceErrors,
  governancePipelines,
  governancePorts,
  governanceSystems,
  identityComponents,
  identityEntities,
  identityErrors,
  identityPipelines,
  identityPorts,
  identityPrimitives,
  identitySystems,
  loyaltyComponents,
  loyaltyEntities,
  loyaltyErrors,
  loyaltyPipelines,
  loyaltyPorts,
  loyaltyPrimitives,
  loyaltyRedemption,
  loyaltySystems,
  marketingComponents,
  marketingEntities,
  marketingPipelines,
  marketingPorts,
  marketingSystems,
  notificationsComponents,
  notificationsEntities,
  notificationsErrors,
  notificationsPipelines,
  notificationsPorts,
  notificationsSystems,
  schedulingComponents,
  schedulingEntities,
  schedulingErrors,
  schedulingPipelines,
  schedulingPorts,
  schedulingPrimitives,
  schedulingSystems,
  schedulingZone,
  teamComponents,
  teamEntities,
  teamErrors,
  teamPipelines,
  teamPrimitives,
  teamSystems,
  waitlistComponents,
  waitlistEntities,
  waitlistErrors,
  waitlistPipelines,
  waitlistPrimitives,
  waitlistSystems,
};
const ecs = {
  ...analyticsComponents,
  ...analyticsEntities,
  ...analyticsErrors,
  ...analyticsPipelines,
  ...analyticsPorts,
  ...analyticsSystems,
  ...bookingComponents,
  ...bookingEntities,
  ...bookingErrors,
  ...bookingIndexing,
  ...bookingPipelines,
  ...bookingPorts,
  ...bookingPrimitives,
  ...bookingSystems,
  ...catalogComponents,
  ...catalogEntities,
  ...catalogErrors,
  ...catalogPipelines,
  ...catalogPorts,
  ...catalogSystems,
  ...contractsComponents,
  ...contractsEntities,
  ...contractsErrors,
  ...contractsPorts,
  ...contractsPrimitives,
  ...contractsSystems,
  ...customersComponents,
  ...customersEntities,
  ...customersErrors,
  ...customersPipelines,
  ...customersPorts,
  ...customersRecords,
  ...customersStatistics,
  ...customersSystems,
  ...foundationComponents,
  ...foundationErrors,
  ...foundationPrimitives,
  ...foundationSystems,
  ...governanceAudit,
  ...governanceComponents,
  ...governanceEntities,
  ...governanceErrors,
  ...governancePipelines,
  ...governancePorts,
  ...governanceSystems,
  ...identityComponents,
  ...identityEntities,
  ...identityErrors,
  ...identityPipelines,
  ...identityPorts,
  ...identityPrimitives,
  ...identitySystems,
  ...loyaltyComponents,
  ...loyaltyEntities,
  ...loyaltyErrors,
  ...loyaltyPipelines,
  ...loyaltyPorts,
  ...loyaltyPrimitives,
  ...loyaltyRedemption,
  ...loyaltySystems,
  ...marketingComponents,
  ...marketingEntities,
  ...marketingPipelines,
  ...marketingPorts,
  ...marketingSystems,
  ...notificationsComponents,
  ...notificationsEntities,
  ...notificationsErrors,
  ...notificationsPipelines,
  ...notificationsPorts,
  ...notificationsSystems,
  ...schedulingComponents,
  ...schedulingEntities,
  ...schedulingErrors,
  ...schedulingPipelines,
  ...schedulingPorts,
  ...schedulingPrimitives,
  ...schedulingSystems,
  ...schedulingZone,
  ...teamComponents,
  ...teamEntities,
  ...teamErrors,
  ...teamPipelines,
  ...teamPrimitives,
  ...teamSystems,
  ...waitlistComponents,
  ...waitlistEntities,
  ...waitlistErrors,
  ...waitlistPipelines,
  ...waitlistPrimitives,
  ...waitlistSystems,
};

// Load every production entry in the same graph so an initialization cycle fails here.
describe('public domain entries', () => {
  it('exports every name from exactly one entry', () => {
    const homes = new Map<string, string[]>();
    for (const [entry, barrel] of Object.entries(entries)) {
      for (const name of Object.keys(barrel)) {
        homes.set(name, [...(homes.get(name) ?? []), entry]);
      }
    }
    const shared = [...homes].filter(([, found]) => found.length > 1);
    expect(shared).toEqual([]);
  });

  it('has no default export', () => {
    expect(Object.keys(ecs)).not.toContain('default');
  });

  it('exposes the companions of every layer, all defined', () => {
    const companions = {
      Result: ecs.Result,
      Money: ecs.Money,
      MinuteRange: ecs.MinuteRange,
      BookingStatus: ecs.BookingStatus,
      WriteOp: ecs.WriteOp,
      AppointmentId: ecs.AppointmentId,
      UserId: ecs.UserId,
      ZonedTimeSystem: ecs.ZonedTimeSystem,
      PhoneSystem: ecs.PhoneSystem,
      IntervalSetSystem: ecs.IntervalSetSystem,
      RosterSystem: ecs.RosterSystem,
      AvailabilitySystem: ecs.AvailabilitySystem,
      Collections: ecs.Collections,
      // The flatten-pass primitives and their companions (flatten-spec §1).
      LocalDate: ecs.LocalDate,
      MinuteOfDay: ecs.MinuteOfDay,
      EndMinute: ecs.EndMinute,
      DurationMinutes: ecs.DurationMinutes,
      MinuteCount: ecs.MinuteCount,
      MinuteDelta: ecs.MinuteDelta,
      UtcEpochMs: ecs.UtcEpochMs,
      PriceCents: ecs.PriceCents,
      Currency: ecs.Currency,
      CustomerId: ecs.CustomerId,
      AuditResourceId: ecs.AuditResourceId,
      SeatKeyText: ecs.SeatKeyText,
      Latitude: ecs.Latitude,
      EpochSeconds: ecs.EpochSeconds,
      PrimitiveError: ecs.PrimitiveError,
      // The error entry (`errors`, the owner's ruling of 2026-10-23).
      BookingErrorCode: ecs.BookingErrorCode,
      BookingError: ecs.BookingError,
      PipelineError: ecs.PipelineError,
      ShopNow: ecs.ShopNow,
      WallTime: ecs.WallTime,
      DateRange: ecs.DateRange,
      WriteAction: ecs.WriteAction,
      defect: ecs.defect,
    };
    for (const [name, companion] of Object.entries(companions)) {
      expect(companion, name).toBeDefined();
    }
  });

  it('exports each flatten-pass name once, from its one home', () => {
    // DateRange is the flat local-date span; TenantId and BusyKey are the
    // primitives (flatten-spec §1.5) — no pre-flatten twin is left.
    expect(ecs.DateRange.of('a' as never, 'b' as never)).toEqual({
      fromLocalDate: 'a',
      toLocalDate: 'b',
    });
    expect(ecs.TenantId.parse('').ok).toBe(false);
    expect(
      Object.keys(
        ecs.BusyKey.split(ecs.BusyKey.parse('b__2026-10-07') ?? ('' as never)),
      ),
    ).toEqual(['barberId', 'localDate']);
    for (const gone of [
      'DayKey',
      'DayOffset',
      'ZonedInstant',
      'TimeInterval',
      'CurrencyCode',
      'WriteKind',
      'LegacyTimeError',
      'BookingCommitErrorCode',
    ]) {
      expect(Object.keys(ecs)).not.toContain(gone);
    }
  });

  it('every exported value is defined (no export read before its module ran)', () => {
    const undefinedExports = Object.entries(ecs)
      .filter(([, value]) => value === undefined)
      .map(([name]) => name);
    expect(undefinedExports).toEqual([]);
  });
});
