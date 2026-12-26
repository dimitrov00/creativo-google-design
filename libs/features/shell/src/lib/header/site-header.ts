import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { SessionAccessSystem } from '@creativo/domains/identity/systems';
import { HOME_PATH } from '@creativo/features/session';
import { UiButton } from '@creativo/ui/button';
import { UiAvatar } from '@creativo/ui/controls';
import { UiIcon, UiLabel, UiLogo } from '@creativo/ui/icons';
import { UiStack, UiToolbar } from '@creativo/ui/layout';
import { UiFrameDirective } from '@creativo/ui/modifiers';
import { MenuIconComponent } from '../icons/icons';
import { SessionIdentityService } from '../identity/session-identity.service';
import { SiteMenuComponent } from '../menu/site-menu';
import {
  UiBackdropDirective,
  UiButtonStyleDirective,
} from '@creativo/ui/environment';

/**
 * The fixed top bar — v2 `app-header.tsx` with `surface="hero"`:
 * transparent, inset-floating while the hero is in view (art-directed 44px
 * gutters aligning with the hero card's own padding), then a solid toolbar
 * bar once scrolled past 80px. The wordmark rides white over the video (or
 * in dark theme) and black on the light solid bar.
 *
 * It stands on the PUBLIC pages only (owner, 2026-12-21): a signed-in page
 * draws no logo bar, and the tab bar is its way around. Its trailing
 * cluster follows who is looking: a visitor gets the «Вход» pill and the ☰
 * that opens the visitor's menu (morphing to ✕ while it is open); a
 * signed-in person on a public page gets their face, which takes them back
 * to their home and its tabs.
 *
 * `uiOverHero` gates that whole float/morph behavior — content pages with
 * no hero underneath (`/careers`, `/courses`, `/events`, …) pass `false`
 * and get a permanently solid bar with the dark wordmark, no scroll-driven
 * transform.
 */
@Component({
  selector: 'cr-site-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiBackdropDirective,
    UiButtonStyleDirective,
    SiteMenuComponent,
    MenuIconComponent,
    RouterLink,
    TranslocoDirective,
    UiAvatar,
    UiButton,
    UiFrameDirective,
    UiIcon,
    UiLabel,
    UiLogo,
    UiStack,
    UiToolbar,
  ],
  templateUrl: './site-header.html',
  styleUrl: './site-header.css',
})
export class SiteHeaderComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);

  /** Whether this page has a hero card underneath the header for it to
   *  float/morph over. Content pages pass `false` for a permanently
   *  solid bar. */
  readonly uiOverHero = input(true);

  /** Name + photo for the face (Apple HIG profile-circle grammar: photo
   *  when one exists, initials otherwise). */
  protected readonly identity = inject(SessionIdentityService);
  protected readonly isAuthed = this.identity.isAuthed;

  /**
   * Where the face leads: the person's home by role (owner rulings
   * 2026-11-25) — the schedule, the programs or the account. The schedule
   * opens on the person's own chair by itself.
   */
  protected readonly homePath = computed(
    () => HOME_PATH[SessionAccessSystem.homeOf(this.identity.principal())],
  );

  private readonly menuRequested = signal(false);

  /** The visitor's menu is open — never for a signed-in person, who has none. */
  protected readonly menuOpen = computed(
    () => this.menuRequested() && !this.isAuthed(),
  );
  protected readonly isScrolled = signal(false);
  protected readonly yOffset = signal(0);

  /** Solid once scrolled, while the menu is open, or always when there's no hero to float over (v2 `isSolid`). */
  protected readonly isSolid = computed(
    () => !this.uiOverHero() || this.isScrolled() || this.menuOpen(),
  );
  protected readonly headerTransform = computed(() =>
    this.isSolid()
      ? 'translateY(var(--landing-safe-top))'
      : `translateY(max(var(--landing-safe-top), calc(var(--landing-safe-pad-top) - ${this.yOffset()}px)))`,
  );

  constructor() {
    afterNextRender(() => {
      if (!isPlatformBrowser(this.platformId)) return;
      const onScroll = () => {
        this.isScrolled.set(window.scrollY > 80);
        this.yOffset.set(Math.max(0, window.scrollY));
        // Snapping back to the top closes the menu — it can only open
        // from the solid bar (v2 behavior).
        if (window.scrollY <= 80) this.menuRequested.set(false);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
      this.destroyRef.onDestroy(() =>
        window.removeEventListener('scroll', onScroll),
      );
    });
  }

  protected toggleMenu(): void {
    this.menuRequested.update((open) => !open);
  }

  protected closeMenu(): void {
    this.menuRequested.set(false);
  }
}
