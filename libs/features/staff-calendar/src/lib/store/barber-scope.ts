import type { Barber } from '@creativo/domains/team/entities';
import { BarberId } from '@creativo/domains/foundation/primitives';

/** Deduplicate and normalize selected barber ids (`[]` = everyone). */
export function normalizeBarberScope(
  barberIds: readonly BarberId[],
  liveBarberIds: readonly BarberId[],
): readonly BarberId[] {
  const unique: BarberId[] = [];
  for (const id of barberIds) {
    if (!unique.includes(id)) unique.push(id);
  }
  if (unique.length === 0) return [];
  if (
    liveBarberIds.length > 1 &&
    unique.length === liveBarberIds.length &&
    liveBarberIds.every((id) => unique.includes(id))
  ) {
    return [];
  }
  return unique;
}

/** Drop any scoped barber id that no longer exists in live or leaving chairs. */
export function pruneBarberScope(
  selected: readonly BarberId[],
  live: readonly Barber[],
  leavers: readonly Barber[],
): readonly BarberId[] {
  return selected.filter(
    (id) =>
      live.some((barber) => barber.id === id) ||
      leavers.some((barber) => barber.id === id),
  );
}

/** Resolve selected barber ids to concrete Barber records, in selection order. */
export function resolveScopedBarbers(
  selected: readonly BarberId[],
  live: readonly Barber[],
  leavers: readonly Barber[],
): readonly Barber[] {
  const pool = [...live, ...leavers];
  return selected
    .map((id) => pool.find((barber) => barber.id === id))
    .filter((chair): chair is Barber => chair !== undefined);
}

/** Parse `?barber=` (single id or comma-separated ids) at the URL edge. */
export function parseRouteBarbers(requested: string | null | undefined): {
  readonly ids: readonly BarberId[];
  readonly hadInvalid: boolean;
} {
  if (!requested) return { ids: [], hadInvalid: false };
  const rawParts = requested
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (rawParts.length === 0) return { ids: [], hadInvalid: true };
  const ids: BarberId[] = [];
  let hadInvalid = false;
  for (const part of rawParts) {
    const result = BarberId.parse(part);
    if (result.ok) ids.push(result.value);
    else hadInvalid = true;
  }
  return { ids, hadInvalid };
}

export function sameBarberScope(
  a: readonly BarberId[],
  b: readonly BarberId[],
): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
