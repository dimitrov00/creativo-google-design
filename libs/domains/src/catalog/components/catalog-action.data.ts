import type { AuditAction } from '@creativo/domains/governance/components';

/**
 * The verbs of the catalogue editor's writes (`editCatalog`, and a service
 * gallery's `editServiceGallery`, `docs/designs/catalogue-editor.md`). A verb subset of the
 * {@link AuditAction} dictionary, read from it member by member (the
 * `TeamBarberAction` precedent: its own file, read by the audit system).
 */
export type CatalogAction =
  | typeof AuditAction.CatalogCategoryAdded
  | typeof AuditAction.CatalogCategoryChanged
  | typeof AuditAction.CatalogCategoryRemoved
  | typeof AuditAction.CatalogServiceAdded
  | typeof AuditAction.CatalogServiceChanged
  | typeof AuditAction.CatalogServiceDiscarded
  | typeof AuditAction.CatalogServiceDraftSaved
  | typeof AuditAction.CatalogServiceDraftDiscarded
  | typeof AuditAction.CatalogServicePhotoAdded
  | typeof AuditAction.CatalogServicePhotoChanged
  | typeof AuditAction.CatalogServicePhotoRemoved;
