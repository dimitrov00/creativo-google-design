import { InjectionToken } from '@angular/core';
import type {
  CatalogReadPorts,
  CatalogEditorReadPorts,
  CatalogEditPorts,
  ServiceGalleryReadPorts,
  ServiceGalleryStaffReadPorts,
  ServiceGalleryEditPorts,
  PhotoConsentPorts,
  TeamBarberPorts,
  LocationLoadPorts,
  DefaultLocationPorts,
} from '@creativo/domains/catalog/ports';

/** The catalogue's four live streams (`CatalogReadPorts`). */
export const CATALOG_PORTS = new InjectionToken<CatalogReadPorts>(
  'CATALOG_PORTS',
);

/**
 * The catalogue editor's list: every service, archived ones too
 * (`CatalogEditorReadPorts`) — bound to `catalogEditorReadPorts(db)`.
 */
export const CATALOG_EDITOR_READ_PORTS =
  new InjectionToken<CatalogEditorReadPorts>('CATALOG_EDITOR_READ_PORTS');

/**
 * The catalogue editor's one write, `editCatalog` (`CatalogEditPorts`) —
 * bound to `catalogEditPorts(gateway)`, over the callable client.
 */
export const CATALOG_EDIT_PORTS = new InjectionToken<CatalogEditPorts>(
  'CATALOG_EDIT_PORTS',
);

/**
 * A service's PUBLISHED gallery photos, live (`ServiceGalleryReadPorts`) —
 * bound to `serviceGalleryReadPorts(db)`: the client's service sheet.
 */
export const SERVICE_GALLERY_READ_PORTS =
  new InjectionToken<ServiceGalleryReadPorts>('SERVICE_GALLERY_READ_PORTS');

/**
 * A service's whole gallery, waiting photos too, live
 * (`ServiceGalleryStaffReadPorts`) — bound to
 * `serviceGalleryStaffReadPorts(db)`: staff surfaces only.
 */
export const SERVICE_GALLERY_STAFF_READ_PORTS =
  new InjectionToken<ServiceGalleryStaffReadPorts>(
    'SERVICE_GALLERY_STAFF_READ_PORTS',
  );

/**
 * The gallery's one write, `editServiceGallery` (`ServiceGalleryEditPorts`)
 * — bound to `serviceGalleryEditPorts(gateway)`, over the callable client.
 */
export const SERVICE_GALLERY_EDIT_PORTS =
  new InjectionToken<ServiceGalleryEditPorts>('SERVICE_GALLERY_EDIT_PORTS');

/**
 * A client's answer on showing photos of their visits, `setPhotoConsent`
 * (`PhotoConsentPorts`) — bound to `photoConsentPorts(gateway)`.
 */
export const PHOTO_CONSENT_PORTS = new InjectionToken<PhotoConsentPorts>(
  'PHOTO_CONSENT_PORTS',
);

/** The barbers off the public list: the whole team, and records by id (`TeamBarberPorts`). */
export const TEAM_BARBER_PORTS = new InjectionToken<TeamBarberPorts>(
  'TEAM_BARBER_PORTS',
);

/** One shop by id — an event save's zone (`LocationLoadPorts`). */
export const LOCATION_LOAD_PORTS = new InjectionToken<LocationLoadPorts>(
  'LOCATION_LOAD_PORTS',
);

/** The deployment's main shop, configuration bound from `TenantConfig.DEFAULT` (`DefaultLocationPorts`). */
export const DEFAULT_LOCATION_PORTS = new InjectionToken<DefaultLocationPorts>(
  'DEFAULT_LOCATION_PORTS',
);
