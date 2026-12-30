// The LAZY half of this lib: the Firestore SDK, the instance provider and
// every adapter over it. Nothing may import this module statically outside
// this lib — it is reached only through `loadFirestoreAdapters()`
// (./firestore.lazy.ts), which is what keeps firebase/firestore (and re2js,
// webchannel-wrapper) out of the web app's initial chunk.
// tools/verify/bundle/check-initial-bundle.mjs fails a build where it leaks.
export * from './provider/firestore-db.provider';
// The read-time guard the composition root binds for the appointment,
// customer and scheduling bundles (edge hardening D-7) — reached only
// through this lazy module, so `@creativo/domains/<owner>/systems` stays off the eager chunk.
export { guardedReads, type ReadGuard } from './internal/observe';
export * from './identity/accounts.adapter';
export * from './customers/appointment-notes.adapter';
export * from './customers/appointment-photo-records.adapter';
export * from './scheduling/appointments.adapter';
export * from './governance/audit.adapter';
export * from './scheduling/barber-ahead.adapter';
export * from './catalog/catalog.adapter';
export * from './scheduling/client-stats.adapter';
export * from './loyalty/coupons-vouchers.adapter';
export * from './identity/customers.adapter';
export * from './loyalty/invited-friends.adapter';
export * from './loyalty/loyalty.adapter';
export * from './loyalty/loyalty-catalog.adapter';
export * from './notifications/notifications.adapter';
export * from './marketing/programs.adapter';
export * from './marketing/article.adapter';
export * from './scheduling/scheduling.adapter';
export * from './catalog/service-gallery.adapter';
export * from './scheduling/staff-permissions.adapter';
export * from './loyalty/streak-definitions.adapter';
export * from './scheduling/waitlist.adapter';
