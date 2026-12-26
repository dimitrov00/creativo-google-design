import {
  AnalyticsComparison,
  AnalyticsSpan,
  type AnalyticsReport,
} from '@creativo/domains/analytics/components';
import { staffAnalytics } from '@creativo/domains/analytics/pipelines';
import { LocalDate } from '@creativo/domains/foundation/primitives';
import {
  ANALYTICS_FIXTURE_SHOPS,
  ANALYTICS_FIXTURE_USERS,
} from '@creativo/domains/analytics/testing';
import { PermissionPreset } from '../world/frame-settings';
import { permissionsOf, storedUsers } from '../world/people';
import { SHOWCASE_CLOCK } from '../world/showcase-clock';
import { shopAnalyticsPorts } from './frame-ports';

/**
 * The figures a phone shows the owner (`shopAnalyticsPorts`, the real
 * analytics pipeline over the lived-in shop), read as a working shop's: a
 * month like the one before it, every barber and shop earning, the chairs
 * busy but not full, regulars rebooking and new clients coming. Specs read
 * the fixtures' Monday, 28 September 2026: this month runs to date, the
 * last one is whole.
 */
const figures = staffAnalytics(
  shopAnalyticsPorts(permissionsOf(PermissionPreset.Default), storedUsers()),
);

async function monthOf(monthsBack: number): Promise<AnalyticsReport> {
  const first = LocalDate.addMonths(
    LocalDate.startOfMonth(SHOWCASE_CLOCK.today),
    -monthsBack,
  );
  const report = await figures({
    callerUserId: ANALYTICS_FIXTURE_USERS.admin.id,
    scopeBarberIds: [],
    scopeLocationIds: [],
    analyticsSpan: AnalyticsSpan.Month,
    fromLocalDate: first,
    toLocalDate: null,
    analyticsComparison: AnalyticsComparison.Previous,
  });
  if (!report.ok) throw new Error(report.error.errorCode);
  return report.value;
}

describe('the lived-in shop’s figures', () => {
  it.each([
    ['this month, to date', 0],
    ['last month, whole', 1],
  ])('reads %s within a quarter of the month before', async (_, back) => {
    const month = await monthOf(back);
    const previous = month.reportHeroPreviousCents ?? 0;
    expect(previous).toBeGreaterThan(0);
    const change = month.reportHeroCurrentCents / previous - 1;
    expect(Math.abs(change)).toBeLessThan(0.25);
  });

  it('pays every barber and every shop the schedule offers', async () => {
    const month = await monthOf(0);
    for (const barber of month.reportBarbers) {
      expect({
        barber: barber.barberId,
        earns: barber.takingsCents > 0,
      }).toEqual({ barber: barber.barberId, earns: true });
    }
    for (const shop of [
      ANALYTICS_FIXTURE_SHOPS.centre,
      ANALYTICS_FIXTURE_SHOPS.mladost,
    ]) {
      const figures = month.reportLocations.find(
        (location) => location.locationId === shop,
      );
      expect(figures?.takingsCents).toBeGreaterThan(0);
    }
  });

  it('keeps the chairs busy but not full', async () => {
    const month = await monthOf(1);
    const share =
      month.reportWorkedMinutes /
      (month.reportWorkedMinutes + month.reportUnsoldMinutes);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.8);
  });

  it('has regulars rebooking and new clients coming, every month', async () => {
    for (const back of [0, 1, 2]) {
      const month = await monthOf(back);
      expect(month.reportNewClientCount).toBeGreaterThan(0);
      expect(month.reportRebookedRate).toBeGreaterThan(0.3);
      expect(month.reportRebookedRate).toBeLessThan(0.6);
      expect(month.reportNoShowRate).toBeLessThan(0.06);
    }
  });
});
