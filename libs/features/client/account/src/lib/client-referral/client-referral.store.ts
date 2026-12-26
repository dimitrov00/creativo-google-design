import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, startWith, switchMap } from 'rxjs';
import type { InvitationCall } from '@creativo/domains/team/components';
import { ReferralReward } from '@creativo/domains/loyalty/components';
import type { InvitedFriend } from '@creativo/domains/loyalty/entities';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import type { InvitedFriendId } from '@creativo/domains/foundation/primitives';
import { ReferralSystem } from '@creativo/domains/loyalty/systems';
import { AccountStateService } from '@creativo/features/session';
import {
  GATEWAY_PORTS,
  INVITED_FRIENDS_PORTS,
} from '@creativo/infrastructure/port-tokens';
import {
  LinkHandoff,
  type SharedLink,
  shareOrCopyLink,
} from '@creativo/infrastructure/web-storage';
import { LoadSlice } from '@creativo/shared/view-state';

/** What the toast has to say of the last link somebody tried to send. */
export const ShareNote = {
  /** The link is on the clipboard: there is no share sheet here. */
  Copied: 'COPIED',
  /** The link is ready and the browser wants a fresh tap for it. */
  Ready: 'READY',
  /** The server made no invitation. */
  Failed: 'FAILED',
} as const;
/** That, with what the toast needs to act on it. */
export type ShareNotice =
  | { readonly shareNote: typeof ShareNote.Copied }
  | { readonly shareNote: typeof ShareNote.Ready; readonly link: SharedLink }
  | {
      readonly shareNote: typeof ShareNote.Failed;
      readonly error: PipelineError;
    };

/** The sentence that travels with an invitation, worded once its reward is known. */
type InvitationMessage = (invitation: InvitationCall.Created) => string;

/**
 * The referral card's state: the friends on the way
 * (`INVITED_FRIENDS_PORTS`, live), the caller's one invitation, and what
 * became of the last link they sent. Component-provided: nothing outside the
 * card needs it.
 *
 * The invitation is made on the first tap that shares one, never when the
 * card is drawn: most people who see the card send nothing. The server
 * answers the same one every time (`createInvitation`), so a second tap
 * here asks nothing.
 */
@Injectable()
export class ClientReferralStore {
  private readonly account = inject(AccountStateService);
  private readonly friendReads = inject(INVITED_FRIENDS_PORTS);
  private readonly createInvitation = inject(GATEWAY_PORTS).callableClient(
    Callables.CreateInvitation,
  );
  private readonly document = inject(DOCUMENT);

  /** Bumped by {@link retry}: each bump is a fresh listener. */
  private readonly attempt = signal(0);
  private readonly friendsRead = toSignal(
    toObservable(
      computed(() => ({
        userId: this.account.userId(),
        attempt: this.attempt(),
      })),
    ).pipe(
      switchMap(({ userId }) =>
        userId === null
          ? of(null)
          : this.friendReads
              .observeInvitedFriends(userId)
              .pipe(startWith(null)),
      ),
    ),
    { initialValue: null },
  );

  /** The friends in the order the inviter reads them. */
  readonly friends = computed<LoadSlice<readonly InvitedFriend[]>>(() => {
    const read = this.friendsRead();
    if (read === null) return LoadSlice.loading;
    if (!read.ok) return LoadSlice.failed;
    return LoadSlice.ready(ReferralSystem.inReadingOrder(read.value));
  });

  private readonly invitation = signal<InvitationCall.Created | null>(null);

  /** What a new invitation promises: the caller's own once it is made, before it the reward in force. */
  readonly reward = computed<ReferralReward>(
    () => this.invitation() ?? ReferralReward.IN_FORCE,
  );

  private readonly _sharing = signal(false);
  /** An invitation is on its way from the server. */
  readonly sharing = this._sharing.asReadonly();

  private readonly _note = signal<ShareNotice | null>(null);
  readonly note = this._note.asReadonly();

  friend(id: InvitedFriendId): InvitedFriend | null {
    return (
      LoadSlice.dataOf(this.friends())?.find((friend) => friend.id === id) ??
      null
    );
  }

  retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  /** Sends the caller's invitation, made first if there is none yet. */
  async shareInvitation(message: InvitationMessage): Promise<void> {
    if (this._sharing()) return;
    this._note.set(null);
    let invitation = this.invitation();
    if (invitation === null) {
      this._sharing.set(true);
      const created = await this.createInvitation({});
      this._sharing.set(false);
      if (!created.ok) {
        this._note.set({ shareNote: ShareNote.Failed, error: created.error });
        return;
      }
      invitation = created.value;
      this.invitation.set(invitation);
    }
    await this.send({
      text: message(invitation),
      url: this.address(`/invite/${invitation.invitationId}`),
    });
  }

  /** Sends a friend the way to a booking. Nothing of the server's is asked. */
  remind(text: string): Promise<void> {
    return this.send({ text, url: this.address('/book') });
  }

  /** The fresh tap a {@link ShareNote.Ready} link was waiting for. */
  sendReady(): Promise<void> {
    const note = this._note();
    return note?.shareNote === ShareNote.Ready
      ? this.send(note.link)
      : Promise.resolve();
  }

  dismissNote(): void {
    this._note.set(null);
  }

  private async send(link: SharedLink): Promise<void> {
    this._note.set(null);
    switch (await shareOrCopyLink(link)) {
      case LinkHandoff.Copied:
        this._note.set({ shareNote: ShareNote.Copied });
        return;
      case LinkHandoff.Blocked:
        this._note.set({ shareNote: ShareNote.Ready, link });
        return;
      // The share sheet said what it did itself, and closing it is a choice.
      case LinkHandoff.Shared:
      case LinkHandoff.Cancelled:
        return;
    }
  }

  private address(path: string): string {
    return `${this.document.location.origin}${path}`;
  }
}
