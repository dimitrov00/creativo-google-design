import { describe, expect, it } from 'vitest';
import {
  BookingPolicy,
  type BookingCart,
} from '@creativo/domains/booking/components';
import { type DocBody, WriteOp } from '@creativo/domains/contracts/components';
import {
  DayWindows,
  LocationStatus,
} from '@creativo/domains/scheduling/components';
import { MinuteRange } from '@creativo/domains/foundation/components';
import { ServiceStatus } from '@creativo/domains/catalog/components';
import {
  WaitlistLifecycle,
  type WaitlistCall,
} from '@creativo/domains/waitlist/components';
import {
  BarberId,
  CartLineId,
  LocationId,
  Result,
  SeatKeyText,
  ServiceId,
  ServiceVariantId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import { WaitlistStatus } from '@creativo/domains/waitlist/primitives';
import { BookingErrorCode } from '@creativo/domains/booking/errors';
import { RepositoryError } from '@creativo/domains/contracts/errors';
import { WaitlistError } from '@creativo/domains/waitlist/errors';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import type { CatalogSnapshot } from '@creativo/domains/catalog/ports';
import type { CommitPlan } from '@creativo/domains/contracts/ports';
import { WaitlistSystem } from '@creativo/domains/waitlist/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  endMinute,
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
  FIXTURE_TIME_ZONE,
  fixtureHash,
  localDate,
  memoryStore,
  memoryTxPorts,
  minute,
  recordingTelemetry,
  unwrapOk,
} from '@creativo/domains/contracts/testing';
import {
  locationFixture,
  serviceFixture,
  FIXTURE_TERMS,
} from '@creativo/domains/booking/testing';
import { memoryDefaultLocationPorts } from '@creativo/domains/catalog/testing';
import {
  requestWaitlist,
  waitlistRequestIdOf,
} from './request-waitlist.pipeline';

/*
 * The waitlist's door (`request-waitlist.ts`, `decide-waitlist.ts`): it
 * refuses now what the commit refuses at every time, reads the catalogue
 * only for a caller who can be notified and a cart inside the read bound,
 * and records ONE deterministic `Create` — `wl_` + the digest of what the
 * request means. The door's own rules are `WaitlistSystem`'s and
 * `PartyAdmissionSystem`'s specs; this one asserts the reads, the refusals
 * as they leave, and the plan that reached the commit.
 */

const CUT = FIXTURE_IDS.service;
const RETIRED = ServiceId.of('svc-retired');
const COLOUR = ServiceId.of('svc-colour');
const NORTH_CUT = ServiceId.of('svc-north-cut');
const CENTRE = FIXTURE_IDS.location;
const HIDDEN = LocationId.of('loc-hidden');
const NORTH = LocationId.of('loc-north');
const DAY = localDate('2026-09-30');
const LONDON = (() => {
  const zone = ZonedTimeSystem.checkZone('Europe/London');
  if (!zone.ok) throw new Error('a broken fixture zone');
  return zone.value;
})();

const CATALOG: ReadonlyMap<string, Service> = new Map([
  [CUT, serviceFixture({ offerings: [] })],
  [
    NORTH_CUT,
    serviceFixture({
      id: NORTH_CUT,
      offerings: [],
      locationIds: [LocationId.of('loc-north')],
    }),
  ],
  [
    RETIRED,
    serviceFixture({ id: RETIRED, serviceStatus: ServiceStatus.Archived }),
  ],
  [
    COLOUR,
    serviceFixture({
      id: COLOUR,
      offerings: [],
      variants: [
        {
          variantId: ServiceVariantId.of('short'),
          variantIcon: null,
          name: { bg: 'Къса', en: 'Short' },
          ...FIXTURE_TERMS,
        },
      ],
    }),
  ],
]);
const SHOPS: ReadonlyMap<string, ShopLocation> = new Map([
  [CENTRE, locationFixture()],
  [
    HIDDEN,
    locationFixture({ id: HIDDEN, locationStatus: LocationStatus.Hidden }),
  ],
  [NORTH, locationFixture({ id: NORTH, timeZone: LONDON })],
]);

/**
 * The shop's clock (Law 7.2): the named shop's zone, else the default
 * location's — the centre, on `FIXTURE_TIME_ZONE` (F-4).
 */
const ZONE_PORTS = {
  loadLocation: async (id: LocationId) => Result.ok(SHOPS.get(id) ?? null),
  ...memoryDefaultLocationPorts(CENTRE),
};

/** One seat per service, the first the booker's own. */
function cartOf(...serviceIds: readonly string[]): BookingCart {
  return {
    cartSeats: serviceIds.map((serviceId, index) => {
      const seatKey = SeatKeyText.of(index === 0 ? 'self' : `guest-${index}`);
      return {
        seatKey,
        lines: [
          {
            lineId: CartLineId.of(`line-${index}`),
            seatKey,
            serviceId: ServiceId.of(serviceId),
            variantId: null,
            barberId: null,
            locationId: null,
          },
        ],
      };
    }),
    cartNextSequence: serviceIds.length,
  };
}

function askOf(
  cart: WaitlistCall.CartInput,
  locationId: string | null = CENTRE,
): WaitlistCall.Input {
  return {
    priorWithdrawals: 0,
    locationId,
    days: [
      { localDate: DAY, windows: [{ startMinutes: 600, endMinutes: 720 }] },
    ],
    cart,
  };
}

function rig(
  options: {
    readonly stored?: readonly {
      readonly path: readonly string[];
      readonly body: DocBody;
    }[];
    readonly commit?: CommitPlan;
  } = {},
) {
  const store = memoryStore(options.stored ?? []);
  const tx = memoryTxPorts(store, { hash: fixtureHash });
  const reads: {
    readonly serviceIds: readonly ServiceId[];
    readonly locationId: LocationId | null;
  }[] = [];
  const run = requestWaitlist({
    ...tx,
    ...(options.commit === undefined ? {} : { commit: options.commit }),
    ...recordingTelemetry(),
    ...ZONE_PORTS,
    loadPolicy: async () => Result.ok(BookingPolicy.DEFAULT),
    loadCatalog: async (serviceIds, locationId) => {
      reads.push({ serviceIds, locationId });
      const snapshot: CatalogSnapshot = {
        services: serviceIds.map((id) => CATALOG.get(id) ?? null),
        location: locationId === null ? null : (SHOPS.get(locationId) ?? null),
      };
      return Result.ok(snapshot);
    },
  });
  return { store, tx, reads, run };
}

const owner = FIXTURE_IDS.client;
const command = (ask: WaitlistCall.Input) => ({ ownerUserId: owner, ask });

/** The stored request a decided ask leaves, built by hand. */
function storedRequest(
  cart: BookingCart,
  locationId: LocationId | null,
): Omit<WaitlistRequest, 'id'> {
  return {
    ownerUserId: owner,
    locationId,
    cartSeats: cart.cartSeats,
    cartNextSequence: cart.cartNextSequence,
    flexibleDays: [
      DayWindows.of(DAY, [MinuteRange.of(minute(600), endMinute(720))]),
    ],
    localDates: [DAY],
    ...WaitlistLifecycle.open(FIXTURE_NOW_UTC_MS),
    createdAtUtcMs: FIXTURE_NOW_UTC_MS,
    offerLocationId: null,
    offerLocalDate: null,
    offerExpiresAtUtcMs: null,
    offerSeats: [],
    utcEpochMs: ZonedTimeSystem.startOfLocalDay(DAY, FIXTURE_TIME_ZONE),
  };
}

describe('requestWaitlist — the party, admitted as the commit admits it', () => {
  it('records a request the commit could book: one Create under its deterministic id, read first in the transaction', async () => {
    const cart = cartOf(CUT);
    const { tx, run } = rig();
    const answer = await run(command(askOf(cart)));
    const body = storedRequest(cart, CENTRE);
    const id = waitlistRequestIdOf(body, fixtureHash);
    expect(answer).toEqual({ ok: true, value: { requestId: id } });
    // The callable answers this value as it is (Law 5 — no wire encoder):
    // exactly these keys, in this order, byte for byte on the wire.
    expect(Object.keys(unwrapOk(answer))).toEqual(['requestId']);
    expect(id).toBe(
      `wl_${fixtureHash(WaitlistSystem.idBasis(body)).slice(0, 40)}`,
    );
    expect(tx.plans).toEqual([
      [WriteOp.create([Collections.WaitlistRequests, id], body)],
    ]);
    expect(tx.transactions[0]?.reads).toEqual([
      [Collections.WaitlistRequests, id],
    ]);
  });

  it.each([
    ['a retired service', RETIRED, BookingErrorCode.UnknownService],
    ['an unknown service', 'svc-nope', BookingErrorCode.UnknownService],
    [
      'a service with variants and none chosen',
      COLOUR,
      BookingErrorCode.InvalidInput,
    ],
    [
      'a service id that names no document',
      'services/../x',
      BookingErrorCode.UnknownService,
    ],
  ])(
    'refuses %s with the commit’s own code, and records nothing',
    async (_what, serviceId, code) => {
      const { tx, run } = rig();
      const answer = await run(command(askOf(cartOf(serviceId))));
      expect(answer).toEqual({
        ok: false,
        error: WaitlistError.invalidRequest(code),
      });
      expect(tx.transactions).toEqual([]);
    },
  );
});

describe('requestWaitlist — a crafted cart costs the shop no reads', () => {
  const cap = BookingPolicy.DEFAULT.maxPartySize;

  it('refuses a party past the cap as the commit does, without reading the catalogue', async () => {
    const { reads, run } = rig();
    const answer = await run(
      command(askOf(cartOf(...Array.from({ length: cap + 1 }, () => CUT)))),
    );
    expect(answer).toEqual({
      ok: false,
      error: WaitlistError.invalidRequest(BookingErrorCode.PartyTooLarge),
    });
    // The shop is still read; no service is.
    expect(reads).toEqual([{ serviceIds: [], locationId: CENTRE }]);
  });

  it('refuses a cart naming more services than the party could ask for, without reading a service', async () => {
    const lines = Array.from(
      { length: WaitlistSystem.MAX_SERVICES_PER_PERSON * cap + 1 },
      (_, index) => ({
        lineId: CartLineId.of(`line-${index}`),
        seatKey: SeatKeyText.of('self'),
        serviceId: ServiceId.of(`svc-${index}`),
        variantId: null,
        barberId: null,
        locationId: null,
      }),
    );
    const { tx, reads, run } = rig();
    const answer = await run(
      command(
        askOf({
          cartSeats: [{ seatKey: SeatKeyText.of('self'), lines }],
          cartNextSequence: 1,
        }),
      ),
    );
    expect(answer.ok).toBe(false);
    expect(reads).toEqual([{ serviceIds: [], locationId: CENTRE }]);
    expect(tx.transactions).toEqual([]);
  });

  it('reads each named service once, inside the bounds, in one read', async () => {
    const { reads, run } = rig();
    await run(command(askOf(cartOf(CUT, CUT, 'svc-nope'))));
    expect(reads).toEqual([
      { serviceIds: [CUT, ServiceId.of('svc-nope')], locationId: CENTRE },
    ]);
  });
});

/*
 * Pass E, E-4: the cart as the wire sends it — every id a raw string — is
 * judged inside the door, in the door's own order. Today's answers on the
 * raw edge cases, pinned through the whole sandwich.
 */

/** A cart line as the wire reads it: every id as sent. */
type SentLine = {
  readonly lineId: string;
  readonly serviceId: string;
  readonly variantId: string | null;
  readonly barberId: string | null;
  readonly locationId: string | null;
};

const sentLine = (overrides: Partial<SentLine> = {}): SentLine => ({
  lineId: 'line-0',
  serviceId: CUT,
  variantId: null,
  barberId: null,
  locationId: null,
  ...overrides,
});

/** One seat's cart, as the wire sends it — raw strings, no brand. */
function sentCart(
  seatKey: string,
  lines: readonly SentLine[],
  cartNextSequence: number = lines.length,
): WaitlistCall.CartInput {
  return { cartSeats: [{ seatKey, lines }], cartNextSequence };
}

/** The cart a recorded request stores — each id branded as sent, the seat's key on every line. */
function storedCart(
  seatKey: string,
  lines: readonly SentLine[],
  cartNextSequence: number = lines.length,
): BookingCart {
  const key = SeatKeyText.of(seatKey);
  return {
    cartSeats: [
      {
        seatKey: key,
        lines: lines.map((line) => ({
          lineId: CartLineId.of(line.lineId),
          seatKey: key,
          serviceId: ServiceId.of(line.serviceId),
          variantId:
            line.variantId === null
              ? null
              : ServiceVariantId.of(line.variantId),
          barberId: line.barberId === null ? null : BarberId.of(line.barberId),
          locationId:
            line.locationId === null ? null : LocationId.of(line.locationId),
        })),
      },
    ],
    cartNextSequence,
  };
}

describe('requestWaitlist — the raw cart, judged in the door’s own order (pass E, E-4)', () => {
  it.each([
    [
      'ids holding `/`',
      'self/1',
      sentLine({
        lineId: 'line/0',
        barberId: 'barbers/ivan',
        locationId: 'loc/x',
      }),
    ],
    ['an empty seat key', '', sentLine()],
    ['a blank seat key', '   ', sentLine()],
    ['a blank line shop', 'self', sentLine({ locationId: '  ' })],
  ] as const)(
    'records %s exactly as sent, under the id of what was sent',
    async (_what, seatKey, line) => {
      const { tx, reads, run } = rig();
      const answer = await run(command(askOf(sentCart(seatKey, [line]))));
      const body = storedRequest(storedCart(seatKey, [line]), CENTRE);
      const id = waitlistRequestIdOf(body, fixtureHash);
      expect(answer).toEqual({ ok: true, value: { requestId: id } });
      expect(reads).toEqual([{ serviceIds: [CUT], locationId: CENTRE }]);
      expect(tx.plans).toEqual([
        [WriteOp.create([Collections.WaitlistRequests, id], body)],
      ]);
    },
  );

  it.each([
    ['an empty line id', sentLine({ lineId: '' }), 1],
    ['a blank line id', sentLine({ lineId: '   ' }), 1],
    ['a line counter that is a fraction', sentLine(), 1.5],
    ['a line counter that is no number', sentLine(), Number.NaN],
  ] as const)(
    'refuses %s as `cart` after reading the catalogue, and records nothing',
    async (_what, line, sequence) => {
      const { tx, reads, run } = rig();
      const answer = await run(
        command(askOf(sentCart('self', [line], sequence))),
      );
      expect(answer).toEqual({
        ok: false,
        error: WaitlistError.invalidRequest('cart'),
      });
      expect(reads).toEqual([{ serviceIds: [CUT], locationId: CENTRE }]);
      expect(tx.transactions).toEqual([]);
    },
  );

  it('refuses a blank line id before the commit’s own refusal of its service', async () => {
    const { tx, run } = rig();
    const answer = await run(
      command(
        askOf(sentCart('self', [sentLine({ lineId: '', serviceId: RETIRED })])),
      ),
    );
    expect(answer).toEqual({
      ok: false,
      error: WaitlistError.invalidRequest('cart'),
    });
    expect(tx.transactions).toEqual([]);
  });

  it('refuses a blank line id past the read bound as `cart`, reading no service', async () => {
    const cap = BookingPolicy.DEFAULT.maxPartySize;
    const lines = Array.from(
      { length: WaitlistSystem.MAX_SERVICES_PER_PERSON * cap + 1 },
      (_, index) =>
        sentLine({
          lineId: index === 0 ? '' : `line-${index}`,
          serviceId: `svc-${index}`,
        }),
    );
    const { tx, reads, run } = rig();
    const answer = await run(command(askOf(sentCart('self', lines))));
    expect(answer).toEqual({
      ok: false,
      error: WaitlistError.invalidRequest('cart'),
    });
    expect(reads).toEqual([{ serviceIds: [], locationId: CENTRE }]);
    expect(tx.transactions).toEqual([]);
  });
});

describe('requestWaitlist — the shop it names, as the commit reads it', () => {
  it.each([
    ['a shop that does not exist', 'loc-nowhere'],
    ['a shop taken off the public surface', HIDDEN],
    ['an id that names no document', 'locations/../x'],
    ['a blank id', '  '],
  ])(
    'refuses %s as the stable field `locationId`, and records nothing',
    async (_what, locationId) => {
      const { tx, run } = rig();
      const answer = await run(command(askOf(cartOf(CUT), locationId)));
      expect(answer).toEqual({
        ok: false,
        error: WaitlistError.invalidRequest('locationId'),
      });
      expect(tx.transactions).toEqual([]);
    },
  );

  it('records a request for any shop — none named, none read, on the default location’s clock (F-4)', async () => {
    const cart = cartOf(CUT);
    const { tx, reads, run } = rig();
    await run(command(askOf(cart, null)));
    expect(reads).toEqual([{ serviceIds: [CUT], locationId: null }]);
    const body = storedRequest(cart, null);
    expect(tx.plans).toEqual([
      [
        WriteOp.create(
          [
            Collections.WaitlistRequests,
            waitlistRequestIdOf(body, fixtureHash),
          ],
          body,
        ),
      ],
    ]);
  });

  it('refuses a visitor who is not signed in before reading anything', async () => {
    const { tx, reads, run } = rig();
    const answer = await run({
      ...command(askOf(cartOf(CUT))),
      ownerUserId: null,
    });
    expect(answer).toEqual({
      ok: false,
      error: WaitlistError.unauthenticated(),
    });
    expect(reads).toEqual([]);
    expect(tx.transactions).toEqual([]);
  });
});

describe('requestWaitlist — one request per meaning', () => {
  it('collapses two phrasings of one ask onto one id', async () => {
    const { run } = rig();
    const once = await run(command(askOf(cartOf(CUT))));
    const again = await rig().run(
      command({
        ...askOf(cartOf(CUT)),
        days: [
          {
            localDate: DAY,
            windows: [
              { startMinutes: 660, endMinutes: 720 },
              { startMinutes: 600, endMinutes: 660 },
            ],
          },
        ],
      }),
    );
    expect(once.ok && again.ok && once.value.requestId).toBe(
      again.ok && again.value.requestId,
    );
  });

  it('refuses a request already watched — read in the transaction — and writes nothing', async () => {
    const cart = cartOf(CUT);
    const body = storedRequest(cart, CENTRE);
    const id = waitlistRequestIdOf(body, fixtureHash);
    const { tx, run } = rig({
      stored: [{ path: [Collections.WaitlistRequests, id], body }],
    });
    const answer = await run(command(askOf(cart)));
    expect(answer).toEqual({
      ok: false,
      error: WaitlistError.alreadyWatching(),
    });
    expect(tx.plans).toEqual([]);
  });

  it('reads a lost create race as the same refusal', async () => {
    const { run } = rig({
      commit: async () =>
        Result.err(
          RepositoryError.alreadyExists(
            `${Collections.WaitlistRequests}/${WaitlistRequestId.of('wl_x')}`,
          ),
        ),
    });
    const answer = await run(command(askOf(cartOf(CUT))));
    expect(answer).toEqual({
      ok: false,
      error: WaitlistError.alreadyWatching(),
    });
  });

  it('only opens a fresh request after a real withdrawal, once per withdrawal', async () => {
    const cart = cartOf(CUT);
    const body = storedRequest(cart, CENTRE);
    const id = waitlistRequestIdOf(body, fixtureHash);
    const path = [Collections.WaitlistRequests, id];
    const retry = command({ ...askOf(cart), priorWithdrawals: 1 });
    const { run, tx } = rig({
      stored: [
        { path, body: { ...body, waitlistStatus: WaitlistStatus.Cancelled } },
      ],
    });
    const reopened = unwrapOk(await run(retry));
    expect(reopened.requestId).not.toBe(id);
    expect(tx.plans[0]).toEqual([
      WriteOp.create([Collections.WaitlistRequests, reopened.requestId], body),
    ]);
    expect(await run(retry)).toEqual(
      Result.err(WaitlistError.alreadyWatching()),
    );
    expect((await run(command(askOf(cart)))).ok).toBe(false);
    expect(
      (await run(command({ ...askOf(cart), priorWithdrawals: 2 }))).ok,
    ).toBe(false);
    expect(tx.plans).toHaveLength(1);
    for (const waitlistStatus of [
      WaitlistStatus.Open,
      WaitlistStatus.Matched,
      WaitlistStatus.Booked,
    ]) {
      const live = rig({
        stored: [{ path, body: { ...body, waitlistStatus } }],
      });
      expect((await live.run(retry)).ok).toBe(false);
      expect(live.tx.plans).toEqual([]);
    }
    expect((await rig().run(retry)).ok).toBe(false);
    expect(
      (await rig().run(command({ ...askOf(cart), priorWithdrawals: -1 }))).ok,
    ).toBe(false);
  });

  it('answers a policy it cannot read, reading nothing else', async () => {
    const failure = RepositoryError.readFailed(
      'settings/bookingPolicy',
      'unavailable',
    );
    const tx = memoryTxPorts(memoryStore());
    const run = requestWaitlist({
      ...tx,
      ...recordingTelemetry(),
      ...ZONE_PORTS,
      loadPolicy: async () => Result.err(failure),
      loadCatalog: async () => {
        throw new Error('the catalogue must not be read');
      },
    });
    expect(await run(command(askOf(cartOf(CUT))))).toEqual({
      ok: false,
      error: failure,
    });
  });

  it('places the request’s first instant on the named shop’s clock (Law 7.2)', async () => {
    const cart = cartOf(NORTH_CUT);
    const { tx, run } = rig();
    const answer = await run(command(askOf(cart, NORTH)));
    expect(answer.ok).toBe(true);
    const body = {
      ...storedRequest(cart, NORTH),
      utcEpochMs: ZonedTimeSystem.startOfLocalDay(DAY, LONDON),
    };
    expect(tx.plans).toEqual([
      [
        WriteOp.create(
          [
            Collections.WaitlistRequests,
            waitlistRequestIdOf(body, fixtureHash),
          ],
          body,
        ),
      ],
    ]);
  });

  it('answers a zone it cannot read as its store failure, writing nothing (4A-2 (e))', async () => {
    const failed = RepositoryError.readFailed('locations/loc-center', 'down');
    const tx = memoryTxPorts(memoryStore());
    const run = requestWaitlist({
      ...tx,
      ...recordingTelemetry(),
      ...memoryDefaultLocationPorts(CENTRE),
      loadLocation: async () => Result.err(failed),
      loadPolicy: async () => Result.ok(BookingPolicy.DEFAULT),
      loadCatalog: async () => {
        throw new Error('the catalogue must not be read');
      },
    });
    expect(await run(command(askOf(cartOf(CUT))))).toEqual(Result.err(failed));
    expect(tx.transactions).toEqual([]);
  });
});
