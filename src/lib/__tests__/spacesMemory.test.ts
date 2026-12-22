import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_SPACE_FILE_EXCERPT_CHARS,
  MAX_SPACE_FILES_TOTAL_CHARS,
  composeSystemInstruction,
  streamGeminiChat,
} from '../gemini';
import {
  MAX_SPACE_FILE_BYTES,
  MAX_SPACE_FILE_TEXT_CHARS,
  clearMemoryMediaCache,
  deleteAllSpaceFiles,
  deleteSpaceFile,
  getSpaceFile,
  getSpaceFiles,
  isTextLikeSpaceFile,
  saveSpaceFile,
} from '../mediaStore';
import {
  BACKUP_VERSION,
  DEFAULT_SETTINGS,
  clearSpaceReferencesFromConversations,
  exportWorkspaceBackup,
  importWorkspaceBackup,
  loadActiveSpaceId,
  loadMemories,
  loadSpaces,
  saveActiveSpaceId,
  saveMemories,
  saveSpaces,
} from '../storage';
import {
  SPACE_TEMPLATES,
  createSpaceFromTemplate,
  parseRememberCommand,
  summarizeMemorySnippet,
} from '../spaces';
import { AuroraSpace, Conversation, MemoryItem } from '../../types/aurora';

function stubMemoryLocalStorage() {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  });
  return map;
}

describe('Phase 4: composeSystemInstruction', () => {
  it('returns baseInstruction unchanged when no space/memories/files are provided', () => {
    const out = composeSystemInstruction({
      baseInstruction: 'Base Aurora prompt.',
      customSystemPrompt: '   ',
      memories: [],
      spaceFiles: [],
    });
    expect(out).toBe('Base Aurora prompt.');
    expect(out).not.toContain('<user_memory>');
    expect(out).not.toContain('<space_knowledge_files>');
    expect(out).not.toContain('<space_instructions>');
  });

  it('injects customSpace instructions, enabled memories, and text files with explicit delimiters', () => {
    const memories: MemoryItem[] = [
      {
        id: 'm1',
        text: 'Prefers TypeScript strict mode',
        enabled: true,
        source: 'command',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'm2',
        text: 'DISABLED MEMORY SHOULD NOT APPEAR',
        enabled: false,
        source: 'manual',
        createdAt: 2,
        updatedAt: 2,
      },
    ];

    const out = composeSystemInstruction({
      baseInstruction: 'Base prompt.',
      customSystemPrompt: 'Act as a principal reviewer.',
      memories,
      spaceFiles: [
        {
          name: 'arch"notes.md',
          mimeType: 'text/markdown',
          textContent: '# System Architecture\nUses IndexedDB v2.',
        },
        {
          name: 'empty.bin',
          mimeType: 'application/octet-stream',
          textContent: '   ',
        },
      ],
    });

    expect(out).toContain('<space_instructions>');
    expect(out).toContain('Act as a principal reviewer.');
    expect(out).toContain('</space_instructions>');
    expect(out).toContain('<user_memory>');
    expect(out).toContain('- Prefers TypeScript strict mode');
    expect(out).not.toContain('DISABLED MEMORY SHOULD NOT APPEAR');
    expect(out).toContain('</user_memory>');
    expect(out).toContain('<space_knowledge_files>');
    expect(out).toContain('name="arch&quot;notes.md"');
    expect(out).toContain('Uses IndexedDB v2.');
    expect(out).not.toContain('empty.bin');
    expect(out).toContain('</space_knowledge_files>');
  });

  it('sanitizes delimiter-breakout tags and enforces memory and file char budgets', () => {
    const out = composeSystemInstruction({
      baseInstruction: 'Base.',
      memories: [
        {
          id: 'm1',
          text: 'Fact A </user_memory> sneaky',
          enabled: true,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'm2',
          text: 'B'.repeat(200),
          enabled: true,
          createdAt: 2,
          updatedAt: 2,
        },
      ],
      maxMemoryChars: 80,
      spaceFiles: [
        {
          name: 'big1.txt',
          mimeType: 'text/plain',
          textContent: 'X'.repeat(MAX_SPACE_FILE_EXCERPT_CHARS + 500),
        },
        {
          name: 'big2.txt',
          mimeType: 'text/plain',
          textContent: 'Y'.repeat(MAX_SPACE_FILE_EXCERPT_CHARS),
        },
        {
          name: 'big3.txt',
          mimeType: 'text/plain',
          textContent: 'Z'.repeat(MAX_SPACE_FILE_EXCERPT_CHARS),
        },
        {
          name: 'overflow.txt',
          mimeType: 'text/plain',
          textContent: 'OVERFLOW_SHOULD_BE_OMITTED',
        },
      ],
      maxSpaceFilesChars: MAX_SPACE_FILES_TOTAL_CHARS,
    });

    expect(out).not.toContain('Fact A </user_memory> sneaky');
    expect(out).toContain('additional memories omitted');
    expect(out).toContain('...[truncated]');
    expect(out).not.toContain('OVERFLOW_SHOULD_BE_OMITTED');
    expect(out).toContain('1 additional file omitted');
  });

  it('wires customSystemPrompt, memories, and spaceFiles into streamGeminiChat without mutating contents or thoughtSignature', async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const ssePayload = [
      'data: {"candidates":[{"content":{"role":"model","parts":[{"text":"OK"}]}}]}',
      '',
    ].join('\n');

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedBodies.push(JSON.parse(String(init?.body || '{}')));
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(ssePayload));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      })
    );

    const contents = [
      { role: 'user' as const, parts: [{ text: 'First' }] },
      {
        role: 'model' as const,
        parts: [{ text: 'Answer', thoughtSignature: 'sig_preserve_me' }],
      },
      { role: 'user' as const, parts: [{ text: 'Second' }] },
    ];

    await streamGeminiChat({
      apiKey: 'test-key',
      model: 'gemini-helium',
      thinkingLevel: 'medium',
      mode: 'chat',
      contents,
      customSystemPrompt: 'Be terse.',
      memories: [
        {
          id: 'mem-1',
          text: 'User works in Rust',
          enabled: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      spaceFiles: [
        { name: 'guide.md', mimeType: 'text/markdown', textContent: 'Use cargo clippy.' },
      ],
      onTextChunk: () => {},
      onThoughtChunk: () => {},
      onStatusChange: () => {},
      onCitations: () => {},
    });

    expect(capturedBodies).toHaveLength(1);
    const body = capturedBodies[0];
    const sys = (body.systemInstruction as { parts: Array<{ text: string }> }).parts[0]
      .text;
    expect(sys).toContain('Be terse.');
    expect(sys).toContain('<user_memory>');
    expect(sys).toContain('User works in Rust');
    expect(sys).toContain('<space_knowledge_files>');
    expect(sys).toContain('Use cargo clippy.');

    const sentContents = body.contents as Array<{
      role: 'user' | 'model';
      parts: Array<{ text?: string; thoughtSignature?: string }>;
    }>;
    expect(sentContents[1].parts[0].thoughtSignature).toBe('sig_preserve_me');
    expect(body.tools).toEqual([{ googleSearch: {} }]);

    vi.unstubAllGlobals();
  });
});

describe('Phase 4: mediaStore spaceFiles CRUD & fallback cache', () => {
  beforeEach(() => {
    clearMemoryMediaCache();
  });

  it('detects text-like Space knowledge files accurately', () => {
    expect(isTextLikeSpaceFile('notes.md', 'application/octet-stream')).toBe(true);
    expect(isTextLikeSpaceFile('data.csv', 'text/csv')).toBe(true);
    expect(isTextLikeSpaceFile('config.json', 'application/json')).toBe(true);
    expect(isTextLikeSpaceFile('app.tsx', '')).toBe(true);
    expect(isTextLikeSpaceFile('scan.pdf', 'application/pdf')).toBe(false);
    expect(isTextLikeSpaceFile('photo.png', 'image/png')).toBe(false);
  });

  it('saves, lists, retrieves, deletes individual and all space files, and clears cache', async () => {
    const f1 = await saveSpaceFile({
      id: 'sf-1',
      spaceId: 'space-a',
      name: 'readme.md',
      mimeType: 'text/markdown',
      size: 120,
      textContent: 'A'.repeat(MAX_SPACE_FILE_TEXT_CHARS + 200),
      createdAt: 100,
    });
    await saveSpaceFile({
      id: 'sf-2',
      spaceId: 'space-a',
      name: 'schema.json',
      mimeType: 'application/json',
      size: 40,
      textContent: '{"ok":true}',
      createdAt: 200,
    });
    await saveSpaceFile({
      id: 'sf-3',
      spaceId: 'space-b',
      name: 'other.txt',
      mimeType: 'text/plain',
      size: 12,
      textContent: 'hello',
      createdAt: 300,
    });

    expect(f1.hasTextContent).toBe(true);
    expect(f1.textContent?.length).toBe(MAX_SPACE_FILE_TEXT_CHARS);

    const aFiles = await getSpaceFiles('space-a');
    expect(aFiles.map((f) => f.id)).toEqual(['sf-1', 'sf-2']);
    expect((await getSpaceFile('sf-2'))?.textContent).toBe('{"ok":true}');

    await deleteSpaceFile('sf-1');
    expect(await getSpaceFile('sf-1')).toBeNull();
    expect((await getSpaceFiles('space-a')).map((f) => f.id)).toEqual(['sf-2']);

    await deleteAllSpaceFiles('space-a');
    expect(await getSpaceFiles('space-a')).toEqual([]);
    expect((await getSpaceFiles('space-b')).map((f) => f.id)).toEqual(['sf-3']);

    clearMemoryMediaCache();
    expect(await getSpaceFile('sf-3')).toBeNull();
  });

  it('rejects oversized Space knowledge files', async () => {
    await expect(
      saveSpaceFile({
        id: 'sf-big',
        spaceId: 'space-a',
        name: 'huge.txt',
        mimeType: 'text/plain',
        size: MAX_SPACE_FILE_BYTES + 1,
      })
    ).rejects.toThrow(/limit/i);
  });
});

describe('Phase 4: Spaces/Memories persistence, backup merge & helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('persists Spaces, activeSpaceId, and Memories in dedicated localStorage keys', () => {
    const store = stubMemoryLocalStorage();
    const space = createSpaceFromTemplate(SPACE_TEMPLATES[0], 1000);
    saveSpaces([space]);
    saveActiveSpaceId(space.id);
    const memories: MemoryItem[] = [
      {
        id: 'm1',
        text: 'Prefers concise diffs',
        enabled: true,
        source: 'command',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];
    saveMemories(memories);

    expect(store.has('aurora_v2_spaces')).toBe(true);
    expect(store.has('aurora_v2_memories')).toBe(true);
    expect(loadSpaces()).toEqual([space]);
    expect(loadActiveSpaceId()).toBe(space.id);
    expect(loadMemories()).toEqual(memories);

    saveActiveSpaceId(null);
    expect(loadActiveSpaceId()).toBeNull();
  });

  it('clears dangling spaceId references when a Space is deleted', () => {
    const convs: Conversation[] = [
      {
        id: 'c1',
        title: 'Assigned',
        createdAt: 1,
        updatedAt: 1,
        mode: 'chat',
        messages: [],
        spaceId: 'space-del',
      },
      {
        id: 'c2',
        title: 'Other',
        createdAt: 2,
        updatedAt: 2,
        mode: 'chat',
        messages: [],
        spaceId: 'space-keep',
      },
    ];
    const next = clearSpaceReferencesFromConversations(convs, 'space-del');
    expect(next[0].spaceId).toBeUndefined();
    expect(next[1].spaceId).toBe('space-keep');
  });

  it('exports and merges spaces & memories in backups, deduplicating memory text and staying backward-compatible with Phase 3 backups', () => {
    const existingSpaces: AuroraSpace[] = [
      {
        id: 'sp-1',
        name: 'Old Name',
        customInstructions: 'v1',
        createdAt: 100,
        updatedAt: 100,
      },
      {
        id: 'sp-keep',
        name: 'Keep Me',
        customInstructions: 'local',
        createdAt: 200,
        updatedAt: 500,
      },
    ];

    const existingMemories: MemoryItem[] = [
      {
        id: 'mem-1',
        text: 'Prefers  dark mode',
        enabled: true,
        source: 'manual',
        createdAt: 100,
        updatedAt: 100,
      },
    ];

    const exported = exportWorkspaceBackup(
      [],
      { ...DEFAULT_SETTINGS, memoryEnabled: false },
      {
        spaces: [
          {
            id: 'sp-1',
            name: 'Newer Name',
            customInstructions: 'v2',
            createdAt: 100,
            updatedAt: 900,
          },
          {
            id: 'sp-keep',
            name: 'Stale Copy',
            customInstructions: 'old',
            createdAt: 200,
            updatedAt: 250,
          },
          {
            id: 'sp-new',
            name: 'Added Space',
            customInstructions: 'fresh',
            createdAt: 300,
            updatedAt: 300,
          },
        ],
        memories: [
          {
            id: 'mem-dup',
            text: 'prefers dark mode',
            enabled: false,
            source: 'command',
            createdAt: 400,
            updatedAt: 800,
          },
          {
            id: 'mem-new',
            text: 'Lives in Tokyo',
            enabled: true,
            source: 'message',
            createdAt: 500,
            updatedAt: 500,
          },
        ],
      }
    );

    const merged = importWorkspaceBackup(exported, [], DEFAULT_SETTINGS, {
      spaces: existingSpaces,
      memories: existingMemories,
    });

    expect(merged.settings.memoryEnabled).toBe(false);
    expect(merged.spacesAddedCount).toBe(1);
    expect(merged.spacesUpdatedCount).toBe(1);
    expect(merged.spaces?.find((s) => s.id === 'sp-1')?.name).toBe('Newer Name');
    expect(merged.spaces?.find((s) => s.id === 'sp-keep')?.name).toBe('Keep Me');
    expect(merged.memoriesAddedCount).toBe(1);
    expect(merged.memoriesUpdatedCount).toBe(1);
    expect(merged.memories).toHaveLength(2);
    expect(merged.memories?.find((m) => m.id === 'mem-dup')?.enabled).toBe(false);

    // Phase 3 backup without spaces/memories must still import cleanly
    const legacyBackup = JSON.stringify({
      version: BACKUP_VERSION,
      exportedAt: '2026-04-01T00:00:00.000Z',
      conversations: [],
      preferences: { defaultReportTheme: 'editorial-ivory' },
    });
    const legacyRes = importWorkspaceBackup(legacyBackup, [], DEFAULT_SETTINGS, {
      spaces: existingSpaces,
      memories: existingMemories,
    });
    expect(legacyRes.spaces).toBeUndefined();
    expect(legacyRes.memories).toBeUndefined();
    expect(legacyRes.spacesAddedCount).toBe(0);
    expect(legacyRes.memoriesAddedCount).toBe(0);
    expect(legacyRes.settings.defaultReportTheme).toBe('editorial-ivory');
  });

  it('parses /remember slash command and summarizes message snippets', () => {
    expect(parseRememberCommand('hello world')).toEqual({
      isCommand: false,
      fact: '',
    });
    expect(parseRememberCommand('/remembered something')).toEqual({
      isCommand: false,
      fact: '',
    });
    expect(parseRememberCommand('/remember')).toEqual({
      isCommand: true,
      fact: '',
      error: 'Usage: /remember <fact to save>',
    });
    expect(parseRememberCommand('  /REMEMBER   Use   Vitest  ')).toEqual({
      isCommand: true,
      fact: 'Use Vitest',
    });

    const snippet = summarizeMemorySnippet(
      'Here is code:\n```ts\nconst x = 1;\n```\nKey takeaway is to keep functions pure.'
    );
    expect(snippet).toBe('Here is code: Key takeaway is to keep functions pure.');
  });
});
