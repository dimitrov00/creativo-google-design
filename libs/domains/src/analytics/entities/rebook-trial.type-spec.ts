import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { RebookTrialRecord } from './rebook-trial.entity';
type IsNever<T> = [T] extends [never] ? true : false;
export const rebookTrialNotNever: IsNever<RebookTrialRecord> = false;
export const rebookTrialFlat: AllTrue<NoNested<RebookTrialRecord>> = true;
