import { Placement } from '@creativo/domains/booking/components';
import { StoredFields } from '@creativo/domains/foundation/primitives';

/** One decision for the support gate and booking decoder. Naming another
 * account always requests a staff placement, even without the explicit tag. */
export function isStaffPlacement(payload: unknown): boolean {
  const onBehalfOf = StoredFields.field(payload, 'onBehalfOfUserId');
  return (
    Placement.parse(StoredFields.field(payload, 'placement')) ===
      Placement.Staff ||
    (onBehalfOf !== undefined && onBehalfOf !== null)
  );
}
