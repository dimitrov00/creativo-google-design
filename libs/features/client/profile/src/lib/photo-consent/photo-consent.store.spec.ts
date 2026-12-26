import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  type PhotoConsentCall,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import type { Principal } from '@creativo/domains/identity/components';
import type { Customer } from '@creativo/domains/customers/entities';
import type { CustomerReadPorts } from '@creativo/domains/identity/ports';
import type { PhotoConsentPorts } from '@creativo/domains/catalog/ports';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import { PrivacyErrorCode } from '@creativo/domains/governance/errors';
import {
  CustomerId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { FIXTURE_NOW_UTC_MS } from '@creativo/domains/contracts/testing';
import {
  customerFixture,
  memoryAuthSessionPorts,
  memoryCustomerPorts,
  memoryProfilePorts,
  principalFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  AUTH_SESSION_PORTS,
  CUSTOMER_PORTS,
  ID_PORTS,
  PHOTO_CONSENT_PORTS,
  PROFILE_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { LoadState } from '@creativo/shared/view-state';
import { PhotoConsentStore } from './photo-consent.store';

const USER_ID = UserId.of('user_1');

/** Ада's client record, with the answer it holds. */
function record(consent: CustomerPhotoConsent): Customer {
  return customerFixture({
    id: CustomerId.of('cus-ada'),
    userId: USER_ID,
    ...consent,
  });
}

const GRANTED = CustomerPhotoConsent.recorded(
  PhotoConsent.Granted,
  FIXTURE_NOW_UTC_MS,
  PhotoConsentSource.Staff,
);

type ConsentAnswer = Result<PhotoConsentCall.Saved, PipelineError>;

interface Harness {
  readonly store: PhotoConsentStore;
  /** Every `setPhotoConsent` call, in order. */
  readonly calls: PhotoConsentCall.Set[];
  /** Settles the call on its way with `answer` (the answer recorded, unless given). */
  readonly answer: (answer?: ConsentAnswer) => void;
}

async function configure(options: {
  readonly customers?: CustomerReadPorts;
  readonly principal?: Principal;
  readonly nextId?: string;
}): Promise<Harness> {
  const calls: PhotoConsentCall.Set[] = [];
  let settle: ((answer: ConsentAnswer) => void) | null = null;
  const consent: PhotoConsentPorts = {
    setPhotoConsent: (call) => {
      calls.push(call);
      return new Promise((resolve) => {
        settle = resolve;
      });
    },
  };
  TestBed.configureTestingModule({
    providers: [
      PhotoConsentStore,
      {
        provide: AUTH_SESSION_PORTS,
        useValue: memoryAuthSessionPorts({
          principals$: new BehaviorSubject<Principal>(
            options.principal ?? principalFixture.client(USER_ID),
          ),
        }),
      },
      {
        provide: PROFILE_PORTS,
        useValue: memoryProfilePorts(
          new Map([[USER_ID, registeredUserFixture({ id: USER_ID })]]),
        ),
      },
      {
        provide: CUSTOMER_PORTS,
        useValue:
          options.customers ??
          memoryCustomerPorts([record(CustomerPhotoConsent.NONE)]),
      },
      { provide: PHOTO_CONSENT_PORTS, useValue: consent },
      {
        provide: ID_PORTS,
        useValue: { nextId: () => options.nextId ?? 'minted-id-00000001' },
      },
    ],
  });
  const store = TestBed.inject(PhotoConsentStore);
  await flush();
  return {
    store,
    calls,
    answer: (answer) => {
      const last = calls.at(-1);
      settle?.(
        answer ??
          Result.ok({
            photoConsent: last?.photoConsent ?? PhotoConsent.NotGiven,
          }),
      );
    },
  };
}

async function flush(): Promise<void> {
  for (let pass = 0; pass < 3; pass++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('PhotoConsentStore — the client’s own answer', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads the account’s own record on entry: nobody asked yet is off', async () => {
    const { store } = await configure({});
    expect(store.state()).toBe(LoadState.Ready);
    expect(store.on()).toBe(false);
  });

  it('reads a yes recorded by staff as on', async () => {
    const { store } = await configure({
      customers: memoryCustomerPorts([record(GRANTED)]),
    });
    expect(store.on()).toBe(true);
  });

  it('is empty for an account with no client record, and asks nothing', async () => {
    const { store, calls } = await configure({
      customers: memoryCustomerPorts([]),
    });
    expect(store.state()).toBe(LoadState.Empty);
    store.set(true);
    await flush();
    expect(calls).toEqual([]);
  });

  it('is empty with no active session', async () => {
    const { store } = await configure({
      principal: principalFixture.anonymous(),
    });
    expect(store.state()).toBe(LoadState.Empty);
  });

  it('keeps a failed read, so the section can say it', async () => {
    const failure = RepositoryError.readFailed('customers', 'unavailable');
    const { store } = await configure({
      customers: {
        ...memoryCustomerPorts([]),
        loadCustomerForUser: async () => Result.err(failure),
      },
    });
    expect(store.state()).toBe(LoadState.Failed);
    expect(store.readError()).toEqual(failure);
  });

  it('records a yes for the caller’s own record under a fresh name, shown at once', async () => {
    const { store, calls, answer } = await configure({});
    store.set(true);
    await flush();

    expect(calls).toEqual([
      {
        customerId: null,
        photoConsent: PhotoConsent.Granted,
        operationId: 'minted-id-00000001',
      },
    ]);
    // Optimistic: on while the call is out, the switch waiting.
    expect(store.on()).toBe(true);
    expect(store.busy()).toBe(true);

    answer();
    await flush();
    expect(store.on()).toBe(true);
    expect(store.busy()).toBe(false);
    expect(store.error()).toBeNull();
  });

  it('records a withdrawal as NOT_GIVEN', async () => {
    const { store, calls, answer } = await configure({
      customers: memoryCustomerPorts([record(GRANTED)]),
    });
    store.set(false);
    await flush();
    answer();
    await flush();

    expect(calls.map((call) => call.photoConsent)).toEqual([
      PhotoConsent.NotGiven,
    ]);
    expect(store.on()).toBe(false);
  });

  it('puts the switch back and keeps the refusal when the server says no', async () => {
    const refusal = PipelineError.of(
      PipelineErrorCode.InvalidRequest,
      PrivacyErrorCode.PhotoConsentErased,
      null,
      null,
    );
    const { store, answer } = await configure({});
    store.set(true);
    await flush();
    answer(Result.err(refusal));
    await flush();

    expect(store.on()).toBe(false);
    expect(store.busy()).toBe(false);
    expect(store.error()).toEqual(refusal);
  });

  it('ignores a second flip while the first is out', async () => {
    const { store, calls } = await configure({});
    store.set(true);
    await flush();
    store.set(false);
    await flush();

    expect(calls).toHaveLength(1);
    expect(store.on()).toBe(true);
  });

  it('refuses before anything goes out when the minted name cannot travel', async () => {
    const { store, calls } = await configure({ nextId: '' });
    store.set(true);
    await flush();

    expect(calls).toEqual([]);
    expect(store.on()).toBe(false);
    expect(store.error()).toEqual(
      PipelineError.bare(PipelineErrorCode.InvalidRequest),
    );
  });
});
