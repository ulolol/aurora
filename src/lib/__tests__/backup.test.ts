import { describe, expect, it } from 'vitest';
import {
  BACKUP_VERSION,
  DEFAULT_SETTINGS,
  exportWorkspaceBackup,
  formatConversationMarkdown,
  groupConversationsForSidebar,
  importWorkspaceBackup,
} from '../storage';
import { ApiSettings, Conversation } from '../../types/aurora';

const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * ONE_HOUR;

function makeConv(overrides: Partial<Conversation> & { id: string }): Conversation {
  return {
    title: `Conversation ${overrides.id}`,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    mode: 'chat',
    messages: [],
    ...overrides,
  };
}

describe('sidebar grouping, markdown export, and secret-free backup', () => {
  it('groups pinned conversations first and sorts every group by updatedAt desc', () => {
    const now = 1_800_000_000_000;
    const conversations: Conversation[] = [
      makeConv({ id: 'older-1', updatedAt: now - 10 * ONE_DAY }),
      makeConv({ id: 'older-2', updatedAt: now - 8 * ONE_DAY }),
      makeConv({ id: 'week-1', updatedAt: now - 4 * ONE_DAY }),
      makeConv({ id: 'week-2', updatedAt: now - 2 * ONE_DAY }),
      makeConv({ id: 'today-1', updatedAt: now - 5 * ONE_HOUR }),
      makeConv({ id: 'today-2', updatedAt: now - ONE_HOUR }),
      makeConv({ id: 'pin-old', updatedAt: now - 30 * ONE_DAY, pinned: true }),
      makeConv({ id: 'pin-new', updatedAt: now - 3 * ONE_HOUR, pinned: true }),
    ];

    const groups = groupConversationsForSidebar(conversations, '', now);
    expect(groups.map((g) => g.label)).toEqual([
      'Pinned',
      'Today',
      'Previous 7 Days',
      'Older',
    ]);
    expect(groups[0].items.map((c) => c.id)).toEqual(['pin-new', 'pin-old']);
    expect(groups[1].items.map((c) => c.id)).toEqual(['today-2', 'today-1']);
    expect(groups[2].items.map((c) => c.id)).toEqual(['week-2', 'week-1']);
    expect(groups[3].items.map((c) => c.id)).toEqual(['older-2', 'older-1']);
  });

  it('filters sidebar conversations by title or message content and omits empty groups', () => {
    const now = 1_800_000_000_000;
    const conversations: Conversation[] = [
      makeConv({
        id: 'pin-match',
        title: 'Pinned Notes',
        updatedAt: now - 20 * ONE_DAY,
        pinned: true,
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: 'Quantum chemistry summary',
            createdAt: now - 20 * ONE_DAY,
            mode: 'chat',
          },
        ],
      }),
      makeConv({
        id: 'today-miss',
        title: 'Grocery List',
        updatedAt: now - ONE_HOUR,
      }),
      makeConv({
        id: 'week-match',
        title: 'Quantum Optics',
        updatedAt: now - 2 * ONE_DAY,
      }),
    ];

    const groups = groupConversationsForSidebar(conversations, '  quantum ', now);
    expect(groups.map((g) => g.label)).toEqual(['Pinned', 'Previous 7 Days']);
    expect(groups[0].items.map((c) => c.id)).toEqual(['pin-match']);
    expect(groups[1].items.map((c) => c.id)).toEqual(['week-match']);
  });

  it('formats conversation transcripts as readable Markdown with safe links', () => {
    const conv = makeConv({
      id: 'md-1',
      title: 'Fusion Energy Review',
      mode: 'deep-research',
      pinned: true,
      createdAt: Date.UTC(2026, 3, 1, 10, 0, 0),
      updatedAt: Date.UTC(2026, 3, 1, 10, 5, 0),
      messages: [
        {
          id: 'u1',
          role: 'user',
          content: 'Compare tokamak and stellarator progress.',
          createdAt: Date.UTC(2026, 3, 1, 10, 0, 0),
          mode: 'deep-research',
          attachments: [
            { id: 'a1', name: 'brief.pdf', mimeType: 'application/pdf', size: 1200 },
          ],
        },
        {
          id: 'a1',
          role: 'assistant',
          content: 'Here is a comparative summary.',
          thoughts: 'Weigh recent confinement benchmarks.',
          createdAt: Date.UTC(2026, 3, 1, 10, 5, 0),
          mode: 'deep-research',
          citations: [
            { title: 'ITER Report', url: 'https://iter.org/report' },
            { title: 'Unsafe Link', url: 'javascript:alert(1)' },
          ],
          generatedImages: [
            {
              id: 'img-1',
              imageKey: 'k1',
              prompt: 'Stellarator cross section',
              caption: 'Coil geometry',
              status: 'ready',
              createdAt: Date.UTC(2026, 3, 1, 10, 4, 0),
            },
          ],
        },
      ],
    });

    const md = formatConversationMarkdown(conv);
    expect(md).toContain('# Fusion Energy Review');
    expect(md).toContain('Mode: Deep Research');
    expect(md).toContain('| Pinned');
    expect(md).toContain('## You');
    expect(md).toContain('**Attachments:** brief.pdf');
    expect(md).toContain('## Aurora');
    expect(md).toContain('<summary>Thinking</summary>');
    expect(md).toContain('Weigh recent confinement benchmarks.');
    expect(md).toContain('Here is a comparative summary.');
    expect(md).toContain('**Generated Images:**');
    expect(md).toContain('- Coil geometry (ready)');
    expect(md).toContain('- [ITER Report](https://iter.org/report)');
    expect(md).toContain('- Unsafe Link');
    expect(md).not.toContain('javascript:');
  });

  it('handles empty conversations in markdown export', () => {
    const md = formatConversationMarkdown(makeConv({ id: 'empty', title: 'Blank Chat' }));
    expect(md).toContain('# Blank Chat');
    expect(md).toContain('_No messages in this conversation._');
  });

  it('strictly excludes secrets on export and preserves metadata & preferences in round-trip', () => {
    const secretSettings: ApiSettings = {
      ...DEFAULT_SETTINGS,
      geminiKey: 'AIzaSECRET_GEMINI_KEY_999',
      tavilyKey: 'tvly-SECRET_TAVILY_KEY_888',
      rememberKeys: true,
      thinkingLevel: 'xhigh',
      deepResearchEngine: 'gemini-agent',
      deepResearchAgent: 'deep-research-max-preview-04-2026',
      defaultReportFormat: 'slides',
      defaultReportTheme: 'editorial-ivory',
      imageModel: 'gemini-3-pro-image-preview',
      defaultImageAspectRatio: '16:9',
      memoryEnabled: true,
    };

    const conversations: Conversation[] = [
      makeConv({
        id: 'c1',
        title: 'Custom Named Chat',
        pinned: true,
        spaceId: 'space-work',
        manualTitle: true,
        updatedAt: 5000,
        messages: [
          {
            id: 'm1',
            role: 'user',
            content: 'Hello',
            createdAt: 4000,
            mode: 'chat',
            attachments: [
              {
                id: 'att-1',
                name: 'photo.png',
                mimeType: 'image/png',
                size: 100,
                base64: 'HEAVY_BASE64_PAYLOAD',
              },
            ],
          },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Hi there!',
            createdAt: 5000,
            mode: 'chat',
            usage: {
              promptTokens: 12,
              candidatesTokens: 8,
              thoughtsTokens: 4,
              totalTokens: 24,
            },
            generatedImages: [
              {
                id: 'gen-1',
                imageKey: 'm2-img-0',
                prompt: 'Sunset',
                status: 'generating',
                createdAt: 5000,
              },
            ],
          },
        ],
      }),
    ];

    const exported = exportWorkspaceBackup(conversations, secretSettings);
    expect(exported).not.toContain('AIzaSECRET_GEMINI_KEY_999');
    expect(exported).not.toContain('tvly-SECRET_TAVILY_KEY_888');
    expect(exported).not.toContain('geminiKey');
    expect(exported).not.toContain('tavilyKey');
    expect(exported).not.toContain('rememberKeys');
    expect(exported).not.toContain('HEAVY_BASE64_PAYLOAD');

    const envelope = JSON.parse(exported) as Record<string, unknown>;
    expect(envelope.version).toBe(BACKUP_VERSION);
    expect(typeof envelope.exportedAt).toBe('string');
    const prefs = envelope.preferences as Record<string, unknown>;
    expect(prefs).toEqual({
      thinkingLevel: 'xhigh',
      deepResearchEngine: 'gemini-agent',
      deepResearchAgent: 'deep-research-max-preview-04-2026',
      defaultReportFormat: 'slides',
      defaultReportTheme: 'editorial-ivory',
      imageModel: 'gemini-3-pro-image-preview',
      defaultImageAspectRatio: '16:9',
      memoryEnabled: true,
    });

    const targetSettings: ApiSettings = {
      ...DEFAULT_SETTINGS,
      geminiKey: 'AIzaKEEP_MY_GEMINI',
      tavilyKey: 'tvly-KEEP_MY_TAVILY',
      rememberKeys: false,
    };
    const result = importWorkspaceBackup(exported, [], targetSettings);
    expect(result.addedCount).toBe(1);
    expect(result.updatedCount).toBe(0);
    expect(result.unchangedCount).toBe(0);
    expect(result.conversations[0].pinned).toBe(true);
    expect(result.conversations[0].spaceId).toBe('space-work');
    expect(result.conversations[0].manualTitle).toBe(true);
    expect(result.conversations[0].messages[1].usage).toEqual({
      promptTokens: 12,
      candidatesTokens: 8,
      thoughtsTokens: 4,
      totalTokens: 24,
    });
    expect(result.conversations[0].messages[1].generatedImages?.[0].status).toBe('error');
    expect(result.settings.geminiKey).toBe('AIzaKEEP_MY_GEMINI');
    expect(result.settings.tavilyKey).toBe('tvly-KEEP_MY_TAVILY');
    expect(result.settings.rememberKeys).toBe(false);
    expect(result.settings.defaultReportTheme).toBe('editorial-ivory');
    expect(result.settings.thinkingLevel).toBe('xhigh');
    expect(result.settings.memoryEnabled).toBe(true);
    expect(result.appliedPreferences).toHaveLength(8);
  });

  it('merges conversations by ID keeping the newer updatedAt copy and ignoring injected secrets', () => {
    const existing: Conversation[] = [
      makeConv({ id: 'keep-local', title: 'Local Newer', updatedAt: 2000 }),
      makeConv({ id: 'update-me', title: 'Old Local', updatedAt: 1000 }),
      makeConv({ id: 'local-only', title: 'Only Local', updatedAt: 1500 }),
    ];

    const hostileBackup = JSON.stringify({
      version: BACKUP_VERSION,
      exportedAt: '2026-04-01T00:00:00.000Z',
      conversations: [
        makeConv({ id: 'keep-local', title: 'Backup Older', updatedAt: 1800 }),
        makeConv({ id: 'update-me', title: 'Backup Newer', updatedAt: 3000 }),
        makeConv({ id: 'new-from-backup', title: 'Brand New', updatedAt: 2500 }),
        { title: 'Missing ID should be skipped', messages: [] },
      ],
      preferences: {
        geminiKey: 'EVIL_GEMINI_KEY',
        tavilyKey: 'EVIL_TAVILY_KEY',
        rememberKeys: false,
        model: 'evil-model',
        defaultReportTheme: 'obsidian-mono',
        thinkingLevel: 'invalid-level',
        imageModel: 'unknown-image-model',
      },
    });

    const existingSettings: ApiSettings = {
      ...DEFAULT_SETTINGS,
      geminiKey: 'MY_REAL_GEMINI',
      tavilyKey: 'MY_REAL_TAVILY',
      rememberKeys: true,
      thinkingLevel: 'low',
    };

    const result = importWorkspaceBackup(hostileBackup, existing, existingSettings);

    expect(result.addedCount).toBe(1);
    expect(result.updatedCount).toBe(1);
    expect(result.unchangedCount).toBe(1);
    expect(result.conversations.map((c) => c.id)).toEqual([
      'update-me',
      'new-from-backup',
      'keep-local',
      'local-only',
    ]);
    expect(result.conversations[0].title).toBe('Backup Newer');
    expect(result.conversations[2].title).toBe('Local Newer');

    expect(result.settings.geminiKey).toBe('MY_REAL_GEMINI');
    expect(result.settings.tavilyKey).toBe('MY_REAL_TAVILY');
    expect(result.settings.rememberKeys).toBe(true);
    expect(result.settings.model).toBe(DEFAULT_SETTINGS.model);
    expect(result.settings.defaultReportTheme).toBe('obsidian-mono');
    expect(result.settings.thinkingLevel).toBe('low');
    expect(result.settings.imageModel).toBe(DEFAULT_SETTINGS.imageModel);
    expect(result.appliedPreferences).toEqual(['defaultReportTheme']);
  });

  it('rejects invalid JSON, non-objects, unsupported versions, and missing conversations', () => {
    expect(() => importWorkspaceBackup('{not json', [], DEFAULT_SETTINGS)).toThrow(
      /not valid JSON/i
    );
    expect(() => importWorkspaceBackup('[]', [], DEFAULT_SETTINGS)).toThrow(
      /JSON object/i
    );
    expect(() =>
      importWorkspaceBackup(
        JSON.stringify({ version: 99, conversations: [] }),
        [],
        DEFAULT_SETTINGS
      )
    ).toThrow(/Unsupported backup version/i);
    expect(() =>
      importWorkspaceBackup(
        JSON.stringify({ version: 1, conversations: 'nope' }),
        [],
        DEFAULT_SETTINGS
      )
    ).toThrow(/conversations/i);
  });
});
