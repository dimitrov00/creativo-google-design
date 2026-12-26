import { computed, type Signal, signal, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, from, map, of, switchMap } from 'rxjs';
import {
  type LocalizedText,
  PhotoOrigin,
  ServiceGalleryEdit,
} from '@creativo/domains/catalog/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentPhoto,
  Customer,
} from '@creativo/domains/customers/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import type { CustomerReadPorts } from '@creativo/domains/identity/ports';
import type { IdPorts } from '@creativo/domains/contracts/ports';
import type { ServiceGalleryEditPorts } from '@creativo/domains/catalog/ports';
import {
  type AppointmentId,
  ClientOperationId,
  type CustomerId,
} from '@creativo/domains/foundation/primitives';
import type {
  VisitEditorGalleryPick,
  VisitEditorPhotoGallery,
} from '../visit-editor/visit-editor.types';
import {
  galleryAddedKey,
  visitPhotoGalleryOf,
} from './visit-gallery.presenter';

/** The line when an add did not land and the server said nothing worth wording. */
const GALLERY_FAILED = 'staff.visit.galleryFailed';

/**
 * What «Добави в галерията на услугата» reads and calls beside the day —
 * the gallery's callable and the client records optional: a host that
 * binds no gallery offers none, and one that binds no record says nothing
 * about the client's yes.
 */
export interface DashboardVisitGalleryPorts {
  /** The STORED account at the book (`AccountStateService.account`). */
  readonly staff: Signal<User | null>;
  readonly customers: CustomerReadPorts | null;
  readonly edit: ServiceGalleryEditPorts | null;
  readonly ids: IdPorts;
}

export interface DashboardVisitGalleryDeps {
  readonly ports: DashboardVisitGalleryPorts;
  /** The open visit's photos (`StaffDayStore.visitPhotos`). */
  readonly visitPhotos: Signal<readonly AppointmentPhoto[]>;
  /** A visit as the day's reads hold it, or `null` — read in a `computed()`. */
  readonly visitOf: (appointmentId: AppointmentId) => Appointment | null;
  /** The catalogue's services as stored (`CatalogContentService.allServices`). */
  readonly services: Signal<readonly Service[]>;
  /** A localized pair in the reader's language (`CatalogWording.text`). */
  readonly text: (localized: LocalizedText) => string;
  /** A catalogue line in the reader's language (`TranslocoService.translate`). */
  readonly translate: (key: string, params: Record<string, string>) => string;
  readonly setNotice: (message: string | null) => void;
  readonly refuse: (error: PipelineError | null, fallbackKey?: string) => void;
}

/** The client records the open visit's photos show, read once per set: `null` none, absent unread or failed. */
type ConsentReads = {
  readonly key: string;
  readonly records: ReadonlyMap<CustomerId, Customer | null>;
};

const NO_READS: ConsentReads = { key: '', records: new Map() };

/**
 * «Добави в галерията на услугата» (`docs/designs/catalogue-editor.md`
 * «Gallery») on the open visit's photos: which services each photo may go
 * into for the person at the book and whether its client's record lets it
 * show at once (`visitPhotoGalleryOf` over the system's answers), and the
 * add itself — ONE `editServiceGallery` call under a fresh operation id,
 * its answer said in the page's notice: shown, or waiting for the client.
 *
 * The client's record is read once per set of clients the open visit's
 * shot photos name (`loadCustomer`, the card's own staff read); the server
 * judges the consent again at the add, and the notice says what it found.
 * Must be invoked within an Angular injection context (for `toSignal` /
 * `toObservable`).
 */
export function createDashboardVisitGallery(deps: DashboardVisitGalleryDeps) {
  const { ports } = deps;

  /** The records the open visit's shot photos name, in a stable order. */
  const clientIds = computed<readonly CustomerId[]>(() => {
    const ids = new Set<CustomerId>();
    for (const photo of deps.visitPhotos()) {
      if (
        photo.photoOrigin === PhotoOrigin.Shot &&
        photo.clientCustomerId !== null
      ) {
        ids.add(photo.clientCustomerId);
      }
    }
    return [...ids].sort();
  });

  const consentReads = toSignal(
    toObservable(clientIds).pipe(
      map((ids) => ({ ids, key: ids.join('|') })),
      distinctUntilChanged((a, b) => a.key === b.key),
      switchMap(({ ids, key }) => {
        const customers = ports.customers;
        if (customers === null || ports.edit === null || ids.length === 0) {
          return of(NO_READS);
        }
        return from(
          Promise.all(ids.map((id) => customers.loadCustomer(id))),
        ).pipe(
          map((results): ConsentReads => {
            const records = new Map<CustomerId, Customer | null>();
            results.forEach((result, index) => {
              const id = ids[index];
              if (result.ok && id !== undefined) records.set(id, result.value);
            });
            return { key, records };
          }),
        );
      }),
    ),
    { initialValue: NO_READS },
  );

  /** An add is on its way. */
  const busy = signal(false);

  /** The photo's client record: `null` none, `undefined` unread or unreadable. */
  function recordOf(photo: AppointmentPhoto): Customer | null | undefined {
    if (photo.clientCustomerId === null) return null;
    return consentReads().records.get(photo.clientCustomerId);
  }

  /** The photo's way into a gallery, or `null` — none offered. Reads signals: call it in a `computed()`. */
  function offerOf(photo: AppointmentPhoto): VisitEditorPhotoGallery | null {
    if (ports.edit === null) return null;
    return visitPhotoGalleryOf({
      photo,
      appointment: deps.visitOf(photo.appointmentId),
      services: deps.services(),
      staff: ports.staff(),
      record: recordOf(photo),
      busy: busy(),
      text: deps.text,
    });
  }

  /** The service's name in the reader's language, for the notice. */
  function serviceName(pick: VisitEditorGalleryPick): string {
    const service = untracked(deps.services).find(
      (entry) => entry.id === pick.serviceId,
    );
    return service === undefined ? '' : deps.text(service.name);
  }

  /**
   * The photo into the picked service's gallery. One add at a time; a
   * refusal is said in the server's words (`errors.<code>`), a call that
   * failed with none in the gallery's own line.
   */
  async function addToGallery(pick: VisitEditorGalleryPick): Promise<void> {
    const edit = ports.edit;
    if (edit === null || untracked(busy)) return;
    const operationId = ClientOperationId.parse(ports.ids.nextId());
    if (!operationId.ok) {
      deps.refuse(null, GALLERY_FAILED);
      return;
    }
    busy.set(true);
    try {
      const answer = await edit.editServiceGallery({
        serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
        serviceId: pick.serviceId,
        appointmentPhotoId: pick.photoId,
        operationId: operationId.value,
      });
      if (!answer.ok) {
        deps.refuse(answer.error, GALLERY_FAILED);
        return;
      }
      deps.setNotice(
        deps.translate(galleryAddedKey(answer.value.servicePhotoStatus), {
          service: serviceName(pick),
        }),
      );
    } finally {
      busy.set(false);
    }
  }

  return { offerOf, addToGallery };
}
