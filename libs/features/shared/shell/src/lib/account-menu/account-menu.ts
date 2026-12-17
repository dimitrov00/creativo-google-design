import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { UiButton } from '@creativo/ui/button';
import { UiAvatar } from '@creativo/ui/controls';
import type { UiControlSize } from '@creativo/ui/environment';
import { UiLabel } from '@creativo/ui/icons';
import { SessionIdentityService } from '../identity/session-identity.service';
import { SiteMenuComponent } from '../menu/site-menu';

/**
 * THE ACCOUNT MENU ON A PAGE WITH NO SITE HEADER — the signed-in face that
 * opens the SAME menu the site header opens (one navigation component
 * app-wide, owner ruling 2026-07-27; on a client's phone the Profile tab
 * draws the same table of destinations, 2026-12-14), for a page whose own
 * toolbar fills the top of the screen: the schedule. Without it, a person who
 * lands on such a page in the installed app, where there is no browser back,
 * cannot sign out or reach any other page.
 *
 * The trigger is the header's monogram trigger: the face IS the button and
 * its name is the word «Меню», never an aria-label over the face (WCAG
 * 2.5.3). So the button draws none of its chrome (≙ a toolbar item's
 * `.sharedBackgroundVisibility(.hidden)`): its box, target, press and focus
 * ring stay, and its look is its place's — on the schedule's floating bar
 * that is glass, the large rung (R13), with nothing written here to say so.
 * The face is an opaque disc (≙ a contact's monogram), so what the bar
 * floats over never shows through it (`account-menu.css`).
 * The menu draws its own ✕ and rises in the top layer (`closeButton`),
 * since there is no header trigger to double as the ✕.
 *
 * The menu comes to be on the first tap, not with the page: it reads the
 * bookings, the inbox and the shops the moment it exists, and a schedule
 * a barber never leaves should not pay for a menu nobody opened. Once
 * made it stays, so its close plays out and gives the focus back.
 */
@Component({
  selector: 'cr-account-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SiteMenuComponent, TranslocoDirective, UiAvatar, UiButton, UiLabel],
  template: `
    <ng-container *transloco="let t">
      <button
        type="button"
        uiButton
        uiSharedBackgroundVisibility="hidden"
        [uiControlSize]="size()"
        data-testid="account-menu-trigger"
        [attr.aria-expanded]="open()"
        (click)="present()"
      >
        <ui-label uiLabelStyle="iconOnly">
          <ui-avatar
            uiLabelIcon
            class="cr-account-menu__face"
            aria-hidden="true"
            [uiSrc]="identity.avatarUrl()"
            [uiName]="identity.displayName()"
          />
          {{ t('landing.nav.menu') }}
        </ui-label>
      </button>
      @if (made()) {
        <cr-site-menu
          [open]="open()"
          [closeButton]="true"
          [isAuthed]="identity.isAuthed()"
          [isStaffMember]="identity.isStaffMember()"
          [worksTheBook]="identity.worksTheBook()"
          [managesCatalog]="identity.managesCatalog()"
          [isAdmin]="identity.isAdmin()"
          [readsAnalytics]="identity.readsAnalytics()"
          [opensTeam]="identity.opensTeam()"
          [opensOwnProfile]="identity.opensOwnProfile()"
          [runsReadAs]="identity.runsReadAs()"
          (closed)="open.set(false)"
        />
      }
    </ng-container>
  `,
  styleUrl: './account-menu.css',
  host: { class: 'cr-account-menu' },
})
export class AccountMenuComponent {
  /** The face's rung on the 36/44/52 scale, when the caller names one; the
   *  place's otherwise (a floating bar's is `large`). The face takes the
   *  button's rung, as SwiftUI's `.controlSize` reaches what a button holds. */
  readonly size = input<UiControlSize | undefined>(undefined);
  protected readonly identity = inject(SessionIdentityService);
  protected readonly open = signal(false);
  /** Whether the menu has been opened once — it is made on that tap. */
  protected readonly made = signal(false);

  protected present(): void {
    this.made.set(true);
    this.open.set(true);
  }
}
