import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import {
  SessionIdentityService,
  SiteHeaderComponent,
} from '@creativo/features/shared/shell';
import { UiAvatar } from '@creativo/ui/controls';
import { UiIcon } from '@creativo/ui/icons';
import { UiStack } from '@creativo/ui/layout';
import {
  UiForegroundStyleDirective,
  UiFrameDirective,
  UiInteractiveDirective,
  UiPaddingDirective,
  UiRadiusDirective,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/modifiers';
import { ProfileMenu, ProfileMenuSection } from '../profile-menu/profile-menu';

/**
 * APPLE-STYLE PROFILE HUB (`/account/profile`) — the single unified account
 * and settings root for signed-in users.
 *
 * Follows Apple Settings / Apple Account anatomy:
 * 1. Large tab title (`Профил` / `Profile`)
 * 2. Identity card (avatar + full name + contact summary) that pushes into
 *    Personal Information (`/account/profile/personal`) for photo, name,
 *    birthday, contact details, and photo consent.
 * 3. App preferences (language & theme)
 * 4. Grouped destinations (complete setup, primary action, notifications,
 *    management for staff/admin, shop links, sign out)
 * 5. Quiet legal links (Terms, Privacy)
 */
@Component({
  selector: 'lib-profile-hub',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ProfileMenu,
    RouterLink,
    SiteHeaderComponent,
    TranslocoDirective,
    UiAvatar,
    UiForegroundStyleDirective,
    UiFrameDirective,
    UiIcon,
    UiInteractiveDirective,
    UiPaddingDirective,
    UiRadiusDirective,
    UiStack,
    UiTextDirective,
    UiVisuallyHiddenDirective,
  ],
  templateUrl: './profile-hub.html',
  styleUrl: './profile-hub.css',
  host: {
    'data-testid': 'profile-hub-page',
  },
})
export class ProfileHub {
  protected readonly ProfileMenuSection = ProfileMenuSection;
  protected readonly identity = inject(SessionIdentityService);

  protected readonly identityTitle = computed(
    () => this.identity.displayName() || this.identity.identifierLabel(),
  );

  protected readonly identitySubtitle = computed(() =>
    this.identity.displayName() ? this.identity.identifierLabel() : '',
  );
}
