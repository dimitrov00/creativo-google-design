# Refer a friend: the reward, exact or a surprise

> **Status: step 1 of §9 is BUILT (2026-12-22), exact rewards only.** It is
> behind `referrals.invitations`, on in development and off in staging and
> production, and it also needs `loyalty.points`
> (`ReferralOfferSystem.isOffered`). The setting and the drawn rewards
> (§§1–5, 7) are still PROPOSED; their screens are composed in the showcase at
> `/compositions/referral`. Step 1 was built on §8's recommendations.

## 1. What the client sees

| `referralRewardMode` | On the card                | In the sheet's «За теб» | When it is known          |
| -------------------- | -------------------------- | ----------------------- | ------------------------- |
| `EXACT`              | «30 точки за теб …»        | «30 точки»              | from the start            |
| `UP_TO`              | «Награда до 20 € за теб …» | «До 20 €»               | when the inviter opens it |
| `SURPRISE`           | «Изненада за теб …»        | «Изненада»              | when the inviter opens it |

- The friend's reward is always said exactly. It is their reason to come,
  and today it is the ordinary first-visit welcome (`series-welcome`, 20
  points in the seed catalogue).
- `UP_TO` and `SURPRISE` draw from the same list of prizes and open in the
  same sheet. They differ only in what is said beforehand.
- Both say what it may be: «Твоята награда може да е ваучер, отстъпка, точки или значка.»
- The invitation card stays once friends have accepted. They stand under it as
  rows of the same card, as the upcoming visits stand under the next one
  (owner, 2026-12-22): at most three, a gift to open first, then whoever is
  closest to their visit, then those who are done.
- When the friend has come, their ring closes and the face becomes the gift.
  One tap on «Отвори» opens it. There is no scratching and no wheel: the
  gesture must work with a keyboard, a screen reader and one thumb.

## 2. A flag and a setting are two things

Flags here are build-time booleans and never a live backend (R41;
`feature-flags.data.ts`). A flag cannot say «sometimes», and the owner could
not change one without a deploy. So:

| Question                               | Answered by                              | Who changes it        |
| -------------------------------------- | ---------------------------------------- | --------------------- |
| Does referral exist here at all?       | flag `referrals.invitations` (§9 step 1) | a release             |
| May a reward be drawn here at all?     | flag `referrals.drawnRewards` (**new**)  | a release             |
| Exact, up to, or a surprise? And when? | the shop's setting (§3)                  | the owner, in the app |

With `referrals.drawnRewards` off, the setting offers only the exact reward
and the server treats every policy as `EXACT`. Exact rewards can then ship
first, and drawn ones can be switched off in one release if they misbehave.

## 3. The setting

«Always» is a policy with no dates. «Sometimes» is one with a first and a
last day; outside them the exact reward applies.

```ts
/** The part every policy has. */
type ReferralRewardBase = {
  readonly referralInvitesEnabled: boolean;
  /** The exact reward; also what applies outside a drawn policy's days. */
  readonly exactRewardPoints: Points;
};

type ReferralRewardPolicy = ReferralRewardBase &
  (
    | { readonly referralRewardMode: 'EXACT' }
    | {
        readonly referralRewardMode: 'UP_TO' | 'SURPRISE';
        /** Both `null` = always. Shop days, both ends inclusive. */
        readonly drawnFromDate: LocalDate | null;
        readonly drawnUntilDate: LocalDate | null;
        /** 1 to 8, never empty. */
        readonly prizes: readonly ReferralPrize[];
      }
  );
```

`ReferralPrize` is a union on `prizeGrant` (`POINTS`, `COUPON`, `VOUCHER`,
`BADGE`), each variant with its own fields, a `prizeId` and a
`prizeChance`: `OFTEN`, `SOMETIMES` or `RARELY`, weighing 6, 3 and 1. The
owner picks a word per prize; percentages would have to add up to 100 after
every change.

**«До 20 €» is worked out, never typed.** It is the largest voucher on the
list, or the largest number of points when there is no voucher. A list with
neither cannot be `UP_TO`: the publish refuses it.

**Each publish is a version**, as the rhythm's is
(`streakDefinitions/{id}/versions/{version:06}`): immutable, server-written,
and not readable by clients, because the list and the chances would give the
surprise away.

## 4. A shared invitation keeps its promise

An invitation is stamped when it is created with the policy version, the
mode and the «up to» figure in force that day. A later change applies to new
invitations only, and the setting says so in its footer. Without the stamp
an owner's edit would silently change what somebody has already told a
friend.

## 5. From «дойде» to «Отвори»

1. **Earned.** The friend's first visit is completed. The reward becomes
   ready to open. An `EXACT` reward is paid here and has nothing to open.
2. **Opened.** The inviter taps «Отвори». A callable draws the prize and pays
   it in **one transaction**, and answers with the prize.

The draw happens at the opening, not at the visit, for two reasons: until
then no document holds the answer for a curious client to read, and the
points balance does not move before the gift is opened.

- The system is pure: `ReferralRewardSystem.draw(prizes, roll)`. The roll
  comes from a port, once, before the transaction, so a retried transaction
  cannot draw again (Law 3).
- Opening twice returns the first prize. Closing the app midway loses
  nothing: the next tap shows what was already won.
- A ready gift does not expire. A voucher's own validity starts at the
  opening.

## 6. What the inviter may read

The rules already keep a client from reading another's record, so the card
reads a projection written for the inviter: the friend's first name, the
step they are on, and the reward's state. No photo, no uid, no day or time of
the visit. This is a privacy boundary, which Law 5 allows a projection for.

It does depart from the standing rule that a client's own view never names
another person (`client-details-design.md`, the note under R37's self-view),
so it needs the owner's yes (§8).

## 7. Guard rails

- **A reward every time.** The list is never empty and has no «нищо».
- **The best prize is really there.** «До 20 €» may only be said while that
  prize can still come out. When a prize has a limit and it is used up, new
  invitations stop mentioning it; those already sent are honoured.
- **A limit per inviter**, for example five rewards in 30 days. Revolut
  states one on its invite screen.
- **No self-invites** (`ReferralSystem.isSelfInvitation` exists), and only a
  completed first visit counts.
- **A prize is offered only where it can be paid**: points need
  `loyalty.points`, a badge `loyalty.achievements`, a discount or voucher
  `discounts.grants`.
- **Law.** A prize decided by chance, and an «up to» claim, are the kind of
  thing promotion and consumer rules cover. A lawyer should read the terms
  before `referrals.drawnRewards` is on in production.

## 8. For the owner to decide

| #   | Question                                     | Recommendation                                                                  |
| --- | -------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | May the inviter see the friend's first name? | Yes, the first name only.                                                       |
| 2   | Which mode does a new shop start with?       | `EXACT`. A surprise is a campaign: January, a quiet month, an opening.          |
| 3   | Is every friend rewarded, or only the first? | Every friend, with the limit in §7. The seed catalogue pays only for the first. |
| 4   | Can a badge be the whole prize?              | Only with points beside it: alone it may read as «nothing» after «До 20 €».     |

## 9. What has to be built, in order

Before step 1 no pipeline created an invitation or credited points, and none
yet issues a coupon or a voucher as a reward, or awards a badge. The order
follows from that:

1. **Exact rewards. Built.** 30 points for the inviter and 20 for the friend
   (`ReferralReward.IN_FORCE`; the friend's come beside the ordinary
   first-visit welcome).
   - `createInvitation` makes one link per inviter and reward;
     `redeemInvitation` accepts it, for somebody who has never been to the
     shop, once per person (`referrals/{customerId}`).
   - `trackReferrals` follows the friend's appointments and pays on the first
     completed visit, in one transaction and once only. A visit reopened
     later takes nothing back.
   - The inviter reads `users/{uid}/invitedFriends`: a first name, a step and
     the figures, for 180 days.
   - The card is on Home (`client-referral/`) and the link opens
     `/invite/:invitationId` (`client-invite/`).
   - Not covered: a friend who came before as a walk-in under the same phone
     still counts as new, and nothing notifies the inviter yet.
2. **The setting**, exact only, with versions.
3. **Drawn rewards with points and vouchers**: the draw, the opening
   callable, the gift sheet. Behind `referrals.drawnRewards`.
4. **Discounts and badges as prizes.** A badge comes last: a badge's
   standing is derived from progress, so one given as a prize needs its own
   one-off family («Добра дума» is a sample name).
