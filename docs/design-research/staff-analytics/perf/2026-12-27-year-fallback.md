# Annual reports with incomplete stored days

The local [reporting pipeline tests](../../../../libs/domains/src/analytics/pipelines/staff-analytics.pipeline.spec.ts)
count the queries that vary with day coverage. The fixture has two barbers,
the clock set to 28 September 2026 in Sofia and a January to December report.
The year contains 538 completed barber-days through 26 September.

| Read path                  | Stored days returned | Visit queries, including next week | Booking time ranges | Stored day ranges | Total queries in these three categories |
| -------------------------- | -------------------: | ---------------------------------: | ------------------: | ----------------: | --------------------------------------: |
| Live                       |                    0 |                                 26 |                   9 |                 0 |                                      35 |
| Three missing barber-days  |                  535 |                                  8 |                   1 |                 1 |                                      10 |
| Every completed day stored |                  538 |                                  8 |                   0 |                 1 |                                       9 |

These are deterministic query counts from the in-memory adapters. Each
visit query accepts up to 30 keys. The totals exclude access, roster,
policy, client statistics and other reads shared across both paths.
Firestore billing depends on returned documents and index entries.
The sparse fixture may read more documents on the stored path even though
it makes fewer queries. Measure billed reads at representative volume
before enabling the production flag.

The live fallback previously used a single booking range with a 20,000
document limit for a whole year. The [design](../../../designs/staff-analytics-v2.md)
allows about 50,000 annual shop visits. Long reports now read disjoint
windows of at most 32 local dates, including the day after a missing day
for rebooking. A failed range fails the whole report. For the three missing
barber-days on 14 and 15 September, only 14 through 16 September are read
for follow-ups.

## Eight barbers and 16,000 completed visits

The [annual report check](../../../../libs/domains/src/analytics/pipelines/staff-analytics.pipeline.spec.ts) uses 250 working days, eight barbers and eight half-hour visits per barber on each working day. Each service costs €20. The report runs on 2 January 2027 for calendar year 2026 in Sofia. The daily writer computes the same figures used by the report. One run omits all eight summaries on 30 March, the first Monday after the spring clock change.

| Path           | Stored days | Visit queries including next week | Booking time ranges | Stored day ranges | Total for these categories |
| -------------- | ----------: | --------------------------------: | ------------------: | ----------------: | -------------------------: |
| Live           |           0 |                               100 |                  12 |                 0 |                        112 |
| All days saved |       2,920 |                                 2 |                   0 |                 1 |                          3 |
| Eight missing  |       2,912 |                                 3 |                   1 |                 1 |                          5 |

All three reports agree on €320,000 and 480,000 worked minutes. The test compares the full report except for its missing-day count. It counts calls to the in-memory adapters. These counts exclude shared reads and do not predict a bill. The smaller Firestore emulator check includes additional read categories. Keep live reporting active until measured cost, actual index readiness and expiry have been verified separately.

## First visits in a full year

The counts above exclude the queries for first visits that all three paths
share. A single annual query could refuse a report with more than 20,000
new clients. A year now takes four disjoint first-visit queries, each
covering at most 93 shop dates. A month together with its comparison still
fits in one. Each query retains its 20,000-document limit. A failed or
over-limit query fails the report so a partial total cannot reach the CSV.

The [synthetic year](../../../../libs/domains/src/analytics/pipelines/staff-analytics.pipeline.spec.ts)
places 137 first visits on each of 365 days. Its four reads return 12,741,
12,741, 12,741 and 11,782 records, giving 50,005 new clients. These are
fixture counts. The [server adapter](../../../../apps/functions/src/adapters/firestore-analytics.adapter.ts)
requests only the customer id, first visit date, barber ids and location.
This keeps visit histories and future appointments out of that response.
Field selection does not imply a reduction in billed document reads.

## Detecting and repairing a misplaced day

A stored day's document key must identify the barber and date in the body.
Every location share must agree with the parent day's barber, date and
currency. The reader logs a malformed day and uses live data for the
affected key. The recompute treats it as missing when it scans the key.
Check the affected dates against the sweep window before interpreting a
healthy checkpoint as evidence of repair.

The [local day-writer check](../../../../apps/functions/src/integration/write-analytics-day.integration.spec.ts)
compares both shops after a late reassignment and no-show. It checks the
actual expiry timestamp on a rewritten document, then simulates expiry
by removing one day and corrupts the other day's location shares. The
affected location must still agree with its live report. The
[recompute check](../../../../apps/functions/src/integration/analytics-recompute.integration.spec.ts)
places a different barber's data at a valid key, then checks the repaired
record, the completed job stamp, definition version and failure count.
The emulator does not run managed expiry or prove index readiness.

## What to verify before enabling stored reads

- Compare the live and stored yearly figures for each location and the
  whole shop after changing an old worked visit to another barber's no-show.
  The [day writer test](../../../../apps/functions/src/integration/write-analytics-day.integration.spec.ts)
  checks both affected days. The [export test](../../../../libs/features/reports/src/lib/analytics-export.presenter.spec.ts)
  reconciles takings and tips across monthly rows and service takings in
  Bulgarian and English.
- Confirm a barber can only request their permitted scope. The
  [callable tests](../../../../apps/functions/src/integration/staff-analytics.integration.spec.ts)
  and [Firestore rules tests](../../../../libs/infrastructure/firebase/firestore/src/testing/firestore.rules.integration.spec.ts)
  cover the two access paths.
- On the target project, check the `analyticsDays` composite on
  `barberId` and `localDate` is ready and the `purgeAt` TTL is active.
  The [index check](../../../../tools/verify/indexes/analytics-indexes.spec.mjs)
  verifies the local declaration. The [TTL test](../../../../apps/functions/src/adapters/firestore-ttl.adapter.spec.ts)
  pins expiry at 400 days after the shop date's UTC midnight.
- Check `backfillJobs/analyticsRecompute` for the current definition, a
  recent `jobFinishedAtUtcMs` and `jobFailed: 0`. The [recompute test](../../../../apps/functions/src/integration/analytics-recompute.integration.spec.ts)
  exercises a missed night and stale data. Compare a representative
  shop-year and barber-year against the [existing latency budgets](pr4b-year.md)
  while recording actual document reads. This change keeps production
  stored reads off.
