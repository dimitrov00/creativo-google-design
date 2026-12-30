import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { WaitlistRequestId } from '@creativo/domains/foundation/primitives';
import { FlagName } from '@creativo/domains/contracts/components';
import { FLAGS_PORTS } from '@creativo/infrastructure/ports';
import { SessionAccessSystem } from '@creativo/domains/identity/systems';
import { routeFor } from './access';
import { ensureSessionReady } from './session';
import { RouteGate } from '@creativo/domains/identity/components';

/**
 * Requires an active principal — blueprint §1.4's `/account`, `/staff`,
 * `/admin` guard. Anonymous bounces to `/auth` (with `?redirect=` back to
 * the attempted URL); onboarding bounces to `/onboarding` (an onboarding
 * account isn't done yet, but shouldn't be sent through `/auth` again).
 * The decision is `SessionAccessSystem.decide`'s.
 */
export const activeGuard: CanActivateFn = async (_route, state) => {
  const router = inject(Router);
  const principal = await ensureSessionReady();
  return routeFor(
    router,
    SessionAccessSystem.decide(principal, { routeGate: RouteGate.Active }),
    state.url,
  );
};

/** Only an offer needs the reader's identity on entry. Keep its exact
 * return URL when a tap launches the app after the session has expired. */
export const waitlistGuard: CanActivateFn = (route, state) => {
  const query = route.queryParamMap;
  const request = query.get('waitlist');
  if (
    !request ||
    query.get('repeat') ||
    query.get('reschedule') ||
    !WaitlistRequestId.parse(request).ok
  )
    return true;
  // Availability links never claim a held seat. Retired offer links go back
  // to the client's requests, including when opened from an old push.
  if (
    query.get('browse') !== '1' &&
    !inject(FLAGS_PORTS).flagOn(FlagName.WaitlistTimedOffers)
  )
    return inject(Router).parseUrl('/account/appointments');
  return activeGuard(route, state);
};
