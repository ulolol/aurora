import {
  ApiSettings,
  AuroraSpace,
  ChatMode,
  Conversation,
  DeepResearchAgentId,
  DeepResearchEngine,
  GeneratedImageAsset,
  ImageAspectRatio,
  ImageModelId,
  MemoryItem,
  ReportFormatChoice,
  ReportTheme,
  ThinkingLevel,
} from '../types/aurora';
import { safeHttpUrl } from './generators/shared';

const CONVERSATIONS_KEY = 'aurora_v2_conversations';
const SETTINGS_KEY = 'aurora_v2_settings';
const SPACES_KEY = 'aurora_v2_spaces';
const MEMORIES_KEY = 'aurora_v2_memories';
const ACTIVE_SPACE_KEY = 'aurora_v2_active_space';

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

export const VALID_THINKING_LEVELS: ThinkingLevel[] = [
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
];

export const VALID_DEEP_RESEARCH_ENGINES: DeepResearchEngine[] = [
  'hydrogen-fast',
  'gemini-agent',
];

export const VALID_DEEP_RESEARCH_AGENTS: DeepResearchAgentId[] = [
  'deep-research-preview-04-2026',
  'deep-research-max-preview-04-2026',
];

export const VALID_REPORT_FORMATS: ReportFormatChoice[] = [
  'ask',
  'slides',
  'report',
  'pdf',
];

export const VALID_CHAT_MODES: ChatMode[] = [
  'chat',
  'academic',
  'deep-research',
  'custom-research',
  'interactive-present',
  'image',
];

export const BACKUP_VERSION = 1 as const;

export const BACKUP_PREFERENCE_KEYS = [
  'thinkingLevel',
  'deepResearchEngine',
  'deepResearchAgent',
  'defaultReportFormat',
  'defaultReportTheme',
  'imageModel',
  'defaultImageAspectRatio',
  'memoryEnabled',
] as const;

export type BackupPreferenceKey = (typeof BACKUP_PREFERENCE_KEYS)[number];
export type WorkspaceBackupPreferences = Partial<Pick<ApiSettings, BackupPreferenceKey>>;

export interface WorkspaceBackupEnvelope {
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  conversations: Conversation[];
  preferences: WorkspaceBackupPreferences;
  spaces?: AuroraSpace[];
  memories?: MemoryItem[];
}

export interface SidebarConversationGroup {
  label: 'Pinned' | 'Today' | 'Previous 7 Days' | 'Older';
  items: Conversation[];
}

export interface ImportBackupResult {
  conversations: Conversation[];
  settings: ApiSettings;
  spaces?: AuroraSpace[];
  memories?: MemoryItem[];
  addedCount: number;
  updatedCount: number;
  unchangedCount: number;
  spacesAddedCount: number;
  spacesUpdatedCount: number;
  memoriesAddedCount: number;
  memoriesUpdatedCount: number;
  appliedPreferences: BackupPreferenceKey[];
  exportedAt: string | null;
}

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
  memoryEnabled: true,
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
    const memoryEnabled =
      typeof parsed.memoryEnabled === 'boolean'
        ? parsed.memoryEnabled
        : DEFAULT_SETTINGS.memoryEnabled;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      model: DEFAULT_SETTINGS.model,
      defaultReportTheme,
      imageModel,
      defaultImageAspectRatio,
      memoryEnabled,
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
    // If quota is tight, strip heavy HTML bodies from older custom artifacts and trim count
    try {
      const trimmed = conversations
        .slice(0, 15)
        .map((conv, idx) => {
          const clean = sanitizeConversationForStorage(conv);
          if (idx < 3) return clean;
          return {
            ...clean,
            messages: clean.messages.map((m) =>
              m.customArtifact
                ? {
                    ...m,
                    customArtifact: {
                      ...m.customArtifact,
                      html: '',
                    },
                  }
                : m
            ),
          };
        });
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(trimmed));
    } catch {
      try {
        const minimal = conversations
          .slice(0, 10)
          .map(sanitizeConversationForStorage)
          .map((conv) => ({
            ...conv,
            messages: conv.messages.map((m) =>
              m.customArtifact
                ? { ...m, customArtifact: { ...m.customArtifact, html: '' } }
                : m
            ),
          }));
        localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(minimal));
      } catch {
        // Ignore if still unable to persist
      }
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

/**
 * Filters, groups, and sorts conversations for the sidebar.
 * Pinned items appear in a top "Pinned" group above date buckets.
 * Every group is sorted by updatedAt descending.
 */
export function groupConversationsForSidebar(
  conversations: Conversation[],
  filter: string,
  now: number = Date.now()
): SidebarConversationGroup[] {
  const q = filter.trim().toLowerCase();
  const filtered = q
    ? conversations.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q))
      )
    : conversations;

  const oneDay = 24 * 60 * 60 * 1000;
  const sevenDays = 7 * oneDay;

  const pinned: Conversation[] = [];
  const today: Conversation[] = [];
  const week: Conversation[] = [];
  const older: Conversation[] = [];

  for (const c of filtered) {
    if (c.pinned) {
      pinned.push(c);
      continue;
    }
    const age = now - c.updatedAt;
    if (age < oneDay) today.push(c);
    else if (age < sevenDays) week.push(c);
    else older.push(c);
  }

  const byUpdatedDesc = (a: Conversation, b: Conversation) =>
    (b.updatedAt || 0) - (a.updatedAt || 0);

  const groups: SidebarConversationGroup[] = [
    { label: 'Pinned', items: pinned.sort(byUpdatedDesc) },
    { label: 'Today', items: today.sort(byUpdatedDesc) },
    { label: 'Previous 7 Days', items: week.sort(byUpdatedDesc) },
    { label: 'Older', items: older.sort(byUpdatedDesc) },
  ];

  return groups.filter((g) => g.items.length > 0);
}

const MODE_LABELS: Record<ChatMode, string> = {
  chat: 'Chat',
  academic: 'Academic Search',
  'deep-research': 'Deep Research',
  'custom-research': 'CustomResearch',
  'interactive-present': 'InteractivePresent',
  image: 'Image Generation',
};

function formatIsoTimestamp(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return 'Unknown';
  try {
    return new Date(ts).toISOString();
  } catch {
    return 'Unknown';
  }
}

/**
 * Formats a conversation transcript as clean, portable Markdown.
 */
export function formatConversationMarkdown(conversation: Conversation): string {
  const modeLabel = MODE_LABELS[conversation.mode] || conversation.mode;
  const headerLines = [
    `# ${conversation.title || 'Untitled Conversation'}`,
    '',
    `> Mode: ${modeLabel} | Created: ${formatIsoTimestamp(conversation.createdAt)} | Updated: ${formatIsoTimestamp(conversation.updatedAt)} | Messages: ${conversation.messages.length}${conversation.pinned ? ' | Pinned' : ''}`,
  ];

  if (conversation.messages.length === 0) {
    return `${headerLines.join('\n')}\n\n_No messages in this conversation._\n`;
  }

  const blocks: string[] = [headerLines.join('\n')];

  for (const msg of conversation.messages) {
    const roleLabel = msg.role === 'user' ? 'You' : 'Aurora';
    const msgLines: string[] = [
      `## ${roleLabel}`,
      `*${formatIsoTimestamp(msg.createdAt)}*`,
      '',
    ];

    if (msg.attachments && msg.attachments.length > 0) {
      const names = msg.attachments.map((att) => att.name).join(', ');
      msgLines.push(`**Attachments:** ${names}`, '');
    }

    if (msg.thoughts && msg.thoughts.trim()) {
      msgLines.push(
        '<details>',
        '<summary>Thinking</summary>',
        '',
        msg.thoughts.trim(),
        '',
        '</details>',
        ''
      );
    }

    const body = msg.content.trim();
    if (body) {
      msgLines.push(body, '');
    }

    if (msg.generatedImages && msg.generatedImages.length > 0) {
      msgLines.push('**Generated Images:**');
      for (const img of msg.generatedImages) {
        const label = img.caption || img.prompt;
        msgLines.push(`- ${label} (${img.status})`);
      }
      msgLines.push('');
    }

    if (msg.error && msg.error.trim()) {
      msgLines.push(`> **Error:** ${msg.error.trim()}`, '');
    }

    if (msg.citations && msg.citations.length > 0) {
      msgLines.push('### Sources');
      for (const cite of msg.citations) {
        const safeUrl = safeHttpUrl(cite.url);
        const title = cite.title || cite.domain || cite.url;
        if (safeUrl !== '#') {
          msgLines.push(`- [${title}](${safeUrl})`);
        } else {
          msgLines.push(`- ${title}`);
        }
      }
      msgLines.push('');
    }

    blocks.push(msgLines.join('\n').trimEnd());
  }

  return `${blocks.join('\n\n---\n\n')}\n`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeSpace(raw: unknown): AuroraSpace | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!id || !name) return null;
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : 0;
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
      ? raw.updatedAt
      : createdAt;
  const customInstructions =
    typeof raw.customInstructions === 'string' ? raw.customInstructions : '';

  return {
    id,
    name: name.slice(0, 80),
    ...(typeof raw.description === 'string' && raw.description.trim()
      ? { description: raw.description.trim().slice(0, 200) }
      : {}),
    ...(typeof raw.icon === 'string' && raw.icon.trim()
      ? { icon: raw.icon.trim().slice(0, 32) }
      : {}),
    ...(typeof raw.color === 'string' && raw.color.trim()
      ? { color: raw.color.trim().slice(0, 32) }
      : {}),
    customInstructions,
    createdAt,
    updatedAt,
  };
}

export function normalizeMemoryTextKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function normalizeMemoryItem(raw: unknown): MemoryItem | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const text = typeof raw.text === 'string' ? raw.text.trim().replace(/\s+/g, ' ') : '';
  if (!id || !text) return null;
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : 0;
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
      ? raw.updatedAt
      : createdAt;
  const source =
    raw.source === 'manual' || raw.source === 'command' || raw.source === 'message'
      ? raw.source
      : undefined;

  return {
    id,
    text: text.slice(0, 600),
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    ...(source ? { source } : {}),
    createdAt,
    updatedAt,
  };
}

export function loadSpaces(): AuroraSpace[] {
  try {
    const raw = localStorage.getItem(SPACES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeSpace)
      .filter((s): s is AuroraSpace => s !== null);
  } catch {
    return [];
  }
}

export function saveSpaces(spaces: AuroraSpace[]): void {
  try {
    localStorage.setItem(SPACES_KEY, JSON.stringify(spaces));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveSpaceId(): string | null {
  try {
    const val = localStorage.getItem(ACTIVE_SPACE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveActiveSpaceId(spaceId: string | null): void {
  try {
    if (spaceId && spaceId.trim()) {
      localStorage.setItem(ACTIVE_SPACE_KEY, spaceId.trim());
    } else {
      localStorage.removeItem(ACTIVE_SPACE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadMemories(): MemoryItem[] {
  try {
    const raw = localStorage.getItem(MEMORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeMemoryItem)
      .filter((m): m is MemoryItem => m !== null);
  } catch {
    return [];
  }
}

export function saveMemories(memories: MemoryItem[]): void {
  try {
    localStorage.setItem(MEMORIES_KEY, JSON.stringify(memories));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSpaceReferencesFromConversations(
  conversations: Conversation[],
  spaceId: string
): Conversation[] {
  return conversations.map((conv) => {
    if (conv.spaceId !== spaceId) return conv;
    const { spaceId: _removed, ...rest } = conv;
    return rest;
  });
}

function mergeSpacesList(
  existing: AuroraSpace[],
  incomingRaw: unknown[]
): { spaces: AuroraSpace[]; added: number; updated: number } {
  const byId = new Map<string, AuroraSpace>();
  for (const s of existing) {
    const norm = normalizeSpace(s);
    if (norm) byId.set(norm.id, norm);
  }

  let added = 0;
  let updated = 0;

  for (const rawItem of incomingRaw) {
    const incoming = normalizeSpace(rawItem);
    if (!incoming) continue;
    const current = byId.get(incoming.id);
    if (!current) {
      byId.set(incoming.id, incoming);
      added += 1;
    } else if ((incoming.updatedAt || 0) > (current.updatedAt || 0)) {
      byId.set(incoming.id, incoming);
      updated += 1;
    }
  }

  const spaces = Array.from(byId.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  return { spaces, added, updated };
}

function mergeMemoriesList(
  existing: MemoryItem[],
  incomingRaw: unknown[]
): { memories: MemoryItem[]; added: number; updated: number } {
  const byId = new Map<string, MemoryItem>();
  const idByTextKey = new Map<string, string>();

  const register = (item: MemoryItem) => {
    byId.set(item.id, item);
    idByTextKey.set(normalizeMemoryTextKey(item.text), item.id);
  };

  for (const m of existing) {
    const norm = normalizeMemoryItem(m);
    if (!norm) continue;
    const textKey = normalizeMemoryTextKey(norm.text);
    const dupId = idByTextKey.get(textKey);
    if (dupId) {
      const prev = byId.get(dupId)!;
      if ((norm.updatedAt || 0) > (prev.updatedAt || 0)) {
        byId.delete(dupId);
        register(norm);
      }
    } else {
      register(norm);
    }
  }

  let added = 0;
  let updated = 0;

  for (const rawItem of incomingRaw) {
    const incoming = normalizeMemoryItem(rawItem);
    if (!incoming) continue;

    const textKey = normalizeMemoryTextKey(incoming.text);
    const existingById = byId.get(incoming.id);
    const existingIdByText = idByTextKey.get(textKey);

    if (existingById) {
      if ((incoming.updatedAt || 0) > (existingById.updatedAt || 0)) {
        // Remove stale text key if text changed
        const oldKey = normalizeMemoryTextKey(existingById.text);
        if (oldKey !== textKey && idByTextKey.get(oldKey) === existingById.id) {
          idByTextKey.delete(oldKey);
        }
        // Remove another item sharing the new normalized text if older
        if (existingIdByText && existingIdByText !== incoming.id) {
          const dup = byId.get(existingIdByText);
          if (dup && (incoming.updatedAt || 0) >= (dup.updatedAt || 0)) {
            byId.delete(existingIdByText);
          } else {
            continue;
          }
        }
        register(incoming);
        updated += 1;
      }
    } else if (existingIdByText) {
      const existingDup = byId.get(existingIdByText)!;
      if ((incoming.updatedAt || 0) > (existingDup.updatedAt || 0)) {
        byId.delete(existingIdByText);
        register(incoming);
        updated += 1;
      }
    } else {
      register(incoming);
      added += 1;
    }
  }

  const memories = Array.from(byId.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );
  return { memories, added, updated };
}

/**
 * Extracts ONLY allowlisted, validated non-secret preference keys for workspace backup.
 * Secret keys (geminiKey, tavilyKey, rememberKeys) can structurally never be included.
 */
function pickValidatedBackupPreferences(
  raw: Record<string, unknown>
): WorkspaceBackupPreferences {
  const result: WorkspaceBackupPreferences = {};

  for (const key of BACKUP_PREFERENCE_KEYS) {
    const val = raw[key];
    switch (key) {
      case 'thinkingLevel':
        if (VALID_THINKING_LEVELS.includes(val as ThinkingLevel)) {
          result.thinkingLevel = val as ThinkingLevel;
        }
        break;
      case 'deepResearchEngine':
        if (VALID_DEEP_RESEARCH_ENGINES.includes(val as DeepResearchEngine)) {
          result.deepResearchEngine = val as DeepResearchEngine;
        }
        break;
      case 'deepResearchAgent':
        if (VALID_DEEP_RESEARCH_AGENTS.includes(val as DeepResearchAgentId)) {
          result.deepResearchAgent = val as DeepResearchAgentId;
        }
        break;
      case 'defaultReportFormat':
        if (VALID_REPORT_FORMATS.includes(val as ReportFormatChoice)) {
          result.defaultReportFormat = val as ReportFormatChoice;
        }
        break;
      case 'defaultReportTheme':
        if (VALID_REPORT_THEMES.includes(val as ReportTheme)) {
          result.defaultReportTheme = val as ReportTheme;
        }
        break;
      case 'imageModel':
        if (VALID_IMAGE_MODELS.includes(val as ImageModelId)) {
          result.imageModel = val as ImageModelId;
        }
        break;
      case 'defaultImageAspectRatio':
        if (VALID_IMAGE_ASPECT_RATIOS.includes(val as ImageAspectRatio)) {
          result.defaultImageAspectRatio = val as ImageAspectRatio;
        }
        break;
      case 'memoryEnabled':
        if (typeof val === 'boolean') {
          result.memoryEnabled = val;
        }
        break;
    }
  }

  return result;
}

function normalizeImportedConversation(raw: unknown): Conversation | null {
  if (!isPlainObject(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id || !Array.isArray(raw.messages)) return null;

  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : 0;
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
      ? raw.updatedAt
      : createdAt;
  const mode = VALID_CHAT_MODES.includes(raw.mode as ChatMode)
    ? (raw.mode as ChatMode)
    : 'chat';
  const title =
    typeof raw.title === 'string' && raw.title.trim()
      ? raw.title
      : 'Untitled Conversation';

  const normalizedMessages = raw.messages
    .filter((m): m is Record<string, unknown> => isPlainObject(m))
    .map((m) => ({
      ...(m as unknown as Conversation['messages'][number]),
      isStreaming: false,
      rawTurns: Array.isArray(m.rawTurns)
        ? (m.rawTurns as NonNullable<Conversation['messages'][number]['rawTurns']>).map(
            (turn) => ({
              ...turn,
              role: (turn.role === 'model' ? 'model' : 'user') as 'model' | 'user',
            })
          )
        : undefined,
    }));

  const conv: Conversation = {
    ...(raw as unknown as Conversation),
    id,
    title,
    createdAt,
    updatedAt,
    mode,
    messages: normalizedMessages,
    ...(typeof raw.pinned === 'boolean' ? { pinned: raw.pinned } : {}),
    ...(typeof raw.spaceId === 'string' ? { spaceId: raw.spaceId } : {}),
    ...(typeof raw.manualTitle === 'boolean' ? { manualTitle: raw.manualTitle } : {}),
  };

  return sanitizeConversationForStorage(conv);
}

/**
 * Serializes conversations, allowlisted non-secret preferences, and optional
 * Spaces & Memories into a versioned JSON backup.
 * Explicitly omits geminiKey, tavilyKey, and rememberKeys.
 */
export function exportWorkspaceBackup(
  conversations: Conversation[],
  settings: ApiSettings,
  extra?: {
    spaces?: AuroraSpace[];
    memories?: MemoryItem[];
  }
): string {
  const envelope: WorkspaceBackupEnvelope = {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    conversations: conversations.map(sanitizeConversationForStorage),
    preferences: pickValidatedBackupPreferences(
      settings as unknown as Record<string, unknown>
    ),
    ...(extra?.spaces
      ? {
          spaces: extra.spaces
            .map(normalizeSpace)
            .filter((s): s is AuroraSpace => s !== null),
        }
      : {}),
    ...(extra?.memories
      ? {
          memories: extra.memories
            .map(normalizeMemoryItem)
            .filter((m): m is MemoryItem => m !== null),
        }
      : {}),
  };

  return JSON.stringify(envelope, null, 2);
}

/**
 * Imports a versioned workspace backup JSON string, merging conversations (and
 * optional Spaces & Memories) by ID (keeping the newer updatedAt copy on collision;
 * deduplicating normalized memory text) and applying only allowlisted non-secret
 * preferences while leaving saved API keys completely untouched.
 */
export function importWorkspaceBackup(
  rawJson: string,
  existingConversations: Conversation[],
  existingSettings: ApiSettings,
  extra?: {
    spaces?: AuroraSpace[];
    memories?: MemoryItem[];
  }
): ImportBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Backup file must be a JSON object.');
  }

  if (parsed.version !== BACKUP_VERSION) {
    throw new Error(
      `Unsupported backup version: ${String(parsed.version ?? 'missing')}. Expected version ${BACKUP_VERSION}.`
    );
  }

  if (!Array.isArray(parsed.conversations)) {
    throw new Error('Backup file must contain a "conversations" array.');
  }

  const byId = new Map<string, Conversation>();
  for (const existing of existingConversations) {
    const prev = byId.get(existing.id);
    if (!prev || (existing.updatedAt || 0) > (prev.updatedAt || 0)) {
      byId.set(existing.id, existing);
    }
  }

  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const rawConv of parsed.conversations) {
    const incoming = normalizeImportedConversation(rawConv);
    if (!incoming) continue;

    const current = byId.get(incoming.id);
    if (!current) {
      byId.set(incoming.id, incoming);
      addedCount += 1;
    } else if ((incoming.updatedAt || 0) > (current.updatedAt || 0)) {
      byId.set(incoming.id, incoming);
      updatedCount += 1;
    } else {
      unchangedCount += 1;
    }
  }

  const merged = Array.from(byId.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );

  const safePrefs = isPlainObject(parsed.preferences)
    ? pickValidatedBackupPreferences(parsed.preferences)
    : {};
  const appliedPreferences = Object.keys(safePrefs) as BackupPreferenceKey[];

  const nextSettings: ApiSettings = {
    ...existingSettings,
    ...safePrefs,
    // Strictly preserve existing browser API keys, persistence toggle, and managed model
    geminiKey: existingSettings.geminiKey,
    tavilyKey: existingSettings.tavilyKey,
    rememberKeys: existingSettings.rememberKeys,
    model: existingSettings.model,
  };

  let mergedSpaces: AuroraSpace[] | undefined;
  let spacesAddedCount = 0;
  let spacesUpdatedCount = 0;
  if (Array.isArray(parsed.spaces)) {
    const res = mergeSpacesList(extra?.spaces ?? [], parsed.spaces);
    mergedSpaces = res.spaces;
    spacesAddedCount = res.added;
    spacesUpdatedCount = res.updated;
  }

  let mergedMemories: MemoryItem[] | undefined;
  let memoriesAddedCount = 0;
  let memoriesUpdatedCount = 0;
  if (Array.isArray(parsed.memories)) {
    const res = mergeMemoriesList(extra?.memories ?? [], parsed.memories);
    mergedMemories = res.memories;
    memoriesAddedCount = res.added;
    memoriesUpdatedCount = res.updated;
  }

  return {
    conversations: merged,
    settings: nextSettings,
    ...(mergedSpaces !== undefined ? { spaces: mergedSpaces } : {}),
    ...(mergedMemories !== undefined ? { memories: mergedMemories } : {}),
    addedCount,
    updatedCount,
    unchangedCount,
    spacesAddedCount,
    spacesUpdatedCount,
    memoriesAddedCount,
    memoriesUpdatedCount,
    appliedPreferences,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
  };
}
