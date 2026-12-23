import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEEP_RESEARCH_AGENT_TIMEOUT_MS,
  buildInteractionProgressStatus,
  extractInteractionActivity,
  extractInteractionCitations,
  extractInteractionReportText,
  formatElapsedDuration,
  resolveInteractionPollDelayMs,
  runDeepResearch,
} from '../deepResearch';
import { DEFAULT_SETTINGS } from '../storage';
import { ResearchProgress } from '../../types/aurora';

function encodeZipStored(files: Record<string, string>): string {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = enc.encode(name);
    const data = enc.encode(content);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, data.byteLength, true);
    lv.setUint32(22, data.byteLength, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);
    localParts.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, data.byteLength, true);
    cv.setUint32(24, data.byteLength, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, localOffset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);
    localOffset += lh.byteLength + data.byteLength;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, Object.keys(files).length, true);
  ev.setUint16(10, Object.keys(files).length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);

  const all = [...localParts, ...centralParts, eocd];
  const merged = new Uint8Array(all.reduce((s, p) => s + p.byteLength, 0));
  let offset = 0;
  for (const part of all) {
    merged.set(part, offset);
    offset += part.byteLength;
  }

  let binary = '';
  for (let i = 0; i < merged.length; i++) {
    binary += String.fromCharCode(merged[i]);
  }
  return btoa(binary);
}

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

  it('uses a 45-minute timeout constant, stepped poll delays, and dynamic status messages', () => {
    expect(DEEP_RESEARCH_AGENT_TIMEOUT_MS).toBe(45 * 60 * 1000);
    expect(resolveInteractionPollDelayMs(0)).toBe(5000);
    expect(resolveInteractionPollDelayMs(11)).toBe(5000);
    expect(resolveInteractionPollDelayMs(12)).toBe(8000);
    expect(resolveInteractionPollDelayMs(41)).toBe(8000);
    expect(resolveInteractionPollDelayMs(42)).toBe(10000);
    expect(formatElapsedDuration(12_000)).toBe('12s');
    expect(formatElapsedDuration(125_000)).toBe('2m 5s');

    const thoughtActivity = extractInteractionActivity({
      status: 'in_progress',
      outputs: [
        { type: 'thought_summary', summary: [{ text: 'Comparing benchmark metrics across papers.' }] },
      ],
    });
    const thoughtStatus = buildInteractionProgressStatus({
      resource: { status: 'in_progress' },
      activity: thoughtActivity,
      discoveredSourcesCount: 0,
      elapsedMs: 45_000,
      hasAttachments: true,
    });
    expect(thoughtStatus.statusText).toBe('Comparing benchmark metrics across papers.');
    expect(thoughtStatus.activeStepDetail).toContain('45m');

    const queryActivity = extractInteractionActivity({
      status: 'in_progress',
      steps: [
        {
          type: 'google_search_call',
          arguments: { query: 'battery energy density 2026 benchmarks' },
        },
      ],
    });
    const queryStatus = buildInteractionProgressStatus({
      resource: { status: 'in_progress' },
      activity: queryActivity,
      discoveredSourcesCount: 0,
      elapsedMs: 50_000,
      hasAttachments: false,
    });
    expect(queryStatus.statusText).toContain('battery energy density 2026 benchmarks');

    const urlActivity = extractInteractionActivity({
      status: 'in_progress',
      steps: [
        {
          type: 'url_context_call',
          arguments: { url: 'https://arxiv.org/abs/2601.01234' },
        },
      ],
    });
    const urlStatus = buildInteractionProgressStatus({
      resource: { status: 'in_progress' },
      activity: urlActivity,
      discoveredSourcesCount: 0,
      elapsedMs: 70_000,
      hasAttachments: false,
    });
    expect(urlStatus.statusText).toBe('Reading arxiv.org...');

    const draftActivity = extractInteractionActivity({
      status: 'in_progress',
      outputs: [{ type: 'text', text: '# Draft Heading\n\nWork in progress' }],
    });
    const draftStatus = buildInteractionProgressStatus({
      resource: { status: 'in_progress' },
      activity: draftActivity,
      discoveredSourcesCount: 3,
      elapsedMs: 180_000,
      hasAttachments: false,
    });
    expect(draftStatus.phase).toBe('synthesizing');
    expect(draftStatus.statusText).toBe('Drafting Deep Research report...');

    const queuedStatus = buildInteractionProgressStatus({
      resource: { status: 'queued' },
      activity: extractInteractionActivity({ status: 'queued' }),
      discoveredSourcesCount: 0,
      elapsedMs: 5_000,
      hasAttachments: false,
    });
    expect(queuedStatus.phase).toBe('planning');
    expect(queuedStatus.statusText).toContain('Queued');

    const stageMessages = [5_000, 60_000, 4 * 60_000, 8 * 60_000, 20 * 60_000].map(
      (ms) =>
        buildInteractionProgressStatus({
          resource: { status: 'in_progress' },
          activity: extractInteractionActivity({ status: 'in_progress' }),
          discoveredSourcesCount: 0,
          elapsedMs: ms,
          hasAttachments: true,
        }).statusText
    );
    expect(new Set(stageMessages).size).toBe(5);
    for (const msg of stageMessages) {
      expect(msg.toLowerCase()).not.toContain('searching the web');
      expect(msg.toLowerCase()).not.toContain('browsing web');
    }
  });

  it('ingests .docx and .pdf attachments into both gemini-agent and hydrogen-fast prompts', async () => {
    const docxBase64 = encodeZipStored({
      'word/document.xml':
        '<w:document><w:body><w:p><w:r><w:t>DOCX Q1: What is Project Horizon?</w:t></w:r></w:p></w:body></w:document>',
    });
    const attachments = [
      {
        id: 'd1',
        name: 'horizon.docx',
        mimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: 500,
        base64: docxBase64,
      },
      {
        id: 'p1',
        name: 'spec.pdf',
        mimeType: 'application/pdf',
        size: 300,
        base64: 'JVBERi0xLjQK',
      },
    ];

    // 1. Verify gemini-agent (Interactions API) + transient 503 poll retry
    let capturedInteractionInput = '';
    let pollCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const bodyStr = typeof init?.body === 'string' ? init.body : '';

        if (url.endsWith('/interactions')) {
          const payload = JSON.parse(bodyStr) as { input?: string };
          capturedInteractionInput = payload.input || '';
          return new Response(
            JSON.stringify({ id: 'int-123', status: 'in_progress' }),
            { status: 200 }
          );
        }

        if (url.includes('/interactions/int-123')) {
          pollCount += 1;
          if (pollCount === 1) {
            return new Response('Transient unavailable', { status: 503 });
          }
          return new Response(
            JSON.stringify({
              id: 'int-123',
              status: 'completed',
              outputs: [{ type: 'text', text: '# Interactive Q&A Report\n\nAll answers grounded.' }],
            }),
            { status: 200 }
          );
        }

        if (bodyStr.includes('Transcribe and extract')) {
          return new Response(
            JSON.stringify({
              candidates: [
                { content: { parts: [{ text: 'PDF A1: Project Horizon launches in 2026.' }] } },
              ],
            }),
            { status: 200 }
          );
        }

        if (bodyStr.includes('STRICT GROUNDING RULES')) {
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          title: 'Interactive Q&A Report',
                          subtitle: 'Grounded in attached files',
                          executiveSummary: 'All answers grounded.',
                          kpis: [],
                          sections: [],
                          charts: [],
                          tables: [],
                          timeline: [],
                          keyTakeaways: [],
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

        throw new Error(`Unexpected URL: ${url}`);
      })
    );

    const agentProgress: ResearchProgress[] = [];
    const agentReport = await runDeepResearch({
      query: 'Generate interactive Q&A from these docs',
      academicFocus: false,
      attachments,
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      engine: 'gemini-agent',
      pollIntervalOverrideMs: 0,
      onProgress: (p) => agentProgress.push(p),
    });

    expect(agentReport.title).toBe('Interactive Q&A Report');
    expect(pollCount).toBe(2);
    expect(capturedInteractionInput).toContain('<attached_documents>');
    expect(capturedInteractionInput).toContain('DOCX Q1: What is Project Horizon?');
    expect(capturedInteractionInput).toContain('PDF A1: Project Horizon launches in 2026.');
    expect(agentProgress.some((p) => p.statusText.includes('HTTP 503'))).toBe(true);

    // 2. Verify hydrogen-fast planner & synthesis include extracted doc contents
    const encoder = new TextEncoder();
    let plannerBody = '';
    let synthBody = '';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const bodyStr = typeof init?.body === 'string' ? init.body : '';

        if (url.includes(':streamGenerateContent')) {
          synthBody = bodyStr;
          const sse =
            'data: {"candidates":[{"content":{"parts":[{"text":"# Fast Report\\n\\nDone."}]}}]}\n\ndata: [DONE]\n\n';
          return new Response(
            new ReadableStream({
              start(controller) {
                controller.enqueue(encoder.encode(sse));
                controller.close();
              },
            }),
            { status: 200, headers: { 'Content-Type': 'text/event-stream' } }
          );
        }

        if (bodyStr.includes('Transcribe and extract')) {
          return new Response(
            JSON.stringify({
              candidates: [
                { content: { parts: [{ text: 'PDF A1: Project Horizon launches in 2026.' }] } },
              ],
            }),
            { status: 200 }
          );
        }

        if (bodyStr.includes('subQuestions')) {
          plannerBody = bodyStr;
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: JSON.stringify({ subQuestions: ['Project Horizon Q&A'] }) }],
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }

        if (bodyStr.includes('STRICT GROUNDING RULES')) {
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          title: 'Fast Report',
                          subtitle: 'Summary',
                          executiveSummary: 'Done.',
                          kpis: [],
                          sections: [],
                          charts: [],
                          tables: [],
                          timeline: [],
                          keyTakeaways: [],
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

        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'Evidence text.' }] } }],
          }),
          { status: 200 }
        );
      })
    );

    const fastReport = await runDeepResearch({
      query: 'Generate interactive Q&A from these docs',
      academicFocus: false,
      attachments,
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      engine: 'hydrogen-fast',
      onProgress: () => {},
    });

    expect(fastReport.title).toBe('Fast Report');
    expect(plannerBody).toContain('DOCX Q1: What is Project Horizon?');
    expect(synthBody).toContain('<attached_documents>');
    expect(synthBody).toContain('PDF A1: Project Horizon launches in 2026.');
  });

  it('times out gemini-agent using agentTimeoutMs override and reports 45 minutes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/interactions')) {
          return new Response(JSON.stringify({ id: 'int-slow', status: 'in_progress' }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ id: 'int-slow', status: 'in_progress' }), {
          status: 200,
        });
      })
    );

    await expect(
      runDeepResearch({
        query: 'Very long research job',
        academicFocus: false,
        attachments: [],
        settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
        engine: 'gemini-agent',
        agentTimeoutMs: 5,
        pollIntervalOverrideMs: 10,
        onProgress: () => {},
      })
    ).rejects.toThrow('45 minutes');
  });
});
