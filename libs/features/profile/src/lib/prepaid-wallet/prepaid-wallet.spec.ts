import { Injectable, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  provideTransloco,
  type Translation,
  type TranslocoLoader,
} from '@jsverse/transloco';
import { BehaviorSubject, of, type Observable } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PrepaidAction,
  type PrepaidCall,
  PrepaidProduct,
  PrepaidState,
  TillAction,
} from '@creativo/domains/booking/components';
import { cents } from '@creativo/domains/booking/testing';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import {
  Currency,
  GiftVoucherId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { principalFixture } from '@creativo/domains/identity/testing';
import { VoucherCode } from '@creativo/domains/loyalty/components';
import {
  type GatewayCall,
  type GatewayScript,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import { AccountStateService } from '@creativo/features/session';
import {
  CATALOG_PORTS,
  GATEWAY_PORTS,
  ID_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { PrepaidWallet } from './prepaid-wallet';

const gift: PrepaidCall.Item = {
  id: GiftVoucherId.of('pp_demo'),
  code: VoucherCode.of('PP-0123456789ABCDEF1234'),
  prepaidProduct: PrepaidProduct.Gift,
  prepaidState: PrepaidState.Available,
  prepaidTender: TillAction.Cash,
  prepaidLocationId: FIXTURE_IDS.location,
  prepaidServiceId: null,
  prepaidUnits: null,
  remainingVisits: null,
  currency: Currency.EUR,
  initialValueCents: cents(3000),
  balanceCents: cents(1000),
  issuedAtUtcMs: FIXTURE_NOW_UTC_MS,
  expiresLocalDate: null,
  refundable: false,
};
const issued = Result.ok({ items: [gift], more: true });
const empty = Result.ok({ items: [], more: false });

@Injectable()
class TestLoader implements TranslocoLoader {
  getTranslation(): Observable<Translation> {
    return of({});
  }
}

async function setup(script: GatewayScript, readAs = false) {
  const calls: GatewayCall[] = [];
  const principal = signal(principalFixture.client(FIXTURE_IDS.client));
  const session = new BehaviorSubject(
    readAs ? { readAsSessionId: 'demo' } : null,
  );
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  TestBed.configureTestingModule({
    imports: [PrepaidWallet],
    providers: [
      provideRouter([]),
      { provide: AccountStateService, useValue: { principal } },
      { provide: GATEWAY_PORTS, useValue: scriptedGatewayPorts(script, calls) },
      { provide: CATALOG_PORTS, useValue: {} },
      {
        provide: ID_PORTS,
        useValue: { nextId: () => 'wallet-test-request-01' },
      },
      {
        provide: READ_AS_SESSION_PORTS,
        useValue: { observeReadAs: () => session },
      },
      ...provideTransloco({
        config: {
          defaultLang: 'en',
          availableLangs: ['en'],
          missingHandler: { logMissingKey: false },
        },
        loader: TestLoader,
      }),
    ],
  });
  const fixture = TestBed.createComponent(PrepaidWallet);
  const host: HTMLElement = fixture.nativeElement;
  const find = (id: string) =>
    host.querySelector<HTMLButtonElement>('[data-testid="' + id + '"]');
  async function settle() {
    await Promise.resolve();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  async function visibility(value: boolean) {
    hidden.mockReturnValue(!value);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
  }
  await settle();
  return { calls, find, principal, session, visibility, settle, fixture };
}

describe('Wallet', () => {
  afterEach(() => vi.restoreAllMocks());

  it('uses the owner and the last item cursor, then refreshes from the newest page', async () => {
    const { calls, find, settle } = await setup({
      [Callables.ManagePrepaid]: (input) =>
        input.prepaidAction === PrepaidAction.Wallet && input.afterId
          ? empty
          : issued,
    });
    expect(find('wallet-code')?.textContent).toBe(gift.code);
    find('wallet-older')?.click();
    await settle();
    expect(find('wallet-code')).toBeNull();
    expect(find('wallet-empty')).toBeTruthy();
    find('wallet-refresh')?.click();
    await settle();
    expect(find('wallet-code')?.textContent).toBe(gift.code);
    const first = {
      prepaidAction: PrepaidAction.Wallet,
      customerId: null,
      afterId: null,
      afterStamp: null,
    };
    expect(calls.map((call) => call.input)).toMatchObject([
      first,
      { ...first, afterId: gift.id, afterStamp: gift.issuedAtUtcMs },
      first,
    ]);
  });

  it('clears codes on backgrounding and requires a fresh read on return', async () => {
    const { calls, find, visibility, settle } = await setup({
      [Callables.ManagePrepaid]: () => issued,
    });
    expect(find('wallet-code')?.textContent).toBe(gift.code);
    await visibility(false);
    await visibility(true);
    expect(find('wallet-code')).toBeNull();
    expect(calls).toHaveLength(1);
    find('wallet-refresh')?.click();
    await settle();
    expect(calls).toHaveLength(2);
    expect(find('wallet-code')?.textContent).toBe(gift.code);
  });

  it('neither loads nor retains a code in a support session', async () => {
    const { session, calls, find, settle } = await setup(
      { [Callables.ManagePrepaid]: () => issued },
      true,
    );
    expect(calls).toHaveLength(0);
    expect(find('wallet-private')).toBeTruthy();
    session.next(null);
    await settle();
    expect(find('wallet-code')?.textContent).toBe(gift.code);
    session.next({ readAsSessionId: 'demo' });
    await settle();
    expect(find('wallet-code')).toBeNull();
    expect(find('wallet-refresh')).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('ignores the old account’s late reply after switching owners', async () => {
    let finish: () => void = () => {
      throw new Error('Expected the first request');
    };
    const delayed = new Promise<typeof issued>((resolve) => {
      finish = () => {
        resolve(issued);
      };
    });
    let count = 0;
    const { principal, find, settle } = await setup({
      [Callables.ManagePrepaid]: () => (++count === 1 ? delayed : empty),
    });
    principal.set(principalFixture.client(UserId.of('second-account')));
    await settle();
    expect(find('wallet-empty')).toBeTruthy();
    finish();
    await settle();
    expect(find('wallet-code')).toBeNull();
    expect(find('wallet-empty')).toBeTruthy();
  });
});
