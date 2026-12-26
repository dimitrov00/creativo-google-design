import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AccessScope,
  StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  cellGrants,
  functionBody,
  helperRoles,
  listRoles,
  ownStatements,
  roleLiterals,
  rulesCode,
} from '@creativo/domains/contracts/testing';
import { Roles } from './roles.data';
import { StaffPermissions } from '@creativo/domains/team/components';

/**
 * The role groupings of `roles.data.ts` (`Roles`) and the helpers in `firestore.rules` are
 * "two dialects of one rule", and the rules file cannot import this one. This
 * spec reads the rules text and holds them equal. Copied (not moved) from the
 * legacy accounts `user-role.rules-parity.spec.ts`, which guarded the legacy
 * `user-role.ts` until the accounts lib was deleted in Phase 4b (ledger
 * `docs/architecture/flips/phase-4b-delete.md` §11.1). It is the seed of the
 * capability-matrix harness (client-details design §12.6.3), which later drives
 * the rules lane from the same role sets.
 *
 * The CALLABLE-ONLY lists have no case here — no rules helper twins them,
 * because the callables are the only door: `Roles.PRIVACY` (the admin alone
 * — the data-subject export and erasure, audit-hardening Phase 3
 * P3-RU-13), and `Roles.ASSIGN` / `Roles.ASSIGNABLE` (the admin alone, and
 * every role but the sysadmin — the `setRoles` roles change, security
 * hardening S-RU-14; `users.roles` takes no client write at all), and
 * `Roles.TEAM` / `Roles.TEAM_PROFILES` (the admin alone, and the content
 * editor beside the admin — the team callables, team onboarding D5;
 * `barbers` and `services` take no client write), and `Roles.ROSTERS` (the
 * front desk and the owners — any barber's hours; a barber's own go by the
 * account's link, which no rule can read; `barberSchedules` takes no
 * client write), and `Roles.SUPPORT` (the sysadmin alone — the support
 * read-as, OR-24; `impersonationSessions` takes no client write).
 *
 * The reader is `@creativo/domains/<owner>/testing`'s `rules-text.ts` — the one every
 * rules-text spec parses the file with (its own cases sit beside it).
 */

/** The nearest ancestor holding `nx.json`, however deep this spec moves. */
function workspaceRoot(from: string): string {
  let dir = from;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- walks up from this spec's own directory, never external input.
  while (!existsSync(join(dir, 'nx.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`no nx.json above ${from}`);
    dir = parent;
  }
  return dir;
}

const RULES = rulesCode(
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the workspace's own rules file, located from this spec.
  readFileSync(join(workspaceRoot(__dirname), 'firestore.rules'), 'utf8'),
);

/**
 * `MONEY_ROLES`' twin. The design names it `frontDesk()` (§3.6.2); until the
 * rules carry a helper, it is the clientele-listing clause, which
 * role.data.ts already names as the same three roles.
 */
function moneyTwin(rules: string): {
  source: string;
  roles: ReadonlySet<string>;
} {
  for (const name of ['frontDesk', 'handlesMoney']) {
    if (functionBody(rules, name) !== undefined) {
      return { source: `${name}()`, roles: helperRoles(rules, name) };
    }
  }
  return {
    source: 'match /users/{uid} allow list',
    roles: listRoles(rules, ownStatements(rules, '/users/{uid}')),
  };
}

const sorted = (roles: Iterable<string>) => [...roles].sort();

// ── the twins ───────────────────────────────────────────────────────────

describe('role.data.ts and firestore.rules agree', () => {
  it('STAFF_ROLES is isStaff()', () => {
    expect(sorted(helperRoles(RULES, 'isStaff'))).toEqual(sorted(Roles.STAFF));
  });

  it('BOOK_ROLES is worksTheBook()', () => {
    expect(sorted(helperRoles(RULES, 'worksTheBook'))).toEqual(
      sorted(Roles.BOOK),
    );
  });

  it('CATALOG_ROLES is isCatalogManager()', () => {
    expect(sorted(helperRoles(RULES, 'isCatalogManager'))).toEqual(
      sorted(Roles.CATALOG),
    );
  });

  it('ADMIN_ROLES is isAdmin() (Phase 4a §3.2: the impersonation callables’ caller gate)', () => {
    expect(sorted(helperRoles(RULES, 'isAdmin'))).toEqual(sorted(Roles.ADMIN));
  });

  it('MONEY_ROLES is the front desk', () => {
    const twin = moneyTwin(RULES);
    expect(sorted(twin.roles), twin.source).toEqual(sorted(Roles.MONEY));
  });

  it('SPEND_ROLES is readsSpend(), the read grant of clientStats/{id}/restricted (the spend) — beside the read-as wall', () => {
    expect(sorted(helperRoles(RULES, 'readsSpend'))).toEqual(
      sorted(Roles.SPEND),
    );
    // The grant is that helper and nothing wider, and a support read-as of
    // the admin is kept out (owner ruling 2026-11-24, OR-24).
    expect(ownStatements(RULES, '/restricted/{docId}')).toMatch(
      /allow read: if readsSpend\(\) && notReadAs\(\);/,
    );
  });

  it('searchesClients() is CLIENT_SEARCH: the admin pair, and each level that works the book by its cell and the code’s default (R3)', () => {
    const grants = cellGrants(RULES, 'searchesClients');
    // The admin and the vendor's support ask no cell (P4).
    expect(
      sorted(grants.filter((g) => g.field === null).flatMap((g) => g.roles)),
    ).toEqual(sorted(Roles.ADMIN));
    // One term per level the cell can open for, in the code's own words.
    const levels = StaffPermissions.LEVELS.filter((level) =>
      StaffPermissions.offers(
        level,
        StaffCapability.ClientSearch,
        AccessScope.All,
      ),
    );
    expect(grants.filter((g) => g.field !== null)).toEqual(
      levels.map((level) => ({
        roles: [level],
        field: StaffPermissions.fieldOf(level, StaffCapability.ClientSearch),
        standard: StaffPermissions.standardOf(
          level,
          StaffCapability.ClientSearch,
        ),
        granting: AccessScope.All,
      })),
    );
    // Both collections list by it, and by nothing wider.
    expect(ownStatements(RULES, '/customers/{customerId}')).toMatch(
      /allow list: if \(isSignedIn\(\) && resource\.data\.userId == request\.auth\.uid\)\s*\|\| searchesClients\(\);/,
    );
    expect(ownStatements(RULES, '/users/{uid}')).toMatch(
      /allow list: if isOwner\(uid\)\s*\|\| \(hasAnyRole\(\[[^\]]*\]\) && searchesClients\(\)\);/,
    );
  });

  it('every role the rules name is a Role', () => {
    const named = new Set<string>();
    for (const list of RULES.matchAll(
      /(?:hasAnyRole|roles\(\)\s*\.\s*hasAny)\(\s*\[([^\]]*)\]/g,
    )) {
      for (const role of roleLiterals(list[1] ?? '')) named.add(role);
    }
    expect(named.size).toBeGreaterThan(0);
    const strangers = [...named].filter(
      (role) => !(Roles.ALL as readonly string[]).includes(role),
    );
    expect(strangers).toEqual([]);
  });
});
