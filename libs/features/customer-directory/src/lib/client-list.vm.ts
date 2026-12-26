import type { CustomerId } from '@creativo/domains/foundation/primitives';
import type { UiMarkedRun } from '@creativo/ui/patterns';

/** One client on the list, worded. */
export type ClientListRowVm = {
  readonly customerId: CustomerId;
  readonly name: string;
  /** The name with what was typed marked. */
  readonly nameRuns: readonly UiMarkedRun[];
  /** Their number, or their mail — whichever the typing matched, else the number. */
  readonly contactRuns: readonly UiMarkedRun[] | null;
  /**
   * What their visits come to, one fact each: «12 посещения», «последно
   * 4.09», «час на 28.12, 10:00», «1 неявяване». `[]` until the figures are
   * read — never «Още няма посещения» about someone whose figures are not
   * known.
   */
  readonly facts: readonly string[];
  readonly testId: string;
};
