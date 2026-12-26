import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import {
  ANALYTICS_CACHE_PORTS,
  AUTH_SESSION_PORTS,
  AVATAR_PORTS,
  STAFF_PERMISSIONS_PORTS,
} from '@creativo/infrastructure/port-tokens';
import { AccountStateService } from '@creativo/features/session';
import {
  AuthClaims,
  AuthStage,
  ParsedIdentifier,
  Principal,
  ProfileCompletionKey,
  Role,
} from '@creativo/domains/identity/components';
import {
  BirthDate,
  E164,
  Email,
} from '@creativo/domains/foundation/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import type { User } from '@creativo/domains/identity/entities';
import type { StoredFile } from '@creativo/domains/contracts/ports';
import { AccessScope } from '@creativo/domains/team/primitives';
import {
  BarberId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { MediaError } from '@creativo/domains/contracts/errors';
import { memoryAnalyticsCachePorts } from '@creativo/domains/analytics/testing';
import { registeredUserFixture } from '@creativo/domains/identity/testing';
import { SessionIdentityService } from './session-identity.service';

type FindResult = Result<StoredFile | null, MediaError>;

/**
 * The principal a token with these claims restores — through the SAME
 * adapter-boundary parse the session uses, so an unknown role degrades
 * exactly as it would live. A plain client unless said otherwise.
 */
function active(uid: string, roles: readonly string[] = ['client']): Principal {
  return Principal.fromClaims({
    userId: UserId.of(uid),
    claims: AuthClaims.fromToken({
      tenantId: 'tenant_1',
      stage: AuthStage.Active,
      roles,
    }),
  });
}

const ANONYMOUS_PRINCIPAL = Principal.anonymous();

/** A finished profile but for the photo — the photo alone decides `complete`. */
function user(uid: string): User {
  return registeredUserFixture({
    id: UserId.of(uid),
    firstName: 'Jane',
    lastName: 'Doe',
    birthDate: BirthDate.of('1990-05-05'),
  });
}

function photoOf(uid: string): FindResult {
  return Result.ok({
    url: `http://avatar/${uid}`,
    path: `avatars/${uid}/original`,
  });
}

/** A Storage answer the test releases by hand — "still in flight" until then. */
function deferred(): {
  readonly promise: Promise<FindResult>;
  readonly answer: (result: FindResult) => Promise<void>;
} {
  let resolve: (result: FindResult) => void = () => undefined;
  const promise = new Promise<FindResult>((r) => (resolve = r));
  return {
    promise,
    answer: async (result) => {
      resolve(result);
      await settle();
    },
  };
}

/** Lets a resolved lookup reach the signal, then runs the effects. */
async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
  TestBed.tick();
}

/**
 * `answers` are Storage's replies, in order — queued before the service
 * exists when the first lookup must see one (it runs on the first tick).
 */
function harness(
  initial: Principal,
  answers: Promise<FindResult>[] = [],
  identifier: ParsedIdentifier | null = null,
) {
  const principal = signal<Principal>(initial);
  const account = signal<User | null>(null);
  const cache = memoryAnalyticsCachePorts();
  /** The owner's cells, live: every default until a test saves others. */
  const cells = new BehaviorSubject(Result.ok(StaffPermissions.UNSET));
  const find = vi.fn(
    (): Promise<FindResult> =>
      answers.shift() ?? Promise.resolve(Result.ok(null)),
  );

  TestBed.configureTestingModule({
    providers: [
      {
        provide: AccountStateService,
        useValue: {
          principal,
          account,
          accountLoading: signal(false),
          // What `StaffAccessService` reads beside the two above.
          userId: computed(() => {
            const current = principal();
            return 'userId' in current ? current.userId : null;
          }),
          roles: computed(() => {
            const current = principal();
            return Principal.isActive(current) ? current.roles : null;
          }),
          accountSettled: signal(true),
          refresh: () => undefined,
        },
      },
      {
        provide: STAFF_PERMISSIONS_PORTS,
        useValue: { observeStaffPermissions: () => cells.asObservable() },
      },
      {
        provide: AUTH_SESSION_PORTS,
        useValue: {
          currentDisplayName: () => null,
          currentIdentifier: () => identifier,
        },
      },
      { provide: AVATAR_PORTS, useValue: { findAvatar: find } },
      { provide: ANALYTICS_CACHE_PORTS, useValue: cache },
    ],
  });
  const service = TestBed.inject(SessionIdentityService);
  TestBed.tick();

  return {
    service,
    find,
    cache,
    account,
    /** The owner saves other cells. */
    permissions: (stored: Record<string, unknown>) => {
      cells.next(Result.ok(StaffPermissions.read(stored)));
      TestBed.tick();
    },
    signOut: () => {
      principal.set(ANONYMOUS_PRINCIPAL);
      TestBed.tick();
    },
    /** Queues the next `find` answer. */
    nextAnswer: (answer: Promise<FindResult>) => answers.push(answer),
    signIn: (uid: string, roles?: readonly string[]) => {
      principal.set(active(uid, roles));
      TestBed.tick();
    },
    profileLands: (uid: string) => {
      account.set(user(uid));
      TestBed.tick();
    },
  };
}

describe('SessionIdentityService', () => {
  it('waits for the signed-in photo lookup instead of reading the signed-out answer as "no photo"', async () => {
    // A cold load: the session starts signed out, then Auth restores it.
    const { service, nextAnswer, signIn, profileLands } =
      harness(ANONYMOUS_PRINCIPAL);
    const storage = deferred();
    nextAnswer(storage.promise);

    signIn('user_1');
    // The profile snapshot lands BEFORE Storage answers — the race that
    // used to show a finished profile a "photo missing" card.
    profileLands('user_1');

    expect(service.profileProgress()).toBeNull();
    expect(service.completion()).toBeNull();

    await storage.answer(photoOf('user_1'));

    expect(service.profileProgress()?.complete).toBe(true);
    expect(service.avatarUrl()).toBe('http://avatar/user_1');
  });

  it('never shows the previous person’s photo while the next one’s lookup runs', async () => {
    const { service, nextAnswer, signIn, profileLands } = harness(
      active('user_1'),
      [Promise.resolve(photoOf('user_1'))],
    );
    profileLands('user_1');
    await settle();
    expect(service.avatarUrl()).toBe('http://avatar/user_1');

    const storage = deferred();
    nextAnswer(storage.promise);
    signIn('user_2');
    profileLands('user_2');

    expect(service.avatarUrl()).toBeNull();
    expect(service.profileProgress()).toBeNull();

    await storage.answer(Result.ok(null));

    expect(service.avatarUrl()).toBeNull();
    expect(service.completion()?.items).toContainEqual({
      profileCompletionKey: ProfileCompletionKey.Photo,
      done: false,
    });
  });

  it('keeps the photo on screen while refreshAvatar re-checks it, then follows the new answer', async () => {
    const { service, find, nextAnswer, signIn, profileLands } =
      harness(ANONYMOUS_PRINCIPAL);
    nextAnswer(Promise.resolve(photoOf('user_1')));
    signIn('user_1');
    profileLands('user_1');
    await settle();
    expect(service.profileProgress()?.complete).toBe(true);

    const storage = deferred();
    nextAnswer(storage.promise);
    service.refreshAvatar();
    TestBed.tick();

    // The menu re-checks on every open: its portrait must not blink.
    expect(find).toHaveBeenCalledTimes(2);
    expect(service.avatarUrl()).toBe('http://avatar/user_1');
    expect(service.profileProgress()?.complete).toBe(true);

    // The photo was removed elsewhere — every reader follows.
    await storage.answer(Result.ok(null));

    expect(service.avatarUrl()).toBeNull();
    expect(service.completion()?.done).toBe(3);
  });

  it('settles a failed lookup as "no photo", so nothing waiting for an answer waits forever', async () => {
    const { service, profileLands } = harness(active('user_1'), [
      Promise.resolve(Result.err(MediaError.transient('avatars/user_1'))),
    ]);
    profileLands('user_1');
    await settle();

    expect(service.profileProgress()).not.toBeNull();
    expect(service.completion()?.items).toContainEqual({
      profileCompletionKey: ProfileCompletionKey.Photo,
      done: false,
    });
  });

  it('answers "no photo" for a signed-out session without asking Storage', async () => {
    const { service, find } = harness(ANONYMOUS_PRINCIPAL);
    await settle();

    expect(find).not.toHaveBeenCalled();
    expect(service.avatarUrl()).toBeNull();
    expect(service.profileProgress()).toBeNull();
  });

  /**
   * The two role flags the chrome reads off the token's claims. Both are
   * UI-only — the route guards, firestore.rules and the callables re-check —
   * and both name the SAME groupings those do: `isStaffMember` is
   * `STAFF_ROLES`, `isAdmin` the pair `admin | sysadmin` of `isAdmin()` in
   * firestore.rules (client-card revision 3 §3.17).
   */
  describe('the support flag (OR-24)', () => {
    it.each<[readonly string[], boolean]>([
      [['sysadmin'], true],
      [['admin'], false],
      [['barber', 'admin'], false],
      [['client'], false],
    ])(
      'reads %j as the vendor’s support account: %s — the shop’s admin is not',
      (roles, expected) => {
        const { service } = harness(active('user_1', roles));
        expect(service.runsReadAs()).toBe(expected);
      },
    );
  });

  describe('the role flags', () => {
    it.each(['admin', 'sysadmin'])(
      'reads %s as one of the admin pair — who is staff too',
      (role) => {
        const { service } = harness(active('user_1', [role]));

        expect(service.isAdmin()).toBe(true);
        expect(service.isStaffMember()).toBe(true);
      },
    );

    it('keeps the rest of the staff out of the pair: a barber is staff, not an admin', () => {
      const { service } = harness(active('user_1', ['barber']));

      expect(service.isStaffMember()).toBe(true);
      expect(service.isAdmin()).toBe(false);
    });

    it('grants a client neither', () => {
      const { service } = harness(active('user_1'));

      expect(service.isStaffMember()).toBe(false);
      expect(service.isAdmin()).toBe(false);
    });

    it('grants a signed-out session neither, and follows the principal when the owner signs in', () => {
      const { service, signIn } = harness(ANONYMOUS_PRINCIPAL);

      expect(service.isStaffMember()).toBe(false);
      expect(service.isAdmin()).toBe(false);

      // A shop owner is commonly `barber` AND `admin` — the pair is read
      // off the whole set, not the first claim.
      signIn('owner_1', ['barber', 'admin']);

      expect(service.isStaffMember()).toBe(true);
      expect(service.isAdmin()).toBe(true);
    });

    it('grants nothing for a claim outside the vocabulary — the token degrades to onboarding', () => {
      const { service } = harness(active('user_1', ['superuser']));

      expect(service.isStaffMember()).toBe(false);
      expect(service.isAdmin()).toBe(false);
      expect(service.worksTheBook()).toBe(false);
      expect(service.managesCatalog()).toBe(false);
    });

    /**
     * `worksTheBook` is `Roles.BOOK` (the rules' `worksTheBook()`, the
     * schedule's guard) and `managesCatalog` is `Roles.CATALOG` (the rules'
     * `isCatalogManager()`, the programs' guard): the menu shows a row only
     * where its page will open.
     */
    it.each([
      ['barber', true, false],
      ['receptionist', true, false],
      ['content_manager', false, true],
      ['admin', true, true],
      ['sysadmin', true, true],
      ['client', false, false],
    ])(
      'reads %s: works the book %s, manages the programs %s',
      (role, book, catalog) => {
        const { service } = harness(active('user_1', [role]));

        expect(service.worksTheBook()).toBe(book);
        expect(service.managesCatalog()).toBe(catalog);
      },
    );

    it('keeps a content manager staff, but off the book', () => {
      const { service } = harness(active('user_1', ['content_manager']));

      expect(service.isStaffMember()).toBe(true);
      expect(service.worksTheBook()).toBe(false);
    });
  });

  /**
   * The secondary line under the portrait. An e-mail reads as itself; a
   * phone reads in its international form once the lazily loaded formatter
   * lands (F6 — `libphonenumber-js` stays out of the initial chunk), and as
   * the raw E.164 until then (departure 4A-2 (g)).
   */
  describe('the identifier label', () => {
    it('reads an e-mail session as the address, and names it by its local part', () => {
      const { service } = harness(
        active('user_1'),
        [],
        ParsedIdentifier.email(Email.of('jane@example.com')),
      );

      expect(service.identifierLabel()).toBe('jane@example.com');
      expect(service.displayName()).toBe('jane');
    });

    it('reads a phone session as the raw E.164 until the formatter lands, then formats it internationally', async () => {
      const { service } = harness(
        active('user_1'),
        [],
        ParsedIdentifier.phone(E164.of('+359885550100')),
      );

      // Departure 4A-2 (g): the lazy chunk has not landed yet — the line
      // still reads, ungrouped, never blank.
      expect(service.identifierLabel()).toBe('+359885550100');

      await vi.waitFor(() => {
        TestBed.tick();
        expect(service.identifierLabel()).toMatch(/^\+359 /);
      });
      expect(service.identifierLabel().replace(/\D/g, '')).toBe('359885550100');
    });

    it('shows nothing for a signed-out session', () => {
      const { service } = harness(
        ANONYMOUS_PRINCIPAL,
        [],
        ParsedIdentifier.phone(E164.of('+359885550100')),
      );

      expect(service.identifierLabel()).toBe('');
    });
  });

  describe('staff analytics (docs/designs/staff-analytics.md)', () => {
    it('reads the linked barber record off the session’s own user document — none while it loads or when absent', () => {
      const { service, account, signIn } = harness(ANONYMOUS_PRINCIPAL);
      signIn('dev-staff-ivan', ['barber']);
      expect(service.linkedBarberId()).toBeNull();

      account.set({
        ...user('dev-staff-ivan'),
        linkedBarberId: BarberId.of('ivan'),
      });
      TestBed.tick();
      expect(service.linkedBarberId()).toBe(BarberId.of('ivan'));

      account.set({ ...user('dev-staff-ivan'), linkedBarberId: null });
      TestBed.tick();
      expect(service.linkedBarberId()).toBeNull();
    });

    it('flags the analytics readers by the capability — on the standard a barber and the admin, never the receptionist or a client', () => {
      const { service, signIn, signOut } = harness(ANONYMOUS_PRINCIPAL);
      expect(service.readsAnalytics()).toBe(false);
      signIn('b', ['barber']);
      expect(service.readsAnalytics()).toBe(true);
      signIn('a', ['admin']);
      expect(service.readsAnalytics()).toBe(true);
      signIn('r', ['receptionist']);
      expect(service.readsAnalytics()).toBe(false);
      signIn('s', ['sysadmin']);
      expect(service.readsAnalytics()).toBe(false);
      signIn('c', ['client']);
      expect(service.readsAnalytics()).toBe(false);
      signOut();
      expect(service.readsAnalytics()).toBe(false);
    });

    it('follows the owner’s cells with no new sign-in: the row goes for a narrowed level and comes for a widened one', () => {
      const { service, signIn, permissions } = harness(ANONYMOUS_PRINCIPAL);
      signIn('b', ['barber']);
      expect(service.readsAnalytics()).toBe(true);

      permissions({ barberAnalyticsScope: AccessScope.None });
      expect(service.readsAnalytics()).toBe(false);

      permissions({
        barberAnalyticsScope: AccessScope.None,
        receptionistAnalyticsScope: AccessScope.All,
      });
      signIn('r', ['receptionist']);
      expect(service.readsAnalytics()).toBe(true);
      // The owner is never cut.
      signIn('a', ['admin']);
      expect(service.readsAnalytics()).toBe(true);
    });

    it('opensTeam: the owner and a content editor on the standard; the owner’s cells move it', () => {
      const { service, signIn, permissions } = harness(ANONYMOUS_PRINCIPAL);
      expect(service.opensTeam()).toBe(false);
      signIn('a', ['admin']);
      expect(service.opensTeam()).toBe(true);
      signIn('e', ['content_manager']);
      expect(service.opensTeam()).toBe(true);
      signIn('b', ['barber']);
      expect(service.opensTeam()).toBe(false);
      signIn('r', ['receptionist']);
      expect(service.opensTeam()).toBe(false);

      // The owner lets the front desk manage the team.
      permissions({ receptionistTeamManageScope: AccessScope.All });
      expect(service.opensTeam()).toBe(true);
    });

    it('opensClients: whoever works the book on the standard; the owner’s cells move it', () => {
      const { service, signIn, permissions } = harness(ANONYMOUS_PRINCIPAL);
      expect(service.opensClients()).toBe(false);
      signIn('c', ['client']);
      expect(service.opensClients()).toBe(false);
      signIn('e', ['content_manager']);
      expect(service.opensClients()).toBe(false);
      signIn('r', ['receptionist']);
      expect(service.opensClients()).toBe(true);
      signIn('b', ['barber']);
      expect(service.opensClients()).toBe(true);

      // The owner keeps the clientele from the barbers.
      permissions({ barberClientSearchScope: AccessScope.None });
      expect(service.opensClients()).toBe(false);
      signIn('a', ['admin']);
      expect(service.opensClients()).toBe(true);
    });

    it('opensOwnProfile: a linked barber has a page of their own; the owner with no record has none', () => {
      const { service, account, signIn, permissions } =
        harness(ANONYMOUS_PRINCIPAL);
      expect(service.opensOwnProfile()).toBe(false);

      signIn('petar', ['barber']);
      expect(service.opensOwnProfile()).toBe(false);
      account.set({
        ...user('petar'),
        roles: [Role.Barber],
        linkedBarberId: BarberId.of('petar'),
      });
      TestBed.tick();
      expect(service.opensOwnProfile()).toBe(true);

      // The owner takes their own profile from barbers: the row goes.
      permissions({ barberTeamProfilesScope: AccessScope.None });
      expect(service.opensOwnProfile()).toBe(false);

      // The owner reaches the team and everyone's profile, and has no page
      // while no record is theirs.
      signIn('owner', ['admin']);
      account.set({ ...user('owner'), roles: [Role.Admin] });
      TestBed.tick();
      expect(service.opensTeam()).toBe(true);
      expect(service.opensOwnProfile()).toBe(false);
    });

    it('reads the STORED roles once the account has loaded, the token’s until then', () => {
      const { service, account, signIn } = harness(ANONYMOUS_PRINCIPAL);
      signIn('desk', ['receptionist']);
      expect(service.readsAnalytics()).toBe(false);

      // The owner made the account a barber too; the token has not caught up.
      account.set({ ...user('desk'), roles: [Role.Receptionist, Role.Barber] });
      TestBed.tick();
      expect(service.readsAnalytics()).toBe(true);
    });

    it('clears the analytics cache on a sign-out and on a switch of account — never on a cold load or a refresh of the same one', () => {
      const { cache, signIn, signOut } = harness(ANONYMOUS_PRINCIPAL);
      signIn('user_1', ['barber']);
      expect(cache.state.clears).toBe(0);
      // The same account again (a token refresh) is no change.
      signIn('user_1', ['barber']);
      expect(cache.state.clears).toBe(0);

      signIn('user_2', ['admin']);
      expect(cache.state.clears).toBe(1);

      signOut();
      expect(cache.state.clears).toBe(2);
      // Signed out to signed in is a new session, not a switch.
      signIn('user_3', ['barber']);
      expect(cache.state.clears).toBe(2);
    });

    it('a session restored already signed in clears nothing', () => {
      const { cache } = harness(active('user_1', ['barber']));
      expect(cache.state.clears).toBe(0);
    });
  });
});
