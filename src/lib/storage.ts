import {
  ApiSettings,
  Conversation,
  GeneratedImageAsset,
  ImageAspectRatio,
  ImageModelId,
  ReportTheme,
} from '../types/aurora';

const CONVERSATIONS_KEY = 'aurora_v2_conversations';
const SETTINGS_KEY = 'aurora_v2_settings';

export const VALID_IMAGE_MODELS: ImageModelId[] = [
  'gemini-3.1-flash-image-preview',
  'gemini-3-pro-image-preview',
  'gemini-2.5-flash-image',
];

export const VALID_IMAGE_ASPECT_RATIOS: ImageAspectRatio[] = [
  'auto',
  '1:1',
  '16:9',
  '4:3',
  '3:2',
  '9:16',
  '3:4',
];

export const VALID_REPORT_THEMES: ReportTheme[] = [
  'aurora-cobalt',
  'editorial-ivory',
  'obsidian-mono',
];

const THEME_COLOR_MAP: Record<ReportTheme, string> = {
  'aurora-cobalt': '#040A18',
  'editorial-ivory': '#FAF8F4',
  'obsidian-mono': '#09090B',
};

export function applyDocumentTheme(theme: ReportTheme): void {
  if (typeof document === 'undefined') return;
  const resolved: ReportTheme = VALID_REPORT_THEMES.includes(theme)
    ? theme
    : DEFAULT_SETTINGS.defaultReportTheme;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme =
    resolved === 'editorial-ivory' ? 'light' : 'dark';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_COLOR_MAP[resolved]);
  }
}

export const DEFAULT_SETTINGS: ApiSettings = {
  geminiKey: '',
  tavilyKey: '',
  model: 'gemini-helium',
  thinkingLevel: 'high',
  deepResearchEngine: 'hydrogen-fast',
  deepResearchAgent: 'deep-research-preview-04-2026',
  rememberKeys: true,
  defaultReportFormat: 'ask',
  defaultReportTheme: 'aurora-cobalt',
  imageModel: 'gemini-3.1-flash-image-preview',
  defaultImageAspectRatio: 'auto',
};

export function loadSettings(): ApiSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<ApiSettings>;
    const imageModel = VALID_IMAGE_MODELS.includes(parsed.imageModel as ImageModelId)
      ? (parsed.imageModel as ImageModelId)
      : DEFAULT_SETTINGS.imageModel;
    const defaultImageAspectRatio = VALID_IMAGE_ASPECT_RATIOS.includes(
      parsed.defaultImageAspectRatio as ImageAspectRatio
    )
      ? (parsed.defaultImageAspectRatio as ImageAspectRatio)
      : DEFAULT_SETTINGS.defaultImageAspectRatio;
    const defaultReportTheme = VALID_REPORT_THEMES.includes(
      parsed.defaultReportTheme as ReportTheme
    )
      ? (parsed.defaultReportTheme as ReportTheme)
      : DEFAULT_SETTINGS.defaultReportTheme;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      model: DEFAULT_SETTINGS.model,
      defaultReportTheme,
      imageModel,
      defaultImageAspectRatio,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: ApiSettings): void {
  try {
    const toPersist: ApiSettings = settings.rememberKeys
      ? settings
      : { ...settings, geminiKey: '', tavilyKey: '' };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(toPersist));
  } catch {
    // Ignore storage quota errors
  }
}

export type KeyEditMode = 'saved' | 'replacing' | 'cleared';

export function resolveWriteOnlyKey(opts: {
  existingKey: string;
  mode: KeyEditMode;
  replacementKey: string;
}): string {
  const { existingKey, mode, replacementKey } = opts;
  if (mode === 'cleared') return '';
  if (mode === 'replacing') {
    const trimmed = replacementKey.trim();
    return trimmed || existingKey;
  }
  return existingKey;
}

export function clearSavedKeys(): void {
  try {
    const current = loadSettings();
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ ...current, geminiKey: '', tavilyKey: '', rememberKeys: false })
    );
  } catch {
    // Ignore storage errors
  }
}

/**
 * Parses legacy Aurora keys JSON file: { "gemini": "...", "tavily": "..." }
 * Also accepts { "geminiKey": "...", "tavilyKey": "..." } for convenience.
 */
export function parseKeysJson(rawText: string): { geminiKey: string; tavilyKey: string } {
  const parsed = JSON.parse(rawText) as Record<string, unknown>;
  const geminiKey =
    (typeof parsed.gemini === 'string' && parsed.gemini.trim()) ||
    (typeof parsed.geminiKey === 'string' && parsed.geminiKey.trim()) ||
    (typeof parsed.GEMINI_API_KEY === 'string' && parsed.GEMINI_API_KEY.trim()) ||
    '';
  const tavilyKey =
    (typeof parsed.tavily === 'string' && parsed.tavily.trim()) ||
    (typeof parsed.tavilyKey === 'string' && parsed.tavilyKey.trim()) ||
    (typeof parsed.TAVILY_API_KEY === 'string' && parsed.TAVILY_API_KEY.trim()) ||
    '';

  if (!geminiKey) {
    throw new Error('JSON file must include a non-empty "gemini" API key.');
  }

  return { geminiKey, tavilyKey };
}

function sanitizeGeneratedImageAsset(
  asset: GeneratedImageAsset
): GeneratedImageAsset {
  const isInterrupted = asset.status === 'generating';
  return {
    id: asset.id,
    imageKey: asset.imageKey,
    prompt: asset.prompt,
    ...(asset.caption ? { caption: asset.caption } : {}),
    ...(asset.aspectRatio ? { aspectRatio: asset.aspectRatio } : {}),
    ...(asset.mimeType ? { mimeType: asset.mimeType } : {}),
    ...(asset.modelUsed ? { modelUsed: asset.modelUsed } : {}),
    status: isInterrupted ? 'error' : asset.status,
    ...(isInterrupted
      ? { error: 'Generation was interrupted before completion.' }
      : asset.error
        ? { error: asset.error }
        : {}),
    createdAt: asset.createdAt,
    ...(asset.usedReferenceImage ? { usedReferenceImage: true } : {}),
  };
}

function sanitizeConversationForStorage(conv: Conversation): Conversation {
  return {
    ...conv,
    messages: conv.messages
      .filter((m) => !m.isStreaming)
      .map((m) => ({
        ...m,
        // Strip heavy base64 payloads from persisted attachments to stay well under localStorage quota
        attachments: m.attachments?.map((att) => ({
          id: att.id,
          name: att.name,
          mimeType: att.mimeType,
          size: att.size,
        })),
        // Keep only lightweight metadata for generated images (blobs live in IndexedDB)
        generatedImages: m.generatedImages?.map(sanitizeGeneratedImageAsset),
        // Strip inline_data / inlineData base64 inside rawTurns as well and normalize legacy roles
        rawTurns: m.rawTurns?.map((turn) => ({
          ...turn,
          role: turn.role === 'model' ? 'model' : 'user',
          parts: turn.parts.map((part) => {
            if (part.inline_data) {
              return { text: `[Attached file: ${part.inline_data.mime_type}]` };
            }
            if (part.inlineData) {
              return { text: `[Attached file: ${part.inlineData.mimeType}]` };
            }
            return part;
          }),
        })),
      })),
  };
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Conversation[]).map((conv) => ({
      ...conv,
      messages: Array.isArray(conv.messages)
        ? conv.messages.map((m) =>
            m.rawTurns
              ? {
                  ...m,
                  rawTurns: m.rawTurns.map((turn) => ({
                    ...turn,
                    role: turn.role === 'model' ? 'model' : 'user',
                  })),
                }
              : m
          )
        : conv.messages,
    }));
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  try {
    const sanitized = conversations
      .slice(0, 40)
      .map(sanitizeConversationForStorage);
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(sanitized));
  } catch {
    // If quota is tight, try trimming older conversations
    try {
      const trimmed = conversations
        .slice(0, 10)
        .map(sanitizeConversationForStorage);
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore if still unable to persist
    }
  }
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
}
