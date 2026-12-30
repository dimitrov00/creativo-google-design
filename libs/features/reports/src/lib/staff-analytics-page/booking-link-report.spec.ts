import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BookingLinkChannel,
  type BookingLinkCall,
} from '@creativo/domains/analytics/components';
import { localDate } from '@creativo/domains/contracts/testing';
import { Result } from '@creativo/domains/foundation/primitives';
import { BOOKING_LINK_CALL_PORTS } from '@creativo/infrastructure/ports';
import { byTestId, settle } from '../../testing/analytics-screen.spec-support';
import { wordsOf } from '../../testing/analytics.fixtures';
import { BookingLinkReport } from './booking-link-report';

const startDate = localDate('2026-09-01');
const endDate = localDate('2026-09-03');
const none = Object.values(BookingLinkChannel).map((channel) => ({
  channel,
  opens: 0,
  stale: 0,
  confirmed: 0,
}));

afterEach(() => TestBed.resetTestingModule());

describe('BookingLinkReport', () => {
  it('offers retry on failure, shows an empty response and fetches fresh figures for another period', async () => {
    const sent: BookingLinkCall.Period[] = [];
    const readBookingLinkReport = async (period: BookingLinkCall.Period) => {
      sent.push(period);
      if (sent.length === 1) return Result.err('offline');
      if (sent.length === 2) return Result.ok({ channels: none });
      return Result.ok({
        channels: none.map((row) => ({ ...row, opens: 2, confirmed: 1 })),
      });
    };
    TestBed.configureTestingModule({
      imports: [BookingLinkReport],
      providers: [
        {
          provide: BOOKING_LINK_CALL_PORTS,
          useValue: { readBookingLinkReport },
        },
      ],
    });
    const fixture = TestBed.createComponent(BookingLinkReport);
    const host: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('words', wordsOf('en'));
    fixture.componentRef.setInput('period', { startDate, endDate });
    await settle(fixture);
    expect(host.textContent).toContain('Booking link figures couldn’t load.');
    byTestId(host, 'analytics-links-retry')?.click();
    await settle(fixture);
    expect(byTestId(host, 'analytics-links-empty')?.textContent).toContain(
      'No booking links',
    );
    fixture.componentRef.setInput('period', { startDate: endDate, endDate });
    await settle(fixture);
    expect(byTestId(host, 'analytics-links-BOTH')?.textContent).toContain(
      '50%',
    );
    expect(byTestId(host, 'analytics-links-empty')).toBeNull();
    expect(sent).toEqual([
      { startDate, endDate },
      { startDate, endDate },
      { startDate: endDate, endDate },
    ]);
  });
});
