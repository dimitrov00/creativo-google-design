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
  SiteSectionsService,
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
import { UiListGroup, UiListRow, UiNotice } from '@creativo/ui/patterns';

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
 * THE ACCOUNT MENU ON THE PHONE'S PROFILE TAB, where no header and no
 * account face draw the menu (the tab bar, 2026-12-14). It is the menu's
 * own run, in its order and its words (owner, 2026-12-14: the tab matches
 * the menu): the rows are `MENU_ROWS`, and a row that opens one of the
 * person's tabs is left out (`AppTabs`). The menu's other rows are the
 * page's own: its portrait is the person, its fields their details.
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
  private readonly sections = inject(SiteSectionsService).sections();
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
      sections: this.sections(),
      tabs: this.tabs.tabs(),
    }),
  );

  /** The menu's own exit: out, then neutral ground whatever the result. */
  protected async signOut(): Promise<void> {
    await this.session.signOut();
    await this.router.navigateByUrl('/');
  }
}
