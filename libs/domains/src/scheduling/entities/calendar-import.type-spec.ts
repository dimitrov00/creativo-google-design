import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type { CalendarImport } from './calendar-import.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const importNotNever: IsNever<CalendarImport> = false;
export const importFlat: AllTrue<NoNested<CalendarImport>> = true;
