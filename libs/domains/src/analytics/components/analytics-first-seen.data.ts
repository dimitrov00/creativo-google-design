import type {
  ClientStats,
  ClientStatsKey,
} from '@creativo/domains/customers/components';
import {
  BarberId,
  CustomerId,
  LocalDate,
  LocationId,
  StoredFields,
} from '@creativo/domains/foundation/primitives';

/** Only the first-visit fields an analytics query needs from clientStats. */
export type AnalyticsFirstSeen = ClientStatsKey &
  Pick<
    ClientStats,
    'firstVisitLocalDate' | 'firstVisitBarberIds' | 'firstVisitLocationId'
  >;

export const AnalyticsFirstSeen = {
  fields: [
    'customerId',
    'firstVisitLocalDate',
    'firstVisitBarberIds',
    'firstVisitLocationId',
  ] as const,
  /** A range on firstVisitLocalDate never returns a client without a first visit. */
  isStoredRow(raw: unknown): raw is AnalyticsFirstSeen {
    return (
      StoredFields.isRecord(raw) &&
      CustomerId.is(raw['customerId']) &&
      LocalDate.is(raw['firstVisitLocalDate']) &&
      LocationId.is(raw['firstVisitLocationId']) &&
      StoredFields.isArrayOf(raw['firstVisitBarberIds'], BarberId.is)
    );
  },
} as const;
