import type { AppointmentId } from '@creativo/domains/foundation/primitives';

/*
 * «ЗАПАЗИ ПАК» — the client home's quick repeat (owner ruling Q6 of the
 * role-aware homes brief, 2026-11-25; drawn as round 10's «P, for every
 * booking», 2026-12-21): which booking it copies and when that is, what it
 * was and for whom, the barber by a small face — said once when the whole
 * visit had one — what today's catalogue changed about it, and the button
 * that books it again. Every service carries its own picture: two distinct
 * services are two pictures, never one standing for both.
 */

/** The card as `/account` draws it. */
export interface SameAgainVm {
  /** The visit the button books again (`/book?repeat=<id>`). */
  readonly visitId: AppointmentId;
  /**
   * «Последно посещение: 6 декември» for a visit behind the client,
   * «Предстоящ час: 28 декември» for one still ahead — so nobody reads the
   * day as the one being booked; the year only when it is not this year's.
   */
  readonly when: string;
  /** Who books again, in the order they first sit. */
  readonly people: readonly SameAgainPersonVm[];
  /**
   * The barber, said ONCE under everyone, when every seat books with the
   * same one (or every one is left open); `null` when each group says its
   * own.
   */
  readonly barber: SameAgainBarberVm | null;
  /**
   * What booking it again changes, each a sentence: a barber who no longer
   * takes online bookings, a service no longer offered. Empty when it
   * books as it was.
   */
  readonly notes: readonly string[];
  readonly awayFaces: readonly {
    readonly name: string;
    readonly src: string | null;
  }[];
  /** «Какво ще е различно» — the notice's title, over the notes. */
  readonly notesTitle: string;
  /** «Запази пак» — the words on the card's primary button. */
  readonly book: string;
}

/** One person of the card and their services, grouped by barber. */
export interface SameAgainPersonVm {
  /** «За теб» · «За Мартин» — `null` when only one person books again. */
  readonly forWhom: string | null;
  readonly name: string;
  readonly avatarSrc: string | null;
  readonly groups: readonly SameAgainGroupVm[];
}

/** One person's services with one barber. */
export interface SameAgainGroupVm {
  readonly services: readonly SameAgainServiceVm[];
  /** This group's barber — `null` when the card says one barber for all. */
  readonly barber: SameAgainBarberVm | null;
}

/** A service, its picture, and the variant chosen within it. */
export interface SameAgainServiceVm {
  readonly name: string;
  /** The service's cover — `null` while it resolves, and for one with none (the placeholder). */
  readonly coverSrc: string | null;
  /** «Дълга коса» — `null` when the service declares no variants. */
  readonly variant: string | null;
}

/** The barber line: a small face and «с Иван». */
export interface SameAgainBarberVm {
  /** «с Иван» · «със същия бръснар» · «с първия свободен бръснар». */
  readonly withWhom: string;
  /** The barber's name, for the face's monogram — empty when left open or unnamed. */
  readonly name: string;
  /** The barber's photo, when there is one. */
  readonly avatarSrc: string | null;
  /** The barber is left open: the face is the «anyone» mark. */
  readonly anyBarber: boolean;
}

/**
 * The card's own words, read once from the catalogue (`account.sameAgain.*`)
 * in the loaded language: the plural forms are chosen by the host
 * (`pluralForm`), the names arrive joined.
 */
export interface SameAgainWords {
  /** «Последно посещение: {{date}}» — a visit behind the client. */
  lastVisit(date: string): string;
  /** «Предстоящ час: {{date}}» — a visit still ahead. */
  upcomingVisit(date: string): string;
  /** «с {{name}}». */
  withBarber(name: string): string;
  /** «със същия бръснар» — a barber the client cannot name. */
  readonly withBarberUnnamed: string;
  /** «с първия свободен бръснар» — a barber left open. */
  readonly anyBarber: string;
  /** «За теб» — the reader's own seats in a party. */
  readonly forYou: string;
  /** «За {{name}}» — another person's seats in a party. */
  forGuest(name: string): string;
  /** «Иван вече не приема онлайн часове, …», for `count` named barbers. */
  barberAway(names: string, count: number): string;
  /** The same sentence for a barber the client cannot name. */
  readonly barberAwayUnnamed: string;
  /** «Брада вече не се предлага …», for `count` named services. */
  serviceGone(names: string, count: number): string;
  /** The same sentence for services the client cannot name. */
  readonly serviceGoneUnnamed: string;
  /** «Какво ще е различно». */
  readonly notesTitle: string;
  /** «Запази пак» — the button's words. */
  readonly book: string;
}
