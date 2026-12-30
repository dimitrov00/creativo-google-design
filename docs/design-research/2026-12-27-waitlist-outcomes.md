# Waitlist outcomes

Open **Reports** as a shop admin, select the whole team and choose one or more locations if needed. Expand **Waitlist offers**. The dates shown are appointment dates, clipped to today and up to six preceding shop days. A day drops out as soon as its earliest possible record expires at midnight UTC. Older periods, personal reports, cached results and delegated staff reports omit this section.

## What the numbers mean

| Figure                        | What counts                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Matching requests             | A distinct request that passed the initial fit and notification cooldown checks for the selected dates and locations. Two people may qualify before one holds the chair. |
| Distinct openings             | Each combination of salon, day, barbers and service times actually offered. A handoff of the same chairs counts once.                                                    |
| Offers                        | Each five-minute hold issued with an inbox notice, including repeated rounds.                                                                                            |
| Accepted                      | A booking that claimed that exact hold before its deadline. The average delay runs from issuing the hold to booking, in seconds.                                         |
| Completed                     | An accepted visit with at least one worked seat on an originally offered chair at its original time. A party counts once. Corrections can lower this figure.             |
| Expired, withdrawn or pending | An unclaimed hold past its deadline, withdrawn before the deadline, or still available. A late cleanup job cannot extend the reporting deadline.                         |
| Push failed                   | At least one service rejection or expired subscription and no push service acceptance for the offer.                                                                     |
| Push unknown                  | No recorded service result. This includes no subscription, delivery switched off, a stale offer or an interrupted callback.                                              |

Service acceptance cannot prove that a person saw the alert. Verify closed-app delivery separately with a consenting tester. Never copy a name, contact address, subscription or notification text into a rehearsal log.

## Reconcile a sample

Use two test requests for the same chair. Let one hold expire and claim the next. Expect one opening, two offers, one expiry and one acceptance. Complete the appointment on the original chair and refresh. The worked count should rise by one. Correct it to a no-show and refresh again. Only the worked count should fall.

The [matcher](../../libs/domains/src/waitlist/pipelines/match-waitlist.pipeline.ts) writes private evidence in the same transaction as the hold. The [report](../../libs/domains/src/analytics/systems/waitlist-report.system.ts) checks booked visits directly, including when daily figures came from storage. Reporting starts when evidence is recorded. There is no reconstruction from historical inbox messages. The server refuses a report over 2,000 matching request records instead of returning partial figures.

The private record expires seven days after the last watched date. Export format 5 and erasure both find records by account even if the request itself has already expired. Only aggregate counts, dates and the mean claim time reach the report.
