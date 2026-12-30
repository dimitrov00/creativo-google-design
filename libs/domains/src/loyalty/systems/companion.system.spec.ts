import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import {
  CompanionMode,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import { CompanionSystem } from './companion.system';

describe('CompanionSystem', () => {
  const { initial, current } = CompanionSystem;

  it.each([
    [-1, CompanionStyle.Sleeping],
    [0, CompanionStyle.Sleeping],
    [1, CompanionStyle.Awake],
    [99, CompanionStyle.Awake],
    [100, CompanionStyle.Styled],
    [499, CompanionStyle.Styled],
    [500, CompanionStyle.Dapper],
    [608, CompanionStyle.Dapper],
    [999, CompanionStyle.Dapper],
    [1000, CompanionStyle.Golden],
    [2000, CompanionStyle.Golden],
  ] as const)(
    'at %i lifetime points defaults to %s',
    (lifetimeEarned, style) => {
      expect(current(initial, { lifetimeEarned })).toBe(style);
    },
  );

  it('keeps the same style after a redemption', () => {
    const before = { lifetimeEarned: 608, balance: 608, lifetimeSpent: 0 };
    const after = { ...before, balance: 0, lifetimeSpent: 608 };
    expect(current(initial, after)).toEqual(current(initial, before));
  });

  it('applies custom minimums, a fixed style and the off switch independently', () => {
    const custom = { ...initial, awake: 2, styled: 3, dapper: 4, golden: 5 };
    const account = { lifetimeEarned: 5 };
    expect(current(custom, { lifetimeEarned: 1 })).toBe(
      CompanionStyle.Sleeping,
    );
    expect(current(custom, account)).toBe(CompanionStyle.Golden);
    for (const fixedStyle of Object.values(CompanionStyle)) {
      expect(
        current(
          { ...custom, companionMode: CompanionMode.Fixed, fixedStyle },
          account,
        ),
      ).toBe(fixedStyle);
    }
    expect(
      current({ ...custom, companionMode: CompanionMode.Off }, account),
    ).toBeNull();
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const rule = deepFreeze({ ...initial });
    const account = deepFreeze({ lifetimeEarned: 608, balance: 358 });
    const once = current(rule, account);
    expect(current(rule, account)).toEqual(once);
    expect(rule).toEqual(initial);
    expect(account).toEqual({ lifetimeEarned: 608, balance: 358 });
  });
});
