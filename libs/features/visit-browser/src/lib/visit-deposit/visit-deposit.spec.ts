import { Injectable, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTransloco, type TranslocoLoader } from '@jsverse/transloco';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { DepositCall } from '@creativo/domains/booking/components';
import { BookingStatus } from '@creativo/domains/booking/primitives';
import {
  AppointmentId,
  PriceCents,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { PrincipalKind, Role } from '@creativo/domains/identity/components';
import { AccountStateService } from '@creativo/features/session';
import {
  DEPOSIT_REHEARSAL,
  GATEWAY_PORTS,
  ID_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { appCatalogue } from '../testing/app-catalogue';
import { VisitDeposit } from './visit-deposit';

@Injectable()
class TestWords implements TranslocoLoader {
  getTranslation(lang: string) {
    return of(appCatalogue(lang === 'bg' ? 'bg' : 'en'));
  }
}

const { state, action } = DepositCall;
const id = AppointmentId.of('sample');
const uid = UserId.of('operator');
function amount(value: number) {
  const result = PriceCents.of(value);
  if (!result.ok) throw new Error('test amount');
  return result.value;
}
const paid: DepositCall.Answer = {
  depositState: state.Paid,
  revision: 3,
  amountCents: amount(200),
  paidCents: amount(200),
  refundedCents: PriceCents.ZERO,
  fullRefundOnly: false,
  refundableCents: amount(200),
  dueCents: amount(800),
  checkoutUrl: null,
  simulated: true,
  canStart: false,
  canRefund: true,
  canAbandon: false,
};
const ready: DepositCall.Answer = {
  ...paid,
  revision: 0,
  depositState: state.Ready,
  paidCents: PriceCents.ZERO,
  refundableCents: PriceCents.ZERO,
  dueCents: amount(1000),
  canStart: true,
  canRefund: false,
};

async function render(
  options: {
    enabled?: boolean;
    role?: Role;
    readAs?: boolean;
    admin?: boolean;
    answer?: DepositCall.Answer;
    language?: 'en' | 'bg';
  } = {},
) {
  const role = options.role ?? Role.Admin;
  const account = signal({ id: uid, roles: [role] });
  const principal = signal({
    principalKind: PrincipalKind.Staff,
    userId: uid,
    roles: [role],
  });
  const read = vi.fn(async (command: DepositCall) => {
    expect(DepositCall.accepts(command)).toBe(true);
    return Result.ok(options.answer ?? paid);
  });
  const language = options.language ?? 'en';
  TestBed.configureTestingModule({
    imports: [VisitDeposit],
    providers: [
      ...provideTransloco({
        config: {
          defaultLang: language,
          availableLangs: ['en', 'bg'],
          missingHandler: { logMissingKey: false },
        },
        loader: TestWords,
      }),
      ...(options.enabled === false
        ? []
        : [{ provide: DEPOSIT_REHEARSAL, useValue: true }]),
      { provide: AccountStateService, useValue: { principal, account } },
      {
        provide: READ_AS_SESSION_PORTS,
        useValue: { observeReadAs: () => of(options.readAs ? {} : null) },
      },
      { provide: GATEWAY_PORTS, useValue: { callableClient: () => read } },
      {
        provide: ID_PORTS,
        useValue: { nextId: () => 'deposit-local-test-id' },
      },
    ],
  });
  const fixture = TestBed.createComponent(VisitDeposit);
  fixture.componentRef.setInput('admin', options.admin ?? true);
  fixture.componentRef.setInput('appointmentId', id);
  fixture.componentRef.setInput('visitRevision', 5);
  fixture.componentRef.setInput('bookingStatus', BookingStatus.Confirmed);
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  await settle();
  const host: HTMLElement = fixture.nativeElement;
  const find = (name: string) =>
    host.querySelector<HTMLElement>('[data-testid="deposit-' + name + '"]');
  return { host, fixture, read, account, settle, find };
}

describe('emulator deposit panel', () => {
  it.each([
    { enabled: false },
    { readAs: true },
    { role: Role.Sysadmin },
    { role: Role.Barber },
    { role: Role.Receptionist },
    { role: Role.Client },
  ])('does not request money data outside its scope %o', async (options) => {
    const { host, read } = await render(options);
    expect(host.querySelector('section')).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it('limits a partial refund to the active administrator and the server cap', async () => {
    const { read, account, find, settle } = await render();
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({
        depositAction: action.Read,
        appointmentId: id,
        revision: 0,
        refundCents: null,
      }),
    );
    expect(find('dispute')).toBeTruthy();
    const input = find('refund-amount');
    if (!(input instanceof HTMLInputElement)) throw new Error('missing amount');
    expect(input.value).toBe('2.00');
    for (const raw of ['0', '2.01', '1.001', '-5', '12e3']) {
      input.value = raw;
      input.dispatchEvent(new Event('input'));
      await settle();
      expect(find('refund')?.hasAttribute('disabled')).toBe(true);
    }
    input.value = '0,50';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(find('refund')?.hasAttribute('disabled')).toBe(false);
    account.set({ id: uid, roles: [Role.Receptionist] });
    await settle();
    expect(find('refund')).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not start a payment when the customer merely opens a quote', async () => {
    const { read, find } = await render({
      admin: false,
      role: Role.Client,
      answer: ready,
    });
    expect(find('start')).toBeTruthy();
    expect(find('pay')).toBeNull();
    expect(find('dispute')).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]?.[0].depositAction).toBe(action.Read);
  });

  it('offers hosted resume without ever rendering the URL or simulator controls', async () => {
    const { host, find } = await render({
      admin: false,
      role: Role.Client,
      answer: {
        ...ready,
        depositState: state.Open,
        simulated: false,
        canStart: false,
        canAbandon: true,
        checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_example',
      },
    });
    expect(find('resume')).toBeTruthy();
    expect(find('pay')).toBeNull();
    expect(find('expire')).toBeNull();
    expect(host.innerHTML).not.toContain('checkout.stripe.com');
    expect(host.innerHTML).not.toContain('cs_test_');
  });

  it('uses the server simulation flag and Bulgarian status for local checkout only', async () => {
    const { find } = await render({
      admin: false,
      role: Role.Client,
      language: 'bg',
      answer: {
        ...ready,
        depositState: state.Open,
        canStart: false,
        canAbandon: true,
      },
    });
    expect(find('state')?.textContent).toContain('още не е потвърдено');
    expect(find('pay')).toBeTruthy();
    expect(find('expire')).toBeTruthy();
    expect(find('abandon')).toBeTruthy();
    expect(find('resume')).toBeNull();
  });

  it('hides payment actions while pending and removes the balance on cancellation', async () => {
    const { fixture, find, read, settle } = await render({
      admin: false,
      role: Role.Client,
      answer: {
        ...ready,
        depositState: state.Pending,
        canStart: false,
      },
    });
    expect(find('due')).toBeTruthy();
    expect(find('start')).toBeNull();
    expect(find('pay')).toBeNull();
    fixture.componentRef.setInput('bookingStatus', BookingStatus.Cancelled);
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(find('cancelled')).toBeTruthy();
    expect(find('due')).toBeNull();
  });
});
