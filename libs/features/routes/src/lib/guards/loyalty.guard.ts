import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { FlagName } from '@creativo/domains/contracts/components';
import { FLAGS_PORTS } from '@creativo/infrastructure/ports';

/**
 * A saved customer link can outlive a rollout. Resolve it before the auth
 * redirect so a signed-out client also returns to a page they can use.
 * The owner can still prepare rules while the client view is unavailable.
 */
export const loyaltyGuard: CanMatchFn = () =>
  inject(FLAGS_PORTS).flagOn(FlagName.LoyaltySelfView) ||
  inject(Router).parseUrl('/account');
