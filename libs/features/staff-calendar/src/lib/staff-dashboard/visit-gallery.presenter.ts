import {
  type LocalizedText,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  type ConsentRecord,
  ServicePhotoSystem,
} from '@creativo/domains/catalog/systems';
import type { VisitEditorPhotoGallery } from '../visit-editor/visit-editor.types';

/** What one visit photo's way into a gallery is worded from — the page's reads, handed in. */
export interface VisitGalleryInput {
  readonly photo: AppointmentPhoto;
  /** The visit as the day's reads hold it; `null` when they do not. */
  readonly appointment: Appointment | null;
  /** The catalogue's services as stored (`CatalogContentService.allServices`). */
  readonly services: readonly Service[];
  /** The STORED account at the book; `null` until it is read. */
  readonly staff: User | null;
  /** The photo's client record: `null` none, `undefined` unread or unreadable. */
  readonly record: ConsentRecord | null | undefined;
  /** An add is on its way. */
  readonly busy: boolean;
  /** A localized pair in the reader's language (`CatalogWording.text`). */
  readonly text: (localized: LocalizedText) => string;
}

/**
 * «Добави в галерията на услугата» for one visit photo, or `null` — no
 * offer. Which services it may go into is `ServicePhotoSystem.
 * galleryServicesOf` (the server's own tests: who the person is, whose
 * seat, a shot photo of a client), and whether it shows at once is
 * `consentHolds` over the client's record; this only names them. Nothing
 * is offered before the visit and the account are read, nor when the
 * system offers no service.
 */
export function visitPhotoGalleryOf(
  input: VisitGalleryInput,
): VisitEditorPhotoGallery | null {
  if (input.appointment === null || input.staff === null) return null;
  const services = ServicePhotoSystem.galleryServicesOf(
    input.photo,
    input.appointment,
    input.services,
    input.staff,
  );
  if (services.length === 0) return null;
  return {
    services: services.map((service) => ({
      id: service.id,
      label: input.text(service.name),
    })),
    showsNow:
      input.record === undefined
        ? null
        : ServicePhotoSystem.consentHolds(input.record),
    busy: input.busy,
  };
}

/**
 * The notice once a photo is in a gallery, by the status the server
 * answered (`staff.visit.*`): shown, or waiting for its client's yes. A
 * status-less answer (never an add's) reads as shown.
 */
export function galleryAddedKey(status: ServicePhotoStatus | null): string {
  return status === ServicePhotoStatus.AwaitingConsent
    ? 'staff.visit.galleryAwaiting'
    : 'staff.visit.galleryAdded';
}
