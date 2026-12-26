import type { Injector } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Principal } from '@creativo/domains/identity/components';
import { turnDevicePushOff } from '@creativo/domains/notifications/pipelines';
import type { AuthSessionPorts } from '@creativo/domains/identity/ports';
import {
  CLOCK_PORTS,
  PUSH_BROWSER_PORTS,
  PUSH_DEVICE_PORTS,
  READ_AS_SESSION_PORTS,
} from '@creativo/infrastructure/port-tokens';

/**
 * Forgets THIS device's push for the account signing out: its record and
 * its subscription (`docs/designs/notifications.md` §5). Fetched by
 * `sign-out-forgets-push.ts` at the moment of a sign-out, so the pipeline
 * it runs stays off the initial chunk every route loads. A support read-as
 * session leaves the reader's own subscription alone (the rules refuse a
 * read-as write anyway), and so does a session with no active principal.
 * It may reject; its caller swallows that.
 */
export async function forgetThisDevice(
  session: AuthSessionPorts,
  injector: Injector,
): Promise<void> {
  const readAs = await firstValueFrom(
    injector.get(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  if (readAs !== null) return;
  const principal = await firstValueFrom(session.observePrincipal());
  if (!Principal.isActive(principal)) return;
  await turnDevicePushOff({
    ...injector.get(PUSH_BROWSER_PORTS),
    ...injector.get(PUSH_DEVICE_PORTS),
    ...injector.get(CLOCK_PORTS),
  })(principal.userId);
}
