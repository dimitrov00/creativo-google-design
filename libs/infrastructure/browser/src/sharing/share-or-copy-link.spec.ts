import { describe, expect, it, vi } from 'vitest';
import {
  LinkHandoff,
  type LinkHandoffHost,
  shareOrCopyLink,
} from './share-or-copy-link';

const LINK = { text: 'Запази първия си час.', url: 'https://x.test/invite/a' };

/** A browser whose share sheet and clipboard the spec scripts; `null` is one without it. */
function hostWith(options: {
  readonly share: ((data: ShareData) => Promise<void>) | null;
  readonly writeText: ((text: string) => Promise<void>) | null;
}): LinkHandoffHost {
  return {
    navigator: {
      share: options.share ?? undefined,
      clipboard:
        options.writeText === null
          ? undefined
          : { writeText: options.writeText },
    } as unknown as Navigator,
  };
}

const refusing = (name: string) => () =>
  Promise.reject(new DOMException('no', name));

describe('shareOrCopyLink', () => {
  it('hands the sentence and the address to the share sheet, and copies nothing', async () => {
    const share = vi.fn(async () => undefined);
    const writeText = vi.fn(async () => undefined);
    await expect(
      shareOrCopyLink(LINK, hostWith({ share, writeText })),
    ).resolves.toBe(LinkHandoff.Shared);
    expect(share).toHaveBeenCalledWith(LINK);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('a closed sheet is a choice: nothing is copied', async () => {
    const writeText = vi.fn(async () => undefined);
    await expect(
      shareOrCopyLink(
        LINK,
        hostWith({ share: refusing('AbortError'), writeText }),
      ),
    ).resolves.toBe(LinkHandoff.Cancelled);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the address alone where there is no share sheet, or it refuses', async () => {
    for (const share of [null, refusing('NotAllowedError')]) {
      const writeText = vi.fn(async () => undefined);
      await expect(
        shareOrCopyLink(LINK, hostWith({ share, writeText })),
      ).resolves.toBe(LinkHandoff.Copied);
      expect(writeText).toHaveBeenCalledWith(LINK.url);
    }
  });

  it('is blocked when the clipboard refuses too, or there is none', async () => {
    for (const writeText of [null, refusing('NotAllowedError')]) {
      await expect(
        shareOrCopyLink(
          LINK,
          hostWith({ share: refusing('NotAllowedError'), writeText }),
        ),
      ).resolves.toBe(LinkHandoff.Blocked);
    }
  });
});
