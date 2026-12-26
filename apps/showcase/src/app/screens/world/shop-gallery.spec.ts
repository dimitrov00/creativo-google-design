import { firstValueFrom } from 'rxjs';
import {
  CustomerPhotoConsent,
  PhotoConsent,
} from '@creativo/domains/customers/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import type { ServicePhoto } from '@creativo/domains/catalog/entities';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  ClientOperationId,
  type CustomerId,
  ServiceId,
} from '@creativo/domains/foundation/primitives';
import {
  FIXTURE_IDS,
  type MemoryStore,
} from '@creativo/domains/contracts/testing';
import { memoryCustomerPorts } from '@creativo/domains/identity/testing';
import { memoryServiceGalleryReadPorts } from '@creativo/domains/catalog/testing';
import { callerOf } from '../frame/frame-shop';
import { DataState, Persona } from './frame-settings';
import { PEOPLE, storedUsers } from './people';
import { shopOf } from './shop';
import { SHOP_PHOTO_ART } from './shop-gallery';
import { perform } from './shop-server';
import { storeOf, tablesOf } from './shop-store';

/*
 * THE LIVED-IN GALLERY AS A CLIENT SEES IT — Petar, the client persona: the
 * classic cut's sheet shows the shop's two published photos and not his own
 * waiting one, the beard's shows Georgi's; his profile's switch finds his
 * record, and a yes publishes his photo onto the cut's sheet. Read through
 * the very ports the frame binds (`frame-ports.ts`).
 */

const CUT = FIXTURE_IDS.service;
const BEARD = ServiceId.of('svc-beard');
const petar = PEOPLE[Persona.Client].user;

/** A service's sheet gallery, as `SERVICE_GALLERY_READ_PORTS` answers it now. */
async function sheetOf(
  store: MemoryStore,
  serviceId: ServiceId,
): Promise<readonly ServicePhoto[]> {
  const answer = await firstValueFrom(
    memoryServiceGalleryReadPorts({
      servicePhotos: tablesOf(store).servicePhotos,
    }).observePublishedServicePhotos(serviceId),
  );
  if (!answer.ok) throw new Error('gallery read failed');
  return answer.value;
}

/** Petar's client record, as his profile's switch reads it (`CUSTOMER_PORTS`). */
async function petarsRecord(store: MemoryStore) {
  if (petar === null) throw new Error('the client persona has no account');
  const answer = await memoryCustomerPorts(
    tablesOf(store).customers,
  ).loadCustomerForUser(petar.id);
  if (!answer.ok || answer.value === null) throw new Error('no record');
  return answer.value;
}

describe('the lived-in gallery, as the client persona sees it', () => {
  let store: MemoryStore;
  let policy: ReturnType<typeof shopOf>['policy'];
  let petarsId: CustomerId;

  beforeEach(async () => {
    const shop = shopOf(DataState.LivedIn);
    policy = shop.policy;
    store = storeOf(shop, storedUsers(), StaffPermissions.UNSET);
    petarsId = (await petarsRecord(store)).id;
  });

  it('shows the cut’s two published photos, never Petar’s waiting one', async () => {
    const cut = await sheetOf(store, CUT);

    expect(cut).toHaveLength(2);
    expect(cut.some((photo) => photo.subjectCustomerId === petarsId)).toBe(
      false,
    );
  });

  it('shows Georgi’s published photo on the beard’s sheet', async () => {
    const beard = await sheetOf(store, BEARD);

    expect(beard).toHaveLength(1);
    expect(beard[0]?.subjectCustomerId).not.toBeNull();
    expect(beard[0]?.subjectCustomerId).not.toBe(petarsId);
  });

  it('draws every published photo from a picture the tab holds', async () => {
    const shown = [
      ...(await sheetOf(store, CUT)),
      ...(await sheetOf(store, BEARD)),
    ];

    for (const photo of shown) {
      expect(SHOP_PHOTO_ART.has(photo.photoMediaPath)).toBe(true);
    }
  });

  it('finds Petar’s own record for his switch, nobody having asked him yet', async () => {
    expect(CustomerPhotoConsent.isGranted(await petarsRecord(store))).toBe(
      false,
    );
  });

  it('publishes Petar’s waiting photo onto the cut’s sheet when he says yes', async () => {
    const operationId = ClientOperationId.parse('op-consent-petar-0001');
    if (!operationId.ok) throw new Error('operation id');

    const answer = await perform(
      store,
      policy,
      {
        callable: Callables.SetPhotoConsent,
        input: {
          customerId: null,
          photoConsent: PhotoConsent.Granted,
          operationId: operationId.value,
        },
        operationId: operationId.value,
      },
      callerOf(Persona.Client),
    );

    expect(answer).toEqual({
      ok: true,
      value: { photoConsent: PhotoConsent.Granted },
    });
    expect(CustomerPhotoConsent.isGranted(await petarsRecord(store))).toBe(
      true,
    );
    const cut = await sheetOf(store, CUT);
    const his = cut.find((photo) => photo.subjectCustomerId === petarsId);
    expect(cut).toHaveLength(3);
    expect(his).toBeDefined();
    expect(SHOP_PHOTO_ART.has(his?.photoMediaPath ?? '')).toBe(true);
  });
});
