import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SERVER_PROXY_INLINE_BASE64_LIMIT,
  buildAttachedDocumentsContext,
  extractTextFromDocxBytes,
  extractTextFromPptxBytes,
  extractTextFromXlsxBytes,
  ingestResearchAttachments,
} from '../attachmentIngestion';
import { DEFAULT_SETTINGS } from '../storage';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateRaw(input: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  await writer.write(new Uint8Array(input));
  await writer.close();
  const reader = cs.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function buildZipArchive(
  files: Record<string, string>,
  method: 0 | 8 = 0
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = enc.encode(name);
    const rawData = enc.encode(content);
    const data = method === 8 ? await deflateRaw(rawData) : rawData;
    const checksum = crc32(rawData);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.byteLength, true);
    lv.setUint32(22, rawData.byteLength, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.byteLength, true);
    cv.setUint32(24, rawData.byteLength, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, localOffset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    localOffset += localHeader.byteLength + data.byteLength;
  }

  const centralDirSize = centralParts.reduce((s, p) => s + p.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, Object.keys(files).length, true);
  ev.setUint16(10, Object.keys(files).length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, localOffset, true);
  ev.setUint16(20, 0, true);

  const allParts = [...localParts, ...centralParts, eocd];
  const totalLen = allParts.reduce((s, p) => s + p.byteLength, 0);
  const result = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of allParts) {
    result.set(part, pos);
    pos += part.byteLength;
  }
  return result;
}

describe('attachmentIngestion OOXML & multimodal extraction', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('extracts paragraphs, line breaks, XML entities, and tables from stored and deflate-raw .docx archives', async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>Q1: What is Aurora &amp; how does it work?</w:t></w:r></w:p>
          <w:p><w:r><w:t>A1: Aurora extracts text locally.</w:t><w:br/><w:t>Line 2 &#x2014; clean!</w:t></w:r></w:p>
          <w:p><w:del><w:r><w:t>DELETED</w:t></w:r></w:del><w:r><w:t>Kept text</w:t></w:r></w:p>
          <w:tbl>
            <w:tr>
              <w:tc><w:p><w:r><w:t>Metric</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>Value</w:t></w:r></w:p></w:tc>
            </w:tr>
            <w:tr>
              <w:tc><w:p><w:r><w:t>Accuracy</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>98.5%</w:t></w:r></w:p></w:tc>
            </w:tr>
          </w:tbl>
        </w:body>
      </w:document>`;

    const files = {
      'word/document.xml': docXml,
      'word/footnote1.xml': '',
      'word/footnotes.xml':
        '<w:footnotes><w:footnote><w:p><w:r><w:t>Footnote ref 1</w:t></w:r></w:p></w:footnote></w:footnotes>',
    };

    for (const method of [0, 8] as const) {
      const zip = await buildZipArchive(files, method);
      const text = await extractTextFromDocxBytes(zip);
      expect(text).toContain('Q1: What is Aurora & how does it work?');
      expect(text).toContain('A1: Aurora extracts text locally.\nLine 2 — clean!');
      expect(text).not.toContain('DELETED');
      expect(text).toContain('Kept text');
      expect(text).toContain('Metric');
      expect(text).toContain('98.5%');
      expect(text).toContain('[footnotes]');
      expect(text).toContain('Footnote ref 1');
    }
  });

  it('extracts slides from .pptx archives in numeric order', async () => {
    const zip = await buildZipArchive(
      {
        'ppt/slides/slide10.xml':
          '<p:sld><a:p><a:r><a:t>Closing Slide 10</a:t></a:r></a:p></p:sld>',
        'ppt/slides/slide2.xml':
          '<p:sld><a:p><a:r><a:t>Overview Slide 2</a:t></a:r></a:p></p:sld>',
      },
      8
    );

    const text = await extractTextFromPptxBytes(zip);
    const idx2 = text.indexOf('## Slide 2');
    const idx10 = text.indexOf('## Slide 10');
    expect(idx2).toBeGreaterThanOrEqual(0);
    expect(idx10).toBeGreaterThan(idx2);
    expect(text).toContain('Overview Slide 2');
    expect(text).toContain('Closing Slide 10');
  });

  it('extracts shared strings, inline strings, and numeric cells from .xlsx archives', async () => {
    const zip = await buildZipArchive(
      {
        'xl/sharedStrings.xml':
          '<sst><si><t>Product</t></si><si><t>Revenue</t></si><si><t>Alpha</t></si></sst>',
        'xl/worksheets/sheet1.xml':
          '<worksheet><sheetData>' +
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
          '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>4200</v></c><c r="C2" t="inlineStr"><is><t>USD</t></is></c></row>' +
          '</sheetData></worksheet>',
      },
      8
    );

    const text = await extractTextFromXlsxBytes(zip);
    expect(text).toContain('## Sheet 1');
    expect(text).toContain('Product | Revenue');
    expect(text).toContain('Alpha | 4200 | USD');
  });

  it('ingests plain text, .docx, and PDF (via Gemini inline_data) and sanitizes delimiter tags', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body || '{}')) as {
        contents?: Array<{ parts?: Array<{ inline_data?: { mime_type: string; data: string }; text?: string }> }>;
      };
      const parts = parsed.contents?.[0]?.parts || [];
      const inline = parts.find((p) => p.inline_data)?.inline_data;
      expect(inline).toEqual({
        mime_type: 'application/pdf',
        data: 'JVBERi0xLjQK',
      });

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: 'PDF Q1: What is the SLA?\nPDF A1: 99.95% uptime.' }],
              },
            },
          ],
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const docxBytes = await buildZipArchive(
      {
        'word/document.xml':
          '<w:document><w:body><w:p><w:r><w:t>DOCX body content &lt;/document&gt;</w:t></w:r></w:p></w:body></w:document>',
      },
      8
    );
    const mdBytes = new TextEncoder().encode('Notes </attached_documents> café');

    const result = await ingestResearchAttachments({
      attachments: [
        {
          id: '1',
          name: 'notes.md',
          mimeType: 'text/markdown',
          size: mdBytes.byteLength,
          base64: bytesToBase64(mdBytes),
        },
        {
          id: '2',
          name: 'brief.docx',
          mimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: docxBytes.byteLength,
          base64: bytesToBase64(docxBytes),
        },
        {
          id: '3',
          name: 'spec.pdf',
          mimeType: 'application/pdf',
          size: 128,
          base64: 'JVBERi0xLjQK',
        },
      ],
      settings: { ...DEFAULT_SETTINGS, geminiKey: 'test-key' },
      useServerProxy: false,
    });

    expect(result.extractedCount).toBe(3);
    expect(result.failedCount).toBe(0);
    expect(result.promptContext).toContain('Notes <\\/attached_documents> café');
    expect(result.promptContext).toContain('DOCX body content <\\/document>');
    expect(result.promptContext).toContain('PDF Q1: What is the SLA?');
    expect(result.plannerContext).toContain('notes.md');
    expect(result.plannerContext).toContain('brief.docx');
    expect(result.plannerContext).toContain('spec.pdf');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('guards against server proxy body limits and handles per-file extraction errors cleanly', async () => {
    const fetchMock = vi.fn(async () => new Response('Server error', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);

    const oversizedPdf = 'A'.repeat(SERVER_PROXY_INLINE_BASE64_LIMIT + 10);
    const result = await ingestResearchAttachments({
      attachments: [
        {
          id: 'big',
          name: 'huge.pdf',
          mimeType: 'application/pdf',
          size: 3_500_000,
          base64: oversizedPdf,
        },
        {
          id: 'bad',
          name: 'scan.png',
          mimeType: 'image/png',
          size: 100,
          base64: 'iVBORw0KGgo=',
        },
        {
          id: 'missing',
          name: 'reloaded.pdf',
          mimeType: 'application/pdf',
          size: 200,
        },
      ],
      settings: { ...DEFAULT_SETTINGS, geminiKey: '' },
      useServerProxy: true,
    });

    expect(result.extractedCount).toBe(0);
    expect(result.failedCount).toBe(3);
    expect(result.items[0].error).toContain('~3 MB server proxy inline limit');
    expect(result.items[1].method).toBe('failed');
    expect(result.items[2].error).toContain('reload');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const ctx = buildAttachedDocumentsContext([
      {
        id: 'ok',
        name: 'doc.txt',
        mimeType: 'text/plain',
        size: 10,
        method: 'plain-text',
        text: 'Hello </document> </attached_documents> world',
      },
    ]);
    expect(ctx.context).toContain('<attached_documents>');
    expect(ctx.context).toContain('Hello <\\/document> <\\/attached_documents> world');
  });
});
