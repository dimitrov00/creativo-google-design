import type { TillMonthCall } from '@creativo/domains/analytics/components';
import type { ChairStatement } from '@creativo/domains/analytics/systems';

/** Stable, unlocalised columns with integer minor units. Prefix and encode
 * the two external identifiers to keep them literal in spreadsheet readers. */
export function chairCsv(
  report: TillMonthCall.Report,
  statement: ChairStatement,
): string {
  const header = [
    'document',
    'monthStart',
    'location',
    'barber',
    'serviceDate',
    'receiptState',
    'seats',
    'splitSeats',
    'currency',
    'netCents',
    'discountCents',
    'tipsCents',
    'commissionBasis',
    'tipPolicy',
    'effective',
    'basisPoints',
    'basisCents',
    'commissionCents',
    'includedTipsCents',
    'draftCents',
  ];
  const rows = statement.lines.map((line) => [
    'DRAFT',
    report.monthStart,
    'shop-' + encodeURIComponent(report.locationId),
    'barber-' + encodeURIComponent(statement.barberId),
    line.localDate,
    line.chairSettlement,
    line.seats,
    line.splitSeats,
    'EUR',
    line.netCents,
    line.discountCents,
    line.tipsCents,
    statement.commissionBasis,
    statement.tipPolicy,
    line.effective,
    line.basisPoints,
    line.basisCents,
    line.commissionCents,
    line.includedTipsCents,
    line.draftCents,
  ]);
  return (
    '\uFEFF' +
    [header, ...rows].map((row) => row.join(';')).join('\r\n') +
    '\r\n'
  );
}
