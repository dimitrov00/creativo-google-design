import {
  LocationId,
  NotificationId,
  Result,
  ServiceId,
  type UserId,
  WaitlistRequestId,
} from '@creativo/domains/foundation/primitives';
import {
  type RepositoryError,
  RepositoryErrorCode,
} from '@creativo/domains/contracts/errors';
import { WaitlistError } from '@creativo/domains/waitlist/errors';
import {
  BookingPolicy,
  type BookingCart,
} from '@creativo/domains/booking/components';
import { NotificationPayload } from '@creativo/domains/notifications/components';
import { WriteOp } from '@creativo/domains/contracts/components';
import type { WaitlistCall } from '@creativo/domains/waitlist/components';
import {
  Collections,
  Subcollections,
  BARBER_LINK_DOC,
} from '@creativo/domains/contracts/entities';
import type { Barber, BarberLink } from '@creativo/domains/team/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { ShopLocation } from '@creativo/domains/scheduling/entities';
import type { WaitlistRequest } from '@creativo/domains/waitlist/entities';
import type {
  CatalogLoadPorts,
  DefaultLocationPorts,
  LocationLoadPorts,
} from '@creativo/domains/catalog/ports';
import type {
  ClockPorts,
  CommitPorts,
  HashPorts,
  LogPorts,
} from '@creativo/domains/contracts/ports';
import type { PolicyReadPorts } from '@creativo/domains/scheduling/ports';
import { PartyAdmissionSystem } from '@creativo/domains/booking/systems';
import {
  type WaitlistIdBasis,
  WaitlistSystem,
  WaitlistOfferSystem,
} from '@creativo/domains/waitlist/systems';
import { ZonedTimeSystem } from '@creativo/domains/foundation/systems';
import { readShopZone } from '@creativo/domains/scheduling/zone';

/**
 * `requestWaitlist` — record a standing request to be told when these days
 * open up (`request-waitlist.ts`, `decide-waitlist.ts`, blueprint §4.1). The
 * owner comes from the VERIFIED token, never the payload.
 *
 * Outside the transaction: the policy, the shop's clock — the zone of the
 * shop the ask names, else the default location's (F-4: "any shop"; a zone
 * that cannot be read is the store failure the edge already answers), then
 * — only for a caller who can be
 * notified at all — the cart's ACTIVE services (unless the cart is past the
 * read bound, `WaitlistSystem.withinReadBounds`) and the named shop, in one
 * `loadCatalog`. The door is `WaitlistSystem.decide`, with the commit's own
 * time-independent admission (`PartyAdmissionSystem.admitCart`) and shop
 * rule (`shopListed`) as its verdicts. The bag arrives raw
 * (`WaitlistCall.CartInput`, pass E, E-4): it is branded as sent ONCE
 * (`WaitlistSystem.cartAsSent`) for the read bound, the catalogue read and
 * the admission, and judged by the door. The id is `wl_` + the first 40 hex of
 * `hash(WaitlistSystem.idBasis(…))` — what the request MEANS — so a
 * duplicate is the one in-transaction read (or a lost `Create` race), and
 * answers `BOOKING_WAITLIST_ALREADY_WATCHING`.
 */

export type RequestWaitlistCommand = {
  /** The verified caller; `null` for an anonymous visitor (refused by the door). */
  readonly ownerUserId: UserId | null;
  readonly ask: WaitlistCall.Input;
};

export type RequestWaitlistPorts = CommitPorts &
  HashPorts &
  ClockPorts &
  CatalogLoadPorts &
  PolicyReadPorts &
  LocationLoadPorts &
  DefaultLocationPorts &
  LogPorts;

/** How many hex digits of the digest the request id keeps (`wl_` + 40). */
const ID_DIGEST_LENGTH = 40;

/** The distinct services a cart names, in first-seen order — each one a readable id. */
function cartServiceIds(cart: BookingCart): readonly ServiceId[] {
  const ids: ServiceId[] = [];
  for (const seat of cart.cartSeats) {
    for (const line of seat.lines) {
      const id = ServiceId.parse(line.serviceId);
      if (id.ok && !ids.includes(id.value)) ids.push(id.value);
    }
  }
  return ids;
}

/** A named shop that could be a document id, else `null` (nothing is read for it). */
function namedLocation(raw: string | null): LocationId | null {
  if (raw === null) return null;
  const id = LocationId.parse(raw);
  return id.ok ? id.value : null;
}

/** A new id per verified withdrawal keeps late cancellations on their original request. */
export function waitlistRequestIdOf(
  body: WaitlistIdBasis,
  hash: (input: string) => string,
  priorWithdrawals = 0,
): WaitlistRequestId {
  const suffix = priorWithdrawals === 0 ? '' : `_${priorWithdrawals}`;
  return WaitlistRequestId.of(
    `wl_${hash(WaitlistSystem.idBasis(body)).slice(0, ID_DIGEST_LENGTH)}${suffix}`,
  );
}

export const requestWaitlist =
  (ports: RequestWaitlistPorts) =>
  async (
    cmd: RequestWaitlistCommand,
  ): Promise<
    Result<WaitlistCall.Requested, WaitlistError | RepositoryError>
  > => {
    const policy = await ports.loadPolicy();
    if (!policy.ok) return policy;
    // The shop's "today" and each request's first instant: the named shop's
    // clock, else the default location's.
    const locationId = namedLocation(cmd.ask.locationId);
    const zone = await readShopZone(ports)(locationId);
    if (!zone.ok) return zone;
    const timeZone = zone.value;
    const now = ZonedTimeSystem.shopNow(ports.nowUtcMs(), timeZone);
    // The bag as sent, branded once — the door judges its ids.
    const cart = WaitlistSystem.cartAsSent(cmd.ask.cart);

    // Read for a caller who can be notified at all: an anonymous request is
    // refused by the door and costs no catalogue read, and a cart past the
    // read bound costs none either — the admission refuses it.
    let services: readonly Service[] = [];
    let location: ShopLocation | null = null;
    if (cmd.ownerUserId !== null) {
      const serviceIds = WaitlistSystem.withinReadBounds(
        cart,
        policy.value.maxPartySize,
      )
        ? cartServiceIds(cart)
        : [];
      if (serviceIds.length > 0 || locationId !== null) {
        const catalog = await ports.loadCatalog(serviceIds, locationId);
        if (!catalog.ok) return catalog;
        // A retired service is ABSENT, exactly as the commit reads it.
        services = PartyAdmissionSystem.bookableServices(
          catalog.value.services,
        );
        location = catalog.value.location;
      }
    }

    // The commit's own admission of the bag at that shop — whatever the time.
    const admitted =
      cmd.ask.locationId !== null && locationId === null
        ? Result.ok(null)
        : PartyAdmissionSystem.admitCart(
            cart,
            services,
            policy.value,
            locationId,
          );
    const decided = WaitlistSystem.decide(cmd.ask, {
      ownerUserId: cmd.ownerUserId,
      now,
      horizonEndLocalDate: BookingPolicy.horizonEndFrom(
        policy.value,
        now.localDate,
      ),
      maxFlexibleDays: policy.value.maxFlexibleDays,
      shopListed: PartyAdmissionSystem.shopListed(location),
      admission: admitted.ok ? null : admitted.error,
    });
    if (!decided.ok) return decided;

    const body = decided.value;
    const priorWithdrawals = cmd.ask.priorWithdrawals;
    const requestId = waitlistRequestIdOf(body, ports.hash, priorWithdrawals);
    const firstDay = body.localDates[0];
    // `decide` never answers a request without a day.
    if (firstDay === undefined) {
      return Result.err(WaitlistError.invalidRequest('localDate'));
    }
    const stored: Omit<WaitlistRequest, 'id'> = {
      ...body,
      utcEpochMs: ZonedTimeSystem.startOfLocalDay(firstDay, timeZone),
    };
    const path = [Collections.WaitlistRequests, requestId];
    // At most two reads even for a forged count. A missing predecessor, or
    // one that still watches, cannot authorize a second active request.
    const previousPath =
      priorWithdrawals === 0
        ? null
        : [
            Collections.WaitlistRequests,
            waitlistRequestIdOf(body, ports.hash, priorWithdrawals - 1),
          ];
    const committed = await ports.commit(
      async (tx) => {
        const existing = await tx.get<WaitlistRequest>(path);
        const barbers = existing
          ? []
          : await tx.query<Barber>({
              collection: [Collections.Barbers],
              where: [],
              orderBy: [],
              // unbounded-ok: the shop's finite staff roster.
              limit: null,
            });
        const recipients = WaitlistOfferSystem.recipients(
          { id: requestId, ...stored },
          barbers,
          services,
        );
        const links = recipients.length
          ? await tx.getAll<BarberLink>(
              recipients.map((barber) => [
                Collections.Barbers,
                barber.id,
                Subcollections.Restricted,
                BARBER_LINK_DOC,
              ]),
            )
          : [];
        return {
          existing,
          recipients,
          links,
          previous:
            previousPath === null
              ? null
              : await tx.get<WaitlistRequest>(previousPath),
        };
      },
      ({
        existing,
        recipients,
        links,
        previous,
      }): Result<{ readonly writes: readonly WriteOp[] }, WaitlistError> => {
        if (existing !== null)
          return Result.err(WaitlistError.alreadyWatching());
        if (
          previousPath !== null &&
          !WaitlistSystem.canRejoin(previous, body)
        ) {
          return Result.err(WaitlistError.invalidRequest('priorWithdrawals'));
        }
        const writes: WriteOp[] = [WriteOp.create(path, stored)];
        const sent = new Set<UserId>();
        for (const [index, barber] of recipients.entries()) {
          const uid = links[index]?.linkedUserId;
          if (!uid || uid === body.ownerUserId || sent.has(uid)) continue;
          sent.add(uid);
          const id = NotificationId.of(
            ports.hash('wl_join:' + requestId + ':' + uid),
          );
          writes.push(
            WriteOp.create(
              [Collections.Users, uid, Subcollections.Notifications, id],
              {
                ...NotificationPayload.waitlistJoined(barber.id, firstDay),
                sentAtUtcMs: now.utcEpochMs,
                readAtUtcMs: null,
              },
            ),
          );
        }
        return Result.ok({ writes });
      },
    );
    if (!committed.ok) {
      // A lost create race is the same answer as the read: already watched.
      return committed.error.errorCode === RepositoryErrorCode.AlreadyExists
        ? Result.err(WaitlistError.alreadyWatching())
        : committed;
    }
    return Result.ok({ requestId });
  };
