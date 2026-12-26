/*
 * A RUN OF ITEMS, in words — «Оборот: Фейд 2464,00 €, Класическо
 * подстригване 2711,67 €»: every item after the first joins the run through
 * the catalogue's `staff.listMore` («{{list}}, {{item}}»), so the joint is
 * the language's word, not a comma glued in code. A run of readings, not a
 * sentence: no «и» before the last item, which `Intl.ListFormat` would add.
 * One home for the schedule's visit sheet and the staff analytics screen,
 * as `span.words.ts` is.
 */

/** The run from a host's `translate`; no items is no words. */
export function listWords(
  items: readonly string[],
  translate: (
    key: string,
    params: Readonly<Record<string, string | number>>,
  ) => string,
): string {
  return items.length === 0
    ? ''
    : items.reduce((list, item) => translate('staff.listMore', { list, item }));
}
