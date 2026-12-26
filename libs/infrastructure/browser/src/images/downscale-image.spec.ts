import { afterEach, describe, expect, it, vi } from 'vitest';
import { downscaleImage } from './downscale-image';

describe('downscaleImage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('passes through a JPEG that already fits and releases the decoded image', async () => {
    const file = new Blob(['jpeg'], { type: 'image/jpeg' });
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({
      width: 80,
      height: 100,
      close,
    }));
    const answer = await downscaleImage(file);
    expect(answer.image).toBe(file);
    expect(answer).toMatchObject({ width: 80, height: 100 });
    expect(close).toHaveBeenCalledOnce();
  });

  it('leaves size checks to the caller when decoding is unavailable', async () => {
    vi.stubGlobal('createImageBitmap', undefined);
    const file = new Blob(['original']);
    const answer = await downscaleImage(file);
    expect(answer.image).toBe(file);
    expect(answer).toMatchObject({ width: null, height: null });
  });
});
