import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { CustomerId, UserId } from '@creativo/domains/foundation/primitives';
import { AccountStateService } from './account-state.service';
import { DirectoryBooking } from './directory-booking.service';

const viewer = UserId.of('desk');
const origin = { viewer, customerId: CustomerId.of('cus_maria') };
const query = '0888123123';

function harness() {
  const userId = signal(viewer);
  const events = new Subject<NavigationEnd>();
  const currentNavigation = signal({
    extras: { info: origin },
    trigger: 'imperative',
  });
  const navigate = vi.fn(async () => true);
  TestBed.configureTestingModule({
    providers: [
      { provide: Router, useValue: { navigate, events, currentNavigation } },
      { provide: AccountStateService, useValue: { userId } },
    ],
  });
  const booking = TestBed.inject(DirectoryBooking);
  const back = () => {
    currentNavigation.update((nav) => ({ ...nav, trigger: 'popstate' }));
    return booking.resumeSearch();
  };
  return { booking, userId, events, currentNavigation, navigate, back };
}

describe('DirectoryBooking', () => {
  it('passes one transient request on a double tap, with no search in history', async () => {
    const { booking, currentNavigation, navigate, back, events } = harness();
    const entered = booking.begin(origin, query, true);
    void booking.begin(origin, query, true);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/staff/schedule'], {
      info: origin,
      replaceUrl: true,
    });
    expect(booking.request()).toBe(origin);
    currentNavigation.update((nav) => ({
      ...nav,
      extras: { info: { ...origin } },
    }));
    expect(booking.request()).toBeNull();
    await entered;
    events.next(
      new NavigationEnd(1, '/staff/schedule', '/staff/schedule?day=2026-12-27'),
    );
    expect(booking.request()).toBeNull();
    expect(back()).toBe(query);
    expect(back()).toBe('');
  });

  it('never restores a private search for another viewer', async () => {
    const { booking, userId, back } = harness();
    await booking.begin(origin, query, true);
    userId.set(UserId.of('other'));
    expect(back()).toBe('');
  });

  it('preserves a deep-linked card on Back and forgets the search on leaving the schedule', async () => {
    const { booking, events, navigate, back } = harness();
    await booking.begin(origin, query, false);
    expect(navigate).toHaveBeenCalledWith(['/staff/schedule'], {
      info: origin,
      replaceUrl: false,
    });
    events.next(new NavigationEnd(1, '/account', '/account'));
    expect(back()).toBe('');
  });

  it('drops a cancelled navigation and accepts another try', async () => {
    const { booking, navigate, back } = harness();
    navigate.mockResolvedValueOnce(false);
    await booking.begin(origin, query, true);
    expect(back()).toBe('');
    await booking.begin(origin, query, true);
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(back()).toBe(query);
  });
});
