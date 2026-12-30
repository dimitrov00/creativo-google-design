import {
  ChangeDetectionStrategy,
  Component,
  type OnInit,
  ViewEncapsulation,
  computed,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { BarberStatus } from '@creativo/domains/team/components';
import { LocalizedText } from '@creativo/domains/catalog/components';
import type { Barber } from '@creativo/domains/team/entities';
import { Profile, type User } from '@creativo/domains/identity/entities';
import type {
  LocalDate,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  RoleAssignmentSystem,
  TeamSystem,
} from '@creativo/domains/team/systems';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { CLOCK_PORTS, PROFILE_PORTS } from '@creativo/infrastructure/ports';
import {
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
} from '@creativo/ui/layout-and-organization';
import { injectTeamPortraits } from '../admin-permissions/team-portraits';
import { UiAvatar } from '@creativo/ui/content';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiDateRow, UiSwitch } from '@creativo/ui/selection-and-input';
import {
  UiModalSheet,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';

import { TeamMemberStore } from '../team-member.store';
import { TeamWording } from '../team-wording.service';
import { firstWord } from '../team.format';

/**
 * «ВЪРНИ В ЕКИПА» — a barber who has left, back on the team (team
 * onboarding D10): the same record, so their name, their prices and their
 * past visits are where they were, and the week they last worked stands
 * again from the day picked. One answer: the day they start.
 *
 * The sheet holds a draft and decides nothing. Which day it opens on and
 * the earliest it offers are `TeamSystem.suggestedReturn` and
 * `earliestReturn`; whether the day picked is one a return takes is
 * `TeamSystem.rehire`'s answer, the rule the server asks. The account is
 * not brought back: the sheet says so, and «Свържи профил» does it.
 * Mounted while it is open, so every opening starts from the record.
 */
@Component({
  selector: 'lib-member-return-sheet',
  imports: [
    UiAvatar,
    UiSheetHeadline,
    UiDateRow,
    TranslocoDirective,
    UiButton,
    UiForegroundStyleDirective,
    UiListGroup,
    UiSectionFooter,
    UiListRow,
    UiModalSheet,
    UiNotice,
    UiSheetActionBar,
    UiStack,
    UiSwitch,
    UiTextDirective,
  ],
  templateUrl: './member-return-sheet.html',
  styleUrl: '../team-pages.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Every selector in the stylesheet is `team-page`-prefixed.
  encapsulation: ViewEncapsulation.None,
})
export class MemberReturnSheet implements OnInit {
  protected readonly store = inject(TeamMemberStore);
  private readonly wording = inject(TeamWording);
  private readonly profiles = inject(PROFILE_PORTS);
  private readonly session = inject(AccountStateService);
  private readonly access = inject(StaffAccessService);
  /** The instant the sheet opened: the stamp a return would carry, for the rule's own check. */
  private readonly openedAtUtcMs = inject(CLOCK_PORTS).nowUtcMs();

  /** The record brought back. */
  readonly uiBarber = input.required<Barber>();
  /** The shop's today: the day the sheet opens on. */
  readonly uiToday = input<LocalDate | null>(null);
  /** The sheet is leaving: its close animation runs. */
  readonly uiClosing = input(false);
  /** ✕, Escape, the scrim — or a return that landed. */
  readonly dismissed = output<void>();
  /** The close animation ended. */
  readonly closeFinished = output<void>();

  protected readonly locale = this.wording.locale;
  protected readonly portraits = injectTeamPortraits();
  protected readonly barberName = computed(() =>
    LocalizedText.pick(this.uiBarber().name, this.locale()),
  );
  /** The start day as drafted; `null` until the shop's today is known. */
  protected readonly starts = signal<LocalDate | null>(null);

  /** The earliest day the month offers: the day after the last day worked. */
  protected readonly earliest = computed(() =>
    TeamSystem.earliestReturn(this.uiBarber()),
  );

  /** «Стефан се връща със същия профил, цени и работно време…» */
  protected readonly lede = computed(() => {
    const memberWords = this.wording.memberWords();
    return memberWords === null
      ? ''
      : memberWords.returnLede(
          firstWord(LocalizedText.pick(this.uiBarber().name, this.locale())),
        );
  });

  /**
   * The account that left with the record — the one the close took access
   * from, or the admin it left alone — read once as the sheet opens, and
   * offered back only while it may still be linked
   * (`RoleAssignmentSystem.linkCandidatesOf`: registered, not blocked,
   * linked to no other record). `null` otherwise (account first, A9).
   */
  protected readonly previous = signal<User | null>(null);
  /** «Със същия профил»: on by default once the account is offered. */
  protected readonly relink = signal(true);
  /** The account's name, as the row says it. */
  protected readonly previousName = computed(() => {
    const account = this.previous();
    return account === null ? '' : Profile.fullName(account);
  });

  /** The day drafted is one a return takes (`TeamSystem.rehire`). */
  protected readonly canSave = computed(() => {
    const starts = this.starts();
    return (
      starts !== null &&
      TeamSystem.rehire(this.uiBarber(), starts, this.openedAtUtcMs, null).ok
    );
  });

  /** Why the return was refused, in the catalogue's words. */
  protected readonly refusal = computed(() => {
    const error = this.store.refusal();
    return error === null ? null : this.wording.refusalOf(error);
  });

  /** The day the sheet opens on, read once: today, or the earliest return when that is later. */
  ngOnInit(): void {
    const barber = untracked(this.uiBarber);
    const today = untracked(this.uiToday);
    if (today !== null) {
      this.starts.set(TeamSystem.suggestedReturn(barber, today));
    }
    if (barber.barberStatus === BarberStatus.Departed) {
      const userId =
        barber.barberDepartedUserId ?? barber.barberKeptAccessUserId;
      if (userId !== null) void this.readPrevious(userId);
    }
  }

  /** The account that left with the record, offered back only while it may be linked. */
  private async readPrevious(userId: UserId): Promise<void> {
    const viewerUserId = untracked(this.session.userId);
    const read = await this.profiles.loadProfile(userId);
    if (!read.ok || read.value === null || viewerUserId === null) return;
    const [offered] = RoleAssignmentSystem.linkCandidatesOf({
      viewerUserId,
      viewerRoles: untracked(this.access.storedRoles),
      accounts: [read.value],
      nowUtcMs: this.openedAtUtcMs,
    });
    this.previous.set(offered ?? null);
  }

  /**
   * «Върни»: the record back on the team — then, with «Със същия профил»
   * on, the same account linked to it again («Свържи профил»'s call). A
   * link the server refuses is said on the page; the record is back
   * either way (account first, A3).
   */
  protected async save(): Promise<void> {
    const starts = this.starts();
    if (starts === null || !this.canSave() || this.store.pending()) return;
    if (!(await this.store.rehire(starts))) return;
    const account = this.previous();
    if (account !== null && this.relink()) {
      await this.store.linkAccount(account.id, account.roles);
    }
    this.dismissed.emit();
  }
}
