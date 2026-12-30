import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  CustomerId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  customerFixture,
  principalFixture,
} from '@creativo/domains/identity/testing';
import {
  AccountStateService,
  DirectoryBooking,
  StaffAccessService,
} from '@creativo/features/session';
import {
  CUSTOMER_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { bindDirectoryBooking } from './directory-booking';

const person = customerFixture();
const viewer = UserId.of('desk');
const origin = { viewer, customerId: person.id };

function harness({
  role = Role.Receptionist,
  readOnly = false,
  allowed = true,
  current = person,
  hasChair = true,
}: {
  role?: Role;
  readOnly?: boolean;
  allowed?: boolean;
  current?: Customer | null;
  hasChair?: boolean;
} = {}) {
  const ready = signal(false);
  const opened = vi.fn(() => hasChair);
  const failed = vi.fn();
  const loadCustomer = vi.fn(async () => Result.ok(current));
  const userId = signal(viewer);
  TestBed.configureTestingModule({
    providers: [
      { provide: DirectoryBooking, useValue: { request: () => origin } },
      {
        provide: StaffAccessService,
        useValue: { settled: () => true, opens: () => allowed },
      },
      {
        provide: AccountStateService,
        useValue: {
          userId,
          principal: () => principalFixture.staff(userId(), [role]),
        },
      },
      {
        provide: READ_AS_SESSION_PORTS,
        useValue: { observeReadAs: () => of(readOnly ? { viewer } : null) },
      },
      { provide: CUSTOMER_PORTS, useValue: { loadCustomer } },
    ],
  });
  TestBed.runInInjectionContext(() =>
    bindDirectoryBooking(ready, opened, failed),
  );
  TestBed.tick();
  return { ready, opened, failed, loadCustomer, userId };
}

describe('schedule entry from a client card', () => {
  it('refreshes the person and waits for the location and chairs before opening once', async () => {
    const current = customerFixture({ displayName: 'Maria Ivanova' });
    const { ready, opened, failed, loadCustomer } = harness({ current });
    await vi.waitFor(() =>
      expect(loadCustomer).toHaveBeenCalledWith(person.id),
    );
    expect(opened).not.toHaveBeenCalled();
    ready.set(true);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(opened).toHaveBeenCalledExactlyOnceWith(current);
    });
    ready.set(false);
    TestBed.tick();
    ready.set(true);
    TestBed.tick();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(loadCustomer).toHaveBeenCalledTimes(1);
    expect(failed).not.toHaveBeenCalled();
  });

  it.each([
    { readOnly: true },
    { allowed: false },
    { role: Role.ContentManager },
  ])('does not read or open when access is absent (%o)', (options) => {
    const { ready, opened, failed, loadCustomer } = harness(options);
    ready.set(true);
    TestBed.tick();
    expect(loadCustomer).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith('staff.clients.openFailed');
  });

  it('refuses a response after a change of viewer', () => {
    const { ready, opened, userId, failed } = harness();
    userId.set(UserId.of('colleague'));
    ready.set(true);
    TestBed.tick();
    expect(opened).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith('staff.clients.openFailed');
  });

  it.each([
    null,
    customerFixture({ searchName: '' }),
    customerFixture({ id: CustomerId.of('cus_other') }),
  ])(
    'never substitutes a new walk-in for a missing or mismatched record',
    async (current) => {
      const { ready, opened, failed } = harness({ current });
      ready.set(true);
      await vi.waitFor(() => {
        TestBed.tick();
        expect(failed).toHaveBeenCalledWith('staff.clients.missing');
      });
      expect(opened).not.toHaveBeenCalled();
    },
  );

  it('reports an unavailable chair without trying to open another editor', async () => {
    const { ready, opened, failed } = harness({ hasChair: false });
    ready.set(true);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(failed).toHaveBeenCalledWith('staff.clients.noChair');
    });
    expect(opened).toHaveBeenCalledTimes(1);
  });
});
