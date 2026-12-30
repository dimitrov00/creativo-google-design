import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import {
  UiButtonStyleDirective,
  UiControlSizeDirective,
  UiTintDirective,
  UiIcon,
  UiFrameDirective,
  UiRevealDirective,
} from '@creativo/ui/foundations';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { FlagName } from '@creativo/domains/contracts/components';
import { FLAGS_PORTS } from '@creativo/infrastructure/ports';

import { UiSheetBehavior } from '@creativo/ui/presentation';
import {
  UiStack,
  UiListGroup,
  UiListRow,
} from '@creativo/ui/layout-and-organization';
import { UiInteractiveDirective } from '@creativo/ui/inputs';

import { LocaleThemeToggleComponent } from '../prefs/locale-theme-toggle';
import { menuRowsVm } from './menu-rows.presenter';
import { SiteSectionsService } from '../site-sections/site-sections.service';

/**
 * THE VISITOR'S MENU, the full-screen overlay the public pages' ☰ opens.
 * Signed in there is no such menu (owner, 2026-12-21): the tab bar is the
 * way around, and «Профил» holds what the menu held. Here: preferences
 * (locale · theme), «Запази час» as the one filled row, the account rows
 * locked behind sign-in (each comes back to its own page), then the site
 * (the landing's drawn sections and the careers page).
 *
 * The modal contract (body scroll lock + scrollbar compensation, Escape,
 * Tab trap, focus capture/restore, background `inert`) comes from
 * UiSheetBehavior — dismissal is only *requested*; the header owns the
 * open state and flips it on `closed`.
 */
@Component({
  selector: 'cr-site-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiButtonStyleDirective,
    UiControlSizeDirective,
    LocaleThemeToggleComponent,
    RouterLink,
    TranslocoDirective,
    UiFrameDirective,
    UiIcon,
    UiInteractiveDirective,
    UiListGroup,
    UiListRow,
    UiRevealDirective,
    UiStack,
    UiTintDirective,
  ],
  hostDirectives: [UiSheetBehavior],
  templateUrl: './site-menu.html',
  styleUrl: './site-menu.css',
})
export class SiteMenuComponent {
  readonly open = input.required<boolean>();
  readonly closed = output();

  protected readonly behavior = inject(UiSheetBehavior);

  /**
   * Which landing sections are drawn — the site rows link only to those
   * (`SiteSectionsService`, read from shell mount).
   */
  private readonly sections = inject(SiteSectionsService).sections();
  private readonly loyaltyShown = inject(FLAGS_PORTS).flagOn(
    FlagName.LoyaltySelfView,
  );

  /** The visitor's rows: no reach, no tabs. */
  protected readonly rows = computed(() =>
    menuRowsVm({
      readsAnalytics: false,
      opensOwnProfile: false,
      opensClients: false,
      opensTeam: false,
      isAdmin: false,
      managesCatalog: false,
      runsReadAs: false,
      loyaltyShown: this.loyaltyShown,
      sections: this.sections(),
      tabs: [],
    }),
  );

  constructor() {
    this.behavior.connect({
      open: this.open,
      dialogSelector: '.cr-menu',
      scrollerSelector: '.cr-menu__body',
      // The dialog container itself takes focus (tabindex="-1") — keyboard
      // users are inside the overlay without a visible ring on the first
      // link (owner call 2026-07-23: no control autofocus).
      initialFocusSelector: '.cr-menu',
      // Background chrome frozen while the overlay is up; the header stays
      // live — its trigger is the menu's ✕. Every page's root wrapper
      // carries `data-page-shell`, so this works on any public route.
      inertSelectors: ['[data-page-shell]'],
      // The header stays LIVE while the menu is up: it reads as part of
      // the open-menu chrome (logo, Вход pill) and its trigger doubles as
      // the menu's ✕ — freezing it left the close control unclickable.
      inertExemptSelectors: ['[data-testid="site-header"]'],
    });
    this.behavior.uiSheetDismissed.subscribe(() => this.closed.emit());
  }

  protected close(): void {
    this.closed.emit();
  }
}
