import {
  type StoredFields,
  Tag,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

/**
 * Whether a client lets the shop show photos of their visits — the ONLY
 * source of these strings, the field `photoConsent` of
 * {@link CustomerPhotoConsent} (owner ruling 2026-12-17,
 * `docs/designs/catalogue-editor.md` «Gallery»).
 */
export const PhotoConsent = {
  /** They agreed: a gallery photo taken from one of their visits may be public. */
  Granted: 'GRANTED',
  /** They never agreed, or took it back: their photos stay with the staff. */
  NotGiven: 'NOT_GIVEN',
} as const;
export type PhotoConsent = (typeof PhotoConsent)[keyof typeof PhotoConsent];

/**
 * Who recorded the answer — the ONLY source of these strings, the field
 * `photoConsentSource`: the client in their own account's privacy settings,
 * or staff on the client card, told in person.
 */
export const PhotoConsentSource = {
  Client: 'CLIENT',
  Staff: 'STAFF',
} as const;
export type PhotoConsentSource =
  (typeof PhotoConsentSource)[keyof typeof PhotoConsentSource];

/**
 * Where a record's answer stands as staff read it on the client card — the
 * ONLY source of these strings; derived from {@link CustomerPhotoConsent}
 * by `stanceOf`, never stored: they agreed; they said no, or took a yes
 * back; nobody has asked yet.
 */
export const PhotoConsentStance = {
  Granted: 'GRANTED',
  Declined: 'DECLINED',
  NotAsked: 'NOT_ASKED',
} as const;
export type PhotoConsentStance =
  (typeof PhotoConsentStance)[keyof typeof PhotoConsentStance];

/**
 * A client record's answer to "may the shop show photos of my visits?" —
 * a flat slice at the root of `Customer` (Law 6), REQUIRED on every stored
 * body: every writer creates {@link CustomerPhotoConsent.NONE}, and the
 * read-time guard refuses a body without the key. The instant and the source
 * of the last answer sit beside it, `null` together until anyone answered;
 * a withdrawal keeps them, naming when and by whom it was withdrawn.
 *
 * The answer is recorded by `setPhotoConsent` alone (the client for their
 * own record, staff for any), audited in the same commit; a trigger on the
 * record publishes or unpublishes the client's gallery photos after it
 * (`ServicePhotoSystem`).
 */
export type CustomerPhotoConsent = {
  readonly photoConsent: PhotoConsent;
  /** When the answer was last recorded; `null` while nobody has asked. */
  readonly photoConsentAtUtcMs: UtcEpochMs | null;
  /** Who recorded it; `null` while nobody has asked. */
  readonly photoConsentSource: PhotoConsentSource | null;
};

/** Nobody asked — the one struct every new record shares. */
const NONE: CustomerPhotoConsent = {
  photoConsent: PhotoConsent.NotGiven,
  photoConsentAtUtcMs: null,
  photoConsentSource: null,
};

export const CustomerPhotoConsent = {
  /** Nobody asked yet — what every writer of a new client record creates. */
  NONE,

  /** Every answer, dictionary order — derived, never a second source. */
  ANSWERS: Tag.values(PhotoConsent),

  /** An answer recorded at `atUtcMs` by `source`. */
  recorded(
    photoConsent: PhotoConsent,
    atUtcMs: UtcEpochMs,
    source: PhotoConsentSource,
  ): CustomerPhotoConsent {
    return {
      photoConsent,
      photoConsentAtUtcMs: atUtcMs,
      photoConsentSource: source,
    };
  },

  /** Whether the record says yes. Whether its photos may be public is `ServicePhotoSystem.consentHolds`. */
  isGranted(consent: CustomerPhotoConsent): boolean {
    return consent.photoConsent === PhotoConsent.Granted;
  },

  /**
   * Where the answer stands: a yes; a no somebody recorded (an answer, or
   * a yes taken back — the stamp stays); no stamp at all, nobody asked.
   */
  stanceOf(consent: CustomerPhotoConsent): PhotoConsentStance {
    if (consent.photoConsent === PhotoConsent.Granted) {
      return PhotoConsentStance.Granted;
    }
    return consent.photoConsentAtUtcMs === null
      ? PhotoConsentStance.NotAsked
      : PhotoConsentStance.Declined;
  },

  /**
   * The read-time check of a stored slice (edge hardening D-1), STRICT: the
   * NAME of the first field that is not well-formed, or `null` — the answer
   * a {@link PhotoConsent} member (an ABSENT key is refused), the instant
   * an instant or `null`, the source a {@link PhotoConsentSource} member or
   * `null`. No allocation.
   */
  fieldFault(raw: StoredFields): string | null {
    if (!Tag.has(PhotoConsent, raw['photoConsent'])) return 'photoConsent';
    const at = raw['photoConsentAtUtcMs'];
    if (at !== null && !UtcEpochMs.is(at)) return 'photoConsentAtUtcMs';
    const source = raw['photoConsentSource'];
    return source === null || Tag.has(PhotoConsentSource, source)
      ? null
      : 'photoConsentSource';
  },
} as const;
