import { LocalDate } from '@creativo/domains/foundation/primitives';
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
const TOMORROWS_SCHEDULE = `/staff/schedule?day=${LocalDate.addDays(SHOWCASE_CLOCK.today, 1)}&view=day`;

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
    slug: 'waitlist',
    name: 'A client manages the waitlist',
    summary:
      'Petar wants his usual cut with Ivan at Centre. He can ask for an alert, check live times, leave and join again. Try each step independently.',
    steps: [
      {
        screen: 'book',
        url: '/book?repeat=an-august',
        persona: Persona.Client,
        acts: [],
        caption:
          'Tap a bell date or Join waitlist below the times. Choose Custom hours and add a second interval. Open Add another day to select dates or a week in the calendar, then join and try Undo.',
      },
      {
        screen: 'visits',
        url: null,
        persona: Persona.Client,
        acts: ['petar-joins-waitlist'],
        caption:
          'Open Classic cut under Waitlist. Compare the available times on your dates and nearby days. The studio map is below the dates.',
      },
      {
        screen: 'visits',
        url: null,
        persona: Persona.Client,
        acts: ['petar-leaves-waitlist'],
        caption:
          'After Petar leaves, the request disappears. His booked visits stay in place.',
      },
      {
        screen: 'visits',
        url: null,
        persona: Persona.Client,
        acts: ['petar-rejoins-waitlist'],
        caption:
          'Petar rejoins for the same day. Open the new request and try Leave waitlist, then Keep waiting.',
      },
      {
        screen: 'schedule',
        url: `/staff/schedule?day=${LocalDate.addDays(SHOWCASE_CLOCK.today, 4)}&view=three-day`,
        persona: Persona.Barber,
        acts: [],
        caption:
          'Ivan opens the bell in the lower toolbar. Petar is waiting on the second day. Choose View day to see that day’s schedule.',
      },
    ],
  },
  {
    slug: 'waitlist-offer',
    name: 'A chair opens up',
    summary:
      'A cancellation opens a time with Ivan. The first client has five minutes to book. Each phone runs its own clock.',
    steps: [
      {
        screen: 'visits',
        persona: Persona.Client,
        url: null,
        acts: ['petar-books-a-fade', 'petar-watches-two-days'],
        caption:
          'In Calendar, open the first watched day. Compare its two time intervals with the second day, then see nearby times and the studio map.',
      },
      {
        screen: 'notifications',
        persona: Persona.Barber,
        url: null,
        acts: [],
        caption:
          'Ivan gets a new waitlist request. Open it to see the day and the count in the toolbar.',
      },
      {
        screen: 'notifications',
        persona: Persona.Client,
        url: null,
        acts: ['petar-cancels-the-fade'],
        caption:
          'A cancellation frees a chair. Open the alert to review the held time.',
      },
      {
        screen: 'visits',
        persona: Persona.Client,
        url: null,
        acts: [],
        caption:
          'Open the request and book the held time. Leave the waitlist to release it, or let the timer run out to keep watching.',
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
