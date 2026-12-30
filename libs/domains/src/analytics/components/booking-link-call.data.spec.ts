import { describe, expect, it } from 'vitest';
import {
  BookingLinkCall as Call,
  BookingLinkChannel as Channel,
} from './booking-link-call.data';

describe('BookingLinkCall', () => {
  it('rejects missing and duplicate channels, negative counts and impossible rates', () => {
    const service = {
      channel: Channel.Service,
      opens: 2,
      stale: 0,
      confirmed: 1,
    };
    const barber = { ...service, channel: Channel.Barber };
    const both = { ...service, channel: Channel.Both };
    const channels = [service, barber, both];
    expect(Call.decodeReport({ channels })).toEqual({
      ok: true,
      value: { channels },
    });
    for (const bad of [
      [],
      [service, service, barber],
      [service, barber],
      [service, barber, { ...both, stale: -1 }],
      [service, barber, { ...both, confirmed: 3 }],
      [service, barber, { ...both, opens: 1.5 }],
    ]) {
      expect(Call.decodeReport({ channels: bad }).ok).toBe(false);
    }
    expect(Call.decodeTracked({ accepted: false })).toEqual({
      ok: true,
      value: { accepted: false },
    });
    expect(Call.decodeTracked({ accepted: 1 }).ok).toBe(false);
  });
});
