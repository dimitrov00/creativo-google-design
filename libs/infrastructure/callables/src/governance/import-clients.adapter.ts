import { Callables } from '@creativo/domains/contracts/ports';
import type { ImportClientsCallPorts } from '@creativo/domains/customers/ports';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';

export const importClientsCallPorts = (
  gateway: GatewayPorts,
): ImportClientsCallPorts => ({
  importClients: gateway.callableClient(Callables.ImportClients),
});
