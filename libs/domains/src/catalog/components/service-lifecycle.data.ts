import type { LocalDate } from '@creativo/domains/foundation/primitives';
import { ServiceStatus } from './service-status.data';

/**
 * A service's lifecycle (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`)
 * — a union of FLAT variant slices intersected into the `Service`
 * archetype (Law 6), as `BarberLifecycle` is into `Barber`: `serviceStatus`
 * and each variant's own fields.
 *
 * - `DRAFT` — a new service kept back: only the catalogue staff read it.
 * - `UPCOMING` — a new service listed from `launchLocalDate` on, the first
 *   shop day clients may see and book it; until then as private as a
 *   draft. The nightly fold makes it `ACTIVE` once every shop's day has
 *   reached it.
 * - `ACTIVE` — listed and bookable.
 * - `ARCHIVED` — off the booking page, kept for its history.
 *
 * `DRAFT` and `UPCOMING` come only before a service's first publication:
 * once it has been `ACTIVE`, clients may have booked it, and its changes
 * are a draft of a change (`serviceDrafts`) or a scheduled change
 * (`ServiceSchedule`).
 */
export type ServiceLifecycle =
  | ServiceLifecycle.Draft
  | ServiceLifecycle.Upcoming
  | ServiceLifecycle.Active
  | ServiceLifecycle.Archived;

export const ServiceLifecycle = {
  /** A new service kept back. */
  draft(): ServiceLifecycle.Draft {
    return { serviceStatus: ServiceStatus.Draft };
  },

  /** A new service listed from `launchLocalDate` on. */
  upcoming(launchLocalDate: LocalDate): ServiceLifecycle.Upcoming {
    return { serviceStatus: ServiceStatus.Upcoming, launchLocalDate };
  },

  /** Listed and bookable. */
  active(): ServiceLifecycle.Active {
    return { serviceStatus: ServiceStatus.Active };
  },

  /**
   * The lifecycle a service stands in, cut from the whole service: its
   * status, and the launch day when it is upcoming — what a transition
   * deletes from (`WriteOp.variantFieldsToDelete`).
   */
  of<T extends ServiceLifecycle>(service: T): ServiceLifecycle {
    const lifecycle: ServiceLifecycle = service;
    return lifecycle.serviceStatus === ServiceStatus.Upcoming
      ? ServiceLifecycle.upcoming(lifecycle.launchLocalDate)
      : { serviceStatus: lifecycle.serviceStatus };
  },

  /**
   * Has the service ever been published — `ACTIVE` or `ARCHIVED` — so that
   * clients may have booked it?
   */
  isPublished(
    lifecycle: ServiceLifecycle,
  ): lifecycle is ServiceLifecycle.Active | ServiceLifecycle.Archived {
    return (
      lifecycle.serviceStatus === ServiceStatus.Active ||
      lifecycle.serviceStatus === ServiceStatus.Archived
    );
  },

  /** The edge guard for an untrusted archive-or-restore status (a callable's payload). */
  isPublishedStatus(value: unknown): value is ServiceLifecycle.PublishedStatus {
    return value === ServiceStatus.Active || value === ServiceStatus.Archived;
  },

  /** The day an upcoming service is listed from; `null` in every other state. */
  launchOf(lifecycle: ServiceLifecycle): LocalDate | null {
    return lifecycle.serviceStatus === ServiceStatus.Upcoming
      ? lifecycle.launchLocalDate
      : null;
  },
} as const;

export namespace ServiceLifecycle {
  export type Draft = {
    readonly serviceStatus: typeof ServiceStatus.Draft;
  };
  export type Upcoming = {
    readonly serviceStatus: typeof ServiceStatus.Upcoming;
    /** The first shop day clients see and book it. */
    readonly launchLocalDate: LocalDate;
  };
  export type Active = {
    readonly serviceStatus: typeof ServiceStatus.Active;
  };
  export type Archived = {
    readonly serviceStatus: typeof ServiceStatus.Archived;
  };
  /** The statuses a published service moves between: archived, or restored. */
  export type PublishedStatus =
    typeof ServiceStatus.Active | typeof ServiceStatus.Archived;
  /**
   * How a service may be launched: published now, or listed from a later
   * day — what `LAUNCH_SERVICE` asks of an unpublished one.
   */
  export type Launch = Active | Upcoming;
  /** How a new service is born: published now, kept as a draft, or launched on a later day. */
  export type Opening = Draft | Launch;
}
