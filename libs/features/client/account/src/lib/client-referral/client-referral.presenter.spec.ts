import {
  ReferralProgress,
  ReferralReward,
  ReferralStep,
} from '@creativo/domains/loyalty/components';
import type { InvitedFriend } from '@creativo/domains/loyalty/entities';
import { InvitedFriendId } from '@creativo/domains/foundation/primitives';
import { FIXTURE_NOW_UTC_MS } from '@creativo/domains/contracts/testing';
import { bgWords } from '../bg-catalogue.spec-support';
import {
  howItWorksVm,
  invitationCardVm,
  invitedFriendRowVm,
  invitedFriendSheetVm,
} from './client-referral.presenter';
import { ReferralAct } from './client-referral.vm';
import { referralWords } from './client-referral.words';

const WORDS = referralWords(bgWords, 'bg');

const friend = (
  progress: ReferralProgress,
  friendFirstName: string | null = 'Георги',
): InvitedFriend => ({
  id: InvitedFriendId.of('inv-1_000001'),
  friendFirstName,
  friendJoinedAtUtcMs: FIXTURE_NOW_UTC_MS,
  ...ReferralReward.IN_FORCE,
  ...progress,
});
const JOINED = friend(ReferralProgress.open(ReferralStep.Joined));
const BOOKED = friend(ReferralProgress.open(ReferralStep.Booked));
const PAID = friend(ReferralProgress.completed('PAID'));
const OVER_LIMIT = friend(ReferralProgress.completed('OVER_LIMIT'));

describe('the referral card', () => {
  it('says both rewards on the invitation', () => {
    expect(invitationCardVm(ReferralReward.IN_FORCE, WORDS)).toEqual({
      title: 'Покани приятел',
      pitch: '30 точки за теб и 20 за приятеля ти, щом дойде за първи път.',
    });
  });

  it('says what a friend still has to do, and the points once they are paid', () => {
    const drawn = [JOINED, BOOKED, PAID, OVER_LIMIT].map((one) => {
      const row = invitedFriendRowVm(one, WORDS);
      return [Math.round(row.progress * 3), row.line, row.reward];
    });
    expect(drawn).toEqual([
      [1, 'Остава да запази час', null],
      [2, 'Остава първото посещение', null],
      [3, 'Готово', '+30 точки'],
      [3, 'Готово, без точки', null],
    ]);
  });

  it('calls a friend with no name on their profile a friend', () => {
    const unnamed = friend(ReferralProgress.open(ReferralStep.Joined), null);
    expect(invitedFriendRowVm(unnamed, WORDS).name).toBe('Приятел');
    expect(invitedFriendSheetVm(unnamed, WORDS).theirsLabel).toBe(
      'За приятеля ти',
    );
  });
});

describe('the referral sheet', () => {
  it('numbers the steps before anyone is on the way, and offers to share', () => {
    const sheet = howItWorksVm(ReferralReward.IN_FORCE, WORDS);
    expect(sheet.friend).toBeNull();
    expect(sheet.steps.map((step) => [step.ordinal, step.label])).toEqual([
      ['1', 'Приема поканата и си прави профил'],
      ['2', 'Запазва първия си час'],
      ['3', 'Идва на посещението'],
    ]);
    expect(sheet).toMatchObject({
      mine: '30 точки',
      theirs: '20 точки',
      limit: 'До 5 награди на 30 дни.',
      action: { referralAct: ReferralAct.Share, label: 'Сподели покана' },
    });
  });

  it('marks what is behind a friend and the one step that is next', () => {
    const steps = (one: InvitedFriend) =>
      invitedFriendSheetVm(one, WORDS).steps.map((step) =>
        step.done ? step.doneWord : step.nextWord,
      );
    expect(steps(JOINED)).toEqual(['Готово', 'Следва', null]);
    expect(steps(BOOKED)).toEqual(['Готово', 'Готово', 'Следва']);
    expect(steps(PAID)).toEqual(['Готово', 'Готово', 'Готово']);
  });

  it('offers a reminder only to a friend who has booked nothing', () => {
    const acts = [JOINED, BOOKED, PAID, OVER_LIMIT].map(
      (one) => invitedFriendSheetVm(one, WORDS).action?.referralAct ?? null,
    );
    expect(acts).toEqual([ReferralAct.Remind, null, null, null]);
  });

  it('says why a friend who came brought no points', () => {
    expect(invitedFriendSheetVm(OVER_LIMIT, WORDS)).toMatchObject({
      lede: 'Първото посещение мина. Наградите са до 5 на 30 дни, затова тази е без точки за теб.',
      mine: 'Без точки',
      theirsLabel: 'За Георги',
      theirs: '20 точки',
      limit: null,
    });
    expect(invitedFriendSheetVm(PAID, WORDS)).toMatchObject({
      mine: '30 точки',
      limit: null,
    });
  });

  it('gives the same words for the same friend, and changes nothing it was given', () => {
    const before = JSON.stringify(BOOKED);
    expect(invitedFriendSheetVm(BOOKED, WORDS)).toEqual(
      invitedFriendSheetVm(BOOKED, WORDS),
    );
    expect(JSON.stringify(BOOKED)).toBe(before);
  });
});
