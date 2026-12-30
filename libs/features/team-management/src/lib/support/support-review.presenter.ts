import type { SupportReview } from '@creativo/domains/governance/systems';
import type { Translate } from '../team.words';

/** The exact same privacy-safe lines are shown and saved. */
export function supportReviewLines(
  review: SupportReview,
  translate: Translate,
): readonly string[] {
  const at = (key: string, values?: Readonly<Record<string, unknown>>) =>
    translate('admin.support.review.' + key, values);
  const scope = review.supportProposal + '.';
  return [
    at('draft'),
    at(scope + 'title'),
    at('counts', {
      incidents: review.incidents,
      recovered: review.recovered,
      outstanding: review.outstanding,
    }),
    at(review.supportFinding),
    at(scope + 'fallback'),
    at('actor', { minutes: review.windowMinutes }),
    at(scope + 'scope'),
    at(scope + 'refusal'),
    at('audit'),
  ];
}
