import { describe, expect, it } from 'vitest';
import { UserId } from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import type { PolicyChoice } from '@creativo/domains/team/systems';
import { catalogueTranslate } from '../catalogue.spec-support';
import { IVAN } from '../team.fixtures.spec-support';
import { teamWordsOf } from '../team.words';
import {
  policyChoiceVm,
  policyPersonVm,
  policyReviewRulesVm,
  policyScope,
} from './staff-policy.presenter';

const { None, Own, All } = AccessScope;
const id = UserId.of('u-ivan');
const row: PolicyChoice = {
  staffCapability: StaffCapability.TimeOff,
  inherited: Own,
  compatible: true,
  options: [None, Own, All],
  selected: null,
  members: [{ id, inherited: Own, effective: Own }],
  byLevel: [],
};

describe('Staff policy editor', () => {
  for (const [locale, own, yes, defaultLabel] of [
    ['bg', 'Само своите', 'Да', 'По подразбиране'],
    ['en', 'Own only', 'Yes', 'Default'],
  ] as const) {
    const t = catalogueTranslate(locale);
    const words = teamWordsOf(t);
    const portraits = new Map([[IVAN.barberId, '/ivan.jpg']]);
    const person = policyPersonVm(
      id,
      IVAN,
      locale,
      portraits,
      words,
      'Unavailable',
    );
    const people = new Map([[id, person]]);
    it(`identifies the default on one choice for each scope in ${locale}`, () => {
      const vm = policyChoiceVm(row, people, words);
      expect(vm.options.map((option) => option.label)).toEqual([
        words.scopes.get(None),
        own,
        words.scopes.get(All),
      ]);
      expect(vm.options[1]).toMatchObject({
        description: defaultLabel,
        id: vm.chosen,
      });
      expect(vm.action?.id).toBe(Own);
      expect(policyScope(StaffCapability.Inventory, All, words)).toBe(yes);
      expect(person).toMatchObject({
        avatarSrc: '/ivan.jpg',
        name: IVAN.memberAccountName,
      });
    });
    it(`shows one Yes and one No for till corrections in ${locale}`, () => {
      const refunds = {
        ...row,
        staffCapability: StaffCapability.Refunds,
        inherited: All,
        options: [None, All],
      };
      for (const selected of [null, All, None]) {
        const vm = policyChoiceVm({ ...refunds, selected }, people, words);
        expect(vm.options.map((option) => option.label)).toEqual([
          words.scopes.get(None),
          yes,
        ]);
        expect(vm.options[1]?.description).toBe(defaultLabel);
        expect(
          vm.options.filter((option) => option.id === vm.chosen),
        ).toHaveLength(1);
        expect(vm.options[1]?.id).toBe(selected === All ? All : 'inherit');
        expect(vm.action?.id).toBe(
          selected === All ? 'inherit' : selected === null ? All : undefined,
        );
        if (selected === None) expect(vm.hint).toBe(defaultLabel + ' · ' + yes);
      }
    });
    it(`supports resetting a scope no longer assignable in ${locale}`, () => {
      const limited = { ...row, options: [None, All] };
      const vm = policyChoiceVm(limited, people, words);
      expect(vm.action).toBeNull();
      expect(vm.options.find((item) => item.id === vm.chosen)?.label).toBe(own);
      const old = policyChoiceVm(
        { ...limited, selected: Own, compatible: false },
        people,
        words,
      );
      expect(old.options.filter((item) => item.label === own)).toHaveLength(1);
      expect(old.action?.id).toBe('inherit');
    });
    it(`keeps the inherited and overridden details on a single person in ${locale}`, () => {
      const cleared = policyChoiceVm(
        { ...row, inherited: null },
        people,
        words,
      );
      const overridden = policyChoiceVm(
        {
          ...row,
          staffCapability: StaffCapability.Analytics,
          selected: All,
          members: [{ id, inherited: None, effective: None }],
        },
        people,
        words,
      );
      const rules = policyReviewRulesVm([cleared, overridden]);
      expect([...rules.keys()]).toEqual([id]);
      expect(rules.get(id)).toEqual([
        { key: cleared.key, label: cleared.label, scope: own },
        {
          key: overridden.key,
          label: overridden.label,
          scope: words.scopes.get(None),
        },
      ]);
      expect(policyReviewRulesVm([]).size).toBe(0);
    });
    it(`explains mixed and unassigned access and conflicting exceptions in ${locale}`, () => {
      const mixed = { ...row, inherited: null };
      expect(policyChoiceVm(mixed, people, words).breakdown).toEqual([
        { person, scope: own },
      ]);
      const empty = {
        ...mixed,
        members: [],
        byLevel: [{ level: Role.Barber, scope: Own }],
      };
      expect(
        policyChoiceVm(empty, people, words).options[0]?.description,
      ).toContain(own);
      const conflict = {
        ...row,
        selected: All,
        members: [{ id, inherited: None, effective: None }],
      };
      expect(policyChoiceVm(conflict, people, words).exceptions).toEqual([
        { person, scope: words.scopes.get(None) },
      ]);
    });
  }
});
