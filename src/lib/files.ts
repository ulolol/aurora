import { Attachment, ChatMessage } from '../types/aurora';
import { formatBytes } from './storage';

/** Maximum allowed size per attached file (20 MB, matching API/deployment limits). */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export interface RejectedFile {
  name: string;
  size: number;
  reason: 'too-large' | 'read-error';
  message: string;
}

export interface ReadFilesResult {
  attachments: Attachment[];
  rejected: RejectedFile[];
}

export interface ReadFilesOptions {
  maxBytes?: number;
  readFileAsDataUrl?: (file: File) => Promise<string>;
}

export interface ClipboardItemLike {
  kind: string;
  type?: string;
  getAsFile: () => File | null;
}

export interface ClipboardDataLike {
  items?: ArrayLike<ClipboardItemLike> | null;
  files?: ArrayLike<File> | null;
}

const EXTENSION_MIME_MAP: Record<string, string> = {
  // Images
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
  // Documents & data
  pdf: 'application/pdf',
  txt: 'text/plain',
  log: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'text/yaml',
  yml: 'text/yaml',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  cjs: 'text/javascript',
  ts: 'text/typescript',
  tsx: 'text/typescript',
  jsx: 'text/javascript',
  py: 'text/x-python',
  sql: 'application/sql',
  sh: 'text/x-shellscript',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  // Audio
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  // Video
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

const MIME_DEFAULT_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
};

export function inferMimeType(fileName: string, providedType?: string): string {
  const normalizedProvided = (providedType || '').trim().toLowerCase();
  if (normalizedProvided && normalizedProvided !== 'application/octet-stream') {
    return normalizedProvided;
  }

  const lastDot = fileName.lastIndexOf('.');
  if (lastDot !== -1 && lastDot < fileName.length - 1) {
    const ext = fileName.slice(lastDot + 1).trim().toLowerCase();
    if (ext && EXTENSION_MIME_MAP[ext]) {
      return EXTENSION_MIME_MAP[ext];
    }
  }

  return normalizedProvided || 'application/octet-stream';
}

function resolveAttachmentName(fileName: string, mimeType: string, index: number): string {
  const trimmed = fileName.trim();
  if (trimmed) return trimmed;
  const ext = MIME_DEFAULT_EXT[mimeType];
  if (mimeType.startsWith('image/')) {
    return `pasted-image-${index + 1}.${ext || 'png'}`;
  }
  return ext ? `attachment-${index + 1}.${ext}` : `attachment-${index + 1}`;
}

function defaultReadFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name || 'file'}`));
    reader.readAsDataURL(file);
  });
}

function stripDataUrlPrefix(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

export async function readFilesAsAttachments(
  files: FileList | readonly File[] | ArrayLike<File>,
  opts: ReadFilesOptions = {}
): Promise<ReadFilesResult> {
  const maxBytes = opts.maxBytes ?? MAX_ATTACHMENT_BYTES;
  const readAsDataUrl = opts.readFileAsDataUrl ?? defaultReadFileAsDataUrl;

  const list = Array.from(files);
  const attachments: Attachment[] = [];
  const rejected: RejectedFile[] = [];

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    const mimeType = inferMimeType(file.name, file.type);
    const name = resolveAttachmentName(file.name, mimeType, i);

    if (file.size > maxBytes) {
      rejected.push({
        name,
        size: file.size,
        reason: 'too-large',
        message: `"${name}" exceeds the ${formatBytes(maxBytes, 0)} limit (${formatBytes(file.size)}).`,
      });
      continue;
    }

    try {
      const dataUrl = await readAsDataUrl(file);
      attachments.push({
        id: `att-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        mimeType,
        size: file.size,
        base64: stripDataUrlPrefix(dataUrl),
      });
    } catch {
      rejected.push({
        name,
        size: file.size,
        reason: 'read-error',
        message: `Failed to read "${name}".`,
      });
    }
  }

  return { attachments, rejected };
}

/**
 * Extracts file objects from a ClipboardEvent's clipboardData without disturbing plain text pastes.
 */
export function extractClipboardFiles(
  clipboardData: ClipboardDataLike | null | undefined
): File[] {
  if (!clipboardData) return [];

  const extracted: File[] = [];
  const items = clipboardData.items;
  if (items && items.length > 0) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item && item.kind === 'file') {
        const file = item.getAsFile();
        if (file) extracted.push(file);
      }
    }
  }

  if (extracted.length > 0) return extracted;

  const files = clipboardData.files;
  if (files && files.length > 0) {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file) extracted.push(file);
    }
  }

  return extracted;
}

export interface TruncatedEditHistory {
  baseHistory: ChatMessage[];
  originalUserMessage: ChatMessage;
}

/**
 * Returns the conversation prefix before the edited user message along with the original user message.
 * Returns null if the index is out of bounds or does not point to a user message.
 */
export function truncateHistoryForUserEdit(
  messages: readonly ChatMessage[],
  userMsgIndex: number
): TruncatedEditHistory | null {
  if (
    !Number.isInteger(userMsgIndex) ||
    userMsgIndex < 0 ||
    userMsgIndex >= messages.length
  ) {
    return null;
  }

  const target = messages[userMsgIndex];
  if (target.role !== 'user') {
    return null;
  }

  return {
    baseHistory: messages.slice(0, userMsgIndex),
    originalUserMessage: target,
  };
}
