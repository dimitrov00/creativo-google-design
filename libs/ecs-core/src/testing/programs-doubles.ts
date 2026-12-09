import { TenantConfig } from '@core/components';
import {
  type CourseId,
  type EventId,
  type LocationId,
  type PositionId,
  Result,
} from '@core/primitives';
import type {
  Course,
  CourseBody,
  Position,
  PositionBody,
  ShopEvent,
  ShopEventBody,
  ShopLocation,
} from '@core/entities';
import type {
  CourseBodyReadPorts,
  CourseBodyWritePorts,
  CourseReadPorts,
  CourseWritePorts,
  DefaultLocationPorts,
  LocationLoadPorts,
  PositionBodyReadPorts,
  PositionBodyWritePorts,
  PositionReadPorts,
  PositionWritePorts,
  ProgramsPorts,
  ShopEventBodyReadPorts,
  ShopEventBodyWritePorts,
  ShopEventReadPorts,
  ShopEventWritePorts,
} from '@core/ports';
import { byFieldThenId, stream } from './port-double-helpers';

// ── Programs (positions, courses, shop events) ───────────────────────────

/**
 * The ONE state the programs doubles share: each collection's entities by
 * id, read BY REFERENCE (a spec that sets a key is read at the next call),
 * plus the shops an event save reads its zone from. A save replaces the
 * whole entry (a full-document set, never a merge).
 */
export type ProgramsWorld = {
  readonly positions: Map<PositionId, Position>;
  readonly courses: Map<CourseId, Course>;
  readonly events: Map<EventId, ShopEvent>;
  readonly locations: Map<LocationId, ShopLocation>;
  /** The descriptions, each under its thing's id — absent for a thing with none. */
  readonly positionBodies: Map<PositionId, PositionBody>;
  readonly courseBodies: Map<CourseId, CourseBody>;
  readonly eventBodies: Map<EventId, ShopEventBody>;
};

/** What a {@link ProgramsWorld} starts with — every collection empty when omitted. */
export type ProgramsWorldSeed = {
  readonly positions?: readonly Position[];
  readonly courses?: readonly Course[];
  readonly events?: readonly ShopEvent[];
  readonly locations?: readonly ShopLocation[];
  readonly positionBodies?: readonly PositionBody[];
  readonly courseBodies?: readonly CourseBody[];
  readonly eventBodies?: readonly ShopEventBody[];
};

/** A world seeded with programs content and shops. */
export function memoryProgramsWorld(
  seed: ProgramsWorldSeed = {},
): ProgramsWorld {
  const world: ProgramsWorld = {
    positions: new Map(),
    courses: new Map(),
    events: new Map(),
    locations: new Map(),
    positionBodies: new Map(),
    courseBodies: new Map(),
    eventBodies: new Map(),
  };
  for (const position of seed.positions ?? []) {
    world.positions.set(position.id, position);
  }
  for (const course of seed.courses ?? []) world.courses.set(course.id, course);
  for (const event of seed.events ?? []) world.events.set(event.id, event);
  for (const location of seed.locations ?? []) {
    world.locations.set(location.id, location);
  }
  for (const body of seed.positionBodies ?? []) {
    world.positionBodies.set(body.id, body);
  }
  for (const body of seed.courseBodies ?? []) {
    world.courseBodies.set(body.id, body);
  }
  for (const body of seed.eventBodies ?? []) {
    world.eventBodies.set(body.id, body);
  }
  return world;
}

/** How many past events one read answers — the adapter's `limit(24)`. */
const PAST_EVENTS_PAGE = 24;

/**
 * `POSITION_READ_PORTS` over a {@link ProgramsWorld}: `positionStatus ==`
 * the given status (every role when `null`), `sortOrder` ascending, ties by
 * id ascending.
 */
export function memoryPositionReadPorts(
  world: ProgramsWorld,
): PositionReadPorts {
  return {
    observePositions: (positionStatus) =>
      stream(() =>
        [...world.positions.values()]
          .filter(
            (entry) =>
              positionStatus === null ||
              entry.positionStatus === positionStatus,
          )
          .sort(byFieldThenId((entry) => entry.sortOrder, 1)),
      ),
  };
}

/** A role by id (`null` when absent) and its full-document save. */
export function memoryPositionWritePorts(
  world: ProgramsWorld,
): PositionWritePorts {
  return {
    loadPosition: async (id) => Result.ok(world.positions.get(id) ?? null),
    savePosition: async (position) => {
      world.positions.set(position.id, position);
      return Result.ok(undefined);
    },
  };
}

/**
 * `COURSE_READ_PORTS` over a {@link ProgramsWorld}: `enrollmentStatus in`
 * the given statuses (every course when `null`), `sortOrder` ascending,
 * ties by id ascending.
 */
export function memoryCourseReadPorts(world: ProgramsWorld): CourseReadPorts {
  return {
    observeCourses: (statuses) =>
      stream(() =>
        [...world.courses.values()]
          .filter(
            (entry) =>
              statuses === null || statuses.includes(entry.enrollmentStatus),
          )
          .sort(byFieldThenId((entry) => entry.sortOrder, 1)),
      ),
  };
}

/** A course by id (`null` when absent) and its full-document save. */
export function memoryCourseWritePorts(world: ProgramsWorld): CourseWritePorts {
  return {
    loadCourse: async (id) => Result.ok(world.courses.get(id) ?? null),
    saveCourse: async (course) => {
      world.courses.set(course.id, course);
      return Result.ok(undefined);
    },
  };
}

/**
 * `SHOP_EVENT_READ_PORTS` over a {@link ProgramsWorld}: upcoming =
 * `utcEpochMs >= nowUtcMs`, `utcEpochMs` ascending then id ascending, every
 * one; past = `utcEpochMs < nowUtcMs`, `utcEpochMs` DESCENDING then id
 * DESCENDING, the first 24 — so on a tie at the cap the double keeps the
 * document Firestore keeps.
 */
export function memoryShopEventReadPorts(
  world: ProgramsWorld,
): ShopEventReadPorts {
  return {
    observeEvents: ({ nowUtcMs, upcoming }) =>
      stream(() => {
        const events = [...world.events.values()];
        return upcoming
          ? events
              .filter((entry) => entry.utcEpochMs >= nowUtcMs)
              .sort(byFieldThenId((entry) => entry.utcEpochMs, 1))
          : events
              .filter((entry) => entry.utcEpochMs < nowUtcMs)
              .sort(byFieldThenId((entry) => entry.utcEpochMs, -1))
              .slice(0, PAST_EVENTS_PAGE);
      }),
  };
}

/** An event by id (`null` when absent) and its full-document save. */
export function memoryShopEventWritePorts(
  world: ProgramsWorld,
): ShopEventWritePorts {
  return {
    loadEvent: async (id) => Result.ok(world.events.get(id) ?? null),
    saveEvent: async (event) => {
      world.events.set(event.id, event);
      return Result.ok(undefined);
    },
  };
}

/** `POSITION_BODY_READ_PORTS` over a {@link ProgramsWorld}: a role's description, `null` for none. */
export function memoryPositionBodyReadPorts(
  world: ProgramsWorld,
): PositionBodyReadPorts {
  return {
    loadPositionBody: async (id) =>
      Result.ok(world.positionBodies.get(id) ?? null),
  };
}

/** A role's description, saved whole. */
export function memoryPositionBodyWritePorts(
  world: ProgramsWorld,
): PositionBodyWritePorts {
  return {
    savePositionBody: async (body) => {
      world.positionBodies.set(body.id, body);
      return Result.ok(undefined);
    },
    clearPositionBody: async (id) => {
      world.positionBodies.delete(id);
      return Result.ok(undefined);
    },
  };
}

/** A course's description, `null` for none. */
export function memoryCourseBodyReadPorts(
  world: ProgramsWorld,
): CourseBodyReadPorts {
  return {
    loadCourseBody: async (id) => Result.ok(world.courseBodies.get(id) ?? null),
  };
}

/** A course's description, saved whole. */
export function memoryCourseBodyWritePorts(
  world: ProgramsWorld,
): CourseBodyWritePorts {
  return {
    saveCourseBody: async (body) => {
      world.courseBodies.set(body.id, body);
      return Result.ok(undefined);
    },
    clearCourseBody: async (id) => {
      world.courseBodies.delete(id);
      return Result.ok(undefined);
    },
  };
}

/** An event's description, `null` for none. */
export function memoryShopEventBodyReadPorts(
  world: ProgramsWorld,
): ShopEventBodyReadPorts {
  return {
    loadEventBody: async (id) => Result.ok(world.eventBodies.get(id) ?? null),
  };
}

/** An event's description, saved whole. */
export function memoryShopEventBodyWritePorts(
  world: ProgramsWorld,
): ShopEventBodyWritePorts {
  return {
    saveEventBody: async (body) => {
      world.eventBodies.set(body.id, body);
      return Result.ok(undefined);
    },
    clearEventBody: async (id) => {
      world.eventBodies.delete(id);
      return Result.ok(undefined);
    },
  };
}

/** `PROGRAMS_PORTS` — the admin page's suite: every bundle (each kind's description among them) over one world. */
export function memoryProgramsPorts(world: ProgramsWorld): ProgramsPorts {
  return {
    ...memoryPositionReadPorts(world),
    ...memoryPositionWritePorts(world),
    ...memoryPositionBodyReadPorts(world),
    ...memoryPositionBodyWritePorts(world),
    ...memoryCourseReadPorts(world),
    ...memoryCourseWritePorts(world),
    ...memoryCourseBodyReadPorts(world),
    ...memoryCourseBodyWritePorts(world),
    ...memoryShopEventReadPorts(world),
    ...memoryShopEventWritePorts(world),
    ...memoryShopEventBodyReadPorts(world),
    ...memoryShopEventBodyWritePorts(world),
  };
}

/** `LOCATION_LOAD_PORTS` — a shop of the world by id, `null` when absent. */
export function memoryLocationLoadPorts(
  world: ProgramsWorld,
): LocationLoadPorts {
  return {
    loadLocation: async (id) => Result.ok(world.locations.get(id) ?? null),
  };
}

/** `DEFAULT_LOCATION_PORTS` — the deployment's main shop, `TenantConfig.DEFAULT`'s unless given. */
export function memoryDefaultLocationPorts(
  defaultLocationId: LocationId = TenantConfig.DEFAULT.defaultLocationId,
): DefaultLocationPorts {
  return { defaultLocationId };
}
