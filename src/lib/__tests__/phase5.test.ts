import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAutoTitlePrompt,
  cleanGeneratedTitle,
  formatTokenCount,
  formatTokenTooltip,
  fuzzyMatchCommand,
  fuzzyScore,
  shouldApplyAutoTitle,
} from '../commands';
import {
  extractUsageMetadata,
  streamGeminiChat,
  sumTokenUsage,
} from '../gemini';

function makeSseResponse(events: unknown[]): Response {
  const encoder = new TextEncoder();
  const bodyText = events.map((ev) => `data: ${JSON.stringify(ev)}\n\n`).join('');
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(bodyText));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('Phase 5: commands, token telemetry, auto-titling & PWA', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('fuzzyScore & fuzzyMatchCommand', () => {
    it('ranks exact > prefix > word boundary > substring > subsequence and returns 0 on miss', () => {
      expect(fuzzyScore('', 'New Chat')).toBeGreaterThan(0);
      expect(fuzzyScore('   ', 'New Chat')).toBeGreaterThan(0);

      const exact = fuzzyScore('settings', 'Settings');
      const prefix = fuzzyScore('settings', 'Settings & API Keys');
      const boundary = fuzzyScore('settings', 'Open Settings');
      const substring = fuzzyScore('settings', 'MySettingsPanel');
      const subseq = fuzzyScore('stgs', 'Settings');
      const miss = fuzzyScore('xyz', 'Settings');

      expect(exact).toBeGreaterThan(prefix);
      expect(prefix).toBeGreaterThan(boundary);
      expect(boundary).toBeGreaterThan(substring);
      expect(substring).toBeGreaterThan(subseq);
      expect(subseq).toBeGreaterThan(0);
      expect(miss).toBe(0);
    });

    it('matches across label, subtitle, and keywords with label priority', () => {
      const labelHit = fuzzyMatchCommand('memory', {
        label: 'Memory Settings',
        subtitle: 'Configure preferences',
      });
      const keywordHit = fuzzyMatchCommand('memory', {
        label: 'Open Preferences',
        subtitle: 'General app options',
        keywords: ['memory', 'keys'],
      });
      const subtitleHit = fuzzyMatchCommand('memory', {
        label: 'Open Preferences',
        subtitle: 'Manage local memory',
      });
      expect(labelHit).toBeGreaterThan(keywordHit);
      expect(keywordHit).toBeGreaterThan(subtitleHit);
      expect(subtitleHit).toBeGreaterThan(0);
      expect(
        fuzzyMatchCommand('quantum', {
          label: 'Theme: Aurora Cobalt',
          subtitle: 'Deep blue glass',
          keywords: ['appearance'],
        })
      ).toBe(0);
    });
  });

  describe('formatTokenCount & formatTokenTooltip', () => {
    it('formats token counts compactly', () => {
      expect(formatTokenCount(0)).toBe('0 tok');
      expect(formatTokenCount(-12)).toBe('0 tok');
      expect(formatTokenCount(Number.NaN)).toBe('0 tok');
      expect(formatTokenCount(420)).toBe('420 tok');
      expect(formatTokenCount(1000)).toBe('1k tok');
      expect(formatTokenCount(1420)).toBe('1.4k tok');
      expect(formatTokenCount(10540)).toBe('10.5k tok');
      expect(formatTokenCount(125400)).toBe('125k tok');
      expect(formatTokenCount(1_250_000)).toBe('1.25M tok');
    });

    it('formats tooltip breakdown with optional Thinking tokens', () => {
      expect(
        formatTokenTooltip({
          promptTokens: 1200,
          candidatesTokens: 350,
          thoughtsTokens: 180,
          totalTokens: 1730,
        })
      ).toBe('Prompt: 1,200 · Thinking: 180 · Output: 350 · Total: 1,730');

      expect(
        formatTokenTooltip({
          promptTokens: 120,
          candidatesTokens: 45,
          totalTokens: 165,
        })
      ).toBe('Prompt: 120 · Output: 45 · Total: 165');
    });
  });

  describe('auto-titling helpers', () => {
    it('cleans markdown, quotes, prefixes, punctuation, and truncates cleanly', () => {
      expect(cleanGeneratedTitle('Title: "Quantum Error Correction Basics."')).toBe(
        'Quantum Error Correction Basics'
      );
      expect(cleanGeneratedTitle('## **Rust Async Runtimes**\nSecond line')).toBe(
        'Rust Async Runtimes'
      );
      expect(cleanGeneratedTitle('   ')).toBe('');

      const longTitle =
        'Comprehensive Architectural Analysis of Distributed Consensus Protocols in Production Systems';
      const cleaned = cleanGeneratedTitle(longTitle);
      expect(cleaned.length).toBeLessThanOrEqual(60);
      expect(cleaned.endsWith(' ')).toBe(false);
    });

    it('builds bounded auto-title prompt', () => {
      const prompt = buildAutoTitlePrompt('a'.repeat(900), 'b'.repeat(1200));
      expect(prompt).toContain('3 to 6 word title');
      expect(prompt.length).toBeLessThan(1500);
    });

    it('guards auto-title updates against manual rename, deletion, or concurrent changes', () => {
      expect(
        shouldApplyAutoTitle({
          conversation: null,
          initialTitle: 'Hello world',
          candidateTitle: 'Greeting Exchange',
        })
      ).toBe(false);

      expect(
        shouldApplyAutoTitle({
          conversation: { title: 'Hello world', manualTitle: true },
          initialTitle: 'Hello world',
          candidateTitle: 'Greeting Exchange',
        })
      ).toBe(false);

      expect(
        shouldApplyAutoTitle({
          conversation: { title: 'Edited Title', manualTitle: false },
          initialTitle: 'Hello world',
          candidateTitle: 'Greeting Exchange',
        })
      ).toBe(false);

      expect(
        shouldApplyAutoTitle({
          conversation: { title: 'Hello world', manualTitle: false },
          initialTitle: 'Hello world',
          candidateTitle: '   ""  ',
        })
      ).toBe(false);

      expect(
        shouldApplyAutoTitle({
          conversation: { title: 'Hello world', manualTitle: false },
          initialTitle: 'Hello world',
          candidateTitle: 'Hello world',
        })
      ).toBe(false);

      expect(
        shouldApplyAutoTitle({
          conversation: { title: 'Hello world', manualTitle: false },
          initialTitle: 'Hello world',
          candidateTitle: 'Friendly Greeting Exchange',
        })
      ).toBe(true);
    });
  });

  describe('extractUsageMetadata & sumTokenUsage', () => {
    it('normalizes usage metadata and ignores empty/invalid snapshots', () => {
      expect(extractUsageMetadata(undefined)).toBeUndefined();
      expect(extractUsageMetadata({})).toBeUndefined();
      expect(
        extractUsageMetadata({
          promptTokenCount: 0,
          candidatesTokenCount: 0,
          totalTokenCount: 0,
        })
      ).toBeUndefined();

      expect(
        extractUsageMetadata({
          promptTokenCount: 100,
          candidatesTokenCount: 40,
          thoughtsTokenCount: 25,
          totalTokenCount: 165,
        })
      ).toEqual({
        promptTokens: 100,
        candidatesTokens: 40,
        thoughtsTokens: 25,
        totalTokens: 165,
      });

      expect(
        extractUsageMetadata({
          promptTokenCount: 80,
          candidatesTokenCount: 20,
          thoughtsTokenCount: 0,
        })
      ).toEqual({
        promptTokens: 80,
        candidatesTokens: 20,
        totalTokens: 100,
      });
    });

    it('sums per-step snapshots across tool iterations', () => {
      expect(sumTokenUsage([undefined, undefined])).toBeUndefined();
      expect(
        sumTokenUsage([
          { promptTokens: 100, candidatesTokens: 20, thoughtsTokens: 10, totalTokens: 130 },
          undefined,
          { promptTokens: 250, candidatesTokens: 80, thoughtsTokens: 40, totalTokens: 370 },
        ])
      ).toEqual({
        promptTokens: 350,
        candidatesTokens: 100,
        thoughtsTokens: 50,
        totalTokens: 500,
      });
    });

    it('uses the latest cumulative usageMetadata per SSE stream rather than summing chunks', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce(
        makeSseResponse([
          {
            candidates: [{ content: { parts: [{ text: 'Hello ' }] } }],
            usageMetadata: {
              promptTokenCount: 50,
              candidatesTokenCount: 1,
              totalTokenCount: 51,
            },
          },
          {
            candidates: [{ content: { parts: [{ text: 'Aurora!' }] } }],
            usageMetadata: {
              promptTokenCount: 50,
              candidatesTokenCount: 4,
              thoughtsTokenCount: 12,
              totalTokenCount: 66,
            },
          },
        ])
      );
      vi.stubGlobal('fetch', fetchMock);

      const res = await streamGeminiChat({
        apiKey: 'test-key',
        model: 'gemini-helium',
        thinkingLevel: 'medium',
        mode: 'chat',
        contents: [{ role: 'user', parts: [{ text: 'Hi' }] }],
        onTextChunk: () => {},
        onThoughtChunk: () => {},
        onStatusChange: () => {},
        onCitations: () => {},
      });

      expect(res.text).toBe('Hello Aurora!');
      expect(res.usage).toEqual({
        promptTokens: 50,
        candidatesTokens: 4,
        thoughtsTokens: 12,
        totalTokens: 66,
      });
    });

    it('sums final cumulative snapshots across sequential tool-calling SSE streams', async () => {
      const fetchMock = vi
        .fn()
        // Step 1: Gemini stream emitting functionCall with cumulative usageMetadata
        .mockResolvedValueOnce(
          makeSseResponse([
            {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        functionCall: {
                          name: 'academic_search',
                          args: { query: 'flash attention' },
                        },
                      },
                    ],
                  },
                },
              ],
              usageMetadata: {
                promptTokenCount: 100,
                candidatesTokenCount: 15,
                thoughtsTokenCount: 20,
                totalTokenCount: 135,
              },
            },
          ])
        )
        // Tavily search response
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              answer: 'Summary',
              results: [{ title: 'Paper', url: 'https://arxiv.org/abs/2205.14135', content: '...' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        )
        // Step 2: Gemini final answer stream with cumulative usageMetadata
        .mockResolvedValueOnce(
          makeSseResponse([
            {
              candidates: [{ content: { parts: [{ text: 'Found paper.' }] } }],
              usageMetadata: {
                promptTokenCount: 300,
                candidatesTokenCount: 50,
                totalTokenCount: 350,
              },
            },
            {
              candidates: [{ content: { parts: [{ text: ' Done.' }] } }],
              usageMetadata: {
                promptTokenCount: 300,
                candidatesTokenCount: 62,
                thoughtsTokenCount: 30,
                totalTokenCount: 392,
              },
            },
          ])
        );
      vi.stubGlobal('fetch', fetchMock);

      const res = await streamGeminiChat({
        apiKey: 'test-key',
        tavilyKey: 'tavily-key',
        model: 'gemini-helium',
        thinkingLevel: 'high',
        mode: 'academic',
        contents: [{ role: 'user', parts: [{ text: 'Find FlashAttention' }] }],
        onTextChunk: () => {},
        onThoughtChunk: () => {},
        onStatusChange: () => {},
        onCitations: () => {},
      });

      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(res.text).toBe('Found paper. Done.');
      expect(res.usage).toEqual({
        promptTokens: 400,
        candidatesTokens: 77,
        thoughtsTokens: 50,
        totalTokens: 527,
      });
    });
  });

  describe('PWA manifest, headers, HTML, and service worker bypass safety', () => {
    const root = resolve(process.cwd());

    it('ships valid manifest.webmanifest with existing SVG icons', () => {
      const manifestPath = resolve(root, 'public/manifest.webmanifest');
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        name: string;
        short_name: string;
        display: string;
        icons: Array<{ src: string; type: string; sizes: string; purpose?: string }>;
      };

      expect(manifest.short_name).toBe('Aurora');
      expect(manifest.display).toBe('standalone');
      expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

      for (const icon of manifest.icons) {
        expect(icon.type).toBe('image/svg+xml');
        const diskPath = resolve(root, 'public', icon.src.replace(/^\//, ''));
        expect(existsSync(diskPath)).toBe(true);
      }
      expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    });

    it('wires manifest and apple meta tags in index.html and keeps CSP + sw no-cache in vercel.json', () => {
      const html = readFileSync(resolve(root, 'index.html'), 'utf8');
      expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
      expect(html).toContain('apple-mobile-web-app-capable');
      expect(html).toContain('apple-touch-icon');

      const vercel = JSON.parse(readFileSync(resolve(root, 'vercel.json'), 'utf8')) as {
        headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      };
      const swHeader = vercel.headers.find((h) => h.source === '/sw.js');
      expect(swHeader?.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('no-cache'))).toBe(true);

      const globalHeader = vercel.headers.find((h) => h.source === '/(.*)');
      const csp = globalHeader?.headers.find((h) => h.key === 'Content-Security-Policy')?.value || '';
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain('https://generativelanguage.googleapis.com');
    });

    it('public/sw.js strictly bypasses /api/*, cross-origin, and non-GET requests', () => {
      const swSource = readFileSync(resolve(root, 'public/sw.js'), 'utf8');
      const listeners = new Map<string, (event: unknown) => void>();

      const context = {
        URL,
        Request,
        Response,
        self: {
          location: { origin: 'https://aurora.example' },
          skipWaiting: vi.fn(),
          clients: { claim: vi.fn() },
          addEventListener: (type: string, fn: (event: unknown) => void) => {
            listeners.set(type, fn);
          },
        },
        caches: {
          open: vi.fn(async () => ({ add: vi.fn(), put: vi.fn() })),
          match: vi.fn(async () => undefined),
          keys: vi.fn(async () => []),
          delete: vi.fn(async () => true),
        },
        fetch: vi.fn(async () => new Response('ok', { status: 200 })),
      };

      vm.runInNewContext(swSource, context);
      const onFetch = listeners.get('fetch');
      expect(onFetch).toBeTypeOf('function');

      const invokeFetch = (url: string, method = 'GET', mode = 'cors', accept = '*/*') => {
        const respondWith = vi.fn();
        onFetch!({
          request: {
            url,
            method,
            mode,
            headers: { get: (name: string) => (name.toLowerCase() === 'accept' ? accept : null) },
          },
          respondWith,
        });
        return respondWith;
      };

      // Strictly bypassed requests
      expect(invokeFetch('https://aurora.example/api/auth', 'GET')).not.toHaveBeenCalled();
      expect(invokeFetch('https://aurora.example/api/proxy', 'POST')).not.toHaveBeenCalled();
      expect(invokeFetch('https://aurora.example/api/proxy?foo=bar', 'GET')).not.toHaveBeenCalled();
      expect(invokeFetch('https://generativelanguage.googleapis.com/v1beta/models', 'GET')).not.toHaveBeenCalled();
      expect(invokeFetch('https://api.tavily.com/search', 'POST')).not.toHaveBeenCalled();
      expect(invokeFetch('https://aurora.example/index.html', 'POST')).not.toHaveBeenCalled();

      // Handled same-origin requests
      expect(invokeFetch('https://aurora.example/', 'GET', 'navigate', 'text/html')).toHaveBeenCalledTimes(1);
      expect(invokeFetch('https://aurora.example/assets/app.js', 'GET')).toHaveBeenCalledTimes(1);
      expect(invokeFetch('https://aurora.example/icons/aurora-192.svg', 'GET')).toHaveBeenCalledTimes(1);
      expect(invokeFetch('https://aurora.example/manifest.webmanifest', 'GET')).toHaveBeenCalledTimes(1);
    });
  });
});
