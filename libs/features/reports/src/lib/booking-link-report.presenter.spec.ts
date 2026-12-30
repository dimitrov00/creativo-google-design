import { describe, expect, it } from 'vitest';
import { BookingLinkChannel } from '@creativo/domains/analytics/components';
import { deepFreeze, localDate } from '@creativo/domains/contracts/testing';
import { wordsOf } from '../testing/analytics.fixtures';
import { bookingLinkReportVm } from './booking-link-report.presenter';

const period = {
  startDate: localDate('2026-09-04'),
  endDate: localDate('2026-09-10'),
};
const report = deepFreeze({
  channels: [
    { channel: BookingLinkChannel.Service, opens: 4, confirmed: 1, stale: 6 },
    { channel: BookingLinkChannel.Barber, opens: 0, confirmed: 0, stale: 2 },
    { channel: BookingLinkChannel.Both, opens: 1, confirmed: 0, stale: 0 },
  ],
});

describe('booking link conversion', () => {
  it('words valid opens and stale landings separately and distinguishes zero from an undefined rate', () => {
    const en = bookingLinkReportVm(report, period, wordsOf('en'));
    const bg = bookingLinkReportVm(report, period, wordsOf('bg'));
    expect(en.dates).toContain('All shops');
    expect(bg.dates).toContain('4.09');
    expect(bg.dates).toContain('10.09');
    expect(en.rows.map((row) => row.label)).toEqual([
      'Service',
      'Barber',
      'Service and barber',
    ]);
    expect(bg.rows.map((row) => row.label)).toEqual([
      'Услуга',
      'Бръснар',
      'Услуга и бръснар',
    ]);
    expect(en.rows[0]?.counts).toEqual('Opened 4 · Booked 1 · Unavailable 6');
    expect(bg.rows[0]?.counts).toEqual(
      'Отворени 4 · Записани 1 · Недостъпни 6',
    );
    expect(en.rows.map((row) => row.rate)).toEqual(['25%', '—', '0%']);
    expect(en.empty).toBeNull();
    expect(bookingLinkReportVm(report, period, wordsOf('en'))).toEqual(en);
  });
});
