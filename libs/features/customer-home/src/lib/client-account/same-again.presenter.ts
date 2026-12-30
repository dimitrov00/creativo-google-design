import type { Appointment } from '@creativo/domains/booking/entities';
import {
  RebookFor,
  type SameAgain,
  type SameAgainGroup,
  type SameAgainLayout,
  type SameAgainPerson,
  SameAgainReach,
  SameAgainWhen,
} from '@creativo/domains/booking/components';
import type { ShopNow } from '@creativo/domains/foundation/components';
import type {
  BarberId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { SameAgainSystem } from '@creativo/domains/booking/systems';
import {
  type VisitLookup,
  joinedNames,
} from '@creativo/features/visit-browser';
import { formatDayLong } from '@creativo/ui/foundations/formatting';
import type {
  SameAgainBarberVm,
  SameAgainGroupVm,
  SameAgainPersonVm,
  SameAgainServiceVm,
  SameAgainVm,
  SameAgainWords,
} from './same-again.vm';

/** What {@link sameAgainVm} words. */
export interface SameAgainInput {
  /** The visit to book again (`SameAgainSystem.sourceOf`). */
  readonly source: Appointment;
  readonly bookerName: string;
  readonly bookerAvatarSrc: string | null;
  /** What today's catalogue can book of it (`SameAgainSystem.reachOf`). */
  readonly reach: SameAgain;
  /** Who books again with whom (`SameAgainSystem.layoutOf`). */
  readonly layout: SameAgainLayout;
  /** "Now" on the visit's own shop's wall clock. */
  readonly now: ShopNow;
  readonly locale: string;
  readonly words: SameAgainWords;
  readonly lookup: VisitLookup;
  /** Each service's resolved cover — `null` while it resolves, and for one with none. */
  readonly coverSrc: (serviceId: ServiceId) => string | null;
}

/**
 * «Запази пак» as `/account` draws it — or `null` when the system found
 * nothing of the visit to book (`NONE`). The day of the booking it copies,
 * said as the last visit or the upcoming one (`SameAgainSystem.whenOf`);
 * the people (`layoutOf`), each service with its own picture and the
 * variant chosen in it;
 * whom the seats are for only when more than one person books again; the
 * barber once when the system says one barber serves them all, else per
 * group; and the notes wording what the system says changed — the away
 * barbers, the gone services — by name where the catalogue names them all.
 */
export function sameAgainVm(input: SameAgainInput): SameAgainVm | null {
  const { reach, layout, words, lookup } = input;
  if (reach.sameAgainReach === SameAgainReach.None) return null;
  const once = layout.sameAgainOneBarber;
  const people: SameAgainPersonVm[] = [];
  for (const person of layout.sameAgainPeople) {
    people.push(personVm(person, input));
  }
  const first = layout.sameAgainPeople[0]?.personGroups[0];
  const notes: string[] = [];
  const away = namesOf(reach.awayBarberIds, (id: BarberId) =>
    lookup.barberName(id),
  );
  if (away !== null) {
    notes.push(
      away.length === reach.awayBarberIds.length
        ? words.barberAway(joinedNames(away, input.locale), away.length)
        : words.barberAwayUnnamed,
    );
  }
  const gone = namesOf(reach.goneServiceIds, (id: ServiceId) =>
    lookup.serviceName(id),
  );
  if (gone !== null) {
    notes.push(
      gone.length === reach.goneServiceIds.length
        ? words.serviceGone(joinedNames(gone, input.locale), gone.length)
        : words.serviceGoneUnnamed,
    );
  }
  const day = formatDayLong(
    input.source.localDate,
    input.now.localDate,
    input.locale,
  );
  return {
    visitId: input.source.id,
    when:
      SameAgainSystem.whenOf(input.source, input.now) === SameAgainWhen.Past
        ? words.lastVisit(day)
        : words.upcomingVisit(day),
    people,
    barber:
      once && first !== undefined ? barberVm(first.groupBarberId, input) : null,
    notes,
    awayFaces:
      away !== null && away.length === reach.awayBarberIds.length
        ? reach.awayBarberIds.map((id) => ({
            name: lookup.barberName(id) ?? '',
            src: lookup.barberAvatarSrc(id),
          }))
        : [],
    notesTitle: words.notesTitle,
    book: words.book,
  };
}

/** One person: whom the seats are for (in a party), and their groups. */
function personVm(
  person: SameAgainPerson,
  input: SameAgainInput,
): SameAgainPersonVm {
  const { words } = input;
  const groups: SameAgainGroupVm[] = [];
  for (const group of person.personGroups) {
    groups.push(groupVm(group, input));
  }
  return {
    name:
      person.rebookFor === RebookFor.Booker
        ? input.bookerName
        : person.rebookGuestLabel,
    avatarSrc:
      person.rebookFor === RebookFor.Booker ? input.bookerAvatarSrc : null,
    forWhom: !input.layout.sameAgainParty
      ? null
      : person.rebookFor === RebookFor.Booker
        ? words.forYou
        : words.forGuest(person.rebookGuestLabel),
    groups,
  };
}

/** One group: its services as the catalogue names them, and its barber. */
function groupVm(
  group: SameAgainGroup,
  input: SameAgainInput,
): SameAgainGroupVm {
  const { lookup } = input;
  const services: SameAgainServiceVm[] = [];
  for (const index of group.groupSeatIndexes) {
    const seat = input.source.seats.at(index);
    if (seat === undefined) continue;
    const name = lookup.serviceName(seat.serviceId);
    if (name === null) continue;
    services.push({
      name,
      coverSrc: input.coverSrc(seat.serviceId),
      variant:
        seat.variantId === null
          ? null
          : (lookup.variantName?.(seat.serviceId, seat.variantId) ?? null),
    });
  }
  return {
    services,
    barber: input.layout.sameAgainOneBarber
      ? null
      : barberVm(group.groupBarberId, input),
  };
}

/** The barber line: «с Иван» and the face, or the «anyone» mark when open. */
function barberVm(
  barberId: BarberId | null,
  input: SameAgainInput,
): SameAgainBarberVm {
  const { words, lookup } = input;
  if (barberId === null) {
    return {
      withWhom: words.anyBarber,
      name: '',
      avatarSrc: null,
      anyBarber: true,
    };
  }
  const name = lookup.barberName(barberId);
  return {
    withWhom: name === null ? words.withBarberUnnamed : words.withBarber(name),
    name: name ?? '',
    avatarSrc: lookup.barberAvatarSrc(barberId),
    anyBarber: false,
  };
}

/** The names the lookup knows of `ids`, in their order — `null` when there are no ids. */
function namesOf<I>(
  ids: readonly I[],
  nameOf: (id: I) => string | null,
): readonly string[] | null {
  if (ids.length === 0) return null;
  const names: string[] = [];
  for (const id of ids) {
    const name = nameOf(id);
    if (name !== null) names.push(name);
  }
  return names;
}
