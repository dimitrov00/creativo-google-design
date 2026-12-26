import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CustomerPhotoConsent,
  PhotoConsent,
  PhotoConsentSource,
} from '@creativo/domains/customers/components';
import { Role } from '@creativo/domains/identity/components';
import {
  ServiceGalleryEdit,
  type ServiceGalleryCall,
  ServicePhotoStatus,
} from '@creativo/domains/catalog/components';
import type { AppointmentPhoto } from '@creativo/domains/customers/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import type { User } from '@creativo/domains/identity/entities';
import {
  PipelineError,
  PipelineErrorCode,
  RepositoryError,
} from '@creativo/domains/contracts/errors';
import type { CustomerReadPorts } from '@creativo/domains/identity/ports';
import type { ServiceGalleryEditPorts } from '@creativo/domains/catalog/ports';
import {
  CustomerId,
  Result,
  UserId,
} from '@creativo/domains/foundation/primitives';
import {
  appointmentFixture,
  serviceFixture,
} from '@creativo/domains/booking/testing';
import {
  customerFixture,
  memoryCustomerPorts,
  registeredUserFixture,
} from '@creativo/domains/identity/testing';
import {
  FIXTURE_IDS,
  FIXTURE_NOW_UTC_MS,
} from '@creativo/domains/contracts/testing';
import { visitPhotoFixture } from '@creativo/domains/catalog/testing';
import {
  createDashboardVisitGallery,
  type DashboardVisitGalleryDeps,
} from './dashboard-visit-gallery';

/*
 * «Добави в галерията на услугата» on the staff visit: the offer each
 * visit photo carries (the system's services, the client's yes read once
 * per visit) and the ONE callable an add sends, its answer said in the
 * page's notice.
 */

const VISIT = appointmentFixture();
const SHOT = visitPhotoFixture();
const CUT: Service = serviceFixture({
  name: { bg: 'Класическа подстрижка', en: 'Classic cut' },
});
const IVAN: User = registeredUserFixture({
  id: UserId.of('u-ivan'),
  roles: [Role.Barber],
  linkedBarberId: FIXTURE_IDS.barber,
});
const AGREED = customerFixture(
  CustomerPhotoConsent.recorded(
    PhotoConsent.Granted,
    FIXTURE_NOW_UTC_MS,
    PhotoConsentSource.Staff,
  ),
);

/** Lets the record reads and the effects behind `toObservable` settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    TestBed.tick();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  TestBed.tick();
}

function rig(
  over: {
    readonly photos?: readonly AppointmentPhoto[];
    readonly edit?: ServiceGalleryEditPorts | null;
    readonly records?: Parameters<typeof memoryCustomerPorts>[0] | null;
    readonly customers?: CustomerReadPorts;
    readonly staff?: User | null;
  } = {},
) {
  const notices: (string | null)[] = [];
  const refusals: { error: PipelineError | null; fallback?: string }[] = [];
  const editServiceGallery = vi.fn(
    async (
      call: ServiceGalleryCall.Edit,
    ): Promise<Result<ServiceGalleryCall.Saved, PipelineError>> =>
      Result.ok({
        serviceGalleryEdit: call.serviceGalleryEdit,
        servicePhotoStatus: ServicePhotoStatus.Published,
      }),
  );
  const edit = over.edit === undefined ? { editServiceGallery } : over.edit;
  const photos = signal(over.photos ?? [SHOT]);
  let minted = 0;
  const deps: DashboardVisitGalleryDeps = {
    ports: {
      staff: signal(over.staff === undefined ? IVAN : over.staff),
      customers:
        over.customers ??
        (over.records === null
          ? null
          : memoryCustomerPorts(over.records ?? [AGREED])),
      edit,
      ids: { nextId: () => `op-gallery-${String(++minted).padStart(8, '0')}` },
    },
    visitPhotos: photos,
    visitOf: (id) => (id === VISIT.id ? VISIT : null),
    services: signal([CUT]),
    text: (localized) => localized.bg,
    translate: (key, params) => `${key}:${params['service'] ?? ''}`,
    setNotice: (message) => notices.push(message),
    refuse: (error, fallback) => refusals.push({ error, fallback }),
  };
  const gallery = TestBed.runInInjectionContext(() =>
    createDashboardVisitGallery(deps),
  );
  return { gallery, photos, notices, refusals, editServiceGallery };
}

describe('createDashboardVisitGallery — the offer', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('a barber’s own cut, its client agreed: offered, and it shows at once', async () => {
    const { gallery } = rig();
    await settle();
    expect(gallery.offerOf(SHOT)).toEqual({
      services: [{ id: CUT.id, label: 'Класическа подстрижка' }],
      showsNow: true,
      busy: false,
    });
  });

  it('a client who has not agreed: offered, and it waits', async () => {
    const { gallery } = rig({ records: [customerFixture()] });
    await settle();
    expect(gallery.offerOf(SHOT)?.showsNow).toBe(false);
  });

  it('before the record answers — or with no record port — it says nothing of the yes', () => {
    expect(rig().gallery.offerOf(SHOT)?.showsNow).toBeNull();
    TestBed.resetTestingModule();
    expect(rig({ records: null }).gallery.offerOf(SHOT)?.showsNow).toBeNull();
  });

  it('nothing at all without the gallery’s callable, without the account, or for a stranger to the visit', () => {
    expect(rig({ edit: null }).gallery.offerOf(SHOT)).toBeNull();
    TestBed.resetTestingModule();
    expect(rig({ staff: null }).gallery.offerOf(SHOT)).toBeNull();
    TestBed.resetTestingModule();
    expect(
      rig({
        staff: registeredUserFixture({
          id: UserId.of('u-niko'),
          roles: [Role.Barber],
        }),
      }).gallery.offerOf(SHOT),
    ).toBeNull();
  });

  it('a photo with no client: nothing to offer, and no record read', async () => {
    const lonely = visitPhotoFixture({ clientCustomerId: null });
    const customers = memoryCustomerPorts([AGREED]);
    const loadCustomer = vi.spyOn(customers, 'loadCustomer');
    const { gallery } = rig({ photos: [lonely], customers });
    await settle();
    expect(gallery.offerOf(lonely)).toBeNull();
    expect(loadCustomer).not.toHaveBeenCalled();
  });
});

describe('createDashboardVisitGallery — the add', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('sends ONE add of the visit photo under a fresh operation id, and says it shows', async () => {
    const { gallery, editServiceGallery, notices } = rig();
    await gallery.addToGallery({ photoId: SHOT.id, serviceId: CUT.id });
    expect(editServiceGallery).toHaveBeenCalledTimes(1);
    expect(editServiceGallery).toHaveBeenCalledWith({
      serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
      serviceId: CUT.id,
      appointmentPhotoId: SHOT.id,
      operationId: 'op-gallery-00000001',
    });
    expect(notices).toEqual(['staff.visit.galleryAdded:Класическа подстрижка']);
  });

  it('a photo waiting for its client is said so', async () => {
    const { gallery, editServiceGallery, notices } = rig();
    editServiceGallery.mockResolvedValueOnce(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
        servicePhotoStatus: ServicePhotoStatus.AwaitingConsent,
      }),
    );
    await gallery.addToGallery({ photoId: SHOT.id, serviceId: CUT.id });
    expect(notices).toEqual([
      'staff.visit.galleryAwaiting:Класическа подстрижка',
    ]);
  });

  it('a refusal is said in the server’s words; nothing is noticed as added', async () => {
    const { gallery, editServiceGallery, notices, refusals } = rig();
    const refused = PipelineError.bare(PipelineErrorCode.Unknown);
    editServiceGallery.mockResolvedValueOnce(Result.err(refused));
    await gallery.addToGallery({ photoId: SHOT.id, serviceId: CUT.id });
    expect(refusals).toEqual([
      { error: refused, fallback: 'staff.visit.galleryFailed' },
    ]);
    expect(notices).toEqual([]);
  });

  it('one add at a time: busy while it is out, a second tap sends nothing', async () => {
    const { gallery, editServiceGallery } = rig();
    let answer: (
      value: Result<ServiceGalleryCall.Saved, PipelineError>,
    ) => void = () => undefined;
    editServiceGallery.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const first = gallery.addToGallery({ photoId: SHOT.id, serviceId: CUT.id });
    expect(gallery.offerOf(SHOT)?.busy).toBe(true);
    await gallery.addToGallery({ photoId: SHOT.id, serviceId: CUT.id });
    expect(editServiceGallery).toHaveBeenCalledTimes(1);
    answer(
      Result.ok({
        serviceGalleryEdit: ServiceGalleryEdit.AddVisitPhoto,
        servicePhotoStatus: ServicePhotoStatus.Published,
      }),
    );
    await first;
    expect(gallery.offerOf(SHOT)?.busy).toBe(false);
  });

  it('without the callable nothing is sent', async () => {
    const { gallery, notices, refusals } = rig({ edit: null });
    await gallery.addToGallery({
      photoId: SHOT.id,
      serviceId: CUT.id,
    });
    expect(notices).toEqual([]);
    expect(refusals).toEqual([]);
  });
});

describe('createDashboardVisitGallery — the client records', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reads each client the shot photos name once; a record that is not there waits', async () => {
    const other = CustomerId.of('cus_other');
    const second = visitPhotoFixture({ clientCustomerId: other });
    const customers = memoryCustomerPorts([AGREED]);
    const loadCustomer = vi.spyOn(customers, 'loadCustomer');
    const { gallery } = rig({ photos: [SHOT, second, SHOT], customers });
    await settle();
    expect(loadCustomer.mock.calls.map(([id]) => id).sort()).toEqual(
      [FIXTURE_IDS.customer, other].sort(),
    );
    expect(gallery.offerOf(SHOT)?.showsNow).toBe(true);
    expect(gallery.offerOf(second)?.showsNow).toBe(false);
  });

  it('a read that failed says nothing of the yes', async () => {
    const customers: CustomerReadPorts = {
      ...memoryCustomerPorts([]),
      loadCustomer: async () =>
        Result.err(RepositoryError.readFailed('customers/x', 'unavailable')),
    };
    const { gallery } = rig({ customers });
    await settle();
    expect(gallery.offerOf(SHOT)?.showsNow).toBeNull();
  });
});
