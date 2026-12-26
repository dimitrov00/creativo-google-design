import { Callables } from '@creativo/domains/contracts/ports';
import type { CatalogEditPorts } from '@creativo/domains/catalog/ports';
import type { GatewayPorts } from '@creativo/domains/scheduling/ports';

/**
 * THE CATALOGUE EDITOR'S CALL as the web's `CatalogEditPorts`
 * (`docs/designs/catalogue-editor.md`): `editCatalog`, dialled through the
 * ONE typed callable client (`gateway.callableClient`) — the act the
 * screen's store built, sent as it is with its own minted operation id;
 * the answer decoded by `CatalogCall.decodeSaved`; a failure the one
 * `PipelineError` classification. Nothing is added or read here.
 */
export const catalogEditPorts = (gateway: GatewayPorts): CatalogEditPorts => ({
  editCatalog: gateway.callableClient(Callables.EditCatalog),
});
