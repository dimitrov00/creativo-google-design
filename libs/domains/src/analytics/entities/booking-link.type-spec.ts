import type { AllTrue, NoNested } from '@creativo/domains/contracts/testing';
import type {
  BookingLinkDay,
  BookingLinkAttempt,
  BookingLinkCredit,
} from './booking-link.entity';

type IsNever<T> = [T] extends [never] ? true : false;
export const bookingLinkNotNever: [
  IsNever<BookingLinkDay>,
  IsNever<BookingLinkAttempt>,
  IsNever<BookingLinkCredit>,
] = [false, false, false];
export const bookingLinkFlat: [
  AllTrue<NoNested<BookingLinkDay>>,
  AllTrue<NoNested<BookingLinkAttempt>>,
  AllTrue<NoNested<BookingLinkCredit>>,
] = [true, true, true];
