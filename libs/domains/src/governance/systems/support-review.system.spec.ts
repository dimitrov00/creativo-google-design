import { describe, expect, it } from 'vitest';
import { deepFreeze } from '@creativo/domains/contracts/testing';
import { Role } from '@creativo/domains/identity/components';
import { Tag } from '@creativo/domains/foundation/primitives';
import {
  SupportProposal,
  SupportFinding,
  SupportReviewSystem,
} from './support-review.system';

const original = {
  supportProposal: SupportProposal.ClientHelp,
  incidents: '4',
  recovered: '3',
  minutes: '15',
  observed: true,
};

describe('SupportReviewSystem', () => {
  it('only lets support review in its own session', () => {
    expect(SupportReviewSystem.canReview([Role.Sysadmin], true)).toBe(true);
    expect(SupportReviewSystem.canReview([Role.Sysadmin], false)).toBe(false);
    expect(SupportReviewSystem.canReview([Role.Admin], true)).toBe(false);
    expect(SupportReviewSystem.canReview([], true)).toBe(false);
  });

  it('is pure across proposals and never copies extra fields into the report', () => {
    for (const supportProposal of Tag.values(SupportProposal)) {
      const fixture = { ...original, supportProposal, target: 'private' };
      const first = deepFreeze({ ...fixture });
      const result = SupportReviewSystem.review(first);
      expect(result).toEqual(
        SupportReviewSystem.review(deepFreeze({ ...fixture })),
      );
      expect(first).toEqual(fixture);
      expect(result).toEqual({
        supportProposal,
        supportFinding: SupportFinding.Unresolved,
        incidents: 4,
        recovered: 3,
        outstanding: 1,
        windowMinutes: 15,
      });
    }
  });

  it('keeps test data separate and recognizes a fully recovered workload', () => {
    expect(Tag.values(SupportProposal)).toEqual([SupportProposal.ClientHelp]);
    expect(SupportReviewSystem.canSave(null)).toBe(false);
    expect(
      SupportReviewSystem.canSave(SupportReviewSystem.review(original)),
    ).toBe(true);
    expect(
      SupportReviewSystem.canSave(
        SupportReviewSystem.review({ ...original, observed: false }),
      ),
    ).toBe(false);
    expect(
      SupportReviewSystem.review({ ...original, observed: false })
        ?.supportFinding,
    ).toBe(SupportFinding.Rehearsal);
    for (const n of ['0', '9999']) {
      expect(
        SupportReviewSystem.review({
          ...original,
          incidents: n,
          recovered: n,
          minutes: '1',
        }),
      ).toMatchObject({
        supportFinding: SupportFinding.Covered,
        outstanding: 0,
      });
      expect(
        SupportReviewSystem.canSave(
          SupportReviewSystem.review({
            ...original,
            incidents: n,
            recovered: n,
          }),
        ),
      ).toBe(false);
    }
  });

  it('rejects invalid counts, impossible recoveries and overlong or empty windows', () => {
    for (const patch of [
      { incidents: '' },
      { incidents: '10000' },
      { recovered: '-1' },
      { recovered: '5' },
      { incidents: '3.2' },
      { recovered: '1e0' },
      { minutes: '' },
      { minutes: '0' },
      { minutes: '16' },
    ])
      expect(SupportReviewSystem.review({ ...original, ...patch })).toBeNull();
  });
});
