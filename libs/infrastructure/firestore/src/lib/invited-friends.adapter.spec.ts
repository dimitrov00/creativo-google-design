import { describe, expect, it, vi } from 'vitest';
import type { Firestore } from 'firebase/firestore';
import { Result, UserId } from '@creativo/domains/foundation/primitives';
import { FakeFirestore } from '../testing/fake-firestore';

vi.mock('firebase/firestore', async () =>
  (await import('../testing/fake-firestore')).fakeFirestoreModule(),
);

const { invitedFriendsPorts } = await import('./invited-friends.adapter');

const asDb = (fake: FakeFirestore) => fake as unknown as Firestore;
const MARIA = UserId.of('u-maria');
const FRIENDS = 'users/u-maria/invitedFriends';

const friend = (friendJoinedAtUtcMs: number, referralStep = 'JOINED') => ({
  friendFirstName: 'Георги',
  friendJoinedAtUtcMs,
  inviterRewardPoints: 30,
  friendRewardPoints: 20,
  referralStep,
});

describe('invitedFriendsPorts.observeInvitedFriends', () => {
  it('reads the latest twenty of the person’s own friends, newest first, live', () => {
    const fake = new FakeFirestore({
      [`${FRIENDS}/inv-1_000001`]: friend(100),
      [`${FRIENDS}/inv-1_000002`]: friend(200),
      'users/u-ivan/invitedFriends/inv-2_000001': friend(300),
    });
    const seen: unknown[] = [];
    const subscription = invitedFriendsPorts(asDb(fake))
      .observeInvitedFriends(MARIA)
      .subscribe((answer) => seen.push(answer));

    fake.set(`${FRIENDS}/inv-1_000001`, friend(100, 'BOOKED'));
    subscription.unsubscribe();

    expect(seen).toEqual([
      Result.ok([
        { id: 'inv-1_000002', ...friend(200) },
        { id: 'inv-1_000001', ...friend(100) },
      ]),
      Result.ok([
        { id: 'inv-1_000002', ...friend(200) },
        { id: 'inv-1_000001', ...friend(100, 'BOOKED') },
      ]),
    ]);
    expect(fake.reads[0]).toEqual({
      kind: 'listen',
      path: FRIENDS,
      constraints: ['orderBy friendJoinedAtUtcMs desc', 'limit 20'],
    });
  });
});
