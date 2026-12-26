import { expect, it } from 'vitest';
import { Callables } from '@creativo/domains/contracts/ports';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import {
  type GatewayCall,
  scriptedGatewayPorts,
} from '@creativo/domains/scheduling/testing';
import {
  CatalogEdit,
  type CatalogCall,
} from '@creativo/domains/catalog/components';
import {
  ServiceId,
  ClientOperationId,
  Result,
} from '@creativo/domains/foundation/primitives';
import { catalogEditPorts } from './catalog-edit.adapter';

it('forwards the editCatalog operation and its id once and returns the decoded answer', async () => {
  const input: CatalogCall.Edit = {
    catalogEdit: CatalogEdit.CancelServiceLaunch,
    serviceId: ServiceId.of('cut'),
    operationId: unwrapOk(ClientOperationId.parse('op-service-00000001')),
  };
  const saved = { catalogEdit: input.catalogEdit };
  const calls: GatewayCall[] = [];
  const gateway = scriptedGatewayPorts(
    { [Callables.EditCatalog]: () => Result.ok(saved) },
    calls,
  );
  const ports = catalogEditPorts(gateway);
  expect(unwrapOk(await ports.editCatalog(input))).toBe(saved);
  expect(calls).toEqual([{ callable: Callables.EditCatalog, input }]);
  expect(calls[0]?.input).toBe(input);
});
