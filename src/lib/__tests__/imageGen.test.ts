import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthExpiredError } from '../auth';
import { buildImageGenerationPayload, generateGeminiImage } from '../imageGen';

describe('imageGen helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds image generation payloads with responseModalities, aspectRatio, and reference images', () => {
    const payload = buildImageGenerationPayload({
      prompt: 'Make the sky aurora green',
      aspectRatio: '16:9',
      referenceImages: [{ mimeType: 'image/png', base64: 'AAAA' }],
    });

    const contents = payload.contents as Array<{ role: string; parts: unknown[] }>;
    expect(contents[0].role).toBe('user');
    expect(contents[0].parts).toEqual([
      { inline_data: { mime_type: 'image/png', data: 'AAAA' } },
      { text: 'Make the sky aurora green' },
    ]);

    const genCfg = payload.generationConfig as Record<string, unknown>;
    expect(genCfg.responseModalities).toEqual(['TEXT', 'IMAGE']);
    expect(genCfg.imageConfig).toEqual({ aspectRatio: '16:9', imageSize: '1K' });
    expect(genCfg.temperature).toBeUndefined();

    const autoPayload = buildImageGenerationPayload({
      prompt: 'Minimalist glass orb',
      aspectRatio: 'auto',
    });
    expect(
      ((autoPayload.generationConfig as Record<string, unknown>).imageConfig as Record<string, unknown>)
        .aspectRatio
    ).toBeUndefined();
  });

  it('falls back on 404 and parses camelCase inlineData responses', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        calls.push(url);
        if (url.includes('gemini-3.1-flash-image-preview')) {
          return new Response('not found', { status: 404 });
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { text: 'Created image.' },
                    { inlineData: { mimeType: 'image/png', data: 'iVBORw==' } },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const res = await generateGeminiImage({
      apiKey: 'gem-key',
      model: 'gemini-3.1-flash-image-preview',
      prompt: 'A neon aurora',
    });

    expect(calls).toHaveLength(2);
    expect(res.modelUsed).toBe('gemini-3-pro-image-preview');
    expect(res.mimeType).toBe('image/png');
    expect(res.base64).toBe('iVBORw==');
    expect(res.text).toBe('Created image.');
  });

  it('routes through /api/proxy, throws AuthExpiredError on 401, and parses snake_case inline_data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('unauthorized', { status: 401 }))
    );

    await expect(
      generateGeminiImage({
        apiKey: '',
        useServerProxy: true,
        model: 'gemini-3.1-flash-image-preview',
        prompt: 'Test proxy 401',
      })
    ).rejects.toBeInstanceOf(AuthExpiredError);

    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ inline_data: { mime_type: 'image/webp', data: 'UklGRg==' } }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await generateGeminiImage({
      apiKey: '',
      useServerProxy: true,
      model: 'gemini-2.5-flash-image',
      prompt: 'Test proxy ok',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/proxy',
      expect.objectContaining({ method: 'POST' })
    );
    expect(res.mimeType).toBe('image/webp');
    expect(res.base64).toBe('UklGRg==');
  });

  it('rejects unsupported MIME types such as image/svg+xml', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { inlineData: { mimeType: 'image/svg+xml', data: 'PHN2Zz4=' } },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    await expect(
      generateGeminiImage({
        apiKey: 'gem-key',
        model: 'gemini-3.1-flash-image-preview',
        prompt: 'SVG attempt',
      })
    ).rejects.toThrow(/Unsupported image format/i);
  });
});
