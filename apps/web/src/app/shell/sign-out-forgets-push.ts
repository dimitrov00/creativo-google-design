import type { Injector } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Principal, PushSupport } from '@core/components';
import { turnDevicePushOff } from '@core/pipelines';
import type { AuthSessionPorts } from '@core/ports';
import {
  CLOCK_PORTS,
  PUSH_BROWSER_PORTS,
  PUSH_DEVICE_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/port-tokens';

/**
 * The session's sign-out, forgetting THIS device's push first
 * (`docs/designs/notifications.md` §5): the next person on a shared phone
 * or the counter tablet must not receive the last one's notices. Every
 * sign-out in the app goes through `AUTH_SESSION_PORTS.signOut`, so the
 * one wrapper covers the menu, the profile, onboarding and session expiry.
 *
 * It never stands in the way: where push cannot work it does nothing (and
 * loads nothing), a support read-as session leaves the reader's own
 * subscription alone (the rules refuse a read-as write anyway), and any
 * failure is swallowed — the push service's `410 Gone` forgets a device
 * left behind.
 */
export function signOutForgetsPush(
  session: AuthSessionPorts,
  injector: Injector,
): AuthSessionPorts {
  return {
    ...session,
    signOut: async () => {
      await forgetThisDevice(session, injector);
      return session.signOut();
    },
  };
}

async function forgetThisDevice(
  session: AuthSessionPorts,
  injector: Injector,
): Promise<void> {
  try {
    const browser = injector.get(PUSH_BROWSER_PORTS);
    if (browser.readPushSupport() === PushSupport.Unsupported) return;
    const readAs = await firstValueFrom(
      injector.get(READ_AS_SESSION_PORTS).observeReadAs(),
    );
    if (readAs !== null) return;
    const principal = await firstValueFrom(session.observePrincipal());
    if (!Principal.isActive(principal)) return;
    await turnDevicePushOff({
      ...browser,
      ...injector.get(PUSH_DEVICE_PORTS),
      ...injector.get(CLOCK_PORTS),
    })(principal.userId);
  } catch {
    // Signing out never waits on push.
  }
}
