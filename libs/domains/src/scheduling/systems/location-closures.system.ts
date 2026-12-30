import { LocalDate, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { DayHours } from '@creativo/domains/scheduling/components';
import type {
  LocationClosure,
  ShopLocation,
} from '@creativo/domains/scheduling/entities';

/** A read-time view only. Locations store their week. Each departure is
 * its own document so adding a new barber never reopens a holiday. */
type ShopWeek = Pick<ShopLocation, 'id' | 'openingHours'>;
export type ShopHoursSource =
  | ShopWeek
  | (ShopWeek & {
      readonly closedDates: readonly LocalDate[];
    });

export const LocationClosuresSystem = {
  /** Include the whole current shop day, including long DST days. */
  readFrom(at: UtcEpochMs): UtcEpochMs {
    return UtcEpochMs.plusDays(at, -2);
  },

  withDates(
    shops: readonly ShopLocation[],
    closures: readonly LocationClosure[],
  ): readonly (ShopLocation & ShopHoursSource)[] {
    if (closures.length === 0) return shops;
    const dates = new Map<ShopLocation['id'], LocalDate[]>();
    for (const { locationId, localDate } of closures) {
      const days = dates.get(locationId);
      if (days) days.push(localDate);
      else dates.set(locationId, [localDate]);
    }
    return shops.map((shop) => {
      const days = dates.get(shop.id);
      return days ? { ...shop, closedDates: days.sort() } : shop;
    });
  },

  /** A closure is authoritative even while the coarse capacity month
   * still contains an entry from before the owner's save. */
  closedOn(shop: ShopHoursSource | null, localDate: LocalDate): boolean {
    return (
      shop !== null &&
      'closedDates' in shop &&
      shop.closedDates.includes(localDate)
    );
  },

  datesOf(shop: ShopHoursSource): readonly LocalDate[] {
    return 'closedDates' in shop ? shop.closedDates : [];
  },

  /** A placement snapshot concerns one local date. Replace that weekday
   * only, without modifying the shop's stored week. */
  placementWeek(
    shop: ShopLocation | null,
    closure: LocationClosure | null,
  ): readonly DayHours[] {
    if (!shop) return [];
    if (!closure) return shop.openingHours;
    const week = [...shop.openingHours];
    week[LocalDate.weekday(closure.localDate) - 1] = DayHours.closed();
    return week;
  },
} as const;
