import { describe, expect, it } from 'vitest';
import { at, until } from '@creativo/domains/booking/testing';
import { BarberId, LocationId } from '@creativo/domains/foundation/primitives';
import { RosterWindow } from './roster-window.data';

describe('RosterWindow', () => {
  it('is a plain struct on the wall clock, attributed to its shop', () => {
    const window = RosterWindow.of(
      BarberId.of('ivan'),
      LocationId.of('loc-center'),
      at(9),
      until(13),
    );
    expect(window).toEqual({
      barberId: 'ivan',
      locationId: 'loc-center',
      startMinutes: 540,
      endMinutes: 780,
    });
    expect(RosterWindow.durationMinutes(window)).toBe(240);
  });
});
