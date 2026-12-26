import { CatalogEdit } from '@creativo/domains/catalog/components';
import { StaffPermissions } from '@creativo/domains/team/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type { Service } from '@creativo/domains/catalog/entities';
import { MediaErrorCode } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import {
  ClientOperationId,
  MediaRefId,
  Result,
} from '@creativo/domains/foundation/primitives';
import {
  type MemoryStore,
  memoryMediaResolvePorts,
} from '@creativo/domains/contracts/testing';
import { callerOf } from '../frame/frame-shop';
import { DataState, Persona } from './frame-settings';
import { PEOPLE, storedUsers } from './people';
import { shopOf } from './shop';
import type { ShopAct } from './shop-acts';
import { ShopBucket } from './shop-bucket';
import { ShopJournal } from './shop-journal';
import { perform } from './shop-server';
import { storeOf } from './shop-store';

/*
 * The tab's pictures: a service's cover uploaded on one phone, copied by
 * the shop's server, and drawn by every phone — the second replaying the
 * act without a staged upload of its own.
 */

const shop = shopOf(DataState.LivedIn);
const SERVICE = shop.services[0] as Service;
const EDITOR = PEOPLE[Persona.ContentManager].user;
const OPERATION = 'cover-0123456789';
const STAGED = 'staged-0123456789';
const COVER_PATH = `media/services/${SERVICE.id}/${OPERATION}`;
const JPEG = new Blob([new Uint8Array(2048)], { type: 'image/jpeg' });

const NAMED = ClientOperationId.parse(OPERATION);
if (!NAMED.ok) throw new Error(`an act named ${OPERATION}`);

const SET_COVER: ShopAct = {
  persona: Persona.ContentManager,
  callable: Callables.EditCatalog,
  input: {
    catalogEdit: CatalogEdit.SetServiceCover,
    serviceId: SERVICE.id,
    stagedName: STAGED,
    mediaWidth: 1600,
    mediaHeight: 900,
    operationId: NAMED.value,
  },
  operationId: OPERATION,
};

function serviceIn(store: MemoryStore): Service {
  return {
    id: SERVICE.id,
    ...(store.get(`${Collections.Services}/${SERVICE.id}`) as object),
  } as Service;
}

function phone(): MemoryStore {
  return storeOf(shop, storedUsers(), StaffPermissions.UNSET);
}

describe('the tab’s pictures', () => {
  const bucket = ShopBucket.serverPorts(sessionStorage);

  beforeEach(() => ShopJournal.clear(sessionStorage));

  it('a cover set on one phone is copied once, named on every phone, and drawn from the tab', async () => {
    if (EDITOR === null) throw new Error('the content manager has an account');
    const staged = await ShopBucket.stagedUploadPorts(
      sessionStorage,
    ).stageUpload(EDITOR.id, STAGED, JPEG);
    expect(staged.ok).toBe(true);

    const first = phone();
    const caller = callerOf(SET_COVER.persona);
    expect((await perform(first, shop.policy, SET_COVER, caller)).ok).toBe(
      true,
    );
    expect(serviceIn(first).coverMediaPath).toBe(COVER_PATH);
    // The staged upload is gone once the cover is copied.
    expect(
      await bucket.statStoredObject(`pending/${EDITOR.id}/${STAGED}`),
    ).toEqual(Result.ok(null));
    expect(await bucket.statStoredObject(COVER_PATH)).toEqual(
      Result.ok({
        sizeBytes: 2048,
        contentType: 'image/jpeg',
        pixelWidth: null,
        pixelHeight: null,
      }),
    );

    // Another phone replays the act: the cover is there already.
    const second = phone();
    expect((await perform(second, shop.policy, SET_COVER, caller)).ok).toBe(
      true,
    );
    expect(serviceIn(second).coverMediaPath).toBe(COVER_PATH);

    const drawn = await ShopBucket.mediaResolvePorts(
      sessionStorage,
      memoryMediaResolvePorts(),
    ).resolveMedia({
      mediaId: MediaRefId.of(OPERATION),
      mediaPath: COVER_PATH,
      mediaWidth: 1600,
      mediaHeight: 900,
      mediaBlurhash: null,
      mediaFocalX: 0.5,
      mediaFocalY: 0.5,
    });
    expect(
      drawn.ok && drawn.value[0]?.url.startsWith('data:image/jpeg;base64,'),
    ).toBe(true);
  });

  it('«Start over» forgets them with the saves', async () => {
    if (EDITOR === null) throw new Error('the content manager has an account');
    await ShopBucket.stagedUploadPorts(sessionStorage).stageUpload(
      EDITOR.id,
      STAGED,
      JPEG,
    );
    ShopJournal.clear(sessionStorage);
    expect(
      await bucket.statStoredObject(`pending/${EDITOR.id}/${STAGED}`),
    ).toEqual(Result.ok(null));
  });

  it('an upload the tab has no room for answers as Storage’s passing failure', async () => {
    if (EDITOR === null) throw new Error('the content manager has an account');
    const full: Storage = {
      length: 0,
      clear: () => undefined,
      getItem: () => null,
      key: () => null,
      removeItem: () => undefined,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    const staged = await ShopBucket.stagedUploadPorts(full).stageUpload(
      EDITOR.id,
      STAGED,
      JPEG,
    );
    expect(!staged.ok && staged.error.errorCode).toBe(MediaErrorCode.Transient);
  });
});
