import { Injectable, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, type ParamMap } from '@angular/router';
import {
  type AppointmentId,
  BarberId,
  ClientOperationId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  BookingLinkCall,
  BookingLinkEvent,
} from '@creativo/domains/analytics/components';
import {
  BOOKING_LINK_CALL_PORTS,
  CLOCK_PORTS,
  ID_PORTS,
} from '@creativo/infrastructure/ports';
import {
  type BookingCart,
  type BookingDraft,
  BookingDraftOrigin,
  type SeatAssignment,
} from '@creativo/domains/booking/components';
import {
  CatalogPricingSystem,
  CatalogSystem,
} from '@creativo/domains/catalog/systems';
import { CatalogContentService } from '@creativo/features/catalog-browser';
import { BookingFlowStore } from './booking-flow.store';

/** A public hint cannot replace a private continuation. Repeated keys and
 * malformed ids are an unavailable link, never an arbitrary first value. */
export function readBookingLink(params: ParamMap) {
  const service = params.getAll('service');
  const barber = params.getAll('barber');
  if (
    (!service.length && !barber.length) ||
    ['step', 'repeat', 'reschedule', 'waitlist'].some((key) => params.has(key))
  )
    return null;
  const serviceId = ServiceId.parse(service[0] ?? '');
  const barberId = BarberId.parse(barber[0] ?? '');
  return {
    channel: service.length ? (barber.length ? 'both' : 'service') : 'barber',
    serviceId: serviceId.ok ? serviceId.value : null,
    barberId: barberId.ok ? barberId.value : null,
    invalid:
      service.length > 1 ||
      barber.length > 1 ||
      (service.length === 1 && !serviceId.ok) ||
      (barber.length === 1 && !barberId.ok),
  };
}

/** One link per booking. Observe only the public, location-scoped shelf.
 * The ordinary variant, price, conflicts, availability and commit stay in
 * the wizard. These document-only marks contain no URLs or identifiers. */
@Injectable()
export class BookingLink {
  private readonly catalog = inject(CatalogContentService);
  private readonly store = inject(BookingFlowStore);
  private readonly request = readBookingLink(
    inject(ActivatedRoute).snapshot.queryParamMap,
  );
  readonly requested = this.request !== null;
  private readonly dismissed = signal(false);
  readonly stale = signal(false);
  private opened = false;
  private recovered = false;
  private readonly calls = inject(BOOKING_LINK_CALL_PORTS);
  private readonly ids = inject(ID_PORTS);
  private readonly clock = inject(CLOCK_PORTS);
  private opening: Promise<boolean> | null = null;

  readonly pending = computed(
    () => this.requested && !this.dismissed() && !this.catalog.answered(),
  );
  readonly choice = computed(() => {
    const request = this.request;
    if (!request || this.dismissed() || this.pending()) return null;
    if (
      request.invalid ||
      !this.catalog.servicesKnown() ||
      !this.catalog.barbersKnown()
    ) {
      return { unavailable: true } as const;
    }
    const { serviceId, barberId } = request;
    const barber =
      this.catalog.barbers().find((b) => b.id === barberId) ?? null;
    if (barberId !== null && barber === null)
      return { unavailable: true } as const;
    const shelf = CatalogSystem.shelf(this.store.services());
    const services =
      barberId === null
        ? shelf
        : CatalogPricingSystem.servicesByBarber(shelf, barberId).map(
            (offer) => offer.service,
          );
    if (
      !services.length ||
      (serviceId !== null && !services.some((s) => s.id === serviceId))
    ) {
      return { unavailable: true } as const;
    }
    return {
      unavailable: false,
      serviceId,
      barberId,
      services,
      barber,
    } as const;
  });

  /** A ready shelf can refresh while a sheet is open. Never reopen it or
   * reinstate a price choice the client deliberately cleared. */
  take(): boolean {
    if (this.opened) return false;
    this.opened = true;
    const origin = this.origin();
    if (origin) {
      this.store.rememberLink(origin);
      this.opening = this.track(origin, BookingLinkEvent.Open, null);
    }
    this.mark('open');
    return true;
  }

  recover(): void {
    if (this.recovered) return;
    this.recovered = true;
    // A once-valid link that later disappears is still one open. Drop
    // credit without creating a second, stale landing for the same visit.
    const origin = this.opened ? null : this.origin();
    if (origin) void this.track(origin, BookingLinkEvent.Stale, null);
    this.store.rememberLink(null);
    this.stale.set(true);
    this.dismissed.set(true);
    this.mark('stale');
  }

  clear(): void {
    this.store.rememberLink(null);
    this.stale.set(false);
    this.dismissed.set(true);
  }

  /** An interrupted first OPEN may have been committed or lost. Replay
   * exactly that attempt before a new appointment can be made. */
  resume(): void {
    const origin = this.store.bookingLink;
    if (!origin || this.opening) return;
    if (
      !BookingLinkCall.confirmable(
        origin.linkOpenedAtUtcMs,
        this.clock.nowUtcMs(),
      )
    ) {
      this.store.rememberLink(null);
      return;
    }
    this.opening = this.track(origin, BookingLinkEvent.Open, null);
  }

  private origin(): BookingDraft.Linked | null {
    if (!this.request || this.request.invalid) return null;
    let id: string;
    try {
      id = this.ids.nextId();
    } catch {
      return null;
    }
    if (!ClientOperationId.is(id)) return null;
    return {
      bookingDraftOrigin: BookingDraftOrigin.Linked,
      linkAttemptId: id,
      linkServiceId: this.request.serviceId,
      linkBarberId: this.request.barberId,
      linkOpenedAtUtcMs: this.clock.nowUtcMs(),
    };
  }

  confirm(
    appointmentId: AppointmentId,
    cart: BookingCart,
    assignments: readonly SeatAssignment[],
  ): void {
    const origin = this.store.bookingLink;
    if (!origin) return;
    this.store.rememberLink(null);
    if (
      !BookingLinkCall.confirmable(
        origin.linkOpenedAtUtcMs,
        this.clock.nowUtcMs(),
      )
    )
      return;
    const { linkServiceId, linkBarberId } = origin;
    const matches = cart.cartSeats.some((seat) =>
      seat.lines.some(
        (line) =>
          (linkServiceId === null || line.serviceId === linkServiceId) &&
          assignments.some(
            (slot) =>
              slot.lineId === line.lineId &&
              (linkBarberId === null || slot.barberId === linkBarberId),
          ),
      ),
    );
    if (!matches) return;
    const channel = BookingLinkCall.channel(linkServiceId, linkBarberId);
    if (!channel || !this.opening) return;
    globalThis.performance?.mark?.(
      'booking-link.' + channel.toLowerCase() + '.confirmed',
    );
    // Never claim before the server has acknowledged that exact open.
    void this.opening.then((accepted) => {
      if (accepted)
        void this.track(origin, BookingLinkEvent.Confirmed, appointmentId);
    });
  }

  private async track(
    origin: BookingDraft.Linked,
    event: BookingLinkEvent,
    appointmentId: AppointmentId | null,
  ): Promise<boolean> {
    const call: BookingLinkCall = {
      event,
      appointmentId,
      attemptId: origin.linkAttemptId,
      serviceId: origin.linkServiceId,
      barberId: origin.linkBarberId,
    };
    // A lost response gets one retry with the same key. Reporting is
    // best effort and must never hold up checkout or surface its own errors.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const answer = await this.calls.trackBookingLink(call);
        if (answer.ok) return answer.value.accepted;
      } catch {
        // A transport can reject before returning the callable's Result.
      }
    }
    return false;
  }

  private mark(action: 'open' | 'stale'): void {
    if (this.request)
      globalThis.performance?.mark?.(
        'booking-link.' + this.request.channel + '.' + action,
      );
  }
}
