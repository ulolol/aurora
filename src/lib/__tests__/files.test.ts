import { describe, expect, it, vi } from 'vitest';
import {
  MAX_ATTACHMENT_BYTES,
  extractClipboardFiles,
  inferMimeType,
  readFilesAsAttachments,
  truncateHistoryForUserEdit,
} from '../files';
import { ChatMessage } from '../../types/aurora';

function makeMockFile(name: string, size: number, type = ''): File {
  return { name, size, type } as File;
}

function makeMessage(id: string, role: 'user' | 'assistant', content: string): ChatMessage {
  return {
    id,
    role,
    content,
    createdAt: 1000,
    mode: 'chat',
  };
}

describe('inferMimeType', () => {
  it('prefers explicit non-generic MIME types', () => {
    expect(inferMimeType('file.bin', 'image/webp')).toBe('image/webp');
    expect(inferMimeType('notes.txt', 'TEXT/PLAIN')).toBe('text/plain');
  });

  it('infers MIME types from file extension when browser omits type or uses octet-stream', () => {
    expect(inferMimeType('report.PDF', '')).toBe('application/pdf');
    expect(inferMimeType('photo.jpg', 'application/octet-stream')).toBe('image/jpeg');
    expect(inferMimeType('script.ts', '')).toBe('text/typescript');
    expect(inferMimeType('data.json', '')).toBe('application/json');
    expect(inferMimeType('notes.md', '')).toBe('text/markdown');
    expect(inferMimeType('unknown.xyz123', '')).toBe('application/octet-stream');
  });
});

describe('readFilesAsAttachments', () => {
  it('reads valid files, strips data URL prefix, and infers fallback MIME types', async () => {
    const readFileAsDataUrl = vi.fn(async (file: File) =>
      file.name === 'note.md'
        ? 'data:text/markdown;base64,SGVsbG8='
        : 'data:image/png;base64,iVBORw0KGgo='
    );

    const files = [
      makeMockFile('note.md', 5, ''),
      makeMockFile('', 120, 'image/png'),
    ];

    const result = await readFilesAsAttachments(files, { readFileAsDataUrl });
    expect(result.rejected).toHaveLength(0);
    expect(result.attachments).toHaveLength(2);
    expect(result.attachments[0]).toMatchObject({
      name: 'note.md',
      mimeType: 'text/markdown',
      size: 5,
      base64: 'SGVsbG8=',
    });
    expect(result.attachments[1]).toMatchObject({
      name: 'pasted-image-2.png',
      mimeType: 'image/png',
      size: 120,
      base64: 'iVBORw0KGgo=',
    });
  });

  it('rejects files exceeding MAX_ATTACHMENT_BYTES without reading them', async () => {
    const readFileAsDataUrl = vi.fn(async () => 'data:text/plain;base64,b2s=');
    const files = [
      makeMockFile('huge.pdf', MAX_ATTACHMENT_BYTES + 1, 'application/pdf'),
      makeMockFile('tiny.txt', 2, 'text/plain'),
    ];

    const result = await readFilesAsAttachments(files, { readFileAsDataUrl });
    expect(readFileAsDataUrl).toHaveBeenCalledTimes(1);
    expect(result.attachments).toHaveLength(1);
    expect(result.attachments[0].name).toBe('tiny.txt');
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]).toMatchObject({
      name: 'huge.pdf',
      size: MAX_ATTACHMENT_BYTES + 1,
      reason: 'too-large',
    });
    expect(result.rejected[0].message).toContain('20 MB');
  });

  it('respects custom maxBytes and records read errors per file without aborting batch', async () => {
    const readFileAsDataUrl = vi.fn(async (file: File) => {
      if (file.name === 'corrupt.png') throw new Error('disk error');
      return 'data:text/plain;base64,Z29vZA==';
    });

    const files = [
      makeMockFile('big.txt', 200, 'text/plain'),
      makeMockFile('corrupt.png', 50, 'image/png'),
      makeMockFile('ok.txt', 40, 'text/plain'),
    ];

    const result = await readFilesAsAttachments(files, {
      maxBytes: 100,
      readFileAsDataUrl,
    });
    expect(result.attachments.map((a) => a.name)).toEqual(['ok.txt']);
    expect(result.rejected.map((r) => ({ name: r.name, reason: r.reason }))).toEqual([
      { name: 'big.txt', reason: 'too-large' },
      { name: 'corrupt.png', reason: 'read-error' },
    ]);
  });
});

describe('extractClipboardFiles', () => {
  it('returns empty array for null clipboardData or plain text pastes', () => {
    expect(extractClipboardFiles(null)).toEqual([]);
    expect(extractClipboardFiles(undefined)).toEqual([]);
    expect(
      extractClipboardFiles({
        items: [{ kind: 'string', type: 'text/plain', getAsFile: () => null }],
        files: [],
      })
    ).toEqual([]);
  });

  it('prefers clipboardData.items file entries without duplicating clipboardData.files', () => {
    const imgFile = makeMockFile('screenshot.png', 1024, 'image/png');
    const result = extractClipboardFiles({
      items: [
        { kind: 'string', type: 'text/plain', getAsFile: () => null },
        { kind: 'file', type: 'image/png', getAsFile: () => imgFile },
      ],
      files: [imgFile],
    });
    expect(result).toEqual([imgFile]);
  });

  it('falls back to clipboardData.files when items contain no files', () => {
    const pdfFile = makeMockFile('doc.pdf', 2048, 'application/pdf');
    const result = extractClipboardFiles({
      items: [],
      files: [pdfFile],
    });
    expect(result).toEqual([pdfFile]);
  });
});

describe('truncateHistoryForUserEdit', () => {
  const history: ChatMessage[] = [
    makeMessage('u1', 'user', 'First prompt'),
    makeMessage('a1', 'assistant', 'First reply'),
    {
      ...makeMessage('u2', 'user', 'Second prompt'),
      attachments: [
        { id: 'att-1', name: 'chart.png', mimeType: 'image/png', size: 100, base64: 'AAAA' },
      ],
    },
    makeMessage('a2', 'assistant', 'Second reply'),
    makeMessage('u3', 'user', 'Third prompt'),
  ];

  it('truncates history strictly before the edited user message and preserves original message', () => {
    const res = truncateHistoryForUserEdit(history, 2);
    expect(res).not.toBeNull();
    expect(res!.baseHistory.map((m) => m.id)).toEqual(['u1', 'a1']);
    expect(res!.originalUserMessage.id).toBe('u2');
    expect(res!.originalUserMessage.attachments).toHaveLength(1);
    expect(res!.originalUserMessage.attachments?.[0].base64).toBe('AAAA');
  });

  it('returns empty baseHistory when editing the first user message', () => {
    const res = truncateHistoryForUserEdit(history, 0);
    expect(res).not.toBeNull();
    expect(res!.baseHistory).toEqual([]);
    expect(res!.originalUserMessage.id).toBe('u1');
  });

  it('returns null for assistant messages or out-of-range/invalid indices', () => {
    expect(truncateHistoryForUserEdit(history, 1)).toBeNull();
    expect(truncateHistoryForUserEdit(history, -1)).toBeNull();
    expect(truncateHistoryForUserEdit(history, 5)).toBeNull();
    expect(truncateHistoryForUserEdit(history, 1.5)).toBeNull();
  });
});
