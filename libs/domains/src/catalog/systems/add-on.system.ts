import { ServiceStatus } from '@creativo/domains/catalog/components';
import type { ServiceId } from '@creativo/domains/foundation/primitives';
import type { Service } from '@creativo/domains/catalog/entities';

/** The slice the add-on answers read: who a service is, and whether it is an add-on of whom. */
export type AddOnService = Pick<
  Service,
  'id' | 'upsellOnly' | 'offeredWith' | 'serviceStatus'
>;

/**
 * ADD-ONS (`docs/designs/catalogue-editor.md` «Add-ons») — which services
 * are sold only beside another, and beside which. The link lives on the
 * add-on (`ServiceAddOn`): `offeredWith` names the services that offer it,
 * empty for every service sold on its own. Pure reads over the catalogue as
 * the caller holds it, in its order; nothing here sorts.
 */
export const AddOnSystem = {
  /**
   * Whether `addOn` is offered beside the service `mainId`: it is an
   * add-on, it is not that service, and it names it — or names none, which
   * is every service sold on its own. Whether `mainId` is one is the
   * caller's to know ({@link offeredWith} asks it).
   */
  isOfferedWith(
    addOn: Pick<Service, 'id' | 'upsellOnly' | 'offeredWith'>,
    mainId: ServiceId,
  ): boolean {
    return (
      addOn.upsellOnly &&
      addOn.id !== mainId &&
      (addOn.offeredWith.length === 0 || addOn.offeredWith.includes(mainId))
    );
  },

  /**
   * The add-ons a client may take beside `main`, in the order of
   * `services`: every LISTED (`ACTIVE`) add-on offered with it. An add-on
   * itself offers none — it is never the main service of a visit.
   */
  offeredWith<S extends AddOnService>(
    main: Pick<Service, 'id' | 'upsellOnly'>,
    services: readonly S[],
  ): readonly S[] {
    if (main.upsellOnly) return [];
    const offered: S[] = [];
    for (let i = 0; i < services.length; i++) {
      const candidate = services[i] as S;
      if (
        candidate.serviceStatus === ServiceStatus.Active &&
        AddOnSystem.isOfferedWith(candidate, main.id)
      ) {
        offered.push(candidate);
      }
    }
    return offered;
  },

  /**
   * The services an add-on may be offered with, in the order of
   * `services` — the rows of its «Предлага се с» page: every service sold
   * on its own but the add-on itself (`null` while it is new) and the
   * archived, which wait folded away.
   */
  mainServices<S extends AddOnService>(
    addOnId: ServiceId | null,
    services: readonly S[],
  ): readonly S[] {
    const mains: S[] = [];
    for (let i = 0; i < services.length; i++) {
      const candidate = services[i] as S;
      if (
        !candidate.upsellOnly &&
        candidate.id !== addOnId &&
        candidate.serviceStatus !== ServiceStatus.Archived
      ) {
        mains.push(candidate);
      }
    }
    return mains;
  },

  /**
   * Whether the add-on is offered with every service sold on its own: it
   * names none, or every one `mains` lists — the page's head row, ticked.
   */
  withEveryMain(
    offeredWith: readonly ServiceId[],
    mains: readonly Pick<Service, 'id'>[],
  ): boolean {
    if (offeredWith.length === 0) return true;
    for (let i = 0; i < mains.length; i++) {
      if (!offeredWith.includes((mains[i] as Pick<Service, 'id'>).id)) {
        return false;
      }
    }
    return true;
  },
} as const;
