import type { ShopNow } from '@creativo/domains/foundation/components';
import type {
  ClientStatsRecord,
  Customer,
} from '@creativo/domains/customers/entities';
import { ClientDirectorySystem } from '@creativo/domains/customers/systems';
import {
  ClientQuerySystem,
  type ParsedClientQuery,
} from '@creativo/domains/customers/records';
import { PhoneSystem } from '@creativo/domains/foundation/systems';
import {
  formatDayShort,
  formatMinute,
} from '@creativo/ui/foundations/formatting';
import type { ClientListWords } from './client-list.words';
import type { ClientListRowVm } from './client-list.vm';

/** What every row is worded from, beside the client. */
export type ClientListInput = {
  readonly customers: readonly Customer[];
  /**
   * The figures read so far, by record: `null` for a client no visit was
   * ever counted for; no entry while they are not known.
   */
  readonly stats: ReadonlyMap<string, ClientStatsRecord | null>;
  readonly parsed: ParsedClientQuery;
  /** The shop's dial code, which a typed «088…» is read in. */
  readonly callingCode: string;
  /** The shop's own today; `null` until its zone is known, and then no figure is said. */
  readonly now: ShopNow | null;
  readonly locale: string;
  readonly words: ClientListWords;
};

function contactRunsOf(
  customer: Customer,
  input: ClientListInput,
): ClientListRowVm['contactRuns'] {
  const { parsed, callingCode } = input;
  const mail =
    customer.email === null
      ? null
      : ClientQuerySystem.emailSegments(customer.email, parsed);
  if (mail !== null && mail.some((run) => run.hit)) return mail;
  if (customer.phone === null) return mail;
  return ClientQuerySystem.phoneSegments(
    PhoneSystem.formatInternational(customer.phone),
    parsed,
    callingCode,
  );
}

function factsOf(
  stats: ClientStatsRecord | null | undefined,
  now: ShopNow | null,
  locale: string,
  words: ClientListWords,
): readonly string[] {
  if (stats === undefined || now === null) return [];
  if (stats === null) return [words.never];
  const facts: string[] = [
    stats.lifetimeVisitsCompleted === 0
      ? words.never
      : words.visits(stats.lifetimeVisitsCompleted),
  ];
  if (stats.lastVisitLocalDate !== null) {
    facts.push(
      words.last(
        formatDayShort(stats.lastVisitLocalDate, now.localDate, locale),
      ),
    );
  }
  const next = ClientDirectorySystem.nextVisitAhead(stats, now);
  if (next !== null) {
    const day = formatDayShort(next.localDate, now.localDate, locale);
    facts.push(words.next(`${day}, ${formatMinute(next.minute, locale)}`));
  }
  if (stats.lifetimeNoShows > 0) {
    facts.push(words.noShows(stats.lifetimeNoShows));
  }
  return facts;
}

/** The clients on screen, in the order they were answered. */
export function clientListRows(
  input: ClientListInput,
): readonly ClientListRowVm[] {
  return input.customers.map((customer) => ({
    customerId: customer.id,
    name: customer.displayName,
    nameRuns: ClientQuerySystem.nameSegments(
      customer.displayName,
      input.parsed,
    ),
    contactRuns: contactRunsOf(customer, input),
    facts: factsOf(
      input.stats.get(customer.id),
      input.now,
      input.locale,
      input.words,
    ),
    testId: `staff-client-${customer.id}`,
  }));
}
