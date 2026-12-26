import { describe, expect, it } from 'vitest';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { ErasureLifecycle } from '@creativo/domains/governance/components';
import {
  type LocalizedText,
  PhotoOrigin,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import { Role } from '@creativo/domains/identity/components';
import type { Appointment } from '@creativo/domains/booking/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  BarberId,
  SeatId,
  ServiceId,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  appointmentFixture,
  seatFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  customerFixture,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import { visitPhotoFixture } from '@creativo/domains/catalog/testing';
import {
  galleryAddedKey,
  type VisitGalleryInput,
  visitPhotoGalleryOf,
} from './visit-gallery.presenter';

/*
 * «Добави в галерията на услугата» on a visit photo's page: the services
 * the system offers, named in the reader's language, and what becomes of
 * the photo there — said before the tap.
 */

const CUT = FIXTURE_IDS.service;
const BEARD = ServiceId.of('svc-beard');
const NIKO = BarberId.of('b-niko');

const CUT_SERVICE: Service = serviceFixture({
  name: { bg: 'Класическа подстрижка', en: 'Classic cut' },
});
const BEARD_SERVICE: Service = serviceFixture({
  id: BEARD,
  name: { bg: 'Оформяне на брада', en: 'Beard trim' },
  offerings: [
    {
      ...(CUT_SERVICE.offerings[0] as Service['offerings'][number]),
      barberId: NIKO,
    },
  ],
});

/** Ivan cut, Niko did the beard. */
const PARTY: Appointment = {
  ...appointmentFixture(),
  seats: [
    seatFixture(),
    seatFixture({
      seatId: SeatId.of('seat-2'),
      serviceId: BEARD,
      barberId: NIKO,
    }),
  ],
};

const OWNER: User = registeredUserFixture({
  id: UserId.of('u-owner'),
  roles: [Role.Admin],
});
const IVAN: User = registeredUserFixture({
  id: UserId.of('u-ivan'),
  roles: [Role.Barber],
  linkedBarberId: FIXTURE_IDS.barber,
});

const GRANTED = customerFixture(
  CustomerPhotoConsent.recorded(
    PhotoConsent.Granted,
    FIXTURE_NOW_UTC_MS,
    PhotoConsentSource.Staff,
  ),
);

const inLanguage =
  (lang: 'bg' | 'en') =>
  (text: LocalizedText): string =>
    text[lang];

const input = (over: Partial<VisitGalleryInput> = {}): VisitGalleryInput => ({
  photo: visitPhotoFixture(),
  appointment: PARTY,
  services: [CUT_SERVICE, BEARD_SERVICE],
  staff: OWNER,
  record: GRANTED,
  busy: false,
  text: inLanguage('bg'),
  ...over,
});

describe('visitPhotoGalleryOf', () => {
  it('names every service the system offers, in the reader’s language, seat order', () => {
    expect(visitPhotoGalleryOf(input())).toEqual({
      services: [
        { id: CUT, label: 'Класическа подстрижка' },
        { id: BEARD, label: 'Оформяне на брада' },
      ],
      showsNow: true,
      busy: false,
    });
    expect(
      visitPhotoGalleryOf(input({ text: inLanguage('en') }))?.services,
    ).toEqual([
      { id: CUT, label: 'Classic cut' },
      { id: BEARD, label: 'Beard trim' },
    ]);
  });

  it('a barber is offered only what the system lets them add — Ivan, his own cut', () => {
    expect(visitPhotoGalleryOf(input({ staff: IVAN }))?.services).toEqual([
      { id: CUT, label: 'Класическа подстрижка' },
    ]);
  });

  it('says up front whether it shows: the client agreed; not; or not known yet', () => {
    expect(visitPhotoGalleryOf(input())?.showsNow).toBe(true);
    expect(
      visitPhotoGalleryOf(input({ record: customerFixture() }))?.showsNow,
    ).toBe(false);
    // A yes on a record being erased is no yes.
    expect(
      visitPhotoGalleryOf(
        input({
          record: {
            ...GRANTED,
            ...ErasureLifecycle.begin(FIXTURE_NOW_UTC_MS),
          },
        }),
      )?.showsNow,
    ).toBe(false);
    expect(visitPhotoGalleryOf(input({ record: null }))?.showsNow).toBe(false);
    expect(
      visitPhotoGalleryOf(input({ record: undefined }))?.showsNow,
    ).toBeNull();
  });

  it('carries the busy flag of an add on its way', () => {
    expect(visitPhotoGalleryOf(input({ busy: true }))?.busy).toBe(true);
  });

  it('offers nothing before the visit or the account is read, or when the system offers no service', () => {
    expect(visitPhotoGalleryOf(input({ appointment: null }))).toBeNull();
    expect(visitPhotoGalleryOf(input({ staff: null }))).toBeNull();
    expect(
      visitPhotoGalleryOf(
        input({
          photo: visitPhotoFixture({ photoOrigin: PhotoOrigin.Library }),
        }),
      ),
    ).toBeNull();
    expect(
      visitPhotoGalleryOf(
        input({ photo: visitPhotoFixture({ clientCustomerId: null }) }),
      ),
    ).toBeNull();
    expect(
      visitPhotoGalleryOf(
        input({
          staff: registeredUserFixture({
            id: UserId.of('u-desk'),
            roles: [Role.Receptionist],
          }),
        }),
      ),
    ).toBeNull();
  });
});

describe('galleryAddedKey', () => {
  it('shown, or waiting for the client — a status-less answer reads as shown', () => {
    expect(galleryAddedKey(ServicePhotoStatus.Published)).toBe(
      'staff.visit.galleryAdded',
    );
    expect(galleryAddedKey(ServicePhotoStatus.AwaitingConsent)).toBe(
      'staff.visit.galleryAwaiting',
    );
    expect(galleryAddedKey(null)).toBe('staff.visit.galleryAdded');
  });
});
