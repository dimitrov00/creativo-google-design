import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { ServicePhotoLifecycle } from '@creativo/domains/catalog/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type {
  AppointmentPhoto,
  Customer,
} from '@creativo/domains/customers/entities';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import {
  AppointmentPhotoId,
  BarberId,
  ServiceId,
  ServicePhotoId,
  type UserId,
  UtcEpochMs,
  defect,
} from '@creativo/domains/foundation/primitives';
import { ServicePhotoSystem } from '@creativo/domains/catalog/systems';
import { ANALYTICS_FIXTURE_USERS } from '@creativo/domains/analytics/testing';
import { FIXTURE_IDS } from '@creativo/domains/contracts/testing';
import { visitPhotoFixture } from '@creativo/domains/catalog/testing';

/**
 * THE LIVED-IN SHOP'S SERVICE GALLERY (`docs/designs/catalogue-editor.md`
 * «Gallery») — the photos the shop's services show, and the visit photos
 * some of them were taken from, as the story's clients left them:
 *
 * - Georgi agreed at the chair («Agreed in person», staff's answer): his
 *   beard trim with Ivan and his classic cut with Niko stand PUBLISHED.
 * - Petar was never asked: the photo Ivan took of his classic cut waits in
 *   the cut's gallery (`AWAITING_CONSENT`), staff-only, until he says yes
 *   in his account — which the showcase's server then publishes, as the
 *   consent trigger does. His August cut has a photo no gallery holds yet.
 * - The rest are the shop's own uploads.
 *
 * The pictures are the web's work photos (`public/work`, served by the
 * showcase at `/work/`). A path the tab never stored (a visit object, a
 * public copy) is drawn from {@link SHOP_PHOTO_ART}, which the tab's
 * bucket reads beside its own objects (`shop-bucket.ts`), so a yes given
 * on a phone copies the visit's picture as production would.
 */

const work = (file: string): string => `/work/${file}.jpg`;

const { ivan, niko } = {
  ivan: BarberId.of('b-ivan'),
  niko: BarberId.of('b-niko'),
};
const OWNER: UserId = ANALYTICS_FIXTURE_USERS.admin.id;
const IVAN: UserId = ANALYTICS_FIXTURE_USERS.ivan.id;

const CUT = FIXTURE_IDS.service;
const FADE = ServiceId.of('svc-fade');
const SCISSOR = ServiceId.of('svc-scissor');
const BEARD = ServiceId.of('svc-beard');

/** One visit photo of the story: whose visit, which picture. */
type VisitShot = {
  readonly appointmentId: string;
  readonly photoId: string;
  readonly picture: string;
  readonly clientLabel: string;
};

const SHOTS = {
  petarCut: {
    appointmentId: 'an-solo',
    photoId: 'photo-an-solo-1',
    picture: 'finishing-touch',
    clientLabel: 'Petar Ivanov',
  },
  petarAugust: {
    appointmentId: 'an-august',
    photoId: 'photo-an-august-1',
    picture: 'scissors-trim',
    clientLabel: 'Petar Ivanov',
  },
  georgiBeard: {
    appointmentId: 'an-over-break',
    photoId: 'photo-an-over-break-1',
    picture: 'beard-shave',
    clientLabel: 'Georgi Dimitrov',
  },
  georgiCut: {
    appointmentId: 'an-leva',
    photoId: 'photo-an-leva-1',
    picture: 'classic-clippers',
    clientLabel: 'Georgi Dimitrov',
  },
} as const satisfies Readonly<Record<string, VisitShot>>;

/** One gallery photo of the story: an upload, or a visit's shot. */
type GalleryEntry = {
  readonly id: string;
  readonly serviceId: ServiceId;
  readonly sortOrder: number;
  readonly addedByUserId: UserId;
  readonly addedByBarberId: BarberId | null;
} & (
  | { readonly upload: string }
  | { readonly shot: VisitShot; readonly published: boolean }
);

const ENTRIES: readonly GalleryEntry[] = [
  {
    id: 'op-gallery-cut-1',
    serviceId: CUT,
    sortOrder: 0,
    addedByUserId: OWNER,
    addedByBarberId: null,
    upload: 'modern-cut',
  },
  {
    id: 'op-gallery-cut-2',
    serviceId: CUT,
    sortOrder: 1,
    addedByUserId: OWNER,
    addedByBarberId: null,
    shot: SHOTS.georgiCut,
    published: true,
  },
  {
    id: 'op-gallery-cut-3',
    serviceId: CUT,
    sortOrder: 2,
    addedByUserId: IVAN,
    addedByBarberId: ivan,
    shot: SHOTS.petarCut,
    published: false,
  },
  {
    id: 'op-gallery-fade-1',
    serviceId: FADE,
    sortOrder: 0,
    addedByUserId: OWNER,
    addedByBarberId: null,
    upload: 'fade-styling',
  },
  {
    id: 'op-gallery-fade-2',
    serviceId: FADE,
    sortOrder: 1,
    addedByUserId: OWNER,
    addedByBarberId: null,
    upload: 'landing-poster',
  },
  {
    id: 'op-gallery-scissor-1',
    serviceId: SCISSOR,
    sortOrder: 0,
    addedByUserId: OWNER,
    addedByBarberId: null,
    upload: 'scissors-trim',
  },
  {
    id: 'op-gallery-beard-1',
    serviceId: BEARD,
    sortOrder: 0,
    addedByUserId: IVAN,
    addedByBarberId: ivan,
    shot: SHOTS.georgiBeard,
    published: true,
  },
];

/** Every path the tab never stored, and the picture drawn for it. */
export const SHOP_PHOTO_ART: ReadonlyMap<string, string> = new Map([
  ...Object.values(SHOTS).map((shot): [string, string] => [
    visitPathOf(shot),
    work(shot.picture),
  ]),
  ...ENTRIES.map((entry): [string, string] => [
    ServicePhotoSystem.publicPathOf(
      entry.serviceId,
      ServicePhotoId.of(entry.id),
    ),
    work('upload' in entry ? entry.upload : entry.shot.picture),
  ]),
]);

function visitPathOf(shot: VisitShot): string {
  return `appointmentPhotos/${shot.appointmentId}/${shot.photoId}`;
}

/** The story's visit, by id — a story the fixtures no longer tell is a defect. */
function visitOf(
  visits: readonly Appointment[],
  appointmentId: string,
): Appointment {
  return (
    visits.find((visit) => visit.id === appointmentId) ??
    defect(`the gallery's story names visit ${appointmentId}, which is gone`)
  );
}

/** The client a visit seats: its first subject. */
function clientOf(visit: Appointment) {
  return (
    visit.subjectCustomerIds[0] ??
    defect(`the gallery's story visit ${visit.id} seats no client`)
  );
}

export type ShopGallery = {
  readonly servicePhotos: readonly ServicePhoto[];
  readonly appointmentPhotos: readonly AppointmentPhoto[];
  /** The story's records with their answers given: Georgi's yes. */
  readonly customers: readonly Customer[];
};

/** The gallery over the story's own visits and records. */
export function shopGallery(
  visits: readonly Appointment[],
  customers: readonly Customer[],
): ShopGallery {
  const shotOf = (shot: VisitShot): AppointmentPhoto => {
    const visit = visitOf(visits, shot.appointmentId);
    const seat = visit.seats[0];
    return visitPhotoFixture({
      id: AppointmentPhotoId.of(shot.photoId),
      appointmentId: visit.id,
      barberId: seat?.barberId ?? ivan,
      clientCustomerId: clientOf(visit),
      clientLabel: shot.clientLabel,
      takenByUserId: seat?.barberId === niko ? OWNER : IVAN,
      takenAtUtcMs: UtcEpochMs.plusMs(visit.utcEpochMs, 40 * 60_000),
      width: 1200,
      height: 1500,
      path: visitPathOf(shot),
      url: work(shot.picture),
    });
  };
  const appointmentPhotos = Object.values(SHOTS).map(shotOf);

  const servicePhotos = ENTRIES.map((entry): ServicePhoto => {
    const id = ServicePhotoId.of(entry.id);
    const meta = {
      id,
      serviceId: entry.serviceId,
      sortOrder: entry.sortOrder,
      addedByUserId: entry.addedByUserId,
      addedByBarberId: entry.addedByBarberId,
      photoMediaBlurhash: null,
      photoMediaFocalX: 0.5,
      photoMediaFocalY: 0.5,
      photoMediaWidth: 1200,
      photoMediaHeight: 1500,
    };
    if ('upload' in entry) {
      const addedAtUtcMs = UtcEpochMs.plusMs(
        visitOf(visits, 'an-leva').utcEpochMs,
        -14 * 86_400_000,
      );
      return {
        ...meta,
        addedAtUtcMs,
        photoMediaPath: ServicePhotoSystem.publicPathOf(entry.serviceId, id),
        sourceAppointmentId: null,
        sourceAppointmentPhotoId: null,
        subjectCustomerId: null,
        ...ServicePhotoLifecycle.published(addedAtUtcMs),
      };
    }
    const shot = shotOf(entry.shot);
    const addedAtUtcMs = UtcEpochMs.plusMs(shot.takenAtUtcMs, 3_600_000);
    return {
      ...meta,
      addedAtUtcMs,
      photoMediaPath: entry.published
        ? ServicePhotoSystem.publicPathOf(entry.serviceId, id)
        : shot.path,
      sourceAppointmentId: shot.appointmentId,
      sourceAppointmentPhotoId: shot.id,
      subjectCustomerId: shot.clientCustomerId,
      ...(entry.published
        ? ServicePhotoLifecycle.published(addedAtUtcMs)
        : ServicePhotoLifecycle.awaitingConsent(addedAtUtcMs)),
    };
  });

  const georgi = clientOf(visitOf(visits, SHOTS.georgiBeard.appointmentId));
  const agreedAtUtcMs = visitOf(
    visits,
    SHOTS.georgiCut.appointmentId,
  ).utcEpochMs;
  return {
    servicePhotos,
    appointmentPhotos,
    customers: customers.map((customer) =>
      customer.id === georgi
        ? {
            ...customer,
            ...CustomerPhotoConsent.recorded(
              PhotoConsent.Granted,
              agreedAtUtcMs,
              PhotoConsentSource.Staff,
            ),
          }
        : customer,
    ),
  };
}
