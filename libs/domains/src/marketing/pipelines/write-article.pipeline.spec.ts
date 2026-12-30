import { firstValueFrom } from 'rxjs';
import { expect, it } from 'vitest';
import { unwrapOk } from '@creativo/domains/contracts/testing';
import { ArticleId, UtcEpochMs } from '@creativo/domains/foundation/primitives';
import {
  ArticleAction,
  ArticleCopy,
} from '@creativo/domains/marketing/components';
import { memoryArticlePorts } from '@creativo/domains/marketing/testing';
import { writeArticle } from './write-article.pipeline';

it('keeps unsaved, stale and withdrawn article text out of the public stream', async () => {
  const ports = memoryArticlePorts();
  const write = writeArticle({ ...ports, nowUtcMs: () => UtcEpochMs.EPOCH });
  const read = async (published: boolean) =>
    unwrapOk(await firstValueFrom(ports.observeArticles(published, 12)));
  const edit = {
    id: ArticleId.of('intro'),
    previous: null,
    articleAction: ArticleAction.Save,
    copy: {
      titleBg: 'Здравейте',
      titleEn: 'Hello',
      bodyBg: 'Добре дошли',
      bodyEn: 'Welcome',
    },
  };
  expect((await write({ ...edit, copy: ArticleCopy.blank() })).ok).toBe(false);
  expect(await read(false)).toEqual([]);
  const draft = unwrapOk(await write(edit));
  expect(await read(false)).toEqual([draft]);
  expect(await read(true)).toEqual([]);
  const saved = unwrapOk(await write({ ...edit, previous: draft }));
  const publish = { ...edit, articleAction: ArticleAction.Publish };
  expect((await write({ ...publish, previous: draft })).ok).toBe(false);
  const live = unwrapOk(await write({ ...publish, previous: saved }));
  expect(await read(true)).toEqual([live]);
  const privateAgain = unwrapOk(
    await write({
      ...edit,
      previous: live,
      articleAction: ArticleAction.Withdraw,
    }),
  );
  expect(await read(true)).toEqual([]);
  expect(await read(false)).toEqual([privateAgain]);
});
