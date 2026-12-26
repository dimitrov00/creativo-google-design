import { describe, expect, it } from 'vitest';
import { PointsError, PointsErrorCode } from './points.error';

describe('PointsError', () => {
  it('builds each struct with its errorCode and i18n params', () => {
    expect(PointsError.invalid(-1)).toEqual({
      errorCode: 'ENGAGEMENT_POINTS_INVALID',
      attempted: -1,
    });
    expect(PointsError.insufficient(10, 5)).toEqual({
      errorCode: 'ENGAGEMENT_POINTS_INSUFFICIENT',
      requested: 10,
      balance: 5,
    });
  });

  it('keeps every code under the ENGAGEMENT_ prefix, each once', () => {
    const codes = Object.values(PointsErrorCode);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes)
      expect(code).toMatch(/^ENGAGEMENT_POINTS_[A-Z]+$/);
  });
});
