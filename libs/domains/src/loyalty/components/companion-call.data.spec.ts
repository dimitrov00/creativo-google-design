import { describe, expect, it } from 'vitest';
import { FIXTURE_IDS, unwrapOk } from '@creativo/domains/contracts/testing';
import { CompanionAction, CompanionCall } from './companion-call.data';
import { CompanionMode, CompanionStyle } from './companion-settings.data';
import { CompanionAnswer } from './companion-answer.data';

const publish = {
  companionAction: CompanionAction.Publish,
  version: 0,
  companionMode: CompanionMode.Automatic,
  fixedStyle: CompanionStyle.Awake,
  awake: 1,
  styled: 2,
  dapper: 3,
  golden: 1_000_000,
} as const;
const inspect = { companionAction: CompanionAction.Inspect };
const current = {
  companionAction: CompanionAction.Current,
  customerId: FIXTURE_IDS.customer,
};

describe('companion wire contract', () => {
  it('accepts each action and the standard operation id envelope', () => {
    for (const action of [publish, inspect, current]) {
      expect(CompanionCall.is(action)).toBe(true);
      expect(
        CompanionCall.is({ ...action, operationId: 'pip-example-001' }),
      ).toBe(true);
      expect(
        CompanionCall.is({ ...action, callerUserId: FIXTURE_IDS.client }),
      ).toBe(false);
      expect(CompanionCall.is({ ...action, callerRoles: [] })).toBe(false);
    }
    expect(CompanionCall.is(null)).toBe(false);
    expect(CompanionCall.is({ ...current, customerId: '' })).toBe(false);
    expect(CompanionCall.is({ ...current, lifetimeEarned: 1000 })).toBe(false);
    expect(CompanionCall.is({ ...inspect, version: 0 })).toBe(false);
  });

  it('requires all four strictly increasing positive integers in every mode', () => {
    for (const companionMode of Object.values(CompanionMode)) {
      expect(CompanionCall.is({ ...publish, companionMode })).toBe(true);
      for (const changes of [
        { awake: 0 },
        { awake: -1 },
        { styled: 1 },
        { styled: 1.5 },
        { dapper: 2 },
        { dapper: 1 },
        { golden: 3 },
        { golden: 1_000_001 },
        { golden: Number.NaN },
        { golden: Infinity },
        { golden: '1000' },
        { awake: undefined },
        { version: -1 },
        { version: Number.MAX_SAFE_INTEGER },
        { fixedStyle: 'AWAKE_LATER' },
        { companionMode: 'DYNAMIC' },
      ]) {
        expect(
          CompanionCall.is({ ...publish, companionMode, ...changes }),
        ).toBe(false);
      }
    }
  });

  it('validates editor replies and forbids additional fields on client answers', () => {
    const saved = { ...publish, version: 1 };
    expect(unwrapOk(CompanionAnswer.decode(saved))).toEqual(saved);
    expect(
      CompanionAnswer.decode({ ...saved, companionAction: 'OTHER' }).ok,
    ).toBe(false);
    expect(CompanionAnswer.decode({ ...saved, dapper: saved.styled }).ok).toBe(
      false,
    );
    expect(CompanionAnswer.decode({ ...inspect, version: 0 }).ok).toBe(false);
    expect(CompanionAnswer.decode(null).ok).toBe(false);
    expect(CompanionAnswer.decode(publish).ok).toBe(false);
    expect(
      CompanionAnswer.decode({ ...saved, publishedBy: FIXTURE_IDS.client }).ok,
    ).toBe(false);
    for (const companionStyle of [null, ...Object.values(CompanionStyle)]) {
      const row = { companionAction: CompanionAction.Current, companionStyle };
      expect(unwrapOk(CompanionAnswer.decode(row))).toEqual(row);
      expect(CompanionAnswer.decode({ ...row, golden: 20 }).ok).toBe(false);
      expect(
        CompanionAnswer.decode({ ...row, companionStyle: 'UNKNOWN' }).ok,
      ).toBe(false);
    }
  });
});
