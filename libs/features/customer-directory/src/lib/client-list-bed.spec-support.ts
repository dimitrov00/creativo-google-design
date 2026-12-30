import {
  type EnvironmentProviders,
  Injectable,
  type Provider,
} from '@angular/core';
import {
  type Translation,
  type TranslocoLoader,
  provideTransloco,
} from '@jsverse/transloco';
import { type Observable, of } from 'rxjs';
import {
  ClientStats,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import { E164 } from '@creativo/domains/foundation/components';
import { Principal } from '@creativo/domains/identity/components';
import {
  ErasureLifecycle,
  PolicyPassStamp,
} from '@creativo/domains/governance/components';
import type {
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { CustomerId, Result } from '@creativo/domains/foundation/primitives';
import { SearchFieldsSystem } from '@creativo/domains/customers/records';
import {
  customerFixture,
  memoryCustomerListPorts,
  memoryCustomerPorts,
  memoryCustomerSearchPorts,
} from '@creativo/domains/identity/testing';
import { locationFixture } from '@creativo/domains/booking/testing';
import { memoryClientStatsReadPorts } from '@creativo/domains/scheduling/testing';
import { memoryClockPorts, utcMs } from '@creativo/domains/contracts/testing';
import {
  memoryDefaultLocationPorts,
  memoryLocationLoadPorts,
} from '@creativo/domains/catalog/testing';
import {
  AUTH_DEPLOYMENT_PORTS,
  AUTH_SESSION_PORTS,
  CLIENT_STATS_READ_PORTS,
  CLOCK_PORTS,
  CUSTOMER_LIST_PORTS,
  CUSTOMER_PORTS,
  CUSTOMER_SEARCH_PORTS,
  DEFAULT_LOCATION_PORTS,
  LOCATION_LOAD_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/ports';
import { provideFlags } from '@creativo/infrastructure/ports/providers';
import { catalogueOf } from './catalogue.spec-support';

/*
 * The client list's test bed: a shop's records and figures behind the same
 * in-memory doubles the pipelines' specs use, every read recorded and able
 * to fail, the app's real catalogue behind Transloco. Specs only.
 */

/** Monday 28 September 2026, 12:40 at the shop. */
export const BED_NOW_MS = utcMs('2026-09-28T12:40:00.000+03:00');

@Injectable()
class CatalogueLoader implements TranslocoLoader {
  getTranslation(lang: string): Observable<Translation> {
    return of(catalogueOf(lang === 'en' ? 'en' : 'bg') as Translation);
  }
}

/** A walk-in's record as stored: its search keys are the ones a save writes. */
export function clientFixture(
  id: string,
  displayName: string,
  phone: string | null = null,
): Customer {
  const stored = phone === null ? null : E164.of(phone);
  return customerFixture({
    id: CustomerId.of(id),
    userId: null,
    displayName,
    phone: stored,
    email: null,
    ...SearchFieldsSystem.searchFields(displayName, null, stored, null),
  });
}

/** The record once its person was erased: nothing left to file it under. */
export function erasedClient(customer: Customer): Customer {
  return {
    ...customer,
    displayName: '',
    phone: null,
    email: null,
    searchName: '',
    searchPrefixes: [],
    ...ErasureLifecycle.none(),
    ...CustomerPhotoConsent.NONE,
  };
}

export function figuresFixture(
  customer: Customer,
  facts: Partial<ClientStats>,
): ClientStatsRecord {
  return {
    id: customer.id,
    customerId: customer.id,
    ...ClientStats.empty(),
    ...facts,
    version: 1,
    updatedAtUtcMs: BED_NOW_MS,
    ...PolicyPassStamp.NONE,
  };
}

export type ClientListRead = 'list' | 'search' | 'record' | 'figures' | 'zone';

export type ClientListBedOptions = {
  readonly customers?: readonly Customer[];
  readonly stats?: readonly ClientStatsRecord[];
  /** The client card's flag; on unless told. */
  readonly card?: boolean;
};

export function clientListBed(options: ClientListBedOptions = {}) {
  let customers = options.customers ?? [];
  const failing = new Set<ClientListRead>();
  const asked = {
    /** Every page's starting point, in order. */
    pages: [] as (string | null)[],
    prefixes: [] as string[],
    records: [] as string[],
    figures: [] as (readonly string[])[],
  };
  const failure = () =>
    Result.err(RepositoryError.readFailed('customers', 'denied'));
  const shop = locationFixture();
  const zone = memoryLocationLoadPorts({
    locations: new Map([[shop.id, shop]]),
  });

  const providers: (Provider | EnvironmentProviders)[] = [
    provideFlags({ 'client.profile': options.card ?? true }),
    {
      provide: AUTH_SESSION_PORTS,
      useValue: { observePrincipal: () => of(Principal.anonymous()) },
    },
    {
      provide: READ_AS_SESSION_PORTS,
      useValue: { observeReadAs: () => of(null) },
    },
    ...provideTransloco({
      config: {
        availableLangs: ['bg', 'en'],
        defaultLang: 'bg',
        fallbackLang: 'bg',
        missingHandler: { logMissingKey: false },
      },
      loader: CatalogueLoader,
    }),
    {
      provide: CUSTOMER_LIST_PORTS,
      useValue: {
        pageCustomers: async (
          ...[after, limit]: Parameters<
            ReturnType<typeof memoryCustomerListPorts>['pageCustomers']
          >
        ) => {
          asked.pages.push(after?.customerId ?? null);
          return failing.has('list')
            ? failure()
            : memoryCustomerListPorts(customers).pageCustomers(after, limit);
        },
      },
    },
    {
      provide: CUSTOMER_SEARCH_PORTS,
      useValue: {
        searchCustomers: async (prefix: string, limit: number) => {
          asked.prefixes.push(prefix);
          return failing.has('search')
            ? failure()
            : memoryCustomerSearchPorts(customers).searchCustomers(
                prefix,
                limit,
              );
        },
      },
    },
    {
      provide: CUSTOMER_PORTS,
      useValue: {
        ...memoryCustomerPorts(customers),
        loadCustomer: async (id: CustomerId) => {
          asked.records.push(id);
          return failing.has('record')
            ? failure()
            : memoryCustomerPorts(customers).loadCustomer(id);
        },
      },
    },
    {
      provide: CLIENT_STATS_READ_PORTS,
      useValue: {
        ...memoryClientStatsReadPorts(),
        listClientStats: async (ids: readonly CustomerId[]) => {
          asked.figures.push(ids);
          return failing.has('figures')
            ? failure()
            : memoryClientStatsReadPorts({
                stats: options.stats ?? [],
              }).listClientStats(ids);
        },
      },
    },
    {
      provide: LOCATION_LOAD_PORTS,
      useValue: {
        loadLocation: async (id: Parameters<typeof zone.loadLocation>[0]) =>
          failing.has('zone') ? failure() : zone.loadLocation(id),
      },
    },
    {
      provide: DEFAULT_LOCATION_PORTS,
      useValue: memoryDefaultLocationPorts(shop.id),
    },
    { provide: CLOCK_PORTS, useValue: memoryClockPorts(BED_NOW_MS) },
    {
      provide: AUTH_DEPLOYMENT_PORTS,
      useValue: { authDeployment: { defaultCountry: 'BG' } },
    },
  ];

  return {
    providers,
    asked,
    /** A read fails from now on, or answers again. */
    fails: (read: ClientListRead, on = true): void => {
      if (on) failing.add(read);
      else failing.delete(read);
    },
    /** The shop's records change under the page. */
    holds: (next: readonly Customer[]): void => {
      customers = next;
    },
  };
}

/** Lets every pending read answer (real timers). */
export async function settled(): Promise<void> {
  for (let i = 0; i < 12; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
