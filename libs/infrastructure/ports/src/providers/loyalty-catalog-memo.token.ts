import { InjectionToken } from '@angular/core';
import {
  type LoyaltyCatalogMemo,
  loyaltyCatalogMemo,
} from '@creativo/infrastructure/data-access';

/**
 * The session's one catalogue memo, in the root injector — shared by the
 * `LOYALTY_CATALOG_READ_PORTS` and `STREAK_PUBLISH_PORTS` rows of
 * `app.config.ts` (`inj.get(LOYALTY_CATALOG_MEMO)`).
 */
export const LOYALTY_CATALOG_MEMO = new InjectionToken<LoyaltyCatalogMemo>(
  'LOYALTY_CATALOG_MEMO',
  { providedIn: 'root', factory: loyaltyCatalogMemo },
);
