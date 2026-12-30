import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  ArticleId,
  Locale,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';
import {
  ArticleAction,
  ArticleCopy,
  ArticleState,
} from '@creativo/domains/marketing/components';
import type { Article } from '@creativo/domains/marketing/entities';
import { ArticleSystem } from './article.system';

const id = ArticleId.of('story');
const copy = {
  titleBg: 'Новини',
  titleEn: 'News',
  bodyBg: 'Лято',
  bodyEn: 'Summer',
};
const draft: Article = {
  ...copy,
  id,
  articleRevision: 1,
  writtenAtUtcMs: UtcEpochMs.EPOCH,
  articleState: ArticleState.Draft,
};
const write = (
  previous: Article | null,
  articleAction: ArticleAction,
  words: ArticleCopy = copy,
) =>
  ArticleSystem.decide(
    { id, previous, articleAction, copy: words },
    UtcEpochMs.EPOCH,
  );

describe('ArticleSystem', () => {
  it('saves an incomplete translation privately and deterministically without mutating its input', () => {
    expectTypeOf<Article['id']>().toEqualTypeOf<ArticleId>();
    const words = Object.freeze({
      ...ArticleCopy.blank(),
      titleEn: '  News  ',
    });
    const first = write(null, ArticleAction.Save, words);
    expect(write(null, ArticleAction.Save, words)).toEqual(first);
    expect(first).toMatchObject({
      titleEn: 'News',
      articleRevision: 1,
      articleState: ArticleState.Draft,
    });
    expect(words.titleEn).toBe('  News  ');
    expect(write(first, ArticleAction.Publish, words)).toBeNull();
    expect(
      write(null, ArticleAction.Save, { ...words, titleEn: '  ' }),
    ).toBeNull();
    expect(
      write(null, ArticleAction.Save, { ...copy, titleEn: 'x'.repeat(141) }),
    ).toBeNull();
    expect(
      write(null, ArticleAction.Save, { ...copy, bodyEn: 'x'.repeat(8001) }),
    ).toBeNull();
    expect(
      write(null, ArticleAction.Save, { ...copy, bodyBg: 'x'.repeat(8000) }),
    ).not.toBeNull();
  });

  it('publishes the saved bilingual revision only, then withdraws before another edit', () => {
    expect(write(null, ArticleAction.Publish)).toBeNull();
    expect(write(draft, ArticleAction.Withdraw)).toBeNull();
    expect(
      write(draft, ArticleAction.Publish, { ...copy, bodyEn: 'Replacement' }),
    ).toBeNull();
    expect(
      write({ ...draft, id: ArticleId.of('another') }, ArticleAction.Publish),
    ).toBeNull();
    const published = write(Object.freeze(draft), ArticleAction.Publish);
    expect(published).toEqual({
      ...draft,
      articleState: ArticleState.Published,
      articleRevision: 2,
    });
    expect(write(published, ArticleAction.Save)).toBeNull();
    expect(write(published, ArticleAction.Publish)).toBeNull();
    expect(
      write(published, ArticleAction.Withdraw, { ...copy, bodyBg: '' }),
    ).toBeNull();
    expect(write(published, ArticleAction.Withdraw)).toEqual({
      ...draft,
      articleRevision: 3,
    });
    expect(draft.articleRevision).toBe(1);
    expect(ArticleCopy.validDocument({ ...published, titleBg: ' ' })).toBe(
      false,
    );
    expect(
      ArticleCopy.validDocument({ ...draft, internalNote: 'secret' }),
    ).toBe(false);
  });

  it('uses the requested language, pages results and detects superseded or absent rows', () => {
    expect(ArticleSystem.language(draft, Locale.Bg)).toEqual({
      title: 'Новини',
      body: 'Лято',
    });
    expect(ArticleSystem.language(draft, Locale.En)).toEqual({
      title: 'News',
      body: 'Summer',
    });
    const entries = [draft, { ...draft, id: ArticleId.of('older') }];
    expect(ArticleSystem.pageOf(entries, 1)).toEqual({
      rows: [draft],
      more: true,
    });
    expect(ArticleSystem.pageOf(entries, 2).more).toBe(false);
    expect(ArticleSystem.stale(draft, entries)).toBe(false);
    expect(ArticleSystem.stale(draft, [])).toBe(true);
    expect(ArticleSystem.stale(draft, [{ ...draft, articleRevision: 2 }])).toBe(
      true,
    );
  });
});
