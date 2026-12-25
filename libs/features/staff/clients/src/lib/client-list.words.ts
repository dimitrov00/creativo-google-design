import { pluralForm } from '@creativo/infrastructure/i18n';

/** `translate(key, params)` in the language the catalogue has loaded. */
export type Translate = (
  key: string,
  params?: Readonly<Record<string, unknown>>,
) => string;

/**
 * The words the client list prints from values (`staff.clients.*`). The
 * page's fixed labels are read by its template.
 */
export type ClientListWords = {
  /** «12 посещения» */
  readonly visits: (count: number) => string;
  /** «1 неявяване» */
  readonly noShows: (count: number) => string;
  readonly never: string;
  /** «последно 4.09» */
  readonly last: (date: string) => string;
  /** «час на 28.12, 10:00» */
  readonly next: (when: string) => string;
  /** «3 намерени клиенти» — said by a screen reader once a search answers. */
  readonly found: (count: number) => string;
};

/** The client list's words in one language. */
export function clientListWordsOf(
  translate: Translate,
  locale: string,
): ClientListWords {
  const at = (key: string, params?: Readonly<Record<string, unknown>>) =>
    translate(`staff.clients.${key}`, params);
  const counted = (key: string) => (count: number) =>
    at(`${key}.${pluralForm(count, locale)}`, { count });
  return {
    visits: counted('visits'),
    noShows: counted('noShows'),
    never: at('never'),
    last: (date) => at('last', { date }),
    next: (when) => at('next', { when }),
    found: counted('found'),
  };
}
