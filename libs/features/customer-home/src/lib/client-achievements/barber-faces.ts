import { computed, inject, resource, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { StoredMediaSystem } from '@creativo/domains/contracts/systems';
import type { BarberId, Locale } from '@creativo/domains/foundation/primitives';
import type { ClientAchievement } from '@creativo/domains/loyalty/systems';
import {
  CATALOG_PORTS,
  MEDIA_RESOLVE_PORTS,
} from '@creativo/infrastructure/ports';
import { barberMonogram } from './client-achievements.presenter';

export interface BarberFace {
  readonly src: string | null;
  readonly monogram: string | null;
}

/** A barber's public portrait is the artwork inside the medal, never a second
 * face. Call in an injection context. Only the barbers named by the medals on
 * screen are looked up. */
export function barberFaces(
  medals: () => readonly ClientAchievement[],
  lang: () => Locale,
): Signal<ReadonlyMap<BarberId, BarberFace>> {
  const catalog = inject(CATALOG_PORTS, { optional: true });
  const media = inject(MEDIA_RESOLVE_PORTS, { optional: true });
  const roster = catalog ? toSignal(catalog.observeBarbers()) : null;
  const barbers = computed(() => {
    const people = roster?.();
    if (!people?.ok) return [];
    const ids = new Set<BarberId>();
    for (const { series } of medals()) {
      if ('subjectBarberId' in series) ids.add(series.subjectBarberId);
    }
    return people.value.filter((person) => ids.has(person.id));
  });
  const portraits = resource({
    params: () => (barbers().length ? barbers() : undefined),
    loader: async ({ params }) => {
      const result = new Map<BarberId, string>();
      await Promise.all(
        params.map(async (person) => {
          const ref = StoredMediaSystem.avatarRefOf(person);
          if (!ref) return;
          const photo = await media?.resolveMedia(ref);
          const url = photo?.ok ? photo.value[0]?.url : undefined;
          if (url) result.set(person.id, url);
        }),
      );
      return result;
    },
  });
  return computed(() => {
    const photos = portraits.hasValue() ? portraits.value() : null;
    return new Map(
      barbers().map((person) => [
        person.id,
        {
          src: photos?.get(person.id) ?? null,
          monogram: barberMonogram(person.name, lang()),
        },
      ]),
    );
  });
}
