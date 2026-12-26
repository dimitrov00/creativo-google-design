import {
  type BarberId,
  LocalDate,
  Result,
} from '@creativo/domains/foundation/primitives';
import { LogEvent } from '@creativo/domains/contracts/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { BookingPolicy } from '@creativo/domains/booking/components';
import type { CapacityEntry } from '@creativo/domains/scheduling/components';
import type {
  BarberListPorts,
  CapacityReadPorts,
  LeadTimeWritePorts,
  PolicyReadPorts,
} from '@creativo/domains/scheduling/ports';
import type {
  LiveBarberListPorts,
  DefaultLocationPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import type { ClockPorts, LogPorts } from '@creativo/domains/contracts/ports';
import { LeadTimeSystem } from '@creativo/domains/analytics/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { readShopZone } from '@creativo/domains/scheduling/zone';

/**
 * `sampleLeadTime` — how far out each rostered barber's first free day is,
 * sampled once a day (`sample-lead-time.ts`, blueprint §4.1): "how far
 * ahead was Ivan booked on 14 July" is a question about the future as it
 * looked that morning, so a sample not taken is a sample lost.
 *
 * Read off the capacity rollup — the month documents the horizon spans, read
 * ONCE and shared by every barber — so the number an owner sees agrees with
 * what a client would have found on the calendar (`LeadTimeSystem`, a LOWER
 * bound: the rollup stores a day's free minutes as a sum). A day must hold
 * one slot step of free time to count. One barber's failed write never
 * costs the others their sample; a missing row is honest. The writer stamps
 * the TTL (`writeLeadTimeSample`, F1-7). Runs daily, ungated (F1-2).
 *
 * Its "today" is the default location's (F-4: a barber's capacity spans
 * every shop), read once — after the policy; a zone that cannot be read is
 * the run's store failure. The run takes no command: the tick carries
 * nothing the sample reads.
 */

/** The barbers sampled, in roster order. */
export type SampleLeadTimeAnswer = {
  readonly sampledBarberIds: readonly BarberId[];
};

export type SampleLeadTimePorts = ClockPorts &
  BarberListPorts &
  LiveBarberListPorts &
  CapacityReadPorts &
  PolicyReadPorts &
  LocationLoadPorts &
  DefaultLocationPorts &
  LeadTimeWritePorts &
  LogPorts;

export const sampleLeadTime =
  (ports: SampleLeadTimePorts) =>
  async (): Promise<Result<SampleLeadTimeAnswer, RepositoryError>> => {
    const policy = await ports.loadPolicy();
    if (!policy.ok) return policy;
    const zone = await readShopZone(ports)(null);
    if (!zone.ok) return zone;
    const sampledAtUtcMs = ports.nowUtcMs();
    const from = ZonedTimeSystem.shopNow(sampledAtUtcMs, zone.value).localDate;
    const to = BookingPolicy.horizonEndFrom(policy.value, from);

    // The month documents the horizon spans — read once, for every barber.
    const months = await ports.loadCapacityMonths(
      LocalDate.monthKeysBetween(from, to),
    );
    if (!months.ok) return months;
    const entries: CapacityEntry[] = [];
    for (const month of months.value) {
      if (month !== null) entries.push(...month.entries);
    }

    // The ROSTER is the population, not the catalogue — narrowed to the
    // LIVE barbers (team onboarding D3): a draft being set up and a leaver
    // whose roster has not closed yet are nobody's lead time.
    const rostered = await ports.listBarbers();
    if (!rostered.ok) return rostered;
    const live = await ports.listLiveBarberIds();
    if (!live.ok) return live;
    const barbers = Result.ok(
      rostered.value.filter((barberId) => live.value.includes(barberId)),
    );
    const threshold = BookingPolicy.freeThreshold(policy.value);
    const sampledBarberIds: BarberId[] = [];
    for (const barberId of barbers.value) {
      const sample = LeadTimeSystem.sample(
        entries,
        barberId,
        from,
        to,
        threshold,
        sampledAtUtcMs,
      );
      try {
        const written = await ports.writeLeadTimeSample({
          id: sample.id,
          ...sample.body,
        });
        if (written.ok) {
          sampledBarberIds.push(barberId);
          continue;
        }
        ports.log('error', LogEvent.LeadTimeSampleFailed, {
          barberId,
          error: written.error,
        });
      } catch (error) {
        ports.log('error', LogEvent.LeadTimeSampleFailed, {
          barberId,
          error,
        });
      }
    }
    return Result.ok({ sampledBarberIds });
  };
