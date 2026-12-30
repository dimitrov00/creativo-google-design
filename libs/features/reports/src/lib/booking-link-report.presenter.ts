import {
  BookingLinkCall,
  BookingLinkChannel,
} from '@creativo/domains/analytics/components';
import {
  formatCount,
  formatDayShort,
  formatPercent,
} from '@creativo/ui/foundations/formatting';
import type { AnalyticsWords } from './analytics.words';

export function bookingLinkReportVm(
  report: BookingLinkCall.Report,
  period: BookingLinkCall.Period,
  words: AnalyticsWords,
) {
  const { lang, home } = words;
  const copy = home.bookingLinks;
  const labels = {
    [BookingLinkChannel.Service]: copy.service,
    [BookingLinkChannel.Barber]: copy.barber,
    [BookingLinkChannel.Both]: copy.both,
  };
  const from = formatDayShort(period.startDate, period.endDate, lang);
  const to = formatDayShort(period.endDate, period.endDate, lang);
  return {
    dates: copy.range(from === to ? from : words.range(from, to)),
    empty: BookingLinkCall.empty(report) ? copy.empty : null,
    rows: report.channels.map((row) => {
      const rate = BookingLinkCall.rate(row);
      return {
        channel: row.channel,
        label: labels[row.channel],
        counts: copy.counts(
          formatCount(row.opens, lang),
          formatCount(row.confirmed, lang),
          formatCount(row.stale, lang),
        ),
        rate: rate === null ? '—' : formatPercent(rate, lang),
      };
    }),
  };
}
