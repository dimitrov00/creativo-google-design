import { describe, expect, it } from 'vitest';
import { cents, serviceFixture } from '@creativo/domains/booking/testing';
import { localDate } from '@creativo/domains/contracts/testing';
import { ServiceSchedule } from './service-schedule.data';

/* The scheduled change's slice: written whole or emptied whole, and read
 * only when whole. */

const stored = serviceFixture({});
const FROM = localDate('2027-03-01');

describe('ServiceSchedule', () => {
  it('names its nine fields, ascending', () => {
    expect([...ServiceSchedule.FIELDS]).toEqual(
      [...ServiceSchedule.FIELDS].sort(),
    );
    expect(Object.keys(ServiceSchedule.none()).sort()).toEqual([
      ...ServiceSchedule.FIELDS,
    ]);
  });

  it('reads back the change it was written with', () => {
    const fields = { ...stored, priceCents: cents(3200) };
    expect(ServiceSchedule.changeOf(ServiceSchedule.of(FROM, fields))).toEqual({
      fromLocalDate: FROM,
      name: fields.name,
      description: fields.description,
      categoryId: fields.categoryId,
      priceCents: fields.priceCents,
      currency: fields.currency,
      durationMinutes: fields.durationMinutes,
      setupMinutes: fields.setupMinutes,
      cleanupMinutes: fields.cleanupMinutes,
    });
  });

  it('an empty, a partial or an absent slice is no change', () => {
    expect(ServiceSchedule.changeOf(ServiceSchedule.none())).toBeNull();
    expect(
      ServiceSchedule.changeOf({
        ...ServiceSchedule.of(FROM, stored),
        scheduledCurrency: null,
      }),
    ).toBeNull();
    // A document written before the slice existed stores none of it.
    expect(
      ServiceSchedule.changeOf({} as unknown as ServiceSchedule),
    ).toBeNull();
  });
});
