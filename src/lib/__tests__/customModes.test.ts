import { afterEach, describe, expect, it, vi } from 'vitest';
import { runInteractivePresent } from '../interactivePresent';
import { runCustomResearch } from '../customResearch';
import { DEFAULT_SETTINGS } from '../storage';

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

const SAMPLE_OUTPUT_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Aurora Output</title>
  <style>
    :root { --bg: #111; --text: #fff; --accent: #38bdf8; }
    body { margin: 0; background: var(--bg); color: var(--text); font-family: sans-serif; }
    section { min-height: 100dvh; padding: 24px; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
    @media print { .controls { display: none; } }
  </style>
</head>
<body>
  <section><h1>Generated Interactive Deliverable</h1><p>Grounded directly in attached documents and live research evidence with interactive controls and verified references.</p></section>
  <script>
    document.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') {} });
  </script>
</body>
</html>`;

describe('InteractivePresent & CustomResearch modes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('runInteractivePresent extracts .docx via doc_extractor MCP, injects internal skills, and returns audited HTML artifact', async () => {
    const encoder = new TextEncoder();
    let capturedStreamBody = '';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const bodyStr = typeof init?.body === 'string' ? init.body : '';

        if (url.includes(':streamGenerateContent')) {
          capturedStreamBody = bodyStr;
          const sse =
            `data: ${JSON.stringify({
              candidates: [{ content: { parts: [{ text: SAMPLE_OUTPUT_HTML }] } }],
            })}\n\n` + 'data: [DONE]\n\n';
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

        // Planner JSON
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        title: 'Project Atlas Walkthrough',
                        subtitle: 'Interactive deck from spec',
                        resolvedFormat: 'slides',
                        formatLabel: 'Interactive HTML Slide Deck',
                        themeMood: 'software architecture',
                        sectionsOutline: ['Overview', 'Architecture', 'Quiz'],
                        interactiveWidgets: ['Quiz checkpoint', 'SVG flow'],
                        summaryHighlights: ['Grounded in attached .docx'],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      })
    );

    const docxBase64 = encodeZipStored({
      'word/document.xml':
        '<w:document><w:body><w:p><w:r><w:t>Project Atlas reduces latency by 42%.</w:t></w:r></w:p></w:body></w:document>',
    });

    const result = await runInteractivePresent({
      query: 'Turn this spec into an interactive presentation with a quiz',
      attachments: [
        {
          id: 'doc-1',
          name: 'atlas-spec.docx',
          mimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: 400,
          base64: docxBase64,
        },
      ],
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      presentationStyle: 'auto',
      includeQuizzes: true,
      onProgress: () => {},
    });

    expect(result.artifact.kind).toBe('interactive-present');
    expect(result.artifact.title).toBe('Project Atlas Walkthrough');
    expect(result.artifact.auditScore).toBe(100);
    expect(result.artifact.attachedFileNames).toEqual(['atlas-spec.docx']);
    expect(result.artifact.html).toContain('<!doctype html>');
    expect(capturedStreamBody).toContain('Project Atlas reduces latency by 42%.');
    expect(capturedStreamBody).toContain('<internal_skills>');
    expect(capturedStreamBody).toContain('<theme_tokens');
    expect(capturedStreamBody).toContain('quiz');
  });

  it('runCustomResearch runs shared research synthesis with .docx + .pdf and emits adaptive HTML artifact', async () => {
    const encoder = new TextEncoder();
    const streamCalls: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const bodyStr = typeof init?.body === 'string' ? init.body : '';

        if (url.includes(':streamGenerateContent')) {
          streamCalls.push(bodyStr);
          const isHtmlStep = bodyStr.includes('OUTPUT CONTRACT:');
          const text = isHtmlStep
            ? SAMPLE_OUTPUT_HTML
            : '# Custom Research Findings\n\n- Q1: What is the SLA?\n- A1: 99.95% uptime.';
          const sse =
            `data: ${JSON.stringify({
              candidates: [{ content: { parts: [{ text }] } }],
            })}\n\n` + 'data: [DONE]\n\n';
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
                { content: { parts: [{ text: 'PDF SLA Clause: 99.95% uptime guaranteed.' }] } },
              ],
            }),
            { status: 200 }
          );
        }

        if (bodyStr.includes('subQuestions')) {
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [{ text: JSON.stringify({ subQuestions: ['SLA benchmark 2026'] }) }],
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }

        if (bodyStr.includes('Design the ideal standalone interactive HTML report architecture')) {
          return new Response(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: JSON.stringify({
                          title: 'SLA Interactive Q&A Workbench',
                          subtitle: 'Built directly from your DOCX & PDF',
                          resolvedFormat: 'interactive-app',
                          formatLabel: 'Interactive Q&A Study Workbench',
                          themeMood: 'document study',
                          layoutStrategy: 'Searchable Q&A cards with reveal toggles',
                          interactiveComponents: ['Search bar', 'Reveal cards', 'Flashcards'],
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

        // Parallel web search evidence
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: 'Industry SLA average is 99.9%.' }] },
                groundingMetadata: {
                  groundingChunks: [
                    { web: { uri: 'https://example.org/sla-2026', title: 'SLA Benchmarks 2026' } },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      })
    );

    const docxBase64 = encodeZipStored({
      'word/document.xml':
        '<w:document><w:body><w:p><w:r><w:t>DOCX Q1: Who approves SLA credits?</w:t></w:r></w:p></w:body></w:document>',
    });

    const result = await runCustomResearch({
      query: 'Build an interactive Q&A workbench from these docs and compare with industry SLAs',
      academicFocus: false,
      attachments: [
        {
          id: 'd1',
          name: 'policy.docx',
          mimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: 400,
          base64: docxBase64,
        },
        {
          id: 'p1',
          name: 'sla.pdf',
          mimeType: 'application/pdf',
          size: 200,
          base64: 'JVBERi0xLjQK',
        },
      ],
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      engine: 'hydrogen-fast',
      outputStyle: 'auto',
      onProgress: () => {},
    });

    expect(streamCalls.length).toBe(2);
    // Synthesis prompt gets both extracted docs
    expect(streamCalls[0]).toContain('DOCX Q1: Who approves SLA credits?');
    expect(streamCalls[0]).toContain('PDF SLA Clause: 99.95% uptime guaranteed.');
    // Adaptive HTML prompt gets both research output, internal skills, and attached docs
    expect(streamCalls[1]).toContain('Interactive Q&A Study Workbench');
    expect(streamCalls[1]).toContain('<internal_skills>');
    expect(streamCalls[1]).toContain('PDF SLA Clause: 99.95% uptime guaranteed.');
    expect(result.artifact.kind).toBe('custom-research');
    expect(result.artifact.formatLabel).toBe('Interactive Q&A Study Workbench');
    expect(result.artifact.auditScore).toBe(100);
    expect(result.citations.some((c) => c.url === 'https://example.org/sla-2026')).toBe(true);
  });
});
