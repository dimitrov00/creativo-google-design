import type { Injector } from '@angular/core';
import { PushSupport } from '@creativo/domains/notifications/components';
import type { AuthSessionPorts } from '@creativo/domains/identity/ports';
import { PUSH_BROWSER_PORTS } from '@creativo/infrastructure/port-tokens';

/**
 * The session's sign-out, forgetting THIS device's push first
 * (`docs/designs/notifications.md` §5): the next person on a shared phone
 * or the counter tablet must not receive the last one's notices. Every
 * sign-out in the app goes through `AUTH_SESSION_PORTS.signOut`, so the
 * one wrapper covers the menu, the profile, onboarding and session expiry.
 *
 * It never stands in the way: where push cannot work it does nothing and
 * loads nothing; elsewhere it fetches `forget-this-device.ts` only now, at
 * the sign-out, so the device-push pipeline stays off the initial chunk.
 * Any failure (offline, the chunk, the write) is swallowed: the push
 * service's `410 Gone` forgets a device left behind.
 */
export function signOutForgetsPush(
  session: AuthSessionPorts,
  injector: Injector,
): AuthSessionPorts {
  return {
    ...session,
    signOut: async () => {
      try {
        const browser = injector.get(PUSH_BROWSER_PORTS);
        if (browser.readPushSupport() !== PushSupport.Unsupported) {
          const { forgetThisDevice } = await import('./forget-this-device');
          await forgetThisDevice(session, injector);
        }
      } catch {
        // Signing out never waits on push.
      }
      return session.signOut();
    },
  };
}
