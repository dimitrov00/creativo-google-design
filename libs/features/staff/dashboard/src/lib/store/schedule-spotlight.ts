import {
  type Signal,
  computed,
  effect,
  signal,
  untracked,
} from '@angular/core';
import {
  AppointmentId,
  type BarberId,
  type LocalDate,
} from '@creativo/domains/foundation/primitives';
import type { StaffView } from './staff-day-geometry';

/**
 * THE SPOTLIGHT (`docs/designs/notifications.md` §6) — the visit a notice
 * opened the schedule on. The store takes `?visit=` once; the spotlight
 * then holds on the day, view and chair it was taken on, and ends when any
 * of them changes, on the next tap or on Escape
 * (`staff-dashboard/page-spotlight.ts` draws and dismisses it).
 */
export interface ScheduleSpotlight {
  /** The spotlit visit; `null` while none is. */
  readonly visit: Signal<AppointmentId | null>;
  /** Takes the URL's text, parsed here at its edge: a text that is no id lights nothing. */
  readonly take: (raw: string) => void;
  readonly end: () => void;
}

type Lit = {
  readonly visit: AppointmentId;
  /** The day, view and chair it stands on; `null` until the day is known. */
  readonly frame: string | null;
};

/** Called from the store's constructor (an injection context): the frame watch is an effect. */
export function scheduleSpotlight(
  day: Signal<LocalDate | null>,
  view: Signal<StaffView>,
  scope: Signal<BarberId | null>,
): ScheduleSpotlight {
  const lit = signal<Lit | null>(null);
  const frameOf = (): string | null => {
    const shown = day();
    return shown === null ? null : `${shown}|${view()}|${scope() ?? ''}`;
  };

  // A cold load can read the link before the shop's zone names today: the
  // spotlight then stands on the first day drawn. After that, any other
  // day, view or chair ends it.
  effect(() => {
    const frame = frameOf();
    const current = lit();
    if (current === null || frame === null) return;
    if (current.frame === null) lit.set({ ...current, frame });
    else if (current.frame !== frame) lit.set(null);
  });

  return {
    visit: computed(() => lit()?.visit ?? null),
    take: (raw) => {
      const visit = AppointmentId.parse(raw);
      lit.set(
        visit.ok ? { visit: visit.value, frame: untracked(frameOf) } : null,
      );
    },
    end: () => lit.set(null),
  };
}
