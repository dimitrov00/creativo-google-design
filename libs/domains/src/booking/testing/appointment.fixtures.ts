/**
 * The appointment group's fixtures (flatten-spec §8.1, split out of
 * `testing.ts` by F0 and re-exported by it): a booked seat and a confirmed
 * one-seat appointment, FLAT (Law 6), every field present, overridable slice
 * by slice. Every literal is a branded primitive built through its companion
 * (no `Date`, L4): the visit is Ivan's classic cut at 10:00 on
 * `FIXTURE_TODAY` in the fixture shop's zone.
 */
import type { TimeCoordinate } from '@creativo/domains/foundation/components';
import {
  BookingContact,
  BookingPolicy,
  BookingLifecycle,
  Placement,
  type StoodSeatPairs,
  SeatOutcome,
  Seat,
  type SeatCore,
  SeatOccupant,
  SubjectRelationship,
} from '@creativo/domains/booking/components';
import type {
  SeatCatalogTerms,
  ServiceTerms,
} from '@creativo/domains/catalog/components';
import { WriteProvenance } from '@creativo/domains/contracts/components';
import type {
  Appointment,
  AppointmentClientRefs,
  AppointmentMeta,
  AppointmentStamps,
} from '@creativo/domains/booking/entities';
import { BusyKey } from '@creativo/domains/scheduling/primitives';
import { UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  FIXTURE_TODAY,
  minute,
} from '@creativo/domains/contracts/testing';
import { FIXTURE_TERMS } from './booking-core.fixtures';

const DAY_MS = 86_400_000;

/** A seat override: any core field, or a whole slice (terms, occupant, outcome). */
export type SeatFixtureOverrides = Partial<SeatCore> & {
  readonly terms?: ServiceTerms & SeatCatalogTerms;
  readonly occupant?: SeatOccupant;
  readonly outcome?: SeatOutcome;
};

/** A booked seat: the client's own classic cut with Ivan at 10:00 today. */
export function seatFixture(overrides: SeatFixtureOverrides = {}): Seat {
  const { terms, occupant, outcome, ...core } = overrides;
  return Seat.compose(
    {
      seatId: FIXTURE_IDS.seat,
      serviceId: FIXTURE_IDS.service,
      variantId: null,
      barberId: FIXTURE_IDS.barber,
      barberPreference: null,
      startMinutes: minute(600),
      tipCents: null,
      ...core,
    },
    terms ?? Seat.termsOf(FIXTURE_TERMS, FIXTURE_TERMS),
    occupant ??
      SeatOccupant.account(
        FIXTURE_IDS.client,
        FIXTURE_IDS.customer,
        SubjectRelationship.Self,
      ),
    outcome ?? SeatOutcome.scheduled(),
  );
}

/** An appointment override: any non-lifecycle field, or a whole lifecycle variant. */
export type AppointmentFixtureOverrides = Partial<
  AppointmentMeta &
    AppointmentClientRefs &
    TimeCoordinate &
    BookingContact &
    AppointmentStamps &
    StoodSeatPairs &
    WriteProvenance
> & {
  readonly lifecycle?: BookingLifecycle;
};

/**
 * A confirmed one-seat appointment consistent with its seat: the envelope,
 * its instant, the barber list and the busy key are derived from
 * {@link seatFixture}, so override the seats and the derived fields together.
 * Booked and confirmed a day before the pinned now.
 */
export function appointmentFixture(
  overrides: AppointmentFixtureOverrides = {},
): Appointment {
  const seat = seatFixture();
  const instant = ZonedTimeSystem.toUtc(
    FIXTURE_TODAY,
    seat.startMinutes,
    FIXTURE_TIME_ZONE,
  );
  if (!instant.ok) throw new Error('a broken appointment fixture');
  const dayBefore = UtcEpochMs.plusMs(FIXTURE_NOW_UTC_MS, -DAY_MS);
  const { lifecycle, ...fields } = overrides;
  const meta: AppointmentMeta = {
    id: FIXTURE_IDS.appointment,
    locationId: FIXTURE_IDS.location,
    ownerUserId: FIXTURE_IDS.client,
    subjectUserIds: [FIXTURE_IDS.client],
    placement: Placement.Self,
    inferredPlacement: null,
    barberIds: [seat.barberId],
    busyKeys: [BusyKey.of(seat.barberId, FIXTURE_TODAY)],
    seats: [seat],
    attachmentsClosed: false,
    repeatSeriesId: null,
    repeatSlots: null,
    repeatEveryWeeks: null,
    bookedFromAppointmentId: null,
    discounts: [],
    voucherRedemptions: [],
    revision: 1,
    appliedOperations: [],
  };
  const clientRefs: AppointmentClientRefs = {
    ownerCustomerId: FIXTURE_IDS.customer,
    subjectCustomerIds: [FIXTURE_IDS.customer],
  };
  const merged = {
    ...meta,
    ...clientRefs,
    localDate: FIXTURE_TODAY,
    startMinutes: seat.startMinutes,
    endMinutes: Seat.endMinutes(seat),
    utcEpochMs: instant.value,
    ...BookingContact.NONE,
    bookedAtUtcMs: dayBefore,
    agreedCancellationWindowHours:
      BookingPolicy.DEFAULT.cancellationWindowHours,
    arrivedAtUtcMs: null,
    stoodSeatPairsRevision: null,
    stoodSeatPairs: [],
    ...WriteProvenance.NONE,
    ...fields,
  };
  return {
    ...merged,
    reminderDueUtcMs:
      fields.reminderDueUtcMs ??
      BookingPolicy.reminderDueUtcMs(
        merged.agreedCancellationWindowHours,
        merged.utcEpochMs,
      ),
    ...BookingLifecycle.sliceOf(
      lifecycle ?? BookingLifecycle.confirm(dayBefore),
    ),
  };
}
