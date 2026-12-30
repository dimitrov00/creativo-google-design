# G10 · Commission reports by barber

28 December 2026 · [Readiness log](2026-12-28-open-items.md)

In Analytics, sign in as a shop administrator with reporting access. Open
**Compare a month with the till**, select a location and a complete calendar
month, then load it. The support view and regular staff do not have access.
Use synthetic rates and register figures for this rehearsal.

1. Open **Commission report by barber**. Select the barber, service value before
   or after discounts, and whether to add all tips or display them separately.
   Enter the rate in effect on the first day of the month. For a change,
   enter the new rate and the first service date it applies to. Dates must
   increase. Rates accept 0 through 100% with up to two decimal places.
2. Check worked seats against the day totals. A shared visit gives each
   barber only their worked seats and recorded tips. The existing seat
   allocation divides discounts proportionally and assigns spare cents by
   largest remainder. Deposits and prepaid credit reduce the amount due at
   the till without reducing service value. Commission rounds once per
   barber and service day, with half cents rounded up.
3. For the [funded visit fixture](../../apps/web/e2e/chair-earnings.spec.ts),
   try 37.50% after discounts. A €10 service paid with a €2 deposit and €8
   cash produces €3.75 commission. A 40% rate effective on the visit date
   changes the draft to €4. Remove the change to restore €3.75.
4. Enter €7.99 cash and €0 card for the month. Export stays locked even
   though the discrepancy is small. Correct cash to €8. Export the draft
   and check that the only row contains 1,000 service cents, 3,750 basis
   points and 375 commission cents. The semicolon-delimited file identifies
   the shop and barber using prefixed, encoded IDs. It omits client, visit
   and payment identifiers. Keep downloaded files private.
5. Refresh after a correction. Missing, changed and reversed receipts hold
   the associated work and tips at zero. Unresolved visits, unsafe deposit
   credits and excluded bills also prevent export. With daily register
   counts, offsetting discrepancies on different days still block export.
   Switching barber now keeps separate entries in memory. Closing the
   commission section, refreshing the report or leaving clears the draft.

## Save a rate file and resume

1. Complete both choices and all dates for each barber you start. You can
   leave other barbers untouched and fill in their rates later. A partially
   entered schedule blocks saving until corrected. Choose **Save rates as
   CSV** and keep the downloaded file private. This file contains rate
   terms and encoded shop and barber identifiers. It omits earnings,
   register figures, client details and payment records.
2. Reopen the report for the same shop and month and select **Open a rates
   file**. Review the number of schedules, the barbers and the recalculated
   drafts. **Keep current rates** cancels the import. **Replace rates**
   replaces the entire draft, including clearing entries omitted from the
   file. Recheck each rate and tip policy before using it.
3. Use UTF-8 semicolon-separated files up to 512 KiB. Keep the template
   header, calendar dates and identifiers unchanged. A different shop,
   month, currency or unknown barber, a repeated effective date, an invalid
   percentage or a policy change within one schedule rejects the whole
   file. If the register or draft changes during import, repeat the import.

## Compare independently recorded amounts

1. Complete every barber's rates and reconcile the register. **Download
   blank commission template** becomes available when the work and payments
   clear review. Use the barber names and file identifiers shown together
   on screen to identify the correct rows. The file contains identifiers
   and blank amounts. Avoid adding names, notes or extra columns.
2. Enter each amount independently from a separate record covering the
   same shop, month and commission basis. For example, include tips only
   for barbers whose draft includes them. Use whole euro cents in
   `recordedCents` and enter `0` for a known zero. **Compare recorded commissions**
   shows each recorded amount minus that barber's draft. Missing rows and
   blank amounts stay unknown. A duplicate barber, an unknown identifier or
   an invalid amount rejects the file and clears the previous result.
3. With the 40% rate from step 3 above, try `399`, then `400`. The first
   file shows a one-cent shortfall. The second matches. Changing a rate or
   register amount clears that comparison. Reopen the file to check again.
   The [two-barber tests](../../libs/domains/src/analytics/systems/chair-period.system.spec.ts)
   also verify that opposite differences cannot cancel each other.
4. The comparison covers the currently loaded monthly totals per barber.
   It cannot authenticate either file or reveal offsetting errors within a
   single barber's total. Review the underlying daily statements before
   deciding how to address a difference.

The snapshot uses the latest receipt for each service, including corrections.
A later reversal can therefore change an earlier month's preview. Rates
and comparison figures stay in memory unless you explicitly save a file.
The owner chose reporting only. Payroll, rate approval and disbursements
stay entirely outside Creativo. An exact match verifies the two reports
agree for this period. It never authorizes or initiates a payment.
