# Retired haircut questionnaire · G04

On 28 December 2026 the shop owner removed the questionnaire. The client profile, staff card and Showcase no longer present it. Both operational callables have been removed. Visit notes and photo consent remain separate.

## Historical records

No records were purged as part of this change. Direct access to `clientIntakes/{customerId}` stays denied. The [export](../../apps/functions/src/integration/export-client-data.integration.spec.ts) accepts a receipt belonging to the requested customer and excludes document and operation IDs. A previously withdrawn receipt retains the withdrawal time and no answers. [Erasure](../../apps/functions/src/integration/erase-client.integration.spec.ts) removes the receipt when the customer record is locked.

The [performance log](2026-12-28-r10.md) distinguishes measurements taken before removal from the workflows still in scope.
