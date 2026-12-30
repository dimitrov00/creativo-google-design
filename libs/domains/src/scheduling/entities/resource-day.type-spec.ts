import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { ResourceDay } from './resource-day.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const resourceDayNotNever: IsNever<ResourceDay> = false;
export const resourceDayFlat: AllTrue<NoNested<ResourceDay>> = true;
