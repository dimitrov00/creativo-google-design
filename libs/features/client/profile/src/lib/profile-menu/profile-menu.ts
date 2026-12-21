import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { InboxStore } from '@creativo/features/client/notifications/inbox';
import {
  AppTabs,
  LocaleThemeToggleComponent,
  MENU_ROWS,
  OnboardingPhase,
  SessionIdentityService,
  menuRowsVm,
} from '@creativo/features/shared/shell';
import { AUTH_SESSION_PORTS } from '@creativo/infrastructure/port-tokens';
import { UiBadge, UiButton, UiProgressView } from '@creativo/ui/button';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/modifiers';
import {
  UiListGroup,
  UiListRow,
  UiNotice,
  UiSectionHeader,
} from '@creativo/ui/patterns';

/** Which part of the menu to draw — the `menuSection` input. */
export const ProfileMenuSection = {
  /** The menu's lead row: language and theme, at the top of the page. */
  Preferences: 'PREFERENCES',
  /** The menu's destinations and sign-out, under the person's details. */
  Destinations: 'DESTINATIONS',
} as const;
export type ProfileMenuSection =
  (typeof ProfileMenuSection)[keyof typeof ProfileMenuSection];

/**
 * THE MENU, ON THE PROFILE TAB. Signed in there is no other (owner,
 * 2026-12-21: the logo bar and its menu left the signed-in pages). Under
 * the person, three sections: «Моите» (their own pages, visits, rewards,
 * inbox), «Салонът» (the shop's pages their rights open, no tab of its
 * own) and «Сайтът», then sign-out. The rows are `MENU_ROWS`; a row that
 * opens one of the person's tabs is left out (`AppTabs`), and so are the
 * landing's anchors.
 */
@Component({
  selector: 'lib-profile-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    LocaleThemeToggleComponent,
    RouterLink,
    TranslocoDirective,
    UiBadge,
    UiButton,
    UiForegroundStyleDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiNotice,
    UiProgressView,
    UiSectionHeader,
    UiStack,
    UiTextDirective,
  ],
  templateUrl: './profile-menu.html',
  styleUrl: './profile-menu.css',
})
export class ProfileMenu {
  readonly menuSection = input.required<ProfileMenuSection>();

  protected readonly ProfileMenuSection = ProfileMenuSection;
  protected readonly OnboardingPhase = OnboardingPhase;
  protected readonly MENU_ROWS = MENU_ROWS;
  protected readonly identity = inject(SessionIdentityService);
  private readonly tabs = inject(AppTabs);
  protected readonly unread = inject(InboxStore).unreadCount;
  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly router = inject(Router);

  /** The menu's rows for this session, less the person's tabs. */
  protected readonly rows = computed(() =>
    menuRowsVm({
      readsAnalytics: this.identity.readsAnalytics(),
      opensOwnProfile: this.identity.opensOwnProfile(),
      opensTeam: this.identity.opensTeam(),
      isAdmin: this.identity.isAdmin(),
      managesCatalog: this.identity.managesCatalog(),
      runsReadAs: this.identity.runsReadAs(),
      sections: null,
      tabs: this.tabs.tabs(),
    }),
  );

  /** The menu's own exit: out, then neutral ground whatever the result. */
  protected async signOut(): Promise<void> {
    await this.session.signOut();
    await this.router.navigateByUrl('/');
  }
}
