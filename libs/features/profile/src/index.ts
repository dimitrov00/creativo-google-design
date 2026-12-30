export * from './lib/client-profile/client-profile';
export * from './lib/profile-hub/profile-hub';
export * from './lib/profile.store';

/** Keep the balance view out of both Profile and Personal Information. */
export const loadWallet = () =>
  import('./lib/prepaid-wallet/prepaid-wallet').then((m) => m.PrepaidWallet);
