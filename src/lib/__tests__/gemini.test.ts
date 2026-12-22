import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildConversationContents,
  buildGeminiRequestBody,
  streamGeminiChat,
} from '../gemini';
import {
  DEFAULT_SETTINGS,
  loadConversations,
  loadSettings,
  parseKeysJson,
  resolveWriteOnlyKey,
  saveConversations,
  saveSettings,
} from '../storage';
import { ChatMessage, Conversation, GeminiContent } from '../../types/aurora';

describe('Gemini Helium payload builder & storage helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('sets thinkingConfig and omits deprecated sampling parameters', () => {
    const body = buildGeminiRequestBody({
      contents: [{ role: 'user', parts: [{ text: 'Hello Aurora' }] }],
      thinkingLevel: 'xhigh',
      mode: 'chat',
      hasTavilyKey: false,
    });

    const genConfig = body.generationConfig as Record<string, unknown>;
    expect(genConfig.thinkingConfig).toEqual({
      thinkingLevel: 'xhigh',
      includeThoughts: true,
    });
    expect(genConfig.temperature).toBeUndefined();
    expect(genConfig.topP).toBeUndefined();
    expect(genConfig.topK).toBeUndefined();
    expect(body.tools).toEqual([{ googleSearch: {} }]);
  });

  it('never mixes googleSearch and functionDeclarations in academic Tavily mode', () => {
    const body = buildGeminiRequestBody({
      contents: [{ role: 'user', parts: [{ text: 'Find ArXiv papers' }] }],
      thinkingLevel: 'high',
      mode: 'academic',
      hasTavilyKey: true,
    });

    const tools = body.tools as Array<Record<string, unknown>>;
    expect(tools).toHaveLength(1);
    expect(tools[0].functionDeclarations).toBeDefined();
    expect(tools[0].googleSearch).toBeUndefined();
  });

  it('preserves rawTurns including thoughtSignature across conversation turns', () => {
    const history: ChatMessage[] = [
      {
        id: 'u1',
        role: 'user',
        content: 'First question',
        createdAt: 1,
        mode: 'chat',
      },
      {
        id: 'a1',
        role: 'assistant',
        content: 'First answer',
        createdAt: 2,
        mode: 'chat',
        rawTurns: [
          {
            role: 'model',
            parts: [{ text: 'First answer', thoughtSignature: 'sig_abc123' }],
          },
        ],
      },
    ];

    const contents = buildConversationContents(history, 'Follow-up question');
    expect(contents).toHaveLength(3);
    expect(contents[1].parts[0].thoughtSignature).toBe('sig_abc123');
    expect(contents[2].parts[0].text).toBe('Follow-up question');
  });

  it('parses legacy Aurora JSON keys file and allows optional tavily key', () => {
    const both = parseKeysJson('{"gemini":"gem-123","tavily":"tav-456"}');
    expect(both).toEqual({ geminiKey: 'gem-123', tavilyKey: 'tav-456' });

    const geminiOnly = parseKeysJson('{"gemini":"gem-only"}');
    expect(geminiOnly).toEqual({ geminiKey: 'gem-only', tavilyKey: '' });

    expect(() => parseKeysJson('{"tavily":"only"}')).toThrow();
  });

  it('resolves write-only API keys without exposing or accidentally wiping saved keys', () => {
    expect(
      resolveWriteOnlyKey({ existingKey: 'saved-key', mode: 'saved', replacementKey: '' })
    ).toBe('saved-key');

    expect(
      resolveWriteOnlyKey({
        existingKey: 'saved-key',
        mode: 'replacing',
        replacementKey: '  new-key-999  ',
      })
    ).toBe('new-key-999');

    expect(
      resolveWriteOnlyKey({ existingKey: 'saved-key', mode: 'replacing', replacementKey: '   ' })
    ).toBe('saved-key');

    expect(
      resolveWriteOnlyKey({ existingKey: 'saved-key', mode: 'cleared', replacementKey: 'new-key' })
    ).toBe('');
  });

  it('defaults to gemini-helium and upgrades stale stored model IDs on load', () => {
    expect(DEFAULT_SETTINGS.model).toBe('gemini-helium');

    const storageMap = new Map<string, string>([
      [
        'aurora_v2_settings',
        JSON.stringify({ model: 'gemini-4-hydrogen', thinkingLevel: 'medium' }),
      ],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => storageMap.set(key, val),
      removeItem: (key: string) => storageMap.delete(key),
    });

    const loaded = loadSettings();
    expect(loaded.model).toBe('gemini-helium');
    expect(loaded.thinkingLevel).toBe('medium');
  });

  it('sends functionResponse turns with role user, preserves thoughtSignature, and forwards call id', async () => {
    const encoder = new TextEncoder();
    const makeSseResponse = (chunks: unknown[]) =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
            }
            controller.close();
          },
        }),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
      );

    const geminiBodies: Array<{ contents: GeminiContent[] }> = [];
    let geminiCallCount = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('streamGenerateContent')) {
          geminiCallCount += 1;
          geminiBodies.push(JSON.parse(String(init?.body)) as { contents: GeminiContent[] });

          if (geminiCallCount === 1) {
            return makeSseResponse([
              {
                candidates: [
                  {
                    content: {
                      role: 'model',
                      parts: [
                        { text: 'Planning search...', thought: true },
                        {
                          functionCall: {
                            id: 'call_42',
                            name: 'academic_search',
                            args: { query: 'quantum error correction' },
                          },
                          thoughtSignature: 'sig_tool_123',
                        },
                      ],
                    },
                  },
                ],
              },
            ]);
          }

          return makeSseResponse([
            {
              candidates: [
                {
                  content: {
                    role: 'model',
                    parts: [{ text: 'Synthesized answer.' }],
                  },
                },
              ],
            },
          ]);
        }

        if (url === 'https://api.tavily.com/search') {
          return new Response(
            JSON.stringify({
              answer: 'Recent QEC advances',
              results: [
                {
                  title: 'QEC Paper',
                  url: 'https://arxiv.org/abs/2501.00001',
                  content: 'Surface code improvements.',
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        throw new Error(`Unexpected fetch URL: ${url}`);
      })
    );

    const result = await streamGeminiChat({
      apiKey: 'gem-key',
      tavilyKey: 'tav-key',
      model: 'gemini-helium',
      thinkingLevel: 'high',
      mode: 'academic',
      contents: [{ role: 'user', parts: [{ text: 'Find QEC papers' }] }],
      onTextChunk: () => {},
      onThoughtChunk: () => {},
      onStatusChange: () => {},
      onCitations: () => {},
    });

    expect(geminiCallCount).toBe(2);
    const secondContents = geminiBodies[1].contents;
    expect(secondContents).toHaveLength(3);
    expect(secondContents[1].role).toBe('model');
    expect(secondContents[1].parts[1].thoughtSignature).toBe('sig_tool_123');
    expect(secondContents[2].role).toBe('user');
    expect(secondContents[2].parts[0].functionResponse?.id).toBe('call_42');
    expect(secondContents[2].parts[0].functionResponse?.name).toBe('academic_search');
    expect(result.rawTurns.every((t) => t.role === 'model' || t.role === 'user')).toBe(true);
    expect(result.text).toBe('Synthesized answer.');
    expect(result.thoughts).toBe('Planning search...');
  });

  it('normalizes legacy function role turns in buildConversationContents', () => {
    const history: ChatMessage[] = [
      {
        id: 'u1',
        role: 'user',
        content: 'Search question',
        createdAt: 1,
        mode: 'academic',
      },
      {
        id: 'a1',
        role: 'assistant',
        content: 'Answer',
        createdAt: 2,
        mode: 'academic',
        rawTurns: [
          {
            role: 'model',
            parts: [
              {
                functionCall: { name: 'academic_search', args: { query: 'test' } },
                thoughtSignature: 'sig_legacy',
              },
            ],
          },
          {
            role: 'function' as unknown as 'user',
            parts: [
              {
                functionResponse: {
                  name: 'academic_search',
                  response: { answer: 'ok' },
                },
              },
            ],
          },
        ],
      },
    ];

    const contents = buildConversationContents(history, 'Follow-up');
    expect(contents[1].role).toBe('model');
    expect(contents[1].parts[0].thoughtSignature).toBe('sig_legacy');
    expect(contents[2].role).toBe('user');
    expect(contents[2].parts[0].functionResponse?.name).toBe('academic_search');
  });

  it('normalizes legacy function role turns in loadConversations', () => {
    const stored: Conversation[] = [
      {
        id: 'c1',
        title: 'Legacy chat',
        createdAt: 1,
        updatedAt: 2,
        mode: 'academic',
        messages: [
          {
            id: 'a1',
            role: 'assistant',
            content: 'Answer',
            createdAt: 2,
            mode: 'academic',
            rawTurns: [
              {
                role: 'model',
                parts: [{ text: 'call', thoughtSignature: 'sig_keep' }],
              },
              {
                role: 'function' as unknown as 'user',
                parts: [
                  {
                    functionResponse: {
                      name: 'tavily_search',
                      response: { results: [] },
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
    ];

    const storageMap = new Map<string, string>([
      ['aurora_v2_conversations', JSON.stringify(stored)],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => storageMap.set(key, val),
      removeItem: (key: string) => storageMap.delete(key),
    });

    const loaded = loadConversations();
    expect(loaded[0].messages[0].rawTurns?.[0].role).toBe('model');
    expect(loaded[0].messages[0].rawTurns?.[0].parts[0].thoughtSignature).toBe('sig_keep');
    expect(loaded[0].messages[0].rawTurns?.[1].role).toBe('user');
  });

  it('validates imageModel defaults and strips inlineData base64 while finalizing interrupted images', () => {
    expect(DEFAULT_SETTINGS.imageModel).toBe('gemini-3.1-flash-image-preview');
    expect(DEFAULT_SETTINGS.defaultImageAspectRatio).toBe('auto');

    const storageMap = new Map<string, string>([
      [
        'aurora_v2_settings',
        JSON.stringify({ imageModel: 'unknown-img-model', defaultImageAspectRatio: '99:1' }),
      ],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => storageMap.set(key, val),
      removeItem: (key: string) => storageMap.delete(key),
    });

    const loadedSettings = loadSettings();
    expect(loadedSettings.imageModel).toBe('gemini-3.1-flash-image-preview');
    expect(loadedSettings.defaultImageAspectRatio).toBe('auto');

    saveConversations([
      {
        id: 'conv-img',
        title: 'Image chat',
        createdAt: 1,
        updatedAt: 2,
        mode: 'image',
        messages: [
          {
            id: 'a-img',
            role: 'assistant',
            content: '',
            createdAt: 2,
            mode: 'image',
            generatedImages: [
              {
                id: 'img-gen-1',
                imageKey: 'a-img-img-0',
                prompt: 'Test prompt',
                status: 'generating',
                createdAt: 2,
              },
            ],
            rawTurns: [
              {
                role: 'model',
                parts: [
                  { inlineData: { mimeType: 'image/png', data: 'VERY_LARGE_BASE64' } },
                ],
              },
            ],
          },
        ],
      },
    ]);

    const rawStored = storageMap.get('aurora_v2_conversations') || '';
    expect(rawStored).not.toContain('VERY_LARGE_BASE64');
    const parsed = JSON.parse(rawStored) as Conversation[];
    expect(parsed[0].messages[0].generatedImages?.[0].status).toBe('error');
  });

  it('persists valid defaultReportTheme values and falls back on invalid values', () => {
    const storageMap = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storageMap.get(key) ?? null,
      setItem: (key: string, val: string) => storageMap.set(key, val),
      removeItem: (key: string) => storageMap.delete(key),
    });

    saveSettings({ ...DEFAULT_SETTINGS, defaultReportTheme: 'editorial-ivory' });
    expect(loadSettings().defaultReportTheme).toBe('editorial-ivory');

    saveSettings({ ...DEFAULT_SETTINGS, defaultReportTheme: 'obsidian-mono' });
    expect(loadSettings().defaultReportTheme).toBe('obsidian-mono');

    storageMap.set(
      'aurora_v2_settings',
      JSON.stringify({ defaultReportTheme: 'unknown-theme' })
    );
    expect(loadSettings().defaultReportTheme).toBe('aurora-cobalt');
  });
});
