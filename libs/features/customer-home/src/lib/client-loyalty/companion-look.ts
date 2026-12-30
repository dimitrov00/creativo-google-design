import { computed, inject, resource, type Signal } from '@angular/core';
import { FlagName } from '@creativo/domains/contracts/components';
import { Callables } from '@creativo/domains/contracts/ports';
import { CompanionAction } from '@creativo/domains/loyalty/components';
import type { LoyaltyAccount } from '@creativo/domains/loyalty/entities';
import { FLAGS_PORTS, GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import type { UiCompanionLook } from '@creativo/ui/loyalty';
import { companionLooks } from './client-loyalty.vm';

/** Request just the current look for this account. No policy, threshold
 * or future reward comes back to the client. A failed decorative read
 * must never replace a verified balance or prevent booking. */
export function companionLook(
  account: () => LoyaltyAccount | null | undefined,
): Signal<UiCompanionLook | null | undefined> {
  const flags = inject(FLAGS_PORTS);
  const gateway = inject(GATEWAY_PORTS, { optional: true });
  if (
    !gateway ||
    !flags.flagOn(FlagName.LoyaltySelfView) ||
    !flags.flagOn(FlagName.LoyaltyPoints)
  ) {
    return computed(() => null);
  }

  const current = resource({
    params: () => account()?.customerId,
    loader: async ({ params }) => {
      const result = await gateway.callableClient(Callables.ManageCompanion)({
        companionAction: CompanionAction.Current,
        customerId: params,
      });
      if (
        !result.ok ||
        result.value.companionAction !== CompanionAction.Current
      )
        return null;
      const style = result.value.companionStyle;
      return style === null ? null : companionLooks[style];
    },
  });
  return computed(() => {
    // Home waits for undefined (no account yet or loading) and stops on null.
    if (current.isLoading()) return undefined;
    return current.error() ? null : current.value();
  });
}
