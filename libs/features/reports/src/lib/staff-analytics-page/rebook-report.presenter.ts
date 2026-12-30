import { RebookTrial } from '@creativo/domains/analytics/components';
import { formatCount } from '@creativo/ui/foundations/formatting';

export function rebookReportVm(report: RebookTrial.Report, lang: string) {
  const difference = RebookTrial.difference(report);
  return {
    immediate: formatCount(report.immediate, lang),
    immediateWorked: formatCount(report.immediateWorked, lang),
    delayed: formatCount(report.delayed, lang),
    delayedWorked: formatCount(report.delayedWorked, lang),
    pending: formatCount(report.pending, lang),
    excluded: formatCount(report.excluded, lang),
    difference:
      difference === null
        ? null
        : formatCount(Math.round(100 * difference), lang),
    limited: report.limited,
  };
}
