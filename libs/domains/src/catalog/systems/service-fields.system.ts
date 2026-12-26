import {
  LocalizedText,
  type ServiceFields,
} from '@creativo/domains/catalog/components';

/** The service's own fields, ascending — what a row about them may name. */
const FIELDS = [
  'categoryId',
  'cleanupMinutes',
  'currency',
  'description',
  'durationMinutes',
  'name',
  'priceCents',
  'setupMinutes',
] as const;

/** One of a service's own fields. */
export type ServiceFieldName = (typeof FIELDS)[number];

/**
 * A service's own fields compared and cut (`ServiceFields`: the words, the
 * category and the five terms) — the one comparison `CHANGE_SERVICE`, a
 * saved draft and a scheduled change's fold all write by, so "only what
 * changed is written" means the same thing to each.
 */
export const ServiceFieldsSystem = {
  /** Every own field, ascending. */
  FIELDS,

  /** The own fields `next` changes on `stored`, ascending — `[]` when none. */
  changedOf(
    stored: ServiceFields,
    next: ServiceFields,
  ): readonly ServiceFieldName[] {
    const changed: ServiceFieldName[] = [];
    for (const field of FIELDS) {
      const same =
        field === 'name' || field === 'description'
          ? LocalizedText.equals(stored[field], next[field])
          : stored[field] === next[field];
      if (!same) changed.push(field);
    }
    return changed;
  },

  /** The named fields' values, read off `fields` — a root-field update (Law 5). */
  valuesOf(
    fields: ServiceFields,
    names: readonly ServiceFieldName[],
  ): { readonly [field: string]: unknown } {
    const values: { [field: string]: unknown } = {};
    for (const name of names) values[name] = fields[name];
    return values;
  },
} as const;
