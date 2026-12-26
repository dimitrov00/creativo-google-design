import { describe, expect, it } from 'vitest';
import { localDate } from '@creativo/domains/contracts/testing';
import { ServiceLifecycle } from './service-lifecycle.data';
import { ServiceStatus } from './service-status.data';

describe('ServiceLifecycle', () => {
  const launch = localDate('2027-03-01');
  const upcoming = ServiceLifecycle.upcoming(launch);
  const archived: ServiceLifecycle = { serviceStatus: ServiceStatus.Archived };

  it('builds each state flat, the launch day on the upcoming one only', () => {
    expect(ServiceLifecycle.draft()).toEqual({ serviceStatus: 'DRAFT' });
    expect(upcoming).toEqual({
      serviceStatus: 'UPCOMING',
      launchLocalDate: '2027-03-01',
    });
    expect(ServiceLifecycle.active()).toEqual({ serviceStatus: 'ACTIVE' });
  });

  it('cuts the lifecycle out of a whole service, and nothing else', () => {
    const service = { ...upcoming, sortOrder: 3, priceCents: 2800 };
    expect(ServiceLifecycle.of(service)).toEqual(upcoming);
    expect(ServiceLifecycle.of({ ...archived, sortOrder: 1 })).toEqual(
      archived,
    );
  });

  it('a service is published once it has been listed — active or archived', () => {
    expect(ServiceLifecycle.isPublished(ServiceLifecycle.active())).toBe(true);
    expect(ServiceLifecycle.isPublished(archived)).toBe(true);
    expect(ServiceLifecycle.isPublished(ServiceLifecycle.draft())).toBe(false);
    expect(ServiceLifecycle.isPublished(upcoming)).toBe(false);
  });

  it('guards an archive-or-restore status from the wire, and reads the launch day', () => {
    expect(ServiceLifecycle.isPublishedStatus('ACTIVE')).toBe(true);
    expect(ServiceLifecycle.isPublishedStatus('ARCHIVED')).toBe(true);
    expect(ServiceLifecycle.isPublishedStatus('DRAFT')).toBe(false);
    expect(ServiceLifecycle.isPublishedStatus('UPCOMING')).toBe(false);
    expect(ServiceLifecycle.isPublishedStatus(null)).toBe(false);
    expect(ServiceLifecycle.launchOf(upcoming)).toBe(launch);
    expect(ServiceLifecycle.launchOf(ServiceLifecycle.draft())).toBeNull();
  });
});
