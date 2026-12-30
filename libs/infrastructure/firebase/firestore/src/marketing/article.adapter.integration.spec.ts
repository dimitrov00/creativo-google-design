import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc,
} from 'firebase/firestore';
import { filter, firstValueFrom } from 'rxjs';
import { RepositoryErrorCode } from '@creativo/domains/contracts/errors';
import { bodyOf, unwrapOk } from '@creativo/domains/contracts/testing';
import { ArticleId, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import { ArticleState } from '@creativo/domains/marketing/components';
import type { Article } from '@creativo/domains/marketing/entities';
import type { ArticlePorts } from '@creativo/domains/marketing/ports';
import { guardedReads } from '../internal/observe';
import {
  createEmulatorTestEnv,
  modularFirestore,
} from '../testing/emulator-test-env';
import { articlePorts } from './article.adapter';

const guard = guardedReads({ log: () => undefined });
const draft = (): Article => ({
  id: ArticleId.of('summer'),
  titleBg: 'Лято',
  bodyBg: 'Добре дошли!\nЛятна програма.',
  titleEn: 'Summer',
  bodyEn: 'Summer schedule.',
  articleRevision: 1,
  articleState: ArticleState.Draft,
  writtenAtUtcMs: unwrapOk(UtcEpochMs.of(Date.now())),
});

async function list(ports: ArticlePorts, publishedOnly: boolean) {
  return unwrapOk(
    await firstValueFrom(
      ports
        .observeArticles(publishedOnly, 13)
        .pipe(
          filter(
            (answer) =>
              answer.ok ||
              answer.error.errorCode !== RepositoryErrorCode.Unavailable,
          ),
        ),
    ),
  );
}

describe('Article publication', () => {
  let env: RulesTestEnvironment;
  const editor = () =>
    modularFirestore(env.authenticatedContext('editor', { roles: ['admin'] }));
  beforeAll(async () => {
    env = await createEmulatorTestEnv('demo-firestore-articles');
  });
  afterAll(async () => {
    await env.cleanup();
  });
  beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      const db = modularFirestore(context);
      const admin = {
        roles: ['admin'],
        accountStatus: 'ACTIVE',
        sessionRevision: null,
      };
      await setDoc(doc(db, 'users/editor'), admin);
      await setDoc(doc(db, 'users/removed'), { ...admin, roles: ['client'] });
      await setDoc(doc(db, 'users/blocked'), {
        ...admin,
        accountStatus: 'BLOCKED',
      });
    });
  });

  it('only shows published rows to the guest and keeps the original copy after withdrawal', async () => {
    const guest = modularFirestore(env.unauthenticatedContext());
    const publicFeed = articlePorts(guest, guard);
    const admin = articlePorts(editor(), guard);
    const first = draft();
    expect((await admin.saveArticle(first)).ok).toBe(true);
    expect(await list(admin, false)).toEqual([first]);
    expect(await list(publicFeed, true)).toEqual([]);
    await assertFails(getDoc(doc(guest, 'articles/summer')));
    const live = {
      ...first,
      articleRevision: 2,
      articleState: ArticleState.Published,
    };
    expect((await admin.saveArticle(live)).ok).toBe(true);
    expect(await list(publicFeed, true)).toEqual([live]);
    await assertFails(getDocs(collection(guest, 'articles')));
    expect((await admin.saveArticle({ ...first, articleRevision: 3 })).ok).toBe(
      true,
    );
    expect(await list(publicFeed, true)).toEqual([]);
    await assertFails(getDoc(doc(guest, 'articles/summer')));
    expect(await list(admin, false)).toEqual([
      { ...first, articleRevision: 3 },
    ]);
  });

  it('requires active account and token admin roles and denies impersonation', async () => {
    const first = draft();
    const admin = articlePorts(editor(), guard);
    expect((await admin.saveArticle(first)).ok).toBe(true);
    for (const context of [
      env.unauthenticatedContext(),
      env.authenticatedContext('editor', { roles: ['content_manager'] }),
      env.authenticatedContext('editor', {
        roles: ['admin'],
        imp: true,
        impExp: Date.now() + 60_000,
      }),
      env.authenticatedContext('removed', { roles: ['admin'] }),
      env.authenticatedContext('blocked', { roles: ['admin'] }),
      env.authenticatedContext('absent', { roles: ['admin'] }),
    ]) {
      const db = modularFirestore(context);
      await assertFails(getDoc(doc(db, 'articles/summer')));
      await assertFails(setDoc(doc(db, 'articles/forged'), bodyOf(first)));
    }
  });

  it('refuses partial or substituted copy, stale edits, excess fields, direct publication and deletion', async () => {
    const db = editor();
    const ref = doc(db, 'articles/summer');
    const first = draft();
    const body = bodyOf(first);
    await assertFails(
      setDoc(ref, { ...body, articleState: ArticleState.Published }),
    );
    await assertFails(setDoc(ref, { ...body, id: 'embedded' }));
    await assertFails(setDoc(ref, { ...body, titleBg: 'x'.repeat(141) }));
    await assertFails(setDoc(ref, { ...body, bodyEn: 'x'.repeat(8001) }));
    await assertFails(setDoc(ref, { ...body, writtenAtUtcMs: 1 }));
    const incomplete = { ...body, bodyEn: '   ' };
    await setDoc(ref, incomplete);
    const publish = {
      articleRevision: 2,
      articleState: ArticleState.Published,
    };
    await assertFails(setDoc(ref, { ...incomplete, ...publish }));
    await assertFails(setDoc(ref, { ...body, ...publish }));
    const next = { ...first, articleRevision: 2 };
    const results = await Promise.all([
      articlePorts(db, guard).saveArticle(next),
      articlePorts(editor(), guard).saveArticle({
        ...next,
        titleBg: 'Програма',
      }),
    ]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    const latest = (await getDoc(ref)).data();
    const live = {
      ...latest,
      articleState: ArticleState.Published,
      articleRevision: 3,
    };
    await setDoc(ref, live);
    await assertFails(
      setDoc(ref, { ...live, articleRevision: 4, titleEn: 'Edit in place' }),
    );
    await assertFails(
      setDoc(ref, {
        ...body,
        articleRevision: 4,
        titleEn: 'Withdraw with changes',
      }),
    );
    await assertFails(deleteDoc(ref));
  });
});
