import type { FeedbackCall } from '@creativo/domains/customers/components';

export function ratingsVm(
  report: FeedbackCall.Ratings,
  summary: { readonly count: number; readonly average: number | null },
  locale: string,
) {
  return {
    count: summary.count,
    average:
      summary.average?.toLocaleString(locale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }) ?? null,
    latest: report.latest,
    buckets: report.buckets.map((count, i) => ({ score: i + 1, count })),
  };
}
