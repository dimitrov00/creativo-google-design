import { describe, expect, it } from 'vitest';
import { ClientStats } from '@creativo/domains/customers/components';
import {
  E164,
  Email,
  type ShopNow,
} from '@creativo/domains/foundation/components';
import { PolicyPassStamp } from '@creativo/domains/governance/components';
import type {
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import {
  CustomerId,
  LocalDate,
  MinuteOfDay,
} from '@creativo/domains/foundation/primitives';
import { ClientQuerySystem } from '@creativo/domains/customers/records';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import {
  FIXTURE_TIME_ZONE,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { customerFixture } from '@creativo/domains/identity/testing';
import { clientListRows } from './client-list.presenter';
import type { ClientListWords } from './client-list.words';

const WORDS: ClientListWords = {
  visits: (count) => `${count} посещения`,
  noShows: (count) => `${count} неявявания`,
  never: 'Още няма посещения',
  last: (date) => `последно ${date}`,
  next: (when) => `час на ${when}`,
  found: (count) => `${count} намерени`,
};

/** Monday 28 September 2026, 12:40 at the shop. */
const NOW: ShopNow = ZonedTimeSystem.shopNow(
  utcMs('2026-09-28T12:40:00.000+03:00'),
  FIXTURE_TIME_ZONE,
);

const day = (raw: string) => unwrapOk(LocalDate.parse(raw));
const minute = (raw: number) => unwrapOk(MinuteOfDay.of(raw));

function customer(facts: Partial<Customer> = {}): Customer {
  return customerFixture({
    id: CustomerId.of('cus_maria'),
    displayName: 'Мария Иванова',
    phone: E164.of('+359888123456'),
    email: Email.of('maria@example.test'),
    ...facts,
  });
}

function figures(facts: Partial<ClientStats>): ClientStatsRecord {
  return {
    id: CustomerId.of('cus_maria'),
    customerId: CustomerId.of('cus_maria'),
    ...ClientStats.empty(),
    ...facts,
    version: 1,
    updatedAtUtcMs: utcMs('2026-09-28T09:00:00.000+03:00'),
    ...PolicyPassStamp.NONE,
  };
}

function row(
  stats: ClientStatsRecord | null | undefined,
  options: { typed?: string; now?: ShopNow | null; who?: Customer } = {},
) {
  const who = options.who ?? customer();
  const [only] = clientListRows({
    customers: [who],
    stats: stats === undefined ? new Map() : new Map([[who.id, stats]]),
    parsed: ClientQuerySystem.parse(options.typed ?? ''),
    callingCode: ClientQuerySystem.DEFAULT_CALLING_CODE,
    now: options.now === undefined ? NOW : options.now,
    locale: 'bg-BG',
    words: WORDS,
  });
  if (only === undefined) throw new Error('no row');
  return only;
}

const textOf = (runs: readonly { readonly text: string }[] | null) =>
  runs?.map((run) => run.text).join('') ?? null;
const hitOf = (
  runs: readonly { readonly text: string; readonly hit: boolean }[] | null,
) => runs?.filter((run) => run.hit).map((run) => run.text) ?? [];

describe('clientListRows — what a client’s row says', () => {
  it('says the visits, the last one, the next one and the no-shows, one fact each', () => {
    expect(
      row(
        figures({
          lifetimeVisitsCompleted: 12,
          lifetimeNoShows: 2,
          lastVisitLocalDate: day('2026-09-04'),
          nextVisitLocalDate: day('2026-10-02'),
          nextVisitStartMinutes: minute(600),
        }),
      ).facts,
    ).toEqual([
      '12 посещения',
      'последно 4.09',
      'час на 2.10, 10:00',
      '2 неявявания',
    ]);
  });

  it('adds the year to a last visit of another year', () => {
    expect(
      row(
        figures({
          lifetimeVisitsCompleted: 3,
          lastVisitLocalDate: day('2025-03-06'),
        }),
      ).facts[1],
    ).toMatch(/^последно 6\.03\.2025/);
  });

  it('says nobody came yet, with or without stored figures — and still says the hour they are booked for', () => {
    expect(row(null).facts).toEqual(['Още няма посещения']);
    expect(
      row(
        figures({
          nextVisitLocalDate: day('2026-09-28'),
          nextVisitStartMinutes: minute(13 * 60),
        }),
      ).facts,
    ).toEqual(['Още няма посещения', 'час на 28.09, 13:00']);
  });

  it('is silent about a next visit that has begun since the figures were written', () => {
    expect(
      row(
        figures({
          lifetimeVisitsCompleted: 1,
          nextVisitLocalDate: day('2026-09-28'),
          nextVisitStartMinutes: minute(12 * 60),
        }),
      ).facts,
    ).toEqual(['1 посещения']);
  });

  it('says nothing about visits it does not know: figures not read, or the shop’s day unknown', () => {
    expect(row(undefined).facts).toEqual([]);
    expect(row(null, { now: null }).facts).toEqual([]);
  });

  it('prints the number, and marks the typed run in it and in the name', () => {
    expect(textOf(row(null).contactRuns)).toBe('+359 88 812 3456');
    expect(hitOf(row(null, { typed: 'мар' }).nameRuns)).toEqual(['Мар']);
    expect(hitOf(row(null, { typed: '088 812' }).contactRuns).join('')).toBe(
      '359 88 812',
    );
  });

  it('prints the mail when the typing matched it, or when there is no number', () => {
    expect(textOf(row(null, { typed: 'maria@ex' }).contactRuns)).toBe(
      'maria@example.test',
    );
    expect(
      textOf(row(null, { who: customer({ phone: null }) }).contactRuns),
    ).toBe('maria@example.test');
    expect(
      row(null, { who: customer({ phone: null, email: null }) }).contactRuns,
    ).toBeNull();
  });
});
