import {
  ArticleId,
  StoredFields,
  UtcEpochMs,
} from '@creativo/domains/foundation/primitives';

export const ArticleState = { Draft: 'DRAFT', Published: 'PUBLISHED' } as const;
export type ArticleState = (typeof ArticleState)[keyof typeof ArticleState];
export const ArticleAction = {
  Save: 'SAVE_DRAFT',
  Publish: 'PUBLISH',
  Withdraw: 'WITHDRAW',
} as const;
export type ArticleAction = (typeof ArticleAction)[keyof typeof ArticleAction];

/** Plain text only. Drafts can start in either language. */
export type ArticleCopy = {
  readonly titleBg: string;
  readonly titleEn: string;
  readonly bodyBg: string;
  readonly bodyEn: string;
};

const titleLimit = 140;
const bodyLimit = 8000;
function valid(copy: unknown): copy is ArticleCopy {
  const bg = StoredFields.field(copy, 'titleBg');
  const en = StoredFields.field(copy, 'titleEn');
  const bodyBg = StoredFields.field(copy, 'bodyBg');
  const bodyEn = StoredFields.field(copy, 'bodyEn');
  return (
    typeof bg === 'string' &&
    bg.length <= titleLimit &&
    typeof en === 'string' &&
    en.length <= titleLimit &&
    typeof bodyBg === 'string' &&
    bodyBg.length <= bodyLimit &&
    typeof bodyEn === 'string' &&
    bodyEn.length <= bodyLimit &&
    !!(bg.trim() || en.trim())
  );
}
function complete(copy: ArticleCopy): boolean {
  return (
    valid(copy) &&
    !!copy.titleBg.trim() &&
    !!copy.titleEn.trim() &&
    !!copy.bodyBg.trim() &&
    !!copy.bodyEn.trim()
  );
}
export const ArticleCopy = {
  titleLimit,
  bodyLimit,
  valid,
  complete,
  blank(): ArticleCopy {
    return { titleBg: '', titleEn: '', bodyBg: '', bodyEn: '' };
  },
  same(a: ArticleCopy, b: ArticleCopy): boolean {
    return (
      a.titleBg === b.titleBg &&
      a.titleEn === b.titleEn &&
      a.bodyBg === b.bodyBg &&
      a.bodyEn === b.bodyEn
    );
  },
  validDocument(doc: unknown): boolean {
    const state = StoredFields.field(doc, 'articleState');
    const revision = StoredFields.field(doc, 'articleRevision');
    return (
      valid(doc) &&
      Object.keys(doc).length === 8 &&
      ArticleId.is(StoredFields.field(doc, 'id')) &&
      UtcEpochMs.is(StoredFields.field(doc, 'writtenAtUtcMs')) &&
      StoredFields.isCount(revision) &&
      revision > 0 &&
      (state === ArticleState.Draft ||
        (state === ArticleState.Published && revision >= 2 && complete(doc)))
    );
  },
} as const;
