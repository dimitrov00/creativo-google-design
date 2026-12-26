import type { ServiceId } from '@creativo/domains/foundation/primitives';

/**
 * Whether a service is an ADD-ON — styling with pomade, a face massage,
 * eyebrows, ears: sold only beside another service, in the same visit with
 * the same barber, never on its own — and beside which
 * (`docs/designs/catalogue-editor.md` «Add-ons»; owner, 2026-12-18).
 *
 * The link is stored on the add-on, one id list as `conflictsWith` is
 * (Law 5): `offeredWith` names the services sold on their own that offer
 * it, and EMPTY means every one of them, those added later included (as
 * empty `locationIds` means every location). A service that is no add-on
 * offers with nothing: its list is empty. The link is written now by
 * whichever act saves the sheet — never drafted or scheduled: booking asks
 * for add-ons before a day is picked, so whether a service is one cannot
 * depend on the day.
 */
export type ServiceAddOn = {
  /** Offered only as an add-on to another service, never on its own. */
  readonly upsellOnly: boolean;
  /** The services it is offered with — empty: every one (an add-on's), or none (a service's own). */
  readonly offeredWith: readonly ServiceId[];
};

export const ServiceAddOn = {
  /** The slice's two field names, ascending — what an audit row names. */
  FIELDS: ['offeredWith', 'upsellOnly'] as const,

  /** A service sold on its own. */
  none(): ServiceAddOn {
    return { upsellOnly: false, offeredWith: [] };
  },

  /** An add-on offered with every service sold on its own. */
  withEvery(): ServiceAddOn {
    return { upsellOnly: true, offeredWith: [] };
  },

  /** An add-on offered with the services named. */
  with(offeredWith: readonly ServiceId[]): ServiceAddOn {
    return { upsellOnly: true, offeredWith };
  },

  /** Whether `addOn` is an add-on offered with every service sold on its own. */
  withEveryService(addOn: ServiceAddOn): boolean {
    return addOn.upsellOnly && addOn.offeredWith.length === 0;
  },

  /** Whether two lists name the same services, in any order. */
  sameServices(a: readonly ServiceId[], b: readonly ServiceId[]): boolean {
    if (a.length !== b.length) return false;
    for (const id of a) {
      if (!b.includes(id)) return false;
    }
    for (const id of b) {
      if (!a.includes(id)) return false;
    }
    return true;
  },

  /** Whether two slices say the same — the same services, in any order. */
  equals(a: ServiceAddOn, b: ServiceAddOn): boolean {
    return (
      a.upsellOnly === b.upsellOnly &&
      ServiceAddOn.sameServices(a.offeredWith, b.offeredWith)
    );
  },
} as const;
