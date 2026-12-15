import { LocalDate } from '@core/primitives';
import type { ShopActName } from './world/shop-acts';
import { Persona } from './world/frame-settings';
import { SHOWCASE_CLOCK } from './world/showcase-clock';

/**
 * THE APP'S JOURNEYS — what people do across screens, step by step, each
 * step a phone. A step names the acts that happen just before it
 * (`world/shop-acts.ts`), so its phone opens on the shop those acts left:
 * the visit Petar booked is on his Visits page, then in Ivan's day, then
 * gone from it once he cancels. The showcase draws a journey as a row of
 * phones (`/journeys/<slug>`); every phone is the live app, so a step can
 * still be tapped through.
 *
 * Held by `screens.spec.ts`: every step names a screen and an act the
 * library holds, every act lands on the shop the steps before it left, and
 * every step's screen opens there for the person it names.
 *
 * Imports no fixture (the act names are a type, the day the showcase's
 * clock), so the showcase's pages read it without loading the shop.
 */
export type JourneyStep = {
  /** The screen the phone shows (`screens.ts`). */
  readonly screen: string;
  /** The app address the phone opens; `null`: the screen's own. */
  readonly url: string | null;
  /** Who is looking. */
  readonly persona: Persona;
  /** What happens just before this step, in order, after every act of the steps before it. */
  readonly acts: readonly ShopActName[];
  /** One line under the phone: what the step shows. */
  readonly caption: string;
};

export type Journey = {
  /** The journey's own address in the showcase: `/journeys/<slug>`. */
  readonly slug: string;
  readonly name: string;
  /** One line on what the journey proves. */
  readonly summary: string;
  readonly steps: readonly JourneyStep[];
};

/** Tomorrow's day in Ivan's schedule: the day Petar books (`shop-acts.ts`). */
const TOMORROWS_SCHEDULE = `/staff/schedule?day=${LocalDate.addDays(SHOWCASE_CLOCK.today, 1)}`;

export const JOURNEYS: readonly Journey[] = [
  {
    slug: 'book-and-cancel',
    name: 'A client books, then cancels',
    summary:
      'Petar books a fade with Ivan for tomorrow, Ivan sees it in his day, Petar cancels and the chair is free again.',
    steps: [
      {
        screen: 'book',
        url: null,
        persona: Persona.Client,
        acts: [],
        caption:
          'Petar opens Book for a skin fade with Ivan, tomorrow at 15:00.',
      },
      {
        screen: 'visits',
        url: null,
        persona: Persona.Client,
        acts: ['petar-books-a-fade'],
        caption: 'Booked: the fade is on his Visits at once.',
      },
      {
        screen: 'schedule',
        url: TOMORROWS_SCHEDULE,
        persona: Persona.Barber,
        acts: [],
        caption: 'Ivan’s day tomorrow has Petar at 15:00.',
      },
      {
        screen: 'visits',
        url: null,
        persona: Persona.Client,
        acts: ['petar-cancels-the-fade'],
        caption: 'Petar cancels it from Visits.',
      },
      {
        screen: 'schedule',
        url: TOMORROWS_SCHEDULE,
        persona: Persona.Barber,
        acts: [],
        caption: 'Ivan’s 15:00 is free again.',
      },
    ],
  },
  {
    slug: 'walk-in',
    name: 'A walk-in at the desk',
    summary:
      'The front desk seats a walk-in in Ivan’s chair; Ivan marks him arrived, then finishes the cut.',
    steps: [
      {
        screen: 'schedule',
        url: null,
        persona: Persona.Receptionist,
        acts: [],
        caption: 'Elena opens today’s book for every chair.',
      },
      {
        screen: 'schedule',
        url: null,
        persona: Persona.Receptionist,
        acts: ['desk-seats-a-walk-in'],
        caption: 'She seats a walk-in with Ivan, now.',
      },
      {
        screen: 'schedule',
        url: null,
        persona: Persona.Barber,
        acts: ['ivan-marks-the-walk-in-arrived', 'ivan-finishes-the-walk-in'],
        caption: 'Ivan marks him arrived, then finishes the cut.',
      },
    ],
  },
  {
    slug: 'new-barber',
    name: 'The owner adds a barber',
    summary:
      'The owner adds Ana to the team: a draft on the Team page, and a card with what is left before she goes live.',
    steps: [
      {
        screen: 'team',
        url: null,
        persona: Persona.Owner,
        acts: [],
        caption: 'The team as it stands.',
      },
      {
        screen: 'team',
        url: null,
        persona: Persona.Owner,
        acts: ['owner-adds-ana'],
        caption: 'The owner adds Ana; she waits as a draft.',
      },
      {
        screen: 'team-member',
        url: '/admin/team/member/journey-owner-adds-ana',
        persona: Persona.Owner,
        acts: [],
        caption: 'Ana’s card: what is left before she goes live.',
      },
    ],
  },
];

/** The showcase page of one journey. */
export function journeyPath(slug: string): string {
  return `/journeys/${slug}`;
}

export function journeyOf(slug: string): Journey | null {
  return JOURNEYS.find((journey) => journey.slug === slug) ?? null;
}

/** Every act of `journey` up to and including its step `index`, in order. */
export function actsUpTo(
  journey: Journey,
  index: number,
): readonly ShopActName[] {
  return journey.steps.slice(0, index + 1).flatMap((step) => step.acts);
}
