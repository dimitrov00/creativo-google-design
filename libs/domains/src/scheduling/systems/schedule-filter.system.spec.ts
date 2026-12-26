import { describe, expect, it } from 'vitest';
import { AppointmentId } from '@creativo/domains/foundation/primitives';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { ScheduleFilterSystem } from './schedule-filter.system';

const visit = (id: string, bookingStatus: BookingStatus) => ({
  id,
  appointmentId: AppointmentId.of(id),
  bookingStatus,
});

describe('ScheduleFilterSystem.shown — which visits the schedule draws', () => {
  const day = [
    visit('a', BookingStatus.Confirmed),
    visit('b', BookingStatus.Cancelled),
    visit('c', BookingStatus.Completed),
    visit('d', BookingStatus.NoShow),
    visit('e', BookingStatus.Cancelled),
  ];

  it('draws every visit, as the same array, while nothing is hidden', () => {
    expect(ScheduleFilterSystem.shown(day, [])).toBe(day);
  });

  it('leaves out the hidden states and keeps the rest in their order', () => {
    expect(
      ScheduleFilterSystem.shown(day, [
        BookingStatus.Cancelled,
        BookingStatus.NoShow,
      ]).map((v) => v.id),
    ).toEqual(['a', 'c']);
  });

  it('draws nothing when every state on the day is hidden', () => {
    expect(
      ScheduleFilterSystem.shown(day, [
        BookingStatus.Confirmed,
        BookingStatus.Cancelled,
        BookingStatus.Completed,
        BookingStatus.NoShow,
      ]),
    ).toEqual([]);
  });

  it('draws the kept visit whatever its state, in its place — and only it', () => {
    expect(
      ScheduleFilterSystem.shown(
        day,
        [BookingStatus.Cancelled, BookingStatus.NoShow],
        AppointmentId.of('b'),
      ).map((v) => v.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('keeps nothing extra when the kept visit is not on the day', () => {
    expect(
      ScheduleFilterSystem.shown(
        day,
        [BookingStatus.Cancelled],
        AppointmentId.of('zz'),
      ).map((v) => v.id),
    ).toEqual(['a', 'c', 'd']);
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const visits = deepFreeze(day);
    const hidden = deepFreeze([BookingStatus.Cancelled]);
    const kept = AppointmentId.of('b');
    expect(ScheduleFilterSystem.shown(visits, hidden, kept)).toEqual(
      ScheduleFilterSystem.shown(visits, hidden, kept),
    );
  });
});
