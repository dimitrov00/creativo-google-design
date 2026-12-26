// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestContext,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { AccountStatus, Role } from '@creativo/domains/identity/components';
import { Collections } from '@creativo/domains/contracts/entities';
import { createStorageRulesTestEnv } from '../testing/emulator-test-env';

/*
 * The root `storage.rules` on the REAL Storage emulator (security hardening
 * Phase 4, WS-C — S-RU-4, S-L-11, S-L-12, S-DEP-4): an erased account's
 * still-valid ID token (≤ 1 h after its Auth user is deleted) uploads no
 * avatar. The avatar write reads `users/{uid}.accountStatus` across
 * services (`accountMayUpload`, one `firestore.get`, last): `ERASED` and a
 * missing `users` document are refused; a delete stays the owner's; a
 * `BLOCKED` account still uploads. Beside it, the pins this file never had:
 * the 5 MiB cap, the image type, anonymous and foreign writers, the public
 * avatar read, the visit photos' staff-only gate and the default-deny root.
 *
 * The Storage emulator answers a rule's `firestore.get` from the Firestore
 * data of the project it runs under (`demo-creativo-test`,
 * `createStorageRulesTestEnv`), so the accounts are seeded there — with
 * run-unique uids, deleted in `afterAll` with every object this file
 * wrote. The objects live in a bucket of this file's own (`BUCKET`): the
 * functions' erasure proof lists and empties the app's default bucket, and
 * the rules match every bucket alike.
 *
 * The emulator judges every upload as `create` — an overwrite too — and
 * judges only a metadata change as `update`; both are driven below.
 * Node environment: the uploads need no DOM.
 */

/** This file's own bucket — never the app's `demo-creativo-test.appspot.com`. */
const BUCKET = 'gs://demo-creativo-test-storage-rules';

/** A run-unique stem: the accounts live in a project other suites share. */
const RUN = randomUUID().slice(0, 8);
const ACTIVE = `storage-rules-${RUN}-active`;
const ERASED = `storage-rules-${RUN}-erased`;
const BLOCKED = `storage-rules-${RUN}-blocked`;
/** A signed-in uid with no `users` document. */
const NO_ACCOUNT = `storage-rules-${RUN}-no-account`;
const BARBER = `storage-rules-${RUN}-barber`;
/** An active account linked to a barber record — its photo is the shop's. */
const LINKED = `storage-rules-${RUN}-linked`;
/** An active account whose link was cleared: the field is there, and `null`. */
const UNLINKED = `storage-rules-${RUN}-unlinked`;
const APPOINTMENT = `storage-rules-${RUN}-appointment`;

const SEEDED_ACCOUNTS: ReadonlyArray<readonly [string, AccountStatus]> = [
  [ACTIVE, AccountStatus.Active],
  [ERASED, AccountStatus.Erased],
  [BLOCKED, AccountStatus.Blocked],
  [LINKED, AccountStatus.Active],
  [UNLINKED, AccountStatus.Active],
];
/** The stored link of the accounts that carry the field at all. */
const SEEDED_LINKS: ReadonlyArray<readonly [string, string | null]> = [
  [LINKED, `storage-rules-${RUN}-record`],
  [UNLINKED, null],
];
/** Every prefix this file may write under — emptied in `afterAll`. */
const WRITTEN_PREFIXES: readonly string[] = [
  ...[ACTIVE, ERASED, BLOCKED, NO_ACCOUNT, LINKED, UNLINKED].map(
    (uid) => `avatars/${uid}`,
  ),
  `appointmentPhotos/${APPOINTMENT}`,
  `unlisted/${ACTIVE}`,
  `pending/${BARBER}`,
  `media/barbers/${RUN}`,
];

/** The eight bytes of the PNG signature — an image body as small as can be. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IMAGE = { contentType: 'image/png' } as const;
/** Exactly the cap: the rule admits `size < 5 MiB` only. */
const FIVE_MIB = new Uint8Array(5 * 1024 * 1024);

const avatarOf = (uid: string): string => `avatars/${uid}/original`;

describe('storage.rules (emulator)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await createStorageRulesTestEnv();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      for (const [uid, accountStatus] of SEEDED_ACCOUNTS) {
        await ctx
          .firestore()
          .collection(Collections.Users)
          .doc(uid)
          .set({ accountStatus });
      }
      for (const [uid, linkedBarberId] of SEEDED_LINKS) {
        await ctx
          .firestore()
          .collection(Collections.Users)
          .doc(uid)
          .update({ linkedBarberId });
      }
    });
  });

  afterAll(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      for (const prefix of WRITTEN_PREFIXES) {
        const { items } = await ctx.storage(BUCKET).ref(prefix).listAll();
        await Promise.all(items.map((item) => item.delete()));
      }
      for (const [uid] of SEEDED_ACCOUNTS) {
        await ctx.firestore().collection(Collections.Users).doc(uid).delete();
      }
    });
    await testEnv.cleanup();
  });

  /** A signed-in caller whose ID token carries exactly these role claims. */
  function signedIn(uid: string, ...roles: string[]): RulesTestContext {
    return testEnv.authenticatedContext(uid, { roles });
  }

  /** An upload of `body` to `path` as `ctx` — settles when the emulator answers. */
  function upload(
    ctx: RulesTestContext,
    path: string,
    body: Uint8Array,
    contentType: string,
  ): Promise<unknown> {
    return ctx.storage(BUCKET).ref(path).put(body, { contentType }).then();
  }

  /** An object put in place past the rules (the owner's credentials). */
  async function seedObject(path: string): Promise<void> {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await upload(ctx, path, PNG, IMAGE.contentType);
    });
  }

  describe('an avatar write reads the account (S-RU-4)', () => {
    it('lets an ACTIVE owner upload, overwrite and re-describe their avatar', async () => {
      const owner = signedIn(ACTIVE, Role.Client);
      await assertSucceeds(
        upload(owner, avatarOf(ACTIVE), PNG, IMAGE.contentType),
      );
      await assertSucceeds(
        upload(owner, avatarOf(ACTIVE), PNG, IMAGE.contentType),
      );
      await assertSucceeds(
        owner
          .storage(BUCKET)
          .ref(avatarOf(ACTIVE))
          .updateMetadata({ cacheControl: 'no-cache' }),
      );
    });

    it('refuses an ERASED owner a new avatar (create)', async () => {
      await assertFails(
        upload(
          signedIn(ERASED, Role.Client),
          avatarOf(ERASED),
          PNG,
          IMAGE.contentType,
        ),
      );
    });

    it('refuses an ERASED owner an overwrite and a metadata change (update)', async () => {
      await seedObject(avatarOf(ERASED));
      const erased = signedIn(ERASED, Role.Client);
      await assertFails(
        upload(erased, avatarOf(ERASED), PNG, IMAGE.contentType),
      );
      await assertFails(
        erased
          .storage(BUCKET)
          .ref(avatarOf(ERASED))
          .updateMetadata({ cacheControl: 'no-cache' }),
      );
    });

    it('still lets an ERASED owner delete their own avatar', async () => {
      await seedObject(avatarOf(ERASED));
      await assertSucceeds(
        signedIn(ERASED, Role.Client)
          .storage(BUCKET)
          .ref(avatarOf(ERASED))
          .delete(),
      );
    });

    it('refuses an uid with no users document (fail-closed)', async () => {
      await assertFails(
        upload(
          signedIn(NO_ACCOUNT, Role.Client),
          avatarOf(NO_ACCOUNT),
          PNG,
          IMAGE.contentType,
        ),
      );
    });

    it('leaves a BLOCKED owner able to upload (not this guard)', async () => {
      await assertSucceeds(
        upload(
          signedIn(BLOCKED, Role.Client),
          avatarOf(BLOCKED),
          PNG,
          IMAGE.contentType,
        ),
      );
    });
  });

  describe('a barber’s photo is the shop’s (one photo per barber, F7)', () => {
    it('refuses a LINKED owner a new avatar, an overwrite and a metadata change', async () => {
      const linked = signedIn(LINKED, Role.Client, Role.Barber);
      await assertFails(
        upload(linked, avatarOf(LINKED), PNG, IMAGE.contentType),
      );
      // The server's copy of the record's photo is there.
      await seedObject(avatarOf(LINKED));
      await assertFails(
        upload(linked, avatarOf(LINKED), PNG, IMAGE.contentType),
      );
      await assertFails(
        linked
          .storage(BUCKET)
          .ref(avatarOf(LINKED))
          .updateMetadata({ cacheControl: 'no-cache' }),
      );
    });

    it('refuses a LINKED owner the removal of it — and still lets anyone read it', async () => {
      await seedObject(avatarOf(LINKED));
      await assertFails(
        signedIn(LINKED, Role.Client, Role.Barber)
          .storage(BUCKET)
          .ref(avatarOf(LINKED))
          .delete(),
      );
      await assertSucceeds(
        testEnv
          .unauthenticatedContext()
          .storage(BUCKET)
          .ref(avatarOf(LINKED))
          .getMetadata(),
      );
    });

    it('an account whose link was cleared (the field is null) owns its avatar again', async () => {
      const owner = signedIn(UNLINKED, Role.Client);
      await assertSucceeds(
        upload(owner, avatarOf(UNLINKED), PNG, IMAGE.contentType),
      );
      await assertSucceeds(
        owner.storage(BUCKET).ref(avatarOf(UNLINKED)).delete(),
      );
    });

    it('a signed-in uid with no users document may still delete its own object', async () => {
      await seedObject(avatarOf(NO_ACCOUNT));
      await assertSucceeds(
        signedIn(NO_ACCOUNT, Role.Client)
          .storage(BUCKET)
          .ref(avatarOf(NO_ACCOUNT))
          .delete(),
      );
    });
  });

  describe('the avatar gate as it stood', () => {
    it("refuses a write to another user's avatar", async () => {
      await assertFails(
        upload(
          signedIn(ACTIVE, Role.Client),
          avatarOf(BLOCKED),
          PNG,
          IMAGE.contentType,
        ),
      );
    });

    it('refuses an anonymous upload', async () => {
      await assertFails(
        upload(
          testEnv.unauthenticatedContext(),
          avatarOf(ACTIVE),
          PNG,
          IMAGE.contentType,
        ),
      );
    });

    it('refuses a body of 5 MiB and a body that is not an image', async () => {
      const owner = signedIn(ACTIVE, Role.Client);
      await assertFails(
        upload(owner, avatarOf(ACTIVE), FIVE_MIB, IMAGE.contentType),
      );
      await assertFails(upload(owner, avatarOf(ACTIVE), PNG, 'text/plain'));
    });

    it('lets anyone read an avatar', async () => {
      await seedObject(avatarOf(ACTIVE));
      const metadata = await assertSucceeds(
        testEnv
          .unauthenticatedContext()
          .storage(BUCKET)
          .ref(avatarOf(ACTIVE))
          .getMetadata(),
      );
      expect(metadata.contentType).toBe(IMAGE.contentType);
    });
  });

  it("keeps a visit's photos to the staff who work the book", async () => {
    const photo = `appointmentPhotos/${APPOINTMENT}/photo-1`;
    await assertSucceeds(
      upload(signedIn(BARBER, Role.Barber), photo, PNG, IMAGE.contentType),
    );
    const client = signedIn(ACTIVE, Role.Client);
    await assertFails(upload(client, photo, PNG, IMAGE.contentType));
    await assertFails(client.storage(BUCKET).ref(photo).getMetadata());
  });

  describe('a staged upload (the barber photo, one photo per barber)', () => {
    const staged = `pending/${BARBER}/staged-${RUN}`;

    it('lets a staff member stage an image under their own uid, and delete it', async () => {
      const barber = signedIn(BARBER, Role.Barber);
      await assertSucceeds(upload(barber, staged, PNG, IMAGE.contentType));
      await assertSucceeds(barber.storage(BUCKET).ref(staged).delete());
      // Every staff level may edit some profile: the content editor too.
      await assertSucceeds(
        upload(
          signedIn(BARBER, Role.ContentManager),
          staged,
          PNG,
          IMAGE.contentType,
        ),
      );
    });

    it('lets nobody read a staged file — not its owner, not the admin', async () => {
      await seedObject(staged);
      for (const ctx of [
        signedIn(BARBER, Role.Barber),
        signedIn(ACTIVE, Role.Admin),
        testEnv.unauthenticatedContext(),
      ]) {
        await assertFails(ctx.storage(BUCKET).ref(staged).getMetadata());
        await assertFails(ctx.storage(BUCKET).ref(staged).getDownloadURL());
      }
    });

    it('refuses a client, another account’s folder and an anonymous upload', async () => {
      await assertFails(
        upload(signedIn(BARBER, Role.Client), staged, PNG, IMAGE.contentType),
      );
      await assertFails(
        upload(signedIn(ACTIVE, Role.Admin), staged, PNG, IMAGE.contentType),
      );
      await assertFails(
        upload(
          testEnv.unauthenticatedContext(),
          staged,
          PNG,
          IMAGE.contentType,
        ),
      );
    });

    it('refuses a body of 5 MiB and a body that is not an image', async () => {
      const barber = signedIn(BARBER, Role.Barber);
      await assertFails(upload(barber, staged, FIVE_MIB, IMAGE.contentType));
      await assertFails(upload(barber, staged, PNG, 'application/pdf'));
    });
  });

  describe('the media library', () => {
    const photo = `media/barbers/${RUN}/photo-${RUN}`;

    it('lets anyone who holds a path fetch it, and nobody list or write', async () => {
      await seedObject(photo);
      const anyone = testEnv.unauthenticatedContext();
      await assertSucceeds(anyone.storage(BUCKET).ref(photo).getMetadata());
      // A barber in preparation is staff-only: its photo's name is not found by listing.
      await assertFails(
        anyone.storage(BUCKET).ref(`media/barbers/${RUN}`).listAll(),
      );
      await assertFails(
        signedIn(ACTIVE, Role.Admin)
          .storage(BUCKET)
          .ref(`media/barbers/${RUN}`)
          .listAll(),
      );
      await assertFails(
        upload(signedIn(ACTIVE, Role.Admin), photo, PNG, IMAGE.contentType),
      );
    });

    it('holds a description’s pictures the same way: fetched by path, written by the callable alone', async () => {
      const picture = `media/programs/role-${RUN}/act-${RUN}_1600x900`;
      await seedObject(picture);
      const anyone = testEnv.unauthenticatedContext();
      await assertSucceeds(anyone.storage(BUCKET).ref(picture).getMetadata());
      await assertFails(
        anyone.storage(BUCKET).ref(`media/programs/role-${RUN}`).listAll(),
      );
      const editor = signedIn(BARBER, Role.ContentManager);
      await assertFails(upload(editor, picture, PNG, IMAGE.contentType));
      await assertFails(editor.storage(BUCKET).ref(picture).delete());
    });
  });

  it('denies a path no rule names', async () => {
    const path = `unlisted/${ACTIVE}/file`;
    const owner = signedIn(ACTIVE, Role.Client);
    await assertFails(upload(owner, path, PNG, IMAGE.contentType));
    await assertFails(owner.storage(BUCKET).ref(path).getMetadata());
  });

  describe('a support read-as (OR-24) uploads and deletes nothing', () => {
    /** The target's own claims and the four read-as claims, live for an hour of the test. */
    function readAs(uid: string, ...roles: string[]): RulesTestContext {
      return testEnv.authenticatedContext(uid, {
        roles,
        imp: 'imp-1',
        impBy: 'u-support',
        impScope: 'READ',
        impExp: Date.now() + 60 * 60_000,
      });
    }

    it('refuses the avatar upload its target may make', async () => {
      await assertSucceeds(
        upload(
          signedIn(ACTIVE, Role.Client),
          avatarOf(ACTIVE),
          PNG,
          IMAGE.contentType,
        ),
      );
      await assertFails(
        upload(
          readAs(ACTIVE, Role.Client),
          avatarOf(ACTIVE),
          PNG,
          IMAGE.contentType,
        ),
      );
    });

    it('refuses deleting what its target may delete', async () => {
      await seedObject(avatarOf(ACTIVE));
      await assertFails(
        readAs(ACTIVE, Role.Client)
          .storage(BUCKET)
          .ref(avatarOf(ACTIVE))
          .delete(),
      );
    });
  });
});
