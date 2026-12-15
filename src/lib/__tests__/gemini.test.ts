import { describe, expect, it } from 'vitest';
import { buildConversationContents, buildGeminiRequestBody } from '../gemini';
import { parseKeysJson, resolveWriteOnlyKey } from '../storage';
import { ChatMessage } from '../../types/aurora';

describe('Gemini 4 Hydrogen payload builder & storage helpers', () => {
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
});
