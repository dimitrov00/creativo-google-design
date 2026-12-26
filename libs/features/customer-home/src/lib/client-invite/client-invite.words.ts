import { pluralForm } from '@creativo/infrastructure/i18n';
import { formatCount } from '@creativo/ui/foundations/formatting';
import { ReferralStep } from '@creativo/domains/loyalty/components';

/** One key of the catalogue, in one language. */
type Translate = (
  key: string,
  params?: Readonly<Record<string, string | number>>,
) => string;

/** What the invite page says of the offer and of the steps, in one language. */
export type InviteWords = {
  readonly offerTitle: string;
  readonly offerLede: string;
  readonly acceptedTitle: string;
  from(name: string): string;
  acceptedLede(points: number): string;
  /** What the friend does at each step, said to them. */
  readonly step: Readonly<Record<ReferralStep, string>>;
  readonly done: string;
  readonly next: string;
};

export function inviteWords(translate: Translate, lang: string): InviteWords {
  return {
    offerTitle: translate('invite.offer.title'),
    offerLede: translate('invite.offer.lede'),
    acceptedTitle: translate('invite.accepted.title'),
    from: (name) => translate('invite.accepted.from', { name }),
    acceptedLede: (points) =>
      translate('invite.accepted.lede', {
        points: translate(
          `account.referral.points.${pluralForm(points, lang)}`,
          { count: formatCount(points, lang) },
        ),
      }),
    step: {
      [ReferralStep.Joined]: translate('invite.steps.join'),
      [ReferralStep.Booked]: translate('invite.steps.book'),
      [ReferralStep.Completed]: translate('invite.steps.visit'),
    },
    done: translate('account.referral.steps.done'),
    next: translate('account.referral.steps.next'),
  };
}
