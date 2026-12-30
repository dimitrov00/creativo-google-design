import { DestroyRef, Injectable, Injector, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import type {
  CustomerId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { AccountStateService } from './account-state.service';

type BookingOrigin = {
  readonly customerId: CustomerId;
  readonly viewer: UserId;
};

/**
 * One hop from the client list into the existing schedule editor. A fresh
 * navigation owns the request. Reload, Forward and a copied URL never
 * create a second draft. A search may contain a phone number or email,
 * so keep it in memory only for Back from the schedule by this viewer.
 */
@Injectable({ providedIn: 'root' })
export class DirectoryBooking {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private pending: BookingOrigin | null = null;
  private returning: { viewer: UserId; query: string } | null = null;
  private following = false;

  /** The route reuse strategy is created by Router. Resolve Router only
   * once the user begins navigation to avoid circular construction. */
  private follow(router: Router): void {
    if (this.following) return;
    this.following = true;
    router.events
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (
          event instanceof NavigationEnd &&
          !this.onSchedule(event.urlAfterRedirects)
        ) {
          this.returning = null;
        }
      });
  }

  private onSchedule(url: string): boolean {
    return url.split(/[?#]/, 1)[0] === '/staff/schedule';
  }

  /** Keep a directory draft separate from the user's parked schedule.
   * Back disposes it, so Forward cannot silently reopen the same draft. */
  active(): boolean {
    return this.returning !== null;
  }

  async begin(
    origin: BookingOrigin,
    query: string,
    fromRow: boolean,
  ): Promise<void> {
    if (this.pending !== null) return;
    const router = this.injector.get(Router);
    this.follow(router);
    this.pending = origin;
    this.returning = { viewer: origin.viewer, query };
    let opened = false;
    try {
      opened = await router.navigate(['/staff/schedule'], {
        info: origin,
        replaceUrl: fromRow,
      });
    } finally {
      if (!opened) this.returning = null;
      this.pending = null;
    }
  }

  /** Called as the schedule activates, before its own URL synchronization. */
  request(): BookingOrigin | null {
    return this.pending !== null &&
      this.injector.get(Router).currentNavigation()?.extras.info ===
        this.pending
      ? this.pending
      : null;
  }

  resumeSearch(): string {
    const saved = this.returning;
    this.returning = null;
    if (
      saved === null ||
      this.injector.get(Router).currentNavigation()?.trigger !== 'popstate'
    ) {
      return '';
    }
    return this.injector.get(AccountStateService).userId() === saved.viewer
      ? saved.query
      : '';
  }
}
