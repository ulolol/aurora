import { ImageAspectRatio, ImageModelId } from '../types/aurora';
import { AuthExpiredError } from './auth';
import { GEMINI_API_BASE } from './gemini';
import { isAllowedImageMimeType } from './mediaStore';

export interface ImageModelOption {
  id: ImageModelId;
  label: string;
  shortLabel: string;
  description: string;
}

export const IMAGE_MODEL_OPTIONS: ImageModelOption[] = [
  {
    id: 'gemini-3.1-flash-image-preview',
    label: 'Nano Banana 2 (Gemini 3.1 Flash Image)',
    shortLabel: 'Nano Banana 2',
    description: 'Latest fast multimodal image generation & editing',
  },
  {
    id: 'gemini-3-pro-image-preview',
    label: 'Nano Banana Pro (Gemini 3 Pro Image)',
    shortLabel: 'Nano Banana Pro',
    description: 'Highest fidelity, composition & typography',
  },
  {
    id: 'gemini-2.5-flash-image',
    label: 'Gemini 2.5 Flash Image',
    shortLabel: '2.5 Flash Image',
    description: 'Stable general-availability flash image model',
  },
];

export const IMAGE_MODEL_FALLBACK_ORDER: ImageModelId[] = [
  'gemini-3.1-flash-image-preview',
  'gemini-3-pro-image-preview',
  'gemini-2.5-flash-image',
];

export interface ReferenceImageInput {
  mimeType: string;
  base64: string;
}

export interface BuildImagePayloadOptions {
  prompt: string;
  aspectRatio?: ImageAspectRatio;
  referenceImages?: ReferenceImageInput[];
}

export function buildImageGenerationPayload(
  opts: BuildImagePayloadOptions
): Record<string, unknown> {
  const { prompt, aspectRatio = 'auto', referenceImages = [] } = opts;

  const parts: Array<Record<string, unknown>> = [];
  for (const ref of referenceImages) {
    if (!ref.base64) continue;
    parts.push({
      inline_data: {
        mime_type: ref.mimeType || 'image/png',
        data: ref.base64,
      },
    });
  }
  parts.push({ text: prompt.trim() });

  const imageConfig: Record<string, unknown> = {
    imageSize: '1K',
  };
  if (aspectRatio && aspectRatio !== 'auto') {
    imageConfig.aspectRatio = aspectRatio;
  }

  return {
    contents: [
      {
        role: 'user',
        parts,
      },
    ],
    generationConfig: {
      responseModalities: ['TEXT', 'IMAGE'],
      imageConfig,
    },
  };
}

interface RawImagePart {
  text?: string;
  thought?: boolean;
  inlineData?: {
    mimeType?: string;
    data?: string;
  };
  inline_data?: {
    mime_type?: string;
    data?: string;
  };
}

interface RawImageResponse {
  candidates?: Array<{
    content?: {
      parts?: RawImagePart[];
    };
    finishReason?: string;
  }>;
  error?: {
    code?: number;
    message?: string;
  };
}

export interface GenerateGeminiImageOptions {
  apiKey: string;
  useServerProxy?: boolean;
  model: ImageModelId;
  prompt: string;
  aspectRatio?: ImageAspectRatio;
  referenceImages?: ReferenceImageInput[];
  signal?: AbortSignal;
}

export interface GenerateGeminiImageResult {
  mimeType: string;
  base64: string;
  text: string;
  modelUsed: string;
}

export async function generateGeminiImage(
  opts: GenerateGeminiImageOptions
): Promise<GenerateGeminiImageResult> {
  const {
    apiKey,
    useServerProxy = false,
    model,
    prompt,
    aspectRatio = 'auto',
    referenceImages = [],
    signal,
  } = opts;

  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) {
    throw new Error('Image prompt cannot be empty.');
  }

  const payload = buildImageGenerationPayload({
    prompt: trimmedPrompt,
    aspectRatio,
    referenceImages,
  });

  const candidateModels: ImageModelId[] = [
    model,
    ...IMAGE_MODEL_FALLBACK_ORDER.filter((id) => id !== model),
  ];

  let lastError: Error | null = null;

  for (let idx = 0; idx < candidateModels.length; idx++) {
    const candidateModel = candidateModels[idx];

    const response = useServerProxy
      ? await fetch('/api/proxy', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'gemini-generate',
            model: candidateModel,
            payload,
          }),
          signal,
        })
      : await fetch(
          `${GEMINI_API_BASE}/models/${encodeURIComponent(candidateModel)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
            signal,
          }
        );

    if (useServerProxy && response.status === 401) {
      throw new AuthExpiredError();
    }

    if (response.status === 404 && idx < candidateModels.length - 1) {
      const errText = await response.text().catch(() => '');
      lastError = new Error(
        `Model ${candidateModel} unavailable (404): ${errText}`
      );
      continue;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => response.statusText);
      throw new Error(
        `Image Generation Error (${response.status}): ${errText}`
      );
    }

    const data = (await response.json()) as RawImageResponse;
    if (data.error?.message) {
      throw new Error(data.error.message);
    }

    const parts = data.candidates?.[0]?.content?.parts || [];
    const textChunks: string[] = [];
    let foundImage: { mimeType: string; base64: string } | null = null;

    for (const part of parts) {
      if (part.thought) continue;
      if (typeof part.text === 'string' && part.text.trim()) {
        textChunks.push(part.text.trim());
      }
      if (!foundImage) {
        const inlineCamel = part.inlineData;
        const inlineSnake = part.inline_data;
        const rawMime = inlineCamel?.mimeType || inlineSnake?.mime_type || '';
        const rawData = inlineCamel?.data || inlineSnake?.data || '';
        if (rawMime && rawData) {
          const normalizedMime = rawMime.trim().toLowerCase();
          if (!isAllowedImageMimeType(normalizedMime)) {
            throw new Error(
              `Unsupported image format returned by model: ${rawMime}`
            );
          }
          foundImage = {
            mimeType: normalizedMime,
            base64: rawData,
          };
        }
      }
    }

    if (!foundImage) {
      const reason =
        textChunks.join(' ') ||
        data.candidates?.[0]?.finishReason ||
        'No image data was returned by the model.';
      throw new Error(`Image generation did not return an image. ${reason}`);
    }

    return {
      mimeType: foundImage.mimeType,
      base64: foundImage.base64,
      text: textChunks.join('\n\n'),
      modelUsed: candidateModel,
    };
  }

  throw lastError || new Error('No image generation model was available.');
}
