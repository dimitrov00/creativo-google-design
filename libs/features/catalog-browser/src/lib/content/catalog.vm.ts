import type {
  CompositionKind,
  LocalizedText,
  VariantIcon,
} from '@creativo/domains/catalog/components';
import type {
  BarberId,
  Currency,
  DurationMinutes,
  PriceCents,
  ServiceId,
  ServiceVariantId,
} from '@creativo/domains/foundation/primitives';
import type {
  CardPrice,
  OfferingRange,
} from '@creativo/domains/catalog/systems';
import type { UiIconName } from '@creativo/ui/foundations';

/**
 * The catalog view models every surface renders — landing shelf, onboarding
 * grid, and the booking flow next. They live in `features/catalog-browser`
 * rather than any one feature because the service-detail sheet is shared,
 * and a view model owned by the marketing lib would have made onboarding
 * depend on marketing to show a service.
 *
 * Presentational by design: localized strings stay the entities'
 * `LocalizedText` pairs, resolved at render time; money is integer
 * `…Cents: PriceCents` beside its `currency` (worded by `CatalogWording.price` through `formatCents`),
 * durations are `DurationMinutes`, ids are the catalogue's brands.
 * `catalog.presenter.ts` maps the domain aggregates onto these and words them
 * (Law 10: a display model holds types only).
 */

// ─── Barbers ────────────────────────────────────────────────────────────

export interface BarberVm {
  readonly id: BarberId;
  readonly name: LocalizedText;
  /** `null` while the barber has no title (team onboarding D5). */
  readonly title: LocalizedText | null;
  /** `null` while the barber has no bio. */
  readonly bio: LocalizedText | null;
  /**
   * The portrait's URL, `''` until it resolves — and `''` for a barber with
   * no portrait stored, which only {@link hasAvatar} tells apart.
   */
  readonly avatarSrc: string;
  /**
   * Whether a portrait is stored: a disc with none draws the person
   * placeholder, one whose stored portrait is still resolving (or retrying)
   * keeps its media canvas until the photo lands.
   */
  readonly hasAvatar: boolean;
  /** v2 seeds every avatar with FocalPoint(0.5, 0.25) → object-position. */
  readonly objectPosition: string;
  /**
   * The one-line craft summary the team cards read — art direction only
   * (`CATALOG_ART`), `null` without it. No `rating`: the catalogue has no
   * reviews, and a rating is never authored (see `catalog.presenter.ts`).
   */
  readonly specialty: LocalizedText | null;
  /** Selected work, for the barber destination's gallery. */
  readonly gallery: readonly string[];
}

// ─── Services ───────────────────────────────────────────────────────────

/** One terms quote — the cents beside their currency, and the sold minutes. */
export interface ServiceTermsVm {
  readonly priceCents: PriceCents;
  readonly currency: Currency;
  readonly minutes: DurationMinutes;
}

/** Who performs a service, at their base terms. */
export interface ServiceOfferingVm {
  readonly barberId: BarberId;
  readonly base: ServiceTermsVm;
}

/**
 * The glyph each variant icon draws — the catalogue stores the tag
 * (`ServiceVariant.variantIcon`), the design system draws it. One table for
 * every surface that shows a variant: the editor's list and its picker, the
 * booking page's variant menu, the service's detail sheet. Exhaustive over
 * the tag, so a new icon fails to compile until it has a registry key.
 */
export const VARIANT_ICON_GLYPHS: Readonly<Record<VariantIcon, UiIconName>> = {
  LENGTH: 'service.variant.length',
  CURLY_HAIR: 'service.variant.curlyHair',
  CLIPPER: 'service.variant.clipper',
  SCISSORS: 'service.variant.scissors',
  COLOUR: 'service.variant.colour',
  WASH: 'service.variant.wash',
  BLOW_DRY: 'service.variant.blowDry',
  CARE: 'service.variant.care',
};

export interface ServiceVariantVm {
  readonly id: ServiceVariantId;
  readonly name: LocalizedText;
  /** Its icon, or `null` for none — the catalogue's own tag. */
  readonly variantIcon: VariantIcon | null;
}

/**
 * A service's authored fields, as the `Service` entity carries them (the
 * landing's demo shelf authors its own raw input type and builds entities
 * from it — `src/testing/landing-catalog.ts`).
 * It carries no figures: the figures are `CatalogPricingSystem`'s answers on
 * the `Service` entity, and only {@link ServiceVm} — built from that entity —
 * holds them.
 */
export interface ServiceSourceVm {
  readonly id: ServiceId;
  /**
   * Single or bundle — the catalogue's own `CompositionKind` (reused, never
   * re-spelled); an unspecified composition draws as a single service, so
   * the view model never carries `UNSPECIFIED`.
   */
  readonly compositionKind: Exclude<
    CompositionKind,
    typeof CompositionKind.Unspecified
  >;
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly coverSrc?: string;
  readonly variants: readonly ServiceVariantVm[];
  readonly offerings: readonly ServiceOfferingVm[];
  /** Bundle members, by service id. */
  readonly includes?: readonly ServiceId[];
  readonly upsellOnly: boolean;
  /** Gallery frames for the detail sheet (v2 serviceLinks order). */
  readonly gallery: readonly string[];
}

/**
 * A service ready to render: the authored fields plus the catalogue's own
 * figures, each `CatalogPricingSystem`'s answer on the `Service` entity
 * (`catalog.presenter.ts` `serviceToVm` asks it once). Integer cents in the
 * service's stored `currency`, branded minutes.
 */
export interface ServiceVm extends ServiceSourceVm {
  /** The service's stored currency — every figure below is in it. */
  readonly currency: Currency;
  /** The cheapest BASE offering — the "from" price on a marketing tile. */
  readonly priceFromCents: PriceCents;
  /**
   * The card's price tag over every bookable terms: the cheapest, and
   * whether some terms cost more (the tag then reads «от …»).
   */
  readonly cardPrice: CardPrice;
  /** Shortest and longest bookable duration, across offerings × variants. */
  readonly minutesRange: OfferingRange<DurationMinutes>;
}
