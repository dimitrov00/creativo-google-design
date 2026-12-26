import { describe, expect, it } from 'vitest';
import {
  DraftPersonKey,
  SeatId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import { addOnRunsOf, withAddOnAfter } from './add-on-runs';

const FADE = ServiceId.of('fade');
const BEARD = ServiceId.of('beard');
const WASH = ServiceId.of('wash');
const POMADE = ServiceId.of('pomade');
const MASSAGE = ServiceId.of('massage');

const seat = (id: string, serviceId: ServiceId, clientId = 'martin') => ({
  seatId: SeatId.of(id),
  serviceId,
  clientId: DraftPersonKey.of(clientId),
});

/** The chair's menu: a fade with two add-ons, a beard with one, a wash with none. */
const OPTIONS = [
  { id: 'fade', serviceId: FADE, addOnIds: [POMADE, MASSAGE] },
  { id: 'beard', serviceId: BEARD, addOnIds: [MASSAGE] },
  { id: 'wash', serviceId: WASH, addOnIds: [] },
  { id: 'pomade', serviceId: POMADE, addOnIds: [] },
  { id: 'massage', serviceId: MASSAGE, addOnIds: [] },
] as const;

describe('a seat’s add-ons on the service page', () => {
  it('offers the add-ons of each of the person’s seats, in catalogue order', () => {
    const runs = addOnRunsOf([seat('s-fade', FADE)], 'martin', OPTIONS);
    expect(runs).toHaveLength(1);
    expect(runs[0]?.anchor.seatId).toBe('s-fade');
    expect(runs[0]?.main.id).toBe('fade');
    expect(runs[0]?.options.map((option) => option.id)).toEqual([
      'pomade',
      'massage',
    ]);
  });

  it('offers none for a service with no add-ons, nor for an add-on itself', () => {
    expect(
      addOnRunsOf(
        [seat('s-wash', WASH), seat('s-pomade', POMADE)],
        'martin',
        OPTIONS,
      ),
    ).toEqual([]);
  });

  it('offers an add-on once, beside the first seat it goes with', () => {
    const runs = addOnRunsOf(
      [seat('s-beard', BEARD), seat('s-fade', FADE)],
      'martin',
      OPTIONS,
    );
    expect(
      runs.map((run) => [
        run.anchor.seatId,
        run.options.map((option) => option.id),
      ]),
    ).toEqual([
      ['s-beard', ['massage']],
      ['s-fade', ['pomade']],
    ]);
  });

  it('reads only the person’s own seats', () => {
    expect(
      addOnRunsOf([seat('s-fade', FADE, 'petar')], 'martin', OPTIONS),
    ).toEqual([]);
  });
});

describe('an add-on’s place on the ladder', () => {
  const ladder = [
    seat('s-fade', FADE),
    seat('s-pomade', POMADE),
    seat('s-beard', BEARD),
  ];

  it('seats it right after its main seat, behind the add-ons already there', () => {
    const placed = withAddOnAfter(
      ladder,
      SeatId.of('s-fade'),
      [POMADE, MASSAGE],
      seat('s-massage', MASSAGE),
    );
    expect(placed.map((leg) => leg.seatId)).toEqual([
      's-fade',
      's-pomade',
      's-massage',
      's-beard',
    ]);
  });

  it('stops at another person’s seat', () => {
    const placed = withAddOnAfter(
      [seat('s-fade', FADE), seat('s-pomade', POMADE, 'petar')],
      SeatId.of('s-fade'),
      [POMADE, MASSAGE],
      seat('s-massage', MASSAGE),
    );
    expect(placed.map((leg) => leg.seatId)).toEqual([
      's-fade',
      's-massage',
      's-pomade',
    ]);
  });

  it('seats it last when its main seat is gone, and leaves the ladder as it was', () => {
    const placed = withAddOnAfter(
      ladder,
      SeatId.of('s-gone'),
      [MASSAGE],
      seat('s-massage', MASSAGE),
    );
    expect(placed.map((leg) => leg.seatId)).toEqual([
      's-fade',
      's-pomade',
      's-beard',
      's-massage',
    ]);
    expect(ladder).toHaveLength(3);
  });
});
