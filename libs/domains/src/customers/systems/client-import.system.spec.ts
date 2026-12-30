import { describe, expect, it } from 'vitest';
import {
  ClientImportCall,
  CustomerOrigin,
} from '@creativo/domains/customers/components';
import { E164 } from '@creativo/domains/foundation/components';
import { CustomerId, UserId } from '@creativo/domains/foundation/primitives';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import { customerFixture } from '@creativo/domains/identity/testing';
import {
  FIXTURE_NOW_UTC_MS,
  deepFreeze,
  fixtureWalkInHash,
} from '@creativo/domains/contracts/testing';
import { ClientImportSystem as S } from './client-import.system';

describe('client import review', () => {
  it('only compares exact listed matches, deduplicating them without joining identities', () => {
    const contact = S.rowsOf('Ana,+359888000001,ana@example.test').at(
      0,
    )?.contact;
    if (!contact) throw new Error('Bad import fixture');
    const row = customerFixture({
      customerOrigin: CustomerOrigin.StaffWalkIn,
      displayName: 'Ana',
      searchName: 'ana',
      phone: contact.phone,
      email: null,
      userId: null,
    });
    const neighbour = { ...row, phone: E164.of('+359888000002') };
    const found = deepFreeze([row, neighbour, row]);
    const O = ClientImportCall.outcome;
    const read = () => S.review(contact, O.AddEmail, found);
    expect(read()).toEqual({ customers: [row], canAddEmail: true });
    expect(read()).toEqual(read());
    expect(found).toEqual([row, neighbour, row]);
    const linked = {
      ...row,
      id: CustomerId.of('other'),
      userId: UserId.of('account'),
    };
    for (const changed of [
      [linked],
      [row, linked],
      [{ ...row, displayName: 'Ben' }],
      [{ ...row, email: contact.email }],
      [{ ...row, customerOrigin: CustomerOrigin.Seed }],
      [],
    ])
      expect(S.review(contact, O.AddEmail, changed)?.canAddEmail).toBe(false);
    for (const outcome of [O.Ambiguous, O.Existing, O.Account]) {
      expect(S.review(contact, outcome, [row])?.canAddEmail).toBe(false);
    }
    for (const outcome of [O.Erased, O.Invalid, O.Create, O.Skipped]) {
      expect(S.review(contact, outcome, [row])).toBeNull();
    }
    expect(
      S.review(contact, O.AddEmail, [{ ...row, searchName: '' }]),
    ).toBeNull();
    expect(
      S.review(contact, O.AddEmail, [
        row,
        { ...row, ...ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS) },
      ]),
    ).toBeNull();
  });

  it('parses quoted CSV, normalizes contacts, and keeps spreadsheet columns intact', () => {
    const text =
      '\uFEFFname,phone,email\r\n"Petrova, ""Ana""",+359 888 000 001,ANA@example.test\r\n';
    const rows = deepFreeze(S.rowsOf(text));
    expect(rows.at(0)?.contact).toEqual({
      label: 'Petrova, "Ana"',
      phone: '+359888000001',
      email: 'ana@example.test',
    });
    expect(S.rowsOf('Ana\t\tana@example.test').at(0)?.contact?.email).toBe(
      'ana@example.test',
    );
    expect(S.rowsOf('Ana;+359888000001;').at(0)?.contact?.phone).toBe(
      '+359888000001',
    );
    expect(S.rowsOf('Име, телефон, имейл\nАна,,ana@example.test')).toEqual(
      S.rowsOf('Ана,,ana@example.test'),
    );
    const keys = S.keysOf(rows, fixtureWalkInHash);
    expect(keys.ids).toHaveLength(2);
    expect(S.keysOf(rows, fixtureWalkInHash)).toEqual(keys);
    expect(rows).toEqual(S.rowsOf(text));
  });

  it('rejects oversized batches whole, with no silent truncation', () => {
    const line = 'Ana,,ana@example.test\n';
    expect(S.rowsOf(line.repeat(ClientImportCall.MAX_ROWS))).toHaveLength(25);
    expect(S.rowsOf(line.repeat(ClientImportCall.MAX_ROWS + 1))).toEqual([]);
    expect(S.rowsOf('a'.repeat(ClientImportCall.MAX_CHARS + 1))).toEqual([]);
    for (const invalid of [
      'no columns',
      'Ana,123,',
      'Ana,,bad',
      '"Ana,,',
      'Ana,,',
      ',,ana@example.test',
    ]) {
      expect(S.rowsOf(invalid).at(0)?.contact).toBeNull();
    }
  });

  it('refuses fabricated decisions and malformed server replies', () => {
    expect(ClientImportCall.approvalsOf(['CREATED'])).toBeNull();
    expect(ClientImportCall.approvalsOf([null, 'ADD_EMAIL'])).toEqual([
      null,
      'ADD_EMAIL',
    ]);
    for (const outcomes of [
      [],
      ['MERGED'],
      null,
      new Array(26).fill('CREATE'),
    ]) {
      expect(ClientImportCall.decode({ outcomes }).ok).toBe(false);
    }
    expect(
      ClientImportCall.decode({ outcomes: ['CREATE', 'EXISTING'] }).ok,
    ).toBe(true);
  });
});
