import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  extractInteractionCitations,
  extractInteractionReportText,
  runDeepResearch,
} from '../deepResearch';
import { DEFAULT_SETTINGS } from '../storage';
import { ResearchProgress } from '../../types/aurora';

describe('Deep Research engine & Interactions schema extractors', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('extracts report text from outputs[].content[].text and skips thought blocks', () => {
    const resource = {
      status: 'completed',
      outputs: [
        {
          type: 'thought',
          text: 'Internal reasoning should not appear as final report.',
        },
        {
          role: 'agent',
          content: [
            { type: 'thought', text: 'Nested thought text.' },
            {
              type: 'text',
              text: '# Solid-State Battery Report\n\nEnergy density reached 480 Wh/kg.',
            },
          ],
        },
      ],
    };

    const text = extractInteractionReportText(resource);
    expect(text).toContain('# Solid-State Battery Report');
    expect(text).not.toContain('Internal reasoning');
    expect(text).not.toContain('Nested thought');
  });

  it('extracts report text from direct outputs[].text and steps[] fallback', () => {
    expect(
      extractInteractionReportText({
        outputs: [{ text: 'Direct output report body.' }],
      })
    ).toBe('Direct output report body.');

    expect(
      extractInteractionReportText({
        steps: [
          { type: 'thought', content: [{ text: 'Thinking...' }] },
          { type: 'model_output', content: [{ text: 'Final step report body.' }] },
        ],
      })
    ).toBe('Final step report body.');
  });

  it('extracts deduplicated citations across outputs, nested content annotations, and steps', () => {
    const citations = extractInteractionCitations({
      outputs: [
        {
          annotations: [{ url: 'https://arxiv.org/abs/2501.00001', title: 'ArXiv Paper' }],
          content: [
            {
              type: 'text',
              annotations: [
                { web_citation: { uri: 'https://nature.com/articles/s41586', title: 'Nature' } },
                { url: 'https://arxiv.org/abs/2501.00001', title: 'Duplicate ArXiv' },
              ],
            },
          ],
        },
      ],
      steps: [
        {
          content: [
            {
              annotations: [{ file_citation: { uri: 'https://ieee.org/document/12345' } }],
            },
          ],
        },
      ],
    });

    expect(citations.map((c) => c.url)).toEqual([
      'https://arxiv.org/abs/2501.00001',
      'https://nature.com/articles/s41586',
      'https://ieee.org/document/12345',
    ]);
  });

  it('runs hydrogen-fast parallel research, populates live sources, and returns structured report', async () => {
    const encoder = new TextEncoder();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const bodyStr = typeof init?.body === 'string' ? init.body : '';

      // Stage 3 SSE streaming call
      if (url.includes(':streamGenerateContent')) {
        const ssePayload =
          'data: {"candidates":[{"content":{"parts":[{"text":"# AI Compute Report\\n\\nH200 clusters grew 45% YoY."}]}}]}\n\n' +
          'data: [DONE]\n\n';
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(ssePayload));
              controller.close();
            },
          }),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
        );
      }

      // Stage 1 Planner
      if (bodyStr.includes('subQuestions')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        subQuestions: ['AI GPU market 2026', 'Cloud GPU pricing benchmarks'],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }

      // Stage 4 Structurer
      if (bodyStr.includes('STRICT GROUNDING RULES')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'AI Compute Landscape 2026',
                        subtitle: 'Benchmarks and cluster growth',
                        executiveSummary: 'H200 clusters grew 45% YoY.',
                        kpis: [{ label: 'YoY Growth', value: '45%' }],
                        sections: [
                          {
                            id: 'sec-1',
                            heading: 'Compute Trends',
                            summary: 'Cluster deployments accelerated.',
                            bullets: ['45% YoY growth'],
                          },
                        ],
                        charts: [
                          {
                            id: 'c1',
                            title: 'Growth',
                            type: 'bar',
                            labels: ['2025', '2026'],
                            series: [{ name: 'Index', values: [100, 145] }],
                          },
                        ],
                        tables: [],
                        timeline: [],
                        keyTakeaways: ['Rapid cluster scaling'],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      }

      // Stage 2 Parallel Search calls
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: 'Evidence found for ' + bodyStr.slice(0, 40) }] },
              groundingMetadata: {
                groundingChunks: [
                  { web: { uri: 'https://example.org/gpu-report', title: 'GPU Report' } },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    const progressUpdates: ResearchProgress[] = [];
    const draftChunks: string[] = [];

    const result = await runDeepResearch({
      query: 'AI GPU landscape 2026',
      academicFocus: false,
      attachments: [],
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      engine: 'hydrogen-fast',
      onProgress: (p) => progressUpdates.push(p),
      onDraftChunk: (d) => draftChunks.push(d),
    });

    expect(result.title).toBe('AI Compute Landscape 2026');
    expect(result.engineLabel).toContain('AuroraAI');
    expect(result.engineLabel.toLowerCase()).not.toContain('gemini-helium');
    expect(result.engineLabel.toLowerCase()).not.toContain('gemini-4-hydrogen');
    expect(fetchMock.mock.calls.length).toBeGreaterThan(0);
    for (const [input] of fetchMock.mock.calls) {
      expect(String(input)).toContain('/models/gemini-helium:');
    }
    expect(result.sources.some((s) => s.url === 'https://example.org/gpu-report')).toBe(true);
    expect(result.charts).toHaveLength(1);
    expect(draftChunks.length).toBeGreaterThan(0);
    expect(
      progressUpdates.some(
        (p) => p.phase === 'searching' && p.discoveredSources.length > 0
      )
    ).toBe(true);
  });
});
