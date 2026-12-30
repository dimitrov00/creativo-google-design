import { computed, inject, type Signal } from '@angular/core';
import type { BarberId } from '@creativo/domains/foundation/primitives';
import { TeamCatalogService } from '@creativo/features/catalog-browser';

/** Reuse the Team list's staff-only stream, including on a direct link. */
export function injectTeamPortraits(): Signal<
  ReadonlyMap<BarberId, string | null>
> {
  const catalog = inject(TeamCatalogService);
  catalog.watchTeam();
  return computed(
    () =>
      new Map<BarberId, string | null>(
        catalog.teamBarberVms().map((barber) => [barber.id, barber.avatarSrc]),
      ),
  );
}
