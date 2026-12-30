import type { RebookTrial } from '@creativo/domains/analytics/components';
import type { CustomerId } from '@creativo/domains/foundation/primitives';

export type RebookTrialRecord = { readonly id: CustomerId } & RebookTrial;
