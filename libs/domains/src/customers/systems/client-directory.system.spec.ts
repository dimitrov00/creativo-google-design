import { describe, expect, it } from 'vitest';
import {
  CustomerOrigin,
  CustomerPhotoConsent,
} from '@creativo/domains/customers/components';
import {
  E164,
  ShopNow,
  WallTime,
} from '@creativo/domains/foundation/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { WriteProvenance } from '@creativo/domains/contracts/components';
import type { Customer } from '@creativo/domains/customers/entities';
import {
  CustomerId,
  LocalDate,
  MinuteOfDay,
} from '@creativo/domains/foundation/primitives';
import {
  deepFreeze,
  unwrapOk,
  utcMs,
} from '@creativo/domains/contracts/testing';
import { ClientDirectorySystem } from './client-directory.system';
import { ClientQuerySystem } from './client-query.system';
import { SearchFieldsSystem } from './search-fields.system';

const CC = ClientQuerySystem.DEFAULT_CALLING_CODE;

function record(id: string, name: string, rawPhone: string | null): Customer {
  const phone = rawPhone === null ? null : E164.of(rawPhone);
  return {
    id: CustomerId.of(id),
    userId: null,
    displayName: name,
    phone,
    email: null,
    ...SearchFieldsSystem.searchFields(name, null, phone, null),
    createdAtUtcMs: utcMs('2026-09-28T09:00:00.000+03:00'),
    customerOrigin: CustomerOrigin.StaffWalkIn,
    ...WriteProvenance.NONE,
    ...ErasureLifecycle.none(),
    ...CustomerPhotoConsent.NONE,
  };
}

const MARIA_I = record('cus_1', 'Мария Иванова', '+359888123456');
const MARIA_P = record('cus_2', 'Мария Петрова', '+359887654321');
const IVAN = record('cus_3', 'Иван Маринов', null);

describe('ClientDirectorySystem.matches — a search’s answers, as the list prints them', () => {
  const matches = (found: readonly Customer[], typed: string) =>
    ClientDirectorySystem.matches(
      found,
      ClientQuerySystem.parse(typed),
      CC,
    ).map((customer) => customer.id);

  it('keeps only whom EVERY typed word fits: the index matched one of them', () => {
    expect(matches([MARIA_I, MARIA_P, IVAN], 'мария ив')).toEqual(['cus_1']);
  });

  it('finds a number however it was dialled, and lists its client once', () => {
    expect(matches([MARIA_I, MARIA_P, MARIA_I], '088 812 34')).toEqual([
      'cus_1',
    ]);
  });

  it('answers nobody when nothing fits, and nobody for nobody', () => {
    expect(matches([IVAN], 'мария')).toEqual([]);
    expect(matches([], 'мария')).toEqual([]);
  });

  it('is pure: the same answer twice, its input unchanged', () => {
    const found = deepFreeze([MARIA_P, MARIA_I]);
    const parsed = deepFreeze(ClientQuerySystem.parse('мария'));
    expect(ClientDirectorySystem.matches(found, parsed, CC)).toEqual(
      ClientDirectorySystem.matches(found, parsed, CC),
    );
  });
});

describe('ClientDirectorySystem.isListed — who an address may open', () => {
  it('lists a record with a name to be filed under, and not an erased one', () => {
    expect(ClientDirectorySystem.isListed(MARIA_I)).toBe(true);
    expect(ClientDirectorySystem.isListed({ searchName: '' })).toBe(false);
  });
});

describe('ClientDirectorySystem.nextVisitAhead — a stored next visit, against the shop’s now', () => {
  const DAY = unwrapOk(LocalDate.parse('2026-12-28'));
  const at = (minute: number) => unwrapOk(MinuteOfDay.of(minute));
  const now = (minute: number, day = DAY): ShopNow =>
    ShopNow.of(day, at(minute), utcMs('2026-12-28T08:00:00Z'));
  const TEN = { nextVisitLocalDate: DAY, nextVisitStartMinutes: at(600) };

  it('is the visit’s start until the minute it begins', () => {
    expect(ClientDirectorySystem.nextVisitAhead(TEN, now(599))).toEqual(
      WallTime.of(DAY, at(600)),
    );
    expect(ClientDirectorySystem.nextVisitAhead(TEN, now(600))).toBeNull();
  });

  it('is nothing once its day is over, though the figures were never written again', () => {
    expect(
      ClientDirectorySystem.nextVisitAhead(
        TEN,
        now(0, unwrapOk(LocalDate.parse('2026-12-29'))),
      ),
    ).toBeNull();
  });

  it('is nothing for a client with no visit booked', () => {
    expect(
      ClientDirectorySystem.nextVisitAhead(
        { nextVisitLocalDate: null, nextVisitStartMinutes: null },
        now(0),
      ),
    ).toBeNull();
  });
});
