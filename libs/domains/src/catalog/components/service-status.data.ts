/**
 * Where a service is in its life — the ONLY source of these strings, named
 * after the field it types (`serviceStatus`, Law 1, N8/N15; was `status`,
 * flatten-spec §3.1). Values SCREAMING_SNAKE (Law 6.2); the public catalogue
 * query and the `services` read rule filter the stored field.
 *
 * - `DRAFT` — never published: the catalogue staff's alone, nobody books it.
 * - `UPCOMING` — never published, listed from its launch day on
 *   (`launchLocalDate`); until then as private as a draft.
 * - `ACTIVE` — listed and bookable.
 * - `ARCHIVED` — kept for history only.
 *
 * Each status's own fields live on its variant of `ServiceLifecycle`
 * (`service-lifecycle.data.ts`; `docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`).
 * Split out of `catalog-status.data.ts` (pass D, D-7: one dictionary per
 * file).
 */
export const ServiceStatus = {
  Draft: 'DRAFT',
  Upcoming: 'UPCOMING',
  Active: 'ACTIVE',
  Archived: 'ARCHIVED',
} as const;
export type ServiceStatus = (typeof ServiceStatus)[keyof typeof ServiceStatus];
