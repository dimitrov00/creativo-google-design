import type { Firestore } from 'firebase-admin/firestore';
import type {
  AccountContactPorts,
  CallerRolesPorts,
  OtpStorePorts,
  ProfileLoadPorts,
  UserLookupPorts,
} from '@creativo/domains/identity/ports';
import type {
  AdminBatchPorts,
  AppointmentLoadPorts,
  BarberListPorts,
  CapacityReadPorts,
  LeadTimeWritePorts,
  OpenWaitlistReadPorts,
  PolicyLinePorts,
  PolicyReadPorts,
  ShopDayReadPorts,
  StaffPermissionsReadPorts,
} from '@creativo/domains/scheduling/ports';
import type {
  AnalyticsDayReadPorts,
  AnalyticsGoalPorts,
  AnalyticsReadPorts,
  AnalyticsRecomputeJobPorts,
} from '@creativo/domains/analytics/ports';
import type {
  AuditPorts,
  BackfillJobPorts,
  TriggerFailurePorts,
} from '@creativo/domains/governance/ports';
import type {
  CatalogLoadPorts,
  ListedCatalogPorts,
  LiveBarberListPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import type {
  ClockPorts,
  HashPorts,
  IdPorts,
  TelemetryPorts,
  TxPorts,
} from '@creativo/domains/contracts/ports';
import type { CouponLookupPorts } from '@creativo/domains/loyalty/ports';
import type {
  RecentNotificationPorts,
  BarberLinkReadPorts,
  PushDeviceListPorts,
  PushDeviceRemovePorts,
} from '@creativo/domains/notifications/ports';
import { StoredDocumentSystem } from '@creativo/domains/contracts/systems';
import { firestoreAccountPorts } from './firestore-accounts.adapter';
import {
  firestoreAnalyticsDayPorts,
  firestoreAnalyticsGoalPorts,
  firestoreAnalyticsPorts,
} from './firestore-analytics.adapter';
import { firestoreAuditPorts } from './firestore-audit.adapter';
import { firestoreCapacityPorts } from './firestore-capacity.adapter';
import { firestoreCatalogPorts } from './firestore-catalog.adapter';
import { firestoreClientStatsPorts } from './firestore-client-stats.adapter';
import { firestoreCouponPorts } from './firestore-coupons.adapter';
import { firestoreJobPorts } from './firestore-jobs.adapter';
import { firestoreLeadTimePorts } from './firestore-lead-time.adapter';
import { firestoreNoticePorts } from './firestore-notices.adapter';
import { firestoreNotificationPorts } from './firestore-notifications.adapter';
import { firestoreOtpPorts } from './firestore-otps.adapter';
import { firestoreSchedulePorts } from './firestore-schedules.adapter';
import { firestoreSettingsPorts } from './firestore-settings.adapter';
import { firestoreTriggerFailurePorts } from './firestore-trigger-failures.adapter';
import { firestoreCommitPlan } from './firestore-tx.adapter';
import { firestoreUserPorts } from './firestore-users.adapter';
import { firestoreWaitlistPorts } from './firestore-waitlist.adapter';

/**
 * The Firestore port assembler (blueprint §4.3): `main.ts` calls
 * `firestorePorts(db, primitives, telemetry)` ONCE per cold start, on the
 * first request that needs Firestore, and hands the bundles to the pipeline
 * factories. The only place a Firestore-backed port is constructed.
 *
 * Flip 1 (booking core) fills the intersection: the single `CommitPlan`
 * over the transaction adapter and the three impure primitives every
 * pipeline passes its systems, plus one bundle per NON-transactional port
 * family the flip's pipelines read or write outside a transaction (F1-6:
 * a transactional read is `ReadTx`, a transactional write an entry of the
 * one plan — no per-collection adapter holds nothing). The audit bundle
 * logs its never-fatal failures through the telemetry it is given. Flip 2
 * (identity) adds the `otps` store and the account lookup by destination.
 * The impure primitives arrive as the three bundles they are
 * (`ClockPorts & HashPorts & IdPorts`, Law 9 — no local record).
 *
 * The read-time guards (edge hardening D-1, D-7): this is the ONLY
 * production construction site of the four adapters that read
 * `appointments`, `customers` or `barberBusy` — the transaction
 * (`firestoreCommitPlan`), the schedule singles (`firestoreSchedulePorts`),
 * the backfill walk (`firestoreJobPorts`) and staff analytics' reads
 * (`firestoreAnalyticsPorts`) — so each is handed the
 * stored-document guard registry and the telemetry log here: no Firestore
 * read of the three collections is unguarded, and every refusal is logged
 * at the point of refusal (`'malformed document refused'`, `{ path, field }`)
 * through the same sink as every other line. The bare factories guard
 * nothing (the mechanics specs, the seed, the integration specs).
 *
 * Extension point, by type: a flip adds its collections' server bundle as
 * one more member of the {@link FirestorePorts} intersection and spreads its
 * adapter factory into the object `firestorePorts` returns; until both are
 * there the root does not compile, so a bundle can never be declared and
 * left unbuilt.
 */

/**
 * Every Firestore-backed bundle, intersected — the named ports-tier bundles
 * each adapter factory is typed to return (Law 9.1), in the order the
 * factories are spread below.
 */
export type FirestorePorts = TxPorts &
  // firestoreSettingsPorts
  PolicyReadPorts &
  StaffPermissionsReadPorts &
  // firestoreCouponPorts
  CouponLookupPorts &
  // firestoreAccountPorts
  AccountContactPorts &
  // firestoreAuditPorts
  AuditPorts &
  // firestoreCatalogPorts
  CatalogLoadPorts &
  ListedCatalogPorts &
  LiveBarberListPorts &
  LocationLoadPorts &
  // firestoreSchedulePorts
  BarberListPorts &
  ShopDayReadPorts &
  AppointmentLoadPorts &
  // firestoreCapacityPorts
  CapacityReadPorts &
  // firestoreLeadTimePorts
  LeadTimeWritePorts &
  // firestoreWaitlistPorts
  OpenWaitlistReadPorts &
  // firestoreNotificationPorts
  RecentNotificationPorts &
  // firestoreNoticePorts
  BarberLinkReadPorts &
  PushDeviceListPorts &
  PushDeviceRemovePorts &
  // firestoreClientStatsPorts
  AdminBatchPorts &
  PolicyLinePorts &
  // firestoreJobPorts
  BackfillJobPorts &
  CallerRolesPorts &
  AnalyticsRecomputeJobPorts &
  // firestoreOtpPorts
  OtpStorePorts &
  // firestoreUserPorts
  UserLookupPorts &
  ProfileLoadPorts &
  // firestoreAnalyticsPorts (staff analytics)
  AnalyticsReadPorts &
  // firestoreAnalyticsDayPorts (staff analytics v2 — the stored days)
  AnalyticsDayReadPorts &
  // firestoreAnalyticsGoalPorts (staff analytics v2 PR 6 — the month goal)
  AnalyticsGoalPorts &
  // firestoreTriggerFailurePorts (audit-hardening WS-6)
  TriggerFailurePorts;

export const firestorePorts = (
  db: Firestore,
  primitives: ClockPorts & HashPorts & IdPorts,
  telemetry: TelemetryPorts,
): FirestorePorts => ({
  commit: firestoreCommitPlan(db, StoredDocumentSystem.guardOf, telemetry.log),
  ...primitives,
  ...firestoreSettingsPorts(db),
  ...firestoreCouponPorts(db),
  ...firestoreAccountPorts(db),
  ...firestoreAuditPorts(db, telemetry),
  ...firestoreCatalogPorts(db),
  ...firestoreSchedulePorts(db, StoredDocumentSystem.guardOf, telemetry.log),
  ...firestoreCapacityPorts(db),
  ...firestoreLeadTimePorts(db),
  ...firestoreWaitlistPorts(db),
  ...firestoreNotificationPorts(db),
  ...firestoreNoticePorts(db),
  ...firestoreClientStatsPorts(db),
  ...firestoreJobPorts(db, StoredDocumentSystem.guardOf, telemetry.log),
  ...firestoreOtpPorts(db),
  ...firestoreUserPorts(db),
  ...firestoreAnalyticsPorts(db, StoredDocumentSystem.guardOf, telemetry.log),
  ...firestoreAnalyticsDayPorts(db, telemetry.log),
  ...firestoreAnalyticsGoalPorts(db, telemetry.log),
  ...firestoreTriggerFailurePorts(db),
});
