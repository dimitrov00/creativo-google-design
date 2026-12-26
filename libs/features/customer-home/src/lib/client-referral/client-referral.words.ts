import { pluralForm } from '@creativo/infrastructure/i18n';
import { formatCount } from '@creativo/ui/foundations/formatting';
import { ReferralStep } from '@creativo/domains/loyalty/components';

/** One key of the catalogue, in one language. */
type Translate = (
  key: string,
  params?: Readonly<Record<string, string | number>>,
) => string;

/** Everything the referral card and its sheet say, in one language. */
export type ReferralWords = {
  readonly title: string;
  pitch(mine: number, theirs: number): string;
  /** «30 точки». */
  points(count: number): string;
  /** Who a friend is while their profile holds no name. */
  readonly unnamed: string;
  /** The line under a friend's name, by the step they are at. */
  readonly line: Readonly<Record<ReferralStep, string>>;
  /** That line for a friend who has come and brought no points. */
  readonly unpaidLine: string;
  /** What the friend does at each step. */
  readonly step: Readonly<Record<ReferralStep, string>>;
  readonly done: string;
  readonly next: string;
  readonly how: string;
  readonly howLede: string;
  /** The sheet's sentence about a friend, by the step they are at. */
  readonly lede: Readonly<Record<ReferralStep, string>>;
  unpaidLede(friends: number, days: number): string;
  readonly theirs: string;
  theirsNamed(name: string): string;
  readonly noPoints: string;
  limit(friends: number, days: number): string;
  readonly share: string;
  readonly remind: string;
  /** What travels with the link: `theirs` is what the friend gets. */
  message(theirs: number): string;
  readonly reminder: string;
};

export function referralWords(
  translate: Translate,
  lang: string,
): ReferralWords {
  const points = (count: number): string =>
    translate(`account.referral.points.${pluralForm(count, lang)}`, {
      count: formatCount(count, lang),
    });
  return {
    title: translate('account.referral.title'),
    pitch: (mine, theirs) =>
      translate('account.referral.pitch', {
        mine: formatCount(mine, lang),
        theirs: formatCount(theirs, lang),
      }),
    points,
    unnamed: translate('account.referral.unnamed'),
    line: {
      [ReferralStep.Joined]: translate('account.referral.line.joined'),
      [ReferralStep.Booked]: translate('account.referral.line.booked'),
      [ReferralStep.Completed]: translate('account.referral.line.completed'),
    },
    unpaidLine: translate('account.referral.line.unpaid'),
    step: {
      [ReferralStep.Joined]: translate('account.referral.steps.join'),
      [ReferralStep.Booked]: translate('account.referral.steps.book'),
      [ReferralStep.Completed]: translate('account.referral.steps.visit'),
    },
    done: translate('account.referral.steps.done'),
    next: translate('account.referral.steps.next'),
    how: translate('account.referral.how'),
    howLede: translate('account.referral.sheet.lede'),
    lede: {
      [ReferralStep.Joined]: translate('account.referral.sheet.joined'),
      [ReferralStep.Booked]: translate('account.referral.sheet.booked'),
      [ReferralStep.Completed]: translate('account.referral.sheet.completed'),
    },
    unpaidLede: (friends, days) =>
      translate('account.referral.sheet.unpaid', { count: friends, days }),
    theirs: translate('account.referral.sheet.theirs'),
    theirsNamed: (name) =>
      translate('account.referral.sheet.theirsNamed', { name }),
    noPoints: translate('account.referral.sheet.none'),
    limit: (friends, days) =>
      translate('account.referral.sheet.limit', { count: friends, days }),
    share: translate('account.referral.share'),
    remind: translate('account.referral.sheet.remind'),
    message: (theirs) =>
      translate('account.referral.message', { points: points(theirs) }),
    reminder: translate('account.referral.reminder'),
  };
}
