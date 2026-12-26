import type { CourseInput } from './course-input.data';
import { EnrollmentStatus } from './enrollment-status.data';
import type { LocalizedText } from '@creativo/domains/catalog/components';
import type { PositionInput } from './position-input.data';
import { PositionStatus } from './program-status.data';
import type { ShopEventInput } from './shop-event-input.data';
import { WorkplaceMode } from './workplace-mode.data';

/*
 * The admin programs form as typed (`/admin/programs`) — FOREIGN input
 * before `ProgramsSystem` parses it into a `Position`, `Course` or
 * `ShopEvent` (F-8: raw edge structs, never stored). Every string is
 * untrimmed: the system trims. Each struct is its own TOP-LEVEL `…Input`
 * component (`position-input.data.ts`, `course-input.data.ts`,
 * `shop-event-input.data.ts` — split out by pass D, D-7), the sanctioned
 * escape from the raw-primitive guard (L3) for a location id that is still
 * a raw string; this file holds their union and the blank forms.
 */

/** Any programs form as typed. */
export type ProgramInput = PositionInput | CourseInput | ShopEventInput;

const blankText = (): LocalizedText => ({ bg: '', en: '' });

export const ProgramInput = {
  /** The empty role form — open, on site at every shop, no contact, first in order. */
  blankPosition(): PositionInput {
    return {
      title: blankText(),
      summary: blankText(),
      workplaceMode: WorkplaceMode.OnSite,
      locationIds: [],
      positionStatus: PositionStatus.Open,
      contacts: [],
      sortOrder: 0,
    };
  },
  /** The empty course form — open, no starts label, no contact, first in order. */
  blankCourse(): CourseInput {
    return {
      title: blankText(),
      description: blankText(),
      enrollmentStatus: EnrollmentStatus.Open,
      startsLabel: blankText(),
      contacts: [],
      sortOrder: 0,
    };
  },
  /** The empty event form — no start, no location, no contact, first in order. */
  blankShopEvent(): ShopEventInput {
    return {
      title: blankText(),
      description: blankText(),
      startsAt: '',
      locationId: '',
      contacts: [],
      sortOrder: 0,
    };
  },
} as const;
