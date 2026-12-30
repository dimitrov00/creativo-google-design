import { inject } from '@angular/core';
import {
  PipelineError,
  PipelineErrorCode,
} from '@creativo/domains/contracts/errors';
import { Result } from '@creativo/domains/foundation/primitives';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';
import { CLIENT_ISSUE_REPORTER } from '@creativo/infrastructure/diagnostics';
import { FIREBASE_APP_CHECK } from '@creativo/infrastructure/firebase/app';
import { loadFunctionsAdapters } from '@creativo/infrastructure/firebase/functions';
import { ID_PORTS } from '@creativo/infrastructure/ports';
import { lazyAdapterScope } from '@creativo/infrastructure/ports/providers';
import { environment } from '../../environments/environment';

type FunctionsModule = Awaited<ReturnType<typeof loadFunctionsAdapters>>;

/** One SDK instance per app. Authentication and App Check still start at boot. */
export const callableScope = lazyAdapterScope(
  'firebase-functions',
  async () => {
    const functions = await loadFunctionsAdapters();
    return {
      module: functions,
      providers: [functions.provideFirebaseFunctions(environment.emulators)],
      instances: [functions.FIREBASE_FUNCTIONS],
    };
  },
);

const gatewayOf = (functions: FunctionsModule) => (): GatewayPorts =>
  functions.callableClientPorts(
    inject(functions.FIREBASE_FUNCTIONS),
    inject(ID_PORTS),
    inject(CLIENT_ISSUE_REPORTER),
    inject(FIREBASE_APP_CHECK),
  );

/** The gateway returns a function synchronously. Load on its *invocation*,
 * so merely composing the session and error reporter cannot fetch the SDK. */
export function callableGateway(): GatewayPorts {
  const host = inject(callableScope.host);
  return {
    callableClient: (name) => async (input) => {
      const loaded = await host.bundle(gatewayOf);
      if (!loaded.ok)
        return Result.err(PipelineError.bare(PipelineErrorCode.Unavailable));
      return loaded.value.callableClient(name)(input);
    },
  };
}
