import {
  Injectable,
  Signal,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';
import {
  AUTH_SESSION_PORTS,
  PROFILE_PORTS,
} from '@creativo/infrastructure/ports';
import {
  Principal,
  PrincipalKind,
  Registration,
  type Role,
} from '@creativo/domains/identity/components';
import type { User } from '@creativo/domains/identity/entities';
import type { OtpId, UserId } from '@creativo/domains/foundation/primitives';
import { HttpsStatus } from '@creativo/domains/contracts/errors';

/**
 * Root-provided, single `onIdTokenChanged` listener for the whole shell
 * (blueprint §1.4) — every route/guard/component reads `principal` (the
 * ecs `Principal`, Phase 4a), `roles`/`userId`/`account`/`accountLoading`
 * from here rather than re-subscribing to the session or re-fetching the
 * profile themselves.
 *
 * Lives in its own lib (not `apps/web`, not the `client/account` dashboard
 * lib) for two reasons: Nx module boundaries forbid a `type:feature` lib
 * from depending on `type:app` (`apps/web`), and `apps/web`'s
 * `SessionExpiryService` — eager, injected from the always-loaded root
 * `App` component — already depends on this service; if it lived inside
 * the lazy-loaded `client/account` dashboard lib instead, that static
 * eager import would pull the whole dashboard screen into the main
 * bundle and defeat `/account`'s lazy chunk.
 *
 * `account` is the single live `users/{uid}` snapshot (`observeProfile`):
 * one listener per signed-in uid, so a write from anywhere — this tab's own
 * profile save, registration completing, a pause the shop applies — reaches
 * every screen without a re-fetch. It is the flat `User` of `@creativo/domains/<owner>/entities`
 * as stored, and `null` while the document is absent OR still the
 * `PROVISIONED` stub a first sign-in writes: the port answers the stored
 * body, and "a stub is no profile yet" is this consumer's rule
 * (`Registration.isRegistered`, identity flip (2) §3.5).
 */
@Injectable({ providedIn: 'root' })
export class AccountStateService {
  private readonly session = inject(AUTH_SESSION_PORTS);
  private readonly profilePorts = inject(PROFILE_PORTS);

  readonly principal: Signal<Principal> = toSignal(
    this.session.observePrincipal(),
    { initialValue: Principal.anonymous() },
  );

  /** The onboarded principal's roles; `null` until onboarded (`Principal.isActive`). */
  readonly roles: Signal<readonly Role[] | null> = computed(() => {
    const principal = this.principal();
    return Principal.isActive(principal) ? principal.roles : null;
  });

  /** The signed-in account (onboarding included); `null` when anonymous. */
  readonly userId: Signal<UserId | null> = computed(() => {
    const principal = this.principal();
    return principal.principalKind === PrincipalKind.Anonymous
      ? null
      : principal.userId;
  });

  private readonly _account = signal<User | null>(null);
  readonly account = this._account.asReadonly();

  /** True until the current uid's first snapshot answers — lets consumers (e.g. dashboard skeletons) tell "still loading" apart from "loaded, no profile". */
  private readonly _accountLoading = signal(false);
  readonly accountLoading = this._accountLoading.asReadonly();

  /** Whose account has given its first answer; `null` before any has. */
  private readonly answeredUid = signal<UserId | null>(null);

  /**
   * The account has ANSWERED for whoever is signed in — a snapshot, an
   * absent document or a failed read — or nobody is signed in. Asked by
   * person, so it is false from the moment the person changes, not from
   * the moment the listener attaches a beat later (`accountLoading` only
   * turns true then). What a guard waits for before it reads the stored
   * roles (`StaffAccessService.settledFor`).
   */
  readonly accountSettled: Signal<boolean> = computed(() => {
    const uid = this.userId();
    return uid === null || this.answeredUid() === uid;
  });

  /**
   * The account to listen to — an id (a string) so the listener follows the
   * PERSON: a token refresh or the onboarding → client claim flip re-emits
   * the principal, and none of those is a reason to re-attach.
   */
  private readonly uid = this.userId;
  private readonly revision = computed(() => {
    const principal = this.principal();
    return Principal.isActive(principal) ? principal.sessionRevision : null;
  });
  private readonly denied = signal<{
    uid: UserId;
    revision: OtpId | null;
  } | null>(null);

  /** Losing the right to read one's own profile ends that session only. */
  readonly sessionDenied = computed(() => {
    const denial = this.denied();
    return (
      denial !== null &&
      denial.uid === this.uid() &&
      denial.revision === this.revision()
    );
  });

  /** Bumped by `refresh()` to re-attach a listener that has stopped. */
  private readonly relistens = signal(0);

  /** Whose profile `_account` holds, so a re-attach for the same person keeps it on screen. */
  private listenedUid: UserId | null = null;
  private listenedRevision: OtpId | null = null;
  /** The listener's last answer was a failure; `subscribeWithRetry` stops on the unhealable ones. */
  private listenerFailed = false;

  constructor() {
    effect((onCleanup) => {
      const uid = this.uid();
      const revision = this.revision();
      this.relistens();
      const subscription = untracked(() => this.listen(uid, revision));
      onCleanup(() => subscription?.unsubscribe());
    });
  }

  /**
   * A no-op while the listener is healthy: `account` is already current.
   * Only after a failure (a rule denial, an unparseable document, which the
   * listener does not retry) does it re-attach, so a screen that calls it on
   * entry still gets one fresh attempt, as it did from the one-shot read.
   */
  refresh(): void {
    if (this.listenerFailed) {
      this.relistens.update((count) => count + 1);
    }
  }

  private listen(
    uid: UserId | null,
    revision: OtpId | null,
  ): Subscription | null {
    if (uid !== this.listenedUid || revision !== this.listenedRevision) {
      // Never show one person's profile to the next, not even for a frame.
      this._account.set(null);
      this.answeredUid.set(null);
      this.listenedUid = uid;
      this.listenedRevision = revision;
      this.denied.set(null);
    }
    this.listenerFailed = false;
    if (uid === null) {
      this._account.set(null);
      this._accountLoading.set(false);
      return null;
    }
    this._accountLoading.set(this._account() === null);
    return this.profilePorts.observeProfile(uid).subscribe((result) => {
      if (
        this.uid() !== uid ||
        this.revision() !== revision ||
        this.sessionDenied()
      )
        return;
      if (result.ok) {
        // A local snapshot can predate the server's admission decision.
        // Never render another revision while that check is in flight.
        this._account.set(
          (result.value?.sessionRevision ?? null) === revision
            ? registeredOrNull(result.value)
            : null,
        );
        this.listenerFailed = false;
      } else if (
        result.error.reason === HttpsStatus.PermissionDenied ||
        result.error.reason === HttpsStatus.Unauthenticated
      ) {
        this._account.set(null);
        this.listenerFailed = false;
        this.denied.set({ uid, revision });
      } else {
        // Keep what is on screen: dated data beats a blank account while a
        // transient failure retries, and a first answer that fails leaves
        // it null anyway.
        this.listenerFailed = true;
      }
      this._accountLoading.set(false);
      this.answeredUid.set(uid);
    });
  }
}

/** The stored body as an account: a `PROVISIONED` stub reads as no profile yet. */
function registeredOrNull(user: User | null): User | null {
  return user !== null && Registration.isRegistered(user) ? user : null;
}
