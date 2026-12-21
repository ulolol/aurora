import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearMemoryMediaCache,
  deleteConversationImages,
  deleteGeneratedImage,
  getGeneratedImageBase64,
  getGeneratedImageUrl,
  isAllowedImageMimeType,
  saveGeneratedImage,
} from '../mediaStore';

describe('mediaStore', () => {
  beforeEach(() => {
    clearMemoryMediaCache();
  });

  it('validates allowed image MIME types strictly', () => {
    expect(isAllowedImageMimeType('image/png')).toBe(true);
    expect(isAllowedImageMimeType('IMAGE/JPEG')).toBe(true);
    expect(isAllowedImageMimeType('image/webp')).toBe(true);
    expect(isAllowedImageMimeType('image/svg+xml')).toBe(false);
    expect(isAllowedImageMimeType('text/html')).toBe(false);
  });

  it('saves, retrieves URL/base64, and deletes images by id and conversationId', async () => {
    const url = await saveGeneratedImage({
      id: 'img-1',
      conversationId: 'conv-a',
      mimeType: 'image/png',
      base64: 'iVBORw==',
    });
    await saveGeneratedImage({
      id: 'img-2',
      conversationId: 'conv-a',
      mimeType: 'image/jpeg',
      base64: '/9j/4A==',
    });
    await saveGeneratedImage({
      id: 'img-3',
      conversationId: 'conv-b',
      mimeType: 'image/webp',
      base64: 'UklGRg==',
    });

    expect(url).toBeTruthy();
    expect(await getGeneratedImageUrl('img-1')).toBe(url);
    expect(await getGeneratedImageBase64('img-1')).toEqual({
      mimeType: 'image/png',
      base64: 'iVBORw==',
    });

    await deleteGeneratedImage('img-1');
    expect(await getGeneratedImageUrl('img-1')).toBeNull();
    expect(await getGeneratedImageBase64('img-2')).not.toBeNull();

    await deleteConversationImages('conv-a');
    expect(await getGeneratedImageBase64('img-2')).toBeNull();
    expect(await getGeneratedImageBase64('img-3')).not.toBeNull();
  });

  it('rejects saving disallowed MIME types', async () => {
    await expect(
      saveGeneratedImage({
        id: 'bad-1',
        conversationId: 'conv-x',
        mimeType: 'image/svg+xml',
        base64: 'PHN2Zz4=',
      })
    ).rejects.toThrow(/Unsupported generated image MIME type/i);
  });
});
