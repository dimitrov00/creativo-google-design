import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import type { InvitedFriendId } from '@creativo/domains/foundation/primitives';
import {
  loadedLanguage,
  translateCodedError,
} from '@creativo/infrastructure/i18n/angular';
import { wordPipelineError } from '@creativo/features/wording';
import { LoadSlice, LoadState } from '@creativo/shared/view-state';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiModalSheet,
  UiSheetGrabber,
  UI_SHEET_HEADLINE,
  UiNotice,
  UiSheetActionBar,
  UiToast,
} from '@creativo/ui/presentation';
import { UiProgressRing, UiSkeleton } from '@creativo/ui/status';
import {
  UiHeaderProminenceDirective,
  UiIcon,
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';

import {
  UiStack,
  UiCard,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
} from '@creativo/ui/layout-and-organization';

import {
  howItWorksVm,
  invitationCardVm,
  invitedFriendRowVm,
  invitedFriendSheetVm,
} from './client-referral.presenter';
import { ClientReferralStore, ShareNote } from './client-referral.store';
import { ReferralAct } from './client-referral.vm';
import { referralWords } from './client-referral.words';

/** At most this many friends stand under the invitation until «Виж всички» — the upcoming visits' own number. */
const FRIENDS_SHOWN = 3;

/** The toast, worded. */
type ToastVm = {
  readonly label: string;
  /** Its one button; `''` for none. */
  readonly action: string;
  readonly refused: boolean;
};

/**
 * REFER A FRIEND, on the client's Home (`referral-rewards-design.md`): the
 * invitation, the friends on the way under it — drawn as the upcoming
 * visits are, the invitation leading their card — and the one sheet both
 * open: how it works, or what one friend still has to do.
 *
 * Drawn only where the shop offers referrals (`ReferralOfferSystem`) and
 * fetched on demand, so Home's own chunk carries none of it. A friend is
 * here only once they have accepted: a link somebody shared says nothing of
 * who received it.
 */
@Component({
  selector: 'lib-client-referral',
  imports: [
    NgTemplateOutlet,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiCard,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiHeaderProminenceDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiSheetGrabber,
    UiNotice,
    UiProgressRing,
    UiSectionFooter,
    UiSectionHeader,
    UiSheetActionBar,
    UiSkeleton,
    UiStack,
    UiTextDirective,
    UiToast,
    UiVisuallyHiddenDirective,
    ...UI_SHEET_HEADLINE,
  ],
  providers: [ClientReferralStore],
  templateUrl: './client-referral.html',
  styleUrl: './client-referral.css',
  host: { 'data-testid': 'client-referral' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClientReferral {
  private readonly transloco = inject(TranslocoService);
  protected readonly store = inject(ClientReferralStore);
  protected readonly LoadState = LoadState;
  protected readonly friendsId = 'client-referral-friends';

  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });
  private readonly words = computed(() => {
    const lang = this.lang();
    return lang === null
      ? null
      : referralWords(
          (key, params) => this.transloco.translate(key, params, lang),
          lang,
        );
  });

  /** The invitation's words; `null` until the catalogue has loaded. */
  protected readonly card = computed(() => {
    const words = this.words();
    return words === null ? null : invitationCardVm(this.store.reward(), words);
  });

  /* ── the friends ───────────────────────────────────────────────────── */

  private readonly allRows = computed(() => {
    const words = this.words();
    const friends = LoadSlice.dataOf(this.store.friends());
    return words === null || friends === null
      ? []
      : friends.map((friend) => invitedFriendRowVm(friend, words));
  });
  protected readonly showingAll = signal(false);
  protected readonly foldable = computed(
    () => this.allRows().length > FRIENDS_SHOWN,
  );
  protected readonly rows = computed(() =>
    this.showingAll() ? this.allRows() : this.allRows().slice(0, FRIENDS_SHOWN),
  );
  protected readonly friendsFailed = computed(
    () => this.store.friends().loadState === LoadState.Failed,
  );

  /* ── the sheet ─────────────────────────────────────────────────────── */

  protected readonly sheetOpen = signal(false);
  protected readonly sheetClosing = signal(false);
  /** Whose sheet it is; `null` for «Как става». Kept while it leaves. */
  private readonly followed = signal<InvitedFriendId | null>(null);

  /** Worded from the live friend, so a step taken while it is open is drawn. */
  protected readonly sheet = computed(() => {
    const words = this.words();
    if (words === null) return null;
    const id = this.followed();
    if (id === null) return howItWorksVm(this.store.reward(), words);
    const friend = this.store.friend(id);
    return friend === null ? null : invitedFriendSheetVm(friend, words);
  });

  protected explain(): void {
    this.present(null);
  }

  protected follow(id: InvitedFriendId): void {
    this.present(id);
  }

  protected act(act: ReferralAct): void {
    this.requestClose();
    switch (act) {
      case ReferralAct.Share:
        this.share();
        return;
      case ReferralAct.Remind: {
        const words = this.words();
        if (words !== null) void this.store.remind(words.reminder);
      }
    }
  }

  protected requestClose(): void {
    if (!this.sheetOpen()) return;
    this.sheetOpen.set(false);
    this.sheetClosing.set(true);
  }

  protected finishClose(): void {
    this.sheetClosing.set(false);
  }

  private present(id: InvitedFriendId | null): void {
    this.followed.set(id);
    this.sheetClosing.set(false);
    this.sheetOpen.set(true);
  }

  /* ── the link ──────────────────────────────────────────────────────── */

  protected share(): void {
    const words = this.words();
    if (words === null) return;
    void this.store.shareInvitation((invitation) =>
      words.message(invitation.friendRewardPoints),
    );
  }

  protected readonly toast = computed<ToastVm | null>(() => {
    const note = this.store.note();
    const lang = this.lang();
    if (note === null || lang === null) return null;
    const say = (key: string): string =>
      this.transloco.translate(key, {}, lang);
    switch (note.shareNote) {
      case ShareNote.Copied:
        return {
          label: say('account.referral.toast.copied'),
          action: '',
          refused: false,
        };
      case ShareNote.Ready:
        return {
          label: say('account.referral.toast.ready'),
          action: say('account.referral.toast.share'),
          refused: false,
        };
      case ShareNote.Failed:
        return {
          label: wordPipelineError(
            note.error,
            (code, params) =>
              translateCodedError(this.transloco, {
                ...params,
                errorCode: code,
              }),
            note.error.errorCode,
          ),
          action: say('account.referral.toast.retry'),
          refused: true,
        };
    }
  });

  /** The toast's one button: the fresh tap a link was waiting for, or another try. */
  protected answerToast(): void {
    if (this.store.note()?.shareNote === ShareNote.Ready) {
      void this.store.sendReady();
      return;
    }
    this.share();
  }
}
