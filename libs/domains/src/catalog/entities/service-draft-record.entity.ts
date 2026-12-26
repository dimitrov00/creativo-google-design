import type { ServiceFields } from '@creativo/domains/catalog/components';
import type {
  ServiceId,
  UserId,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * Who saved a draft and when — the identity slice of
 * `serviceDrafts/{serviceId}`. The id IS the service's: a service has at
 * most one draft, and saving another replaces it.
 */
export type ServiceDraftRecordMeta = {
  readonly id: ServiceId;
  readonly draftedByUserId: UserId;
  readonly draftedAtUtcMs: UtcEpochMs;
};

/**
 * A private draft of a change to a service (owner, 2026-12-17: «Drafts
 * and a start date»; `docs/designs/catalogue-editor.md` «Drafts and
 * scheduled changes») — `serviceDrafts/{serviceId}`: the service's own
 * fields as the sheet held them when «Запази като чернова» was pressed,
 * flat at the root (Law 6), through the same guards as a save, so a draft
 * can always be saved or scheduled as it stands. Staff who keep the
 * catalogue read it; clients never do (`firestore.rules`), and the
 * booking page never sees it. Written and removed by `editCatalog` only.
 */
export type ServiceDraftRecord = ServiceDraftRecordMeta & ServiceFields;
