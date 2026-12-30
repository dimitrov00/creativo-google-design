import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { LocationClosure } from './location-closure.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const closureNotNever: IsNever<LocationClosure> = false;
export const closureFlat: AllTrue<NoNested<LocationClosure>> = true;
