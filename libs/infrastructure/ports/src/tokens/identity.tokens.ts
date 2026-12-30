import { InjectionToken } from '@angular/core';
import { AuthDeployment } from '@creativo/domains/identity/components';
import type {
  CustomerReadPorts,
  ProfilePorts,
  UserSearchPorts,
  CustomerSearchPorts,
  CustomerListPorts,
  AuthSessionPorts,
  ContactChangePorts,
  OtpChallengePorts,
  ReadAsSessionPorts,
  AuthDeploymentPorts,
} from '@creativo/domains/identity/ports';

/** A client record — an account's by its uid, a walk-in's by its id (`CustomerReadPorts`). */
export const CUSTOMER_PORTS = new InjectionToken<CustomerReadPorts>(
  'CUSTOMER_PORTS',
);

/** An account's own profile — live and once (`ProfilePorts`); every write is `updateProfile`'s. */
export const PROFILE_PORTS = new InjectionToken<ProfilePorts>('PROFILE_PORTS');

/** The staff client search over `users` (`UserSearchPorts`). */
export const USER_SEARCH_PORTS = new InjectionToken<UserSearchPorts>(
  'USER_SEARCH_PORTS',
);

/** The staff client search over the client records (`CustomerSearchPorts`, OR-26). */
export const CUSTOMER_SEARCH_PORTS = new InjectionToken<CustomerSearchPorts>(
  'CUSTOMER_SEARCH_PORTS',
);

/** The client list, a page at a time (`CustomerListPorts`, behind `CLIENT_SEARCH`). */
export const CUSTOMER_LIST_PORTS = new InjectionToken<CustomerListPorts>(
  'CUSTOMER_LIST_PORTS',
);

/** The Firebase Auth session (`AuthSessionPorts`) — eager. */
export const AUTH_SESSION_PORTS = new InjectionToken<AuthSessionPorts>(
  'AUTH_SESSION_PORTS',
);

/** Present only while rehearsing email replacement on emulators. */
export const CONTACT_CHANGE_PORTS = new InjectionToken<ContactChangePorts>(
  'CONTACT_CHANGE_PORTS',
);

/** The three OTP callables (`OtpChallengePorts`). */
export const OTP_CHALLENGE_PORTS = new InjectionToken<OtpChallengePorts>(
  'OTP_CHALLENGE_PORTS',
);

/**
 * The support read-as's session facts (`ReadAsSessionPorts`, OR-24): the
 * read-as claims off each ID token, and the sign-in with a read-as token —
 * bound to `readAsSessionPorts(auth)`.
 */
export const READ_AS_SESSION_PORTS = new InjectionToken<ReadAsSessionPorts>(
  'READ_AS_SESSION_PORTS',
);

/**
 * The deployment's authentication configuration (`AuthDeploymentPorts`) —
 * `AuthDeployment.DEFAULT` unless a root binds another, as the legacy
 * `AUTH_DEPLOYMENT` token defaulted.
 */
export const AUTH_DEPLOYMENT_PORTS = new InjectionToken<AuthDeploymentPorts>(
  'AUTH_DEPLOYMENT_PORTS',
  { factory: () => ({ authDeployment: AuthDeployment.DEFAULT }) },
);
