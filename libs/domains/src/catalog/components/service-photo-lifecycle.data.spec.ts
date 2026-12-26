import { describe, expect, it } from 'vitest';
import { utcMs } from '@creativo/domains/contracts/testing';
import {
  ServicePhotoLifecycle,
  ServicePhotoStatus,
} from './service-photo-lifecycle.data';

/*
 * A gallery photo's lifecycle (`docs/designs/catalogue-editor.md`
 * «Gallery»): two flat variants, each with its own entering stamp, so a
 * transition between them deletes the other's.
 */

const AT = utcMs('2026-12-17T09:00:00Z');

describe('ServicePhotoStatus', () => {
  it('names the two states, SCREAMING, each once', () => {
    expect(ServicePhotoLifecycle.STATUSES).toEqual([
      'PUBLISHED',
      'AWAITING_CONSENT',
    ]);
  });
});

describe('ServicePhotoLifecycle', () => {
  it('each variant carries its own stamp, and only it', () => {
    expect(ServicePhotoLifecycle.published(AT)).toEqual({
      servicePhotoStatus: ServicePhotoStatus.Published,
      publishedAtUtcMs: AT,
    });
    expect(ServicePhotoLifecycle.awaitingConsent(AT)).toEqual({
      servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
      consentAwaitedSinceUtcMs: AT,
    });
  });

  it('isPublished(): the published variant only', () => {
    expect(
      ServicePhotoLifecycle.isPublished(ServicePhotoLifecycle.published(AT)),
    ).toBe(true);
    expect(
      ServicePhotoLifecycle.isPublished(
        ServicePhotoLifecycle.awaitingConsent(AT),
      ),
    ).toBe(false);
  });
});
