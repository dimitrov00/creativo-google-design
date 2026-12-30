import { describe, expect, it } from 'vitest';
import { Tag } from '@creativo/domains/foundation/primitives';
import {
  SupportProposal,
  SupportReviewSystem,
} from '@creativo/domains/governance/systems';
import { catalogueTranslate } from '../catalogue.spec-support';
import { supportReviewLines } from './support-review.presenter';

describe('supportReviewLines', () => {
  for (const [locale, draft, counts, duration] of [
    [
      'bg',
      'Чернова за собственика.',
      'общо 8 · решени 6 · нерешени 2',
      'след 7 мин',
    ],
    [
      'en',
      'Draft for the shop owner.',
      '8 cases · 6 resolved · 2 unresolved',
      'after 7 min',
    ],
  ] as const) {
    it('previews each distinct proposal and finding in ' + locale, () => {
      const t = catalogueTranslate(locale);
      const scopes = new Set<string>();
      for (const supportProposal of Tag.values(SupportProposal)) {
        const outcomes = new Set<string>();
        for (const [observed, recovered] of [
          [false, '6'],
          [true, '6'],
          [true, '8'],
        ] as const) {
          const review = SupportReviewSystem.review({
            supportProposal,
            incidents: '8',
            recovered,
            minutes: '7',
            observed,
          });
          if (!review) throw new Error('Invalid support fixture');
          const lines = supportReviewLines(review, t);
          expect(lines[0]).toContain(draft);
          expect(lines[5]).toContain(duration);
          if (recovered === '6') expect(lines[2]).toContain(counts);
          expect(lines.join(' ')).not.toContain('{{');
          scopes.add(lines.slice(6, 8).join(' '));
          outcomes.add(lines[3] ?? '');
        }
        expect(outcomes.size).toBe(3);
      }
      expect(scopes.size).toBe(1);
    });
  }
});
