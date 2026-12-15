import {
  DestroyRef,
  Injectable,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Principal, RouteCapabilities, Roles } from '@core/components';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/client/account-state';
import { AppTab, tabsOf } from './app-tab';

/** A phone, where the tab bar is up: the bar's own breakpoint. */
export const PHONE_MEDIA = '(max-width: 760px)';

/**
 * THE PHONE'S TABS FOR THIS SESSION: which ones the bar draws, whether the
 * screen is a phone's, and the count «Анализи» carries. A page asks it
 * whether it is a tab of the person's (a tab's page has no back on a
 * phone), and the Profile tab whether a row would only repeat a tab.
 */
@Injectable({ providedIn: 'root' })
export class AppTabs {
  // The two services the app root already loads, read directly: the
  // session's identity service would add 3–5 kB to every tab page that
  // asks about its back (the visits page has no other use for it). The
  // answers are its `worksTheBook` and `readsAnalytics`, the same rules.
  private readonly accountState = inject(AccountStateService);
  private readonly access = inject(StaffAccessService);

  /** The person's tabs, in the bar's order (`tabsOf`). */
  readonly tabs = computed(() =>
    tabsOf({
      worksTheBook: Principal.hasAnyRole(
        this.accountState.principal(),
        Roles.BOOK,
      ),
      readsAnalytics: this.access.opens(RouteCapabilities.Analytics),
    }),
  );

  private readonly phoneWidth = signal(false);

  /** The window is a phone's (≤ 760 px), where the bar is up; a rotated phone is not one. */
  readonly phone = this.phoneWidth.asReadonly();

  private readonly analyticsCount = signal(0);

  /**
   * The badge on «Анализи»: how many decisions the page opens with, as the
   * page that last counted them said (the schedule, or «Анализи» itself).
   * The ruling of 2026-11-25 (Q2) put it on the schedule's chart button; on
   * a phone the tab is that button.
   */
  readonly analyticsPending = this.analyticsCount.asReadonly();

  constructor() {
    this.followPhoneWidth();
  }

  /** Whether `tab` is one of the person's tabs. Reactive in a `computed`. */
  holds(tab: AppTab): boolean {
    return this.tabs().includes(tab);
  }

  /** A page that counts «Анализи»'s decisions says how many there are now. */
  reportAnalyticsPending(count: number): void {
    this.analyticsCount.set(count);
  }

  private followPhoneWidth(): void {
    if (typeof matchMedia !== 'function') return;
    const media = matchMedia(PHONE_MEDIA);
    this.phoneWidth.set(media.matches);
    const follow = (event: MediaQueryListEvent): void =>
      this.phoneWidth.set(event.matches);
    media.addEventListener('change', follow);
    inject(DestroyRef).onDestroy(() =>
      media.removeEventListener('change', follow),
    );
  }
}
