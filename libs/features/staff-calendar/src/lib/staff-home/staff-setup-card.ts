import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import {
  type UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import { StaffSetupSystem } from '@creativo/domains/team/systems';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import { TeamCatalogService } from '@creativo/features/catalog-browser';
import { CLOCK_PORTS } from '@creativo/infrastructure/port-tokens';
import { UiButton } from '@creativo/ui/menus-and-actions';
import { UiNotice } from '@creativo/ui/presentation';
import type { SetupCardVm } from './staff-home.vm';
import { setupCardVm } from './staff-setup-card.presenter';

/** The device's own note of when this account put the card away. */
const SNOOZED_KEY = 'staff-setup-card-snoozed:';

/** What Tab can land on, for the hand-off after the ✕. */
const TABBABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex^="-"])',
].join(', ');

/** When this device put the card away for `userId`, if it did. */
function snoozedHere(userId: UserId | null): UtcEpochMs | null {
  if (userId === null) return null;
  try {
    const raw = localStorage.getItem(SNOOZED_KEY + userId);
    if (raw === null) return null;
    const stamp = Number(raw);
    return UtcEpochMs.is(stamp) ? stamp : null;
  } catch {
    return null;
  }
}

function rememberSnoozed(userId: UserId | null, at: UtcEpochMs): void {
  if (userId === null) return;
  try {
    localStorage.setItem(SNOOZED_KEY + userId, String(at));
  } catch {
    // A private window: the card is put away for this visit all the same.
  }
}

/**
 * The first control after `host` in the page's order that Tab can reach
 * and that is drawn — where focus goes when the ✕ it stood on leaves
 * (accessibility conventions: focus moves to a nearby element).
 */
function nextTabbable(host: HTMLElement): HTMLElement | null {
  const candidates = host.ownerDocument.querySelectorAll<HTMLElement>(TABBABLE);
  for (const candidate of candidates) {
    if (host.contains(candidate)) continue;
    if (
      !(
        host.compareDocumentPosition(candidate) &
        Node.DOCUMENT_POSITION_FOLLOWING
      )
    ) {
      continue;
    }
    if (candidate.checkVisibility?.() === false) continue;
    return candidate;
  }
  return null;
}

/**
 * THE SETUP CARD (account first, A5 —
 * `docs/architecture/decisions/2026-11-16-account-first-team.md`): on a
 * barber's own schedule while their profile — the photo and the few words
 * clients see — is not done, like iOS «Finish setting up your iPhone».
 * «Продължи» opens their own page (`/staff/profile`), where those are set —
 * so the card shows only to someone that page opens for
 * (`RouteCapabilities.OwnProfile`). Derived from their record as the team
 * stream holds it (`StaffSetupSystem.profileLeftOf`), and it goes once
 * every detail is there.
 *
 * ITS ✕ PUTS IT AWAY FOR A WEEK (A5, as amended 2026-12-18; ≙ a TipKit
 * `TipView`'s close button): an invitation the barber may decline, never a
 * fact, so the notice is `uiDismissible`. The press is stamped on this
 * device, keyed by the account (`staff-setup-card-snoozed:<userId>`), and
 * the card stays away until `StaffSetupSystem.setupCardDue` says a week
 * has passed — then it asks again while the profile is still not done.
 * Nothing goes to the server (A6); the profile page's checklist stays the
 * task's lasting home. The clock is `CLOCK_PORTS`, read once when the
 * schedule opens and again at the press.
 *
 * IT FOLDS IN AND OUT (styling conventions, «Motion by job», the fold
 * row): the card stands in the page's flow above the schedule, so its
 * arrival and its leaving move the schedule — the rows open and close on
 * `grid-template-rows` while the card fades with them (`staff-setup-card.css`).
 * Plain CSS: the arrival plays as the card is inserted, and the ✕ marks the
 * card leaving and removes it once that fold has run — not Angular's
 * `animate.leave`, whose runtime would ride the chunk every route loads.
 * The notice never animates itself; its consumer runs the motion. Focus on
 * the ✕ moves on to the next control after the card.
 */
@Component({
  selector: 'lib-staff-setup-card',
  imports: [UiButton, UiNotice],
  template: `
    @if (card(); as card) {
      <div
        class="staff-setup-card"
        [class.staff-setup-card--leaving]="leaving()"
      >
        <div class="staff-setup-card__fold">
          <ui-notice
            class="staff-home__notice"
            uiTone="accent"
            uiIcon="account.profile"
            uiDismissible
            data-testid="staff-setup-card"
            (uiDismiss)="dismiss()"
          >
            <h2 uiNoticeTitle>{{ card.title }}</h2>
            {{ card.body }}
            <button
              uiNoticeActions
              type="button"
              uiButton
              data-testid="staff-setup-card-open"
              (click)="open()"
            >
              {{ card.action }}
            </button>
          </ui-notice>
        </div>
      </div>
    }
  `,
  styleUrl: './staff-setup-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class StaffSetupCard {
  private readonly access = inject(StaffAccessService);
  private readonly session = inject(AccountStateService);
  private readonly team = inject(TeamCatalogService);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly clock = inject(CLOCK_PORTS);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly copyTable = toSignal(this.transloco.selectTranslation());
  /** The instant the card is judged at: the schedule's opening, then the press. */
  private readonly nowUtcMs = signal(this.clock.nowUtcMs());
  /** When this device put the card away for the signed-in account, if it did. */
  private readonly snoozedAtUtcMs = linkedSignal(() =>
    snoozedHere(this.session.userId()),
  );
  /** The ✕ was pressed: the card folds away, then goes. */
  protected readonly leaving = signal(false);

  constructor() {
    if (typeof window !== 'undefined') {
      const onStorage = (event: StorageEvent) => {
        if (
          event.storageArea !== localStorage ||
          (event.key !== null && !event.key.startsWith(SNOOZED_KEY))
        ) {
          return;
        }
        this.leaving.set(false);
        this.snoozedAtUtcMs.set(snoozedHere(this.session.userId()));
      };
      window.addEventListener('storage', onStorage);
      inject(DestroyRef).onDestroy(() =>
        window.removeEventListener('storage', onStorage),
      );
    }
  }

  protected readonly card = computed<SetupCardVm | null>(() => {
    this.copyTable();
    const barberId = this.access.linkedBarberId();
    if (
      barberId === null ||
      !this.team.teamKnown() ||
      !this.access.opensOwnProfile() ||
      !StaffSetupSystem.setupCardDue(this.snoozedAtUtcMs(), this.nowUtcMs())
    ) {
      return null;
    }
    const barber = this.team
      .teamBarbers()
      .find((record) => record.id === barberId);
    if (barber === undefined) return null;
    return setupCardVm(
      StaffSetupSystem.profileLeftOf(
        StaffSetupSystem.checklistOf(barber, [], null),
      ),
      {
        title: this.transloco.translate<string>('staff.setupCard.title'),
        body: (done, total) =>
          this.transloco.translate<string>('staff.setupCard.body', {
            done,
            total,
          }),
        action: this.transloco.translate<string>('staff.setupCard.action'),
      },
    );
  });

  /** «Продължи»: their own page, where the profile is set. */
  protected open(): void {
    void this.router.navigate(['/staff/profile']);
  }

  /**
   * The ✕: away for a week on this device, focus moves on, and the card
   * folds away before it goes.
   */
  protected dismiss(): void {
    if (this.leaving()) return;
    const at = this.clock.nowUtcMs();
    rememberSnoozed(this.session.userId(), at);
    const focused = this.host.ownerDocument.activeElement;
    if (focused instanceof HTMLElement && this.host.contains(focused)) {
      nextTabbable(this.host)?.focus();
    }
    this.leaving.set(true);
    afterNextRender(
      { read: () => this.goAfterFold(at) },
      {
        injector: this.injector,
      },
    );
  }

  /**
   * Removes the card once its leaving fold has run: at once where nothing
   * animates (no Web Animations, as in a test's DOM), and also when the
   * fold is cancelled.
   */
  private goAfterFold(at: UtcEpochMs): void {
    const go = (): void => {
      this.leaving.set(false);
      this.nowUtcMs.set(at);
      this.snoozedAtUtcMs.set(at);
    };
    const folds =
      this.host
        .querySelector<HTMLElement>('.staff-setup-card')
        ?.getAnimations?.() ?? [];
    if (folds.length === 0) {
      go();
      return;
    }
    void Promise.all(
      folds.map((fold) => fold.finished.catch(() => undefined)),
    ).then(go);
  }
}
