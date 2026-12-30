import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import {
  PartyMember,
  SeatKey,
  SeatLabel,
} from '@creativo/domains/booking/components';
import {
  BarberId,
  CartLineId,
  GuestId,
} from '@creativo/domains/foundation/primitives';
import {
  endMinute,
  localDate,
  minute,
} from '@creativo/domains/contracts/testing';
import { memoryCatalogReadPorts } from '@creativo/domains/catalog/testing';
import { CATALOG_PORTS } from '@creativo/infrastructure/ports';
import {
  bookingPortProviders,
  provideBookingTestI18n,
} from '../testing/booking-shell.rig';
import { BookingPartyTimes } from './booking-party-times';

describe('BookingPartyTimes', () => {
  it('shows one shared barber, one portrait per guest and every booked time', async () => {
    await TestBed.configureTestingModule({
      imports: [BookingPartyTimes],
      providers: [
        provideRouter([]),
        ...provideBookingTestI18n({
          booking: {
            review: { withBarber: 'с {{name}}' },
            party: { you: 'Ти' },
          },
        }),
        ...bookingPortProviders(),
        { provide: CATALOG_PORTS, useValue: memoryCatalogReadPorts() },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(BookingPartyTimes);
    const guests = ['Мария', 'Петър'].map((name, i) =>
      PartyMember.guest(GuestId.of(`guest-${i}`), SeatLabel.of(name)),
    );
    const barberId = BarberId.of('ivan');
    fixture.componentRef.setInput('guests', guests);
    fixture.componentRef.setInput('day', localDate('2026-09-10'));
    fixture.componentRef.setInput('layout', {
      sharedBarberId: barberId,
      groups: guests.map((guest, i) => ({
        seatKey: SeatKey.text(SeatKey.guest(guest.guestId)),
        services: [0, 30].map((offset) => ({
          lineId: CartLineId.of(`line-${i}-${offset}`),
          barberId,
          startMinutes: minute(600 + i * 60 + offset),
          endMinutes: endMinute(630 + i * 60 + offset),
          startsChair: offset === 0,
          firstForBarber: i === 0 && offset === 0,
        })),
      })),
    });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('ui-avatar[aria-hidden="true"]')).toHaveLength(
      3,
    );
    for (const label of [
      'ivan',
      'Мария',
      'Петър',
      '10:00',
      '10:30',
      '11:00',
      '11:30',
    ]) {
      expect(host.textContent?.split(label)).toHaveLength(2);
    }
  });
});
