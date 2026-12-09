import {
  type AuthClaims,
  ParsedIdentifier,
  type ReadAsClaims,
} from '@core/components';
import {
  IdentifierChannel,
  Result,
  type TenantId,
  UserId,
  UtcEpochMs,
} from '@core/primitives';
import { PipelineError, PipelineErrorCode } from '@core/errors';
import {
  Collections,
  type Customer,
  type Otp,
  type User,
} from '@core/entities';
import type {
  AuthAdminPorts,
  AuthSessionRevokePorts,
  AuthUserLookupPorts,
  CustomerReadPorts,
  CustomerSearchPorts,
  OtpCryptoPorts,
  OtpDeliveryPorts,
  OtpStorePorts,
  ProfilePorts,
  ReadAsTokenPorts,
  TenantPorts,
  UserLookupPorts,
  UserSearchPorts,
} from '@core/ports';
import {
  FIXTURE_OTP_CODE,
  FIXTURE_OTP_SALT,
  FIXTURE_TENANT_ID,
  fixtureCodeHash,
} from './identity.fixtures';
import { byString, entitiesOf, stream } from './port-double-helpers';
import { type MemoryStore, memoryStore } from './test-support';

// ── The client record ────────────────────────────────────────────────────

/**
 * `CUSTOMER_PORTS` — the record whose `userId` is the account (`userId ==`,
 * `limit 1`), and the record by its id (`customers/{id}`); `null` when none.
 */
export function memoryCustomerPorts(
  customers: readonly Customer[],
): CustomerReadPorts {
  return {
    loadCustomerForUser: async (userId) =>
      Result.ok(customers.find((entry) => entry.userId === userId) ?? null),
    loadCustomer: async (customerId) =>
      Result.ok(customers.find((entry) => entry.id === customerId) ?? null),
  };
}

// ── Accounts ─────────────────────────────────────────────────────────────

/**
 * `PROFILE_PORTS` — `users/{uid}` in `users`. `observeProfile`/`loadProfile`
 * answer the entry AS STORED — a `PROVISIONED` stub included, as the
 * adapter does (the consumer judges), `null` only when absent. Profile
 * writes are the `updateProfile` callable's (Phase 4a 4A-3 (2)).
 */
export function memoryProfilePorts(users: Map<UserId, User>): ProfilePorts {
  return {
    observeProfile: (userId) => stream(() => users.get(userId) ?? null),
    loadProfile: async (userId) => Result.ok(users.get(userId) ?? null),
  };
}

/**
 * `USER_SEARCH_PORTS` — the staff client search over `users`: every user
 * whose `searchPrefixes` contains the (already normalised) prefix, by
 * `searchName` (ties by id), at most `limit` — index #8's query.
 */
export function memoryUserSearchPorts(users: readonly User[]): UserSearchPorts {
  return {
    searchUsers: async (prefix, limit) =>
      Result.ok(
        users
          .filter((entry) => entry.searchPrefixes.includes(prefix))
          .sort(
            (a, b) =>
              byString(a.searchName ?? '', b.searchName ?? '') ||
              byString(a.id, b.id),
          )
          .slice(0, limit),
      ),
  };
}

/**
 * The staff client search over the client records (OR-26): every customer
 * whose `searchPrefixes` contains the (already normalised) prefix, by
 * `searchName` (ties by id), at most `limit` — the adapter's query.
 */
export function memoryCustomerSearchPorts(
  customers: readonly Customer[],
): CustomerSearchPorts {
  return {
    searchCustomers: async (prefix, limit) =>
      Result.ok(
        customers
          .filter((entry) => entry.searchPrefixes.includes(prefix))
          .sort(
            (a, b) =>
              byString(a.searchName, b.searchName) || byString(a.id, b.id),
          )
          .slice(0, limit),
      ),
  };
}

// ── Identity: the shared world and its doubles ───────────────────────────

/** A Firebase Auth user of the world — its uid and the one destination it holds. */
export type MemoryAuthUser = {
  readonly uid: UserId;
  readonly destination: ParsedIdentifier;
};

/** A custom token `mintCustomToken` answered, and the claims it carries. */
export type MintedToken = {
  readonly uid: UserId;
  readonly claims: AuthClaims;
  readonly token: string;
};

/**
 * The ONE state the identity doubles share, data only (never a port
 * member): the document table — `otps/{id}` and `users/{uid}` bodies, the
 * entity minus `id`, the SAME store a spec hands `memoryTxPorts`, so a stub
 * a transaction creates is found by the next `findUserByDestination` and a
 * challenge `requestOtp` commits is read by the next probe and the next
 * transaction — the Auth users
 * (a provision is visible to the next lookup), the minted tokens and the
 * display names, all mutated IN PLACE.
 */
export type IdentityWorld = {
  readonly store: MemoryStore;
  readonly authUsers: MemoryAuthUser[];
  readonly minted: MintedToken[];
  readonly displayNames: Map<UserId, string>;
};

/** What a world starts with — every part empty when omitted. */
export type IdentityWorldSeed = {
  readonly otps?: readonly Otp[];
  readonly users?: readonly User[];
  readonly authUsers?: readonly MemoryAuthUser[];
};

/** A world seeded with challenges, accounts and Auth users. */
export function memoryIdentityWorld(
  seed: IdentityWorldSeed = {},
): IdentityWorld {
  const store = memoryStore();
  for (const { id, ...body } of seed.otps ?? []) {
    store.set(`${Collections.Otps}/${id}`, body);
  }
  for (const { id, ...body } of seed.users ?? []) {
    store.set(`${Collections.Users}/${id}`, body);
  }
  return {
    store,
    authUsers: [...(seed.authUsers ?? [])],
    minted: [],
    displayNames: new Map(),
  };
}

/**
 * The `otps` store over the world: `loadOpenOtps` — `destination ==`,
 * `consumedAtUtcMs == null`, `createdAtUtcMs >=` (index #10), oldest first.
 * A challenge is saved by a commit plan (`requestOtp`), so a spec serves it
 * through `memoryTxPorts(world.store)` — the same table this probe reads.
 */
export function memoryOtpStorePorts(world: IdentityWorld): OtpStorePorts {
  return {
    loadOpenOtps: async (destination, sinceUtcMs) =>
      Result.ok(
        entitiesOf<Otp>(world.store, Collections.Otps)
          .filter(
            (otp) =>
              otp.destination === destination &&
              otp.consumedAtUtcMs === null &&
              otp.createdAtUtcMs >= sinceUtcMs,
          )
          .sort((a, b) =>
            UtcEpochMs.compare(a.createdAtUtcMs, b.createdAtUtcMs),
          ),
      ),
  };
}

/** The same text — a stored `E164`/`Email` beside an `Identifier`. */
function sameText(held: string | null, identifier: string): boolean {
  return held === identifier;
}

/**
 * The account holding a destination, over the world's `users` — the field
 * by the parsed destination's `identifierChannel` (`phone` / `email`),
 * `limit 1` (the lowest id), as stored (a stub included), `null` when none.
 */
export function memoryUserLookupPorts(world: IdentityWorld): UserLookupPorts {
  return {
    findUserByDestination: async (destination) =>
      Result.ok(
        entitiesOf<User>(world.store, Collections.Users).find((user) =>
          sameText(
            destination.identifierChannel === IdentifierChannel.Phone
              ? user.phone
              : user.email,
            destination.identifier,
          ),
        ) ?? null,
      ),
  };
}

/** The Auth user holding a destination, over the world's Auth users — its uid or `null`. */
export function memoryAuthUserLookupPorts(
  world: IdentityWorld,
): AuthUserLookupPorts {
  return {
    findAuthUserByDestination: async (destination) =>
      Result.ok(
        world.authUsers.find((entry) =>
          ParsedIdentifier.equals(entry.destination, destination),
        )?.uid ?? null,
      ),
  };
}

/**
 * Firebase Auth's admin writes over the world: `provisionAuthUser` creates
 * an Auth user (uid `auth-uid-<n>`) — or answers `null` when one already
 * holds the destination (the race's loser, or an orphan Auth user);
 * `mintCustomToken` records the claims and answers `token:<uid>:<n>`;
 * `setDisplayName` records its name.
 */
export function memoryAuthAdminPorts(world: IdentityWorld): AuthAdminPorts {
  return {
    provisionAuthUser: async (destination) => {
      const held = world.authUsers.some((entry) =>
        ParsedIdentifier.equals(entry.destination, destination),
      );
      if (held) return Result.ok(null);
      const uid = UserId.of(`auth-uid-${world.authUsers.length + 1}`);
      world.authUsers.push({ uid, destination });
      return Result.ok(uid);
    },
    mintCustomToken: async (uid, claims) => {
      const token = `token:${uid}:${world.minted.length + 1}`;
      world.minted.push({ uid, claims, token });
      return Result.ok(token);
    },
    setDisplayName: async (uid, displayName) => {
      world.displayNames.set(uid, displayName);
      return Result.ok(undefined);
    },
  };
}

/**
 * Admin Auth's session revocation (`setRoles`, security hardening S-RU-10),
 * recording every uid it is asked to revoke (failed ones too) in
 * `revoked`, in call order; with `failing`, each answers
 * `PIPELINE_UNAVAILABLE` — a revoke the same call later may finish.
 */
export function recordingSessionRevokePorts(
  options: { readonly failing?: boolean } = {},
): {
  readonly ports: AuthSessionRevokePorts;
  readonly revoked: readonly UserId[];
} {
  const revoked: UserId[] = [];
  return {
    revoked,
    ports: {
      revokeRefreshTokens: async (uid) => {
        revoked.push(uid);
        return options.failing === true
          ? Result.err(PipelineError.bare(PipelineErrorCode.Unavailable))
          : Result.ok(undefined);
      },
    },
  };
}

/** One delivery the recording sender was asked for. */
export type SentOtp = {
  readonly destination: ParsedIdentifier;
  readonly code: string;
};

/**
 * The login-OTP sender, recording every delivery it is asked for (failed
 * ones too) in `sent`; with `failing`, each answers
 * `PIPELINE_UNAVAILABLE` — a delivery the same call later may fix.
 */
export function recordingOtpDeliveryPorts(
  options: { readonly failing?: boolean } = {},
): { readonly ports: OtpDeliveryPorts; readonly sent: readonly SentOtp[] } {
  const sent: SentOtp[] = [];
  return {
    sent,
    ports: {
      sendOtp: async (destination, code) => {
        sent.push({ destination, code });
        return options.failing === true
          ? Result.err(PipelineError.bare(PipelineErrorCode.Unavailable))
          : Result.ok(undefined);
      },
    },
  };
}

/**
 * The OTP randomness, pinned: every code is `code`
 * (`FIXTURE_OTP_CODE`, the emulator's fixed code), every salt
 * `FIXTURE_OTP_SALT`, the hash the readable `fixtureCodeHash`, and
 * `codeMatches` that hash compared by equality — so `otpFixture()`
 * verifies with the fixed code.
 */
export function fixedOtpCryptoPorts(
  code: string = FIXTURE_OTP_CODE,
): OtpCryptoPorts {
  return {
    otpCrypto: {
      nextCode: () => code,
      nextSalt: () => FIXTURE_OTP_SALT,
      hashCode: fixtureCodeHash,
      codeMatches: (typed, salt, expectedHash) =>
        fixtureCodeHash(typed, salt) === expectedHash,
    },
  };
}

/** The deployment's tenant, pinned — `FIXTURE_TENANT_ID` unless given. */
export function fixedTenantPorts(
  tenantId: TenantId = FIXTURE_TENANT_ID,
): TenantPorts {
  return {
    loadTenant: async () => Result.ok(tenantId),
  };
}

/** A read-as token `mintReadAsToken` answered: the target, both claim bags and the token. */
export type MintedReadAsToken = {
  readonly uid: UserId;
  readonly claims: AuthClaims;
  readonly readAs: ReadAsClaims;
  readonly token: string;
};

/**
 * The read-as mint (OR-24): records each token's target and claims and
 * answers `read-as:<uid>:<n>`. `minted` is the spec's to read.
 */
export function recordingReadAsTokenPorts(): ReadAsTokenPorts & {
  readonly minted: readonly MintedReadAsToken[];
} {
  const minted: MintedReadAsToken[] = [];
  return {
    minted,
    mintReadAsToken: async (uid, claims, readAs) => {
      const token = `read-as:${uid}:${minted.length + 1}`;
      minted.push({ uid, claims, readAs, token });
      return Result.ok(token);
    },
  };
}
