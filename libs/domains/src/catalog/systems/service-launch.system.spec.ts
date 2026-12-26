import { describe, expect, it } from 'vitest';
import {
  ServiceLifecycle,
  ServiceStatus,
} from '@creativo/domains/catalog/components';
import { ServiceId } from '@creativo/domains/foundation/primitives';
import { deepFreeze, localDate } from '@creativo/domains/contracts/testing';
import { serviceFixture } from '@creativo/domains/booking/testing';
import { ServiceLaunchSystem } from './service-launch.system';

/*
 * A new service before it is published
 * (`docs/architecture/decisions/2026-12-18-a-new-service-before-it-is-published.md`):
 * when an upcoming service is listed, and how each move of its lifecycle
 * is written so the document is exactly one variant.
 */

const FEB_28 = localDate('2027-02-28');
const MAR_1 = localDate('2027-03-01');
const MAR_8 = localDate('2027-03-08');

const upcoming = serviceFixture({
  id: ServiceId.of('new'),
  ...ServiceLifecycle.upcoming(MAR_1),
});

describe('ServiceLaunchSystem', () => {
  describe('isDue', () => {
    it('lists an upcoming service once EVERY shop has reached its day, not before', () => {
      expect(ServiceLaunchSystem.isDue(upcoming, [FEB_28])).toBe(false);
      expect(ServiceLaunchSystem.isDue(upcoming, [MAR_1])).toBe(true);
      expect(ServiceLaunchSystem.isDue(upcoming, [MAR_8])).toBe(true);
      // A shop whose clock is behind keeps it hidden everywhere.
      expect(ServiceLaunchSystem.isDue(upcoming, [MAR_1, FEB_28])).toBe(false);
      expect(ServiceLaunchSystem.isDue(upcoming, [MAR_8, MAR_1])).toBe(true);
    });

    it('never with no shop to read a day from, and never for a service in another state', () => {
      expect(ServiceLaunchSystem.isDue(upcoming, [])).toBe(false);
      for (const lifecycle of [
        ServiceLifecycle.draft(),
        ServiceLifecycle.active(),
        { serviceStatus: ServiceStatus.Archived } as const,
      ]) {
        expect(ServiceLaunchSystem.isDue(lifecycle, [MAR_8])).toBe(false);
      }
    });
  });

  describe('moveOf', () => {
    it('a draft scheduled: the status and the day set, nothing deleted', () => {
      expect(
        ServiceLaunchSystem.moveOf(
          ServiceLifecycle.draft(),
          ServiceLifecycle.upcoming(MAR_1),
        ),
      ).toEqual({
        values: {
          serviceStatus: ServiceStatus.Upcoming,
          launchLocalDate: MAR_1,
        },
        deleteFields: [],
        fields: ['launchLocalDate', 'serviceStatus'],
      });
    });

    it('an upcoming service published or sent back: the day deleted, never left behind', () => {
      for (const next of [
        ServiceLifecycle.active(),
        ServiceLifecycle.draft(),
      ]) {
        expect(ServiceLaunchSystem.moveOf(upcoming, next)).toEqual({
          values: { serviceStatus: next.serviceStatus },
          deleteFields: ['launchLocalDate'],
          fields: ['launchLocalDate', 'serviceStatus'],
        });
      }
    });

    it('a day moved: the day alone; the same state: nothing at all', () => {
      expect(
        ServiceLaunchSystem.moveOf(upcoming, ServiceLifecycle.upcoming(MAR_8)),
      ).toEqual({
        values: { launchLocalDate: MAR_8 },
        deleteFields: [],
        fields: ['launchLocalDate'],
      });
      expect(
        ServiceLaunchSystem.moveOf(upcoming, ServiceLifecycle.upcoming(MAR_1)),
      ).toEqual({ values: {}, deleteFields: [], fields: [] });
      expect(
        ServiceLaunchSystem.moveOf(
          ServiceLifecycle.draft(),
          ServiceLifecycle.draft(),
        ).fields,
      ).toEqual([]);
    });

    it('reads only the lifecycle of a whole service — its other fields are never deleted', () => {
      const move = ServiceLaunchSystem.moveOf(
        upcoming,
        ServiceLifecycle.active(),
      );
      expect(move.deleteFields).toEqual(['launchLocalDate']);
    });
  });

  it('is pure: same input → same output, inputs untouched', () => {
    const service = deepFreeze(upcoming);
    const days = deepFreeze([MAR_1, FEB_28]);
    expect(ServiceLaunchSystem.isDue(service, days)).toBe(
      ServiceLaunchSystem.isDue(service, days),
    );
    const once = ServiceLaunchSystem.moveOf(service, ServiceLifecycle.active());
    expect(
      ServiceLaunchSystem.moveOf(service, ServiceLifecycle.active()),
    ).toEqual(once);
    expect(service).toEqual(upcoming);
  });
});
