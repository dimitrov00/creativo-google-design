import { describe, expect, it } from 'vitest';
import { E164, Email } from '@creativo/domains/foundation/components';
import {
  CustomerId,
  DraftPersonKey,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { customerFixture } from '@creativo/domains/identity/testing';
import { SHOP_CATALOG } from '../testing/client-card.fixtures';
import {
  clientCardSubjectOf,
  clientCardWithoutVisit,
} from './client-card-without-visit';

describe('clientCardSubjectOf — a client record as the card’s person', () => {
  it('is an account under its uid, reached on the record’s own number and mail', () => {
    const customer = customerFixture({
      id: CustomerId.of('cus_maria'),
      userId: UserId.of('uid_maria'),
      displayName: 'Мария Иванова',
      phone: E164.of('+359888123456'),
      email: Email.of('maria@example.test'),
    });
    expect(clientCardSubjectOf(customer)).toEqual({
      id: DraftPersonKey.account(UserId.of('uid_maria')),
      userId: UserId.of('uid_maria'),
      customerId: CustomerId.of('cus_maria'),
      label: 'Мария Иванова',
      phone: '+359 88 812 3456',
      phoneHref: '+359888123456',
      email: 'maria@example.test',
      avatarSrc: null,
    });
  });

  it('is a walk-in under the record’s own id, with nothing to call when there is no number', () => {
    const walkIn = customerFixture({
      id: CustomerId.of('cus_boris'),
      userId: null,
      displayName: 'Борис',
      phone: null,
      email: null,
    });
    expect(clientCardSubjectOf(walkIn)).toMatchObject({
      id: DraftPersonKey.guest(CustomerId.of('cus_boris')),
      userId: null,
      customerId: CustomerId.of('cus_boris'),
      phone: null,
      phoneHref: null,
      email: null,
    });
  });
});

describe('clientCardWithoutVisit — the card with no visit behind it', () => {
  it('names no visit, nobody’s chair and no bill, so there is nothing on it to write to', () => {
    expect(clientCardWithoutVisit(null, SHOP_CATALOG)).toMatchObject({
      appointmentId: null,
      isOwner: false,
      gone: true,
      pinned: true,
      start: null,
      legs: [],
      grants: [],
      grantsOnBill: [],
    });
  });
});
