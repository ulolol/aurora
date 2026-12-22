import { SpaceFileMeta } from '../types/aurora';

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function isAllowedImageMimeType(mimeType: string): boolean {
  return ALLOWED_IMAGE_MIME_TYPES.has(mimeType.trim().toLowerCase());
}

/** Maximum size allowed for a persistent Space knowledge file (10 MB). */
export const MAX_SPACE_FILE_BYTES = 10 * 1024 * 1024;
/** Maximum extracted text characters stored per Space knowledge file. */
export const MAX_SPACE_FILE_TEXT_CHARS = 16_000;

const DB_NAME = 'aurora_v2_media';
const DB_VERSION = 2;
const STORE_NAME = 'images';
const CONVERSATION_INDEX = 'byConversation';
const SPACE_FILES_STORE = 'spaceFiles';
const SPACE_INDEX = 'bySpace';

interface StoredImageRecord {
  id: string;
  conversationId: string;
  mimeType: string;
  base64: string;
  blob?: Blob;
  createdAt: number;
}

export interface StoredSpaceFile extends SpaceFileMeta {
  textContent?: string;
  blob?: Blob;
  base64?: string;
}

const memoryStore = new Map<string, StoredImageRecord>();
const spaceFilesMemoryStore = new Map<string, StoredSpaceFile>();
const objectUrlCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function canUseObjectUrl(): boolean {
  return (
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof URL.revokeObjectURL === 'function'
  );
}

function revokeCachedUrl(id: string): void {
  const existing = objectUrlCache.get(id);
  if (existing && existing.startsWith('blob:') && canUseObjectUrl()) {
    try {
      URL.revokeObjectURL(existing);
    } catch {
      // Ignore revoke errors
    }
  }
  objectUrlCache.delete(id);
}

function base64ToBlob(base64: string, mimeType: string): Blob | undefined {
  if (typeof Blob === 'undefined' || typeof atob !== 'function') {
    return undefined;
  }
  try {
    const clean = base64.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  } catch {
    return undefined;
  }
}

function recordToUrl(record: StoredImageRecord): string {
  const cached = objectUrlCache.get(record.id);
  if (cached) return cached;

  if (canUseObjectUrl()) {
    const blob = record.blob || base64ToBlob(record.base64, record.mimeType);
    if (blob) {
      const url = URL.createObjectURL(blob);
      objectUrlCache.set(record.id, url);
      return url;
    }
  }

  const dataUrl = `data:${record.mimeType};base64,${record.base64}`;
  objectUrlCache.set(record.id, dataUrl);
  return dataUrl;
}

function openMediaDb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex(CONVERSATION_INDEX, 'conversationId', { unique: false });
        }
        if (!db.objectStoreNames.contains(SPACE_FILES_STORE)) {
          const spaceStore = db.createObjectStore(SPACE_FILES_STORE, { keyPath: 'id' });
          spaceStore.createIndex(SPACE_INDEX, 'spaceId', { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Ignore close errors
          }
          dbPromise = null;
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export interface SaveGeneratedImageOptions {
  id: string;
  conversationId: string;
  mimeType: string;
  base64: string;
}

export async function saveGeneratedImage(
  opts: SaveGeneratedImageOptions
): Promise<string> {
  const mimeType = opts.mimeType.trim().toLowerCase();
  if (!isAllowedImageMimeType(mimeType)) {
    throw new Error(`Unsupported generated image MIME type: ${opts.mimeType}`);
  }

  const cleanBase64 = opts.base64.trim();
  if (!cleanBase64) {
    throw new Error('Generated image payload is empty.');
  }

  const blob = base64ToBlob(cleanBase64, mimeType);
  const record: StoredImageRecord = {
    id: opts.id,
    conversationId: opts.conversationId,
    mimeType,
    base64: cleanBase64,
    blob,
    createdAt: Date.now(),
  };

  revokeCachedUrl(opts.id);
  memoryStore.set(opts.id, record);

  const db = await openMediaDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return recordToUrl(record);
}

async function getImageRecord(id: string): Promise<StoredImageRecord | null> {
  const mem = memoryStore.get(id);
  if (mem) return mem;

  const db = await openMediaDb();
  if (!db) return null;

  return await new Promise<StoredImageRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const result = req.result as StoredImageRecord | undefined;
        if (result && isAllowedImageMimeType(result.mimeType)) {
          memoryStore.set(id, result);
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getGeneratedImageUrl(id: string): Promise<string | null> {
  const cached = objectUrlCache.get(id);
  if (cached) return cached;

  const record = await getImageRecord(id);
  if (!record) return null;
  return recordToUrl(record);
}

export async function getGeneratedImageBase64(
  id: string
): Promise<{ mimeType: string; base64: string } | null> {
  const record = await getImageRecord(id);
  if (!record) return null;
  return {
    mimeType: record.mimeType,
    base64: record.base64,
  };
}

export async function deleteGeneratedImage(id: string): Promise<void> {
  revokeCachedUrl(id);
  memoryStore.delete(id);

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteConversationImages(
  conversationId: string
): Promise<void> {
  for (const [id, record] of memoryStore.entries()) {
    if (record.conversationId === conversationId) {
      revokeCachedUrl(id);
      memoryStore.delete(id);
    }
  }

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index(CONVERSATION_INDEX);
      const req = index.getAllKeys(conversationId);
      req.onsuccess = () => {
        const keys = (req.result || []) as string[];
        for (const key of keys) {
          revokeCachedUrl(String(key));
          memoryStore.delete(String(key));
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

const TEXT_SPACE_FILE_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'tsv',
  'xml',
  'yaml',
  'yml',
  'html',
  'htm',
  'css',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'c',
  'cpp',
  'h',
  'hpp',
  'cs',
  'php',
  'sql',
  'sh',
  'bash',
  'zsh',
  'toml',
  'ini',
  'env',
  'log',
  'rtf',
]);

export function isTextLikeSpaceFile(fileName: string, mimeType = ''): boolean {
  const normalizedMime = mimeType.trim().toLowerCase();
  if (
    normalizedMime.startsWith('text/') ||
    normalizedMime === 'application/json' ||
    normalizedMime === 'application/ld+json' ||
    normalizedMime === 'application/xml' ||
    normalizedMime === 'application/javascript' ||
    normalizedMime === 'application/typescript' ||
    normalizedMime === 'application/sql' ||
    normalizedMime === 'application/x-yaml' ||
    normalizedMime === 'application/yaml' ||
    normalizedMime === 'application/x-sh'
  ) {
    return true;
  }

  const lastDot = fileName.lastIndexOf('.');
  if (lastDot !== -1 && lastDot < fileName.length - 1) {
    const ext = fileName.slice(lastDot + 1).trim().toLowerCase();
    return TEXT_SPACE_FILE_EXTENSIONS.has(ext);
  }
  return false;
}

export interface SaveSpaceFileOptions {
  id: string;
  spaceId: string;
  name: string;
  mimeType: string;
  size: number;
  textContent?: string;
  base64?: string;
  blob?: Blob;
  createdAt?: number;
}

export async function saveSpaceFile(
  opts: SaveSpaceFileOptions
): Promise<StoredSpaceFile> {
  const id = opts.id.trim();
  const spaceId = opts.spaceId.trim();
  const name = opts.name.trim();
  if (!id || !spaceId || !name) {
    throw new Error('Space file requires id, spaceId, and name.');
  }
  if (!Number.isFinite(opts.size) || opts.size < 0) {
    throw new Error('Space file size must be a non-negative number.');
  }
  if (opts.size > MAX_SPACE_FILE_BYTES) {
    throw new Error(
      `Space knowledge file "${name}" exceeds the ${Math.round(
        MAX_SPACE_FILE_BYTES / (1024 * 1024)
      )} MB limit.`
    );
  }

  const normalizedMime = (opts.mimeType || 'application/octet-stream')
    .trim()
    .toLowerCase();
  const boundedText =
    typeof opts.textContent === 'string' && opts.textContent.length > 0
      ? opts.textContent.slice(0, MAX_SPACE_FILE_TEXT_CHARS)
      : undefined;

  const record: StoredSpaceFile = {
    id,
    spaceId,
    name,
    mimeType: normalizedMime,
    size: opts.size,
    hasTextContent: Boolean(boundedText && boundedText.trim().length > 0),
    textCharCount: boundedText ? boundedText.length : 0,
    ...(boundedText !== undefined ? { textContent: boundedText } : {}),
    ...(opts.base64 ? { base64: opts.base64 } : {}),
    ...(opts.blob ? { blob: opts.blob } : {}),
    createdAt: opts.createdAt ?? Date.now(),
  };

  spaceFilesMemoryStore.set(id, record);

  const db = await openMediaDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(SPACE_FILES_STORE, 'readwrite');
        tx.objectStore(SPACE_FILES_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  return record;
}

export async function getSpaceFile(id: string): Promise<StoredSpaceFile | null> {
  const mem = spaceFilesMemoryStore.get(id);
  if (mem) return mem;

  const db = await openMediaDb();
  if (!db) return null;

  return await new Promise<StoredSpaceFile | null>((resolve) => {
    try {
      const tx = db.transaction(SPACE_FILES_STORE, 'readonly');
      const req = tx.objectStore(SPACE_FILES_STORE).get(id);
      req.onsuccess = () => {
        const result = req.result as StoredSpaceFile | undefined;
        if (result && result.id) {
          spaceFilesMemoryStore.set(result.id, result);
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getSpaceFiles(spaceId: string): Promise<StoredSpaceFile[]> {
  const byId = new Map<string, StoredSpaceFile>();
  for (const rec of spaceFilesMemoryStore.values()) {
    if (rec.spaceId === spaceId) {
      byId.set(rec.id, rec);
    }
  }

  const db = await openMediaDb();
  if (db) {
    const dbRecords = await new Promise<StoredSpaceFile[]>((resolve) => {
      try {
        const tx = db.transaction(SPACE_FILES_STORE, 'readonly');
        const index = tx.objectStore(SPACE_FILES_STORE).index(SPACE_INDEX);
        const req = index.getAll(spaceId);
        req.onsuccess = () => {
          resolve((req.result || []) as StoredSpaceFile[]);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    for (const rec of dbRecords) {
      if (rec && rec.id) {
        spaceFilesMemoryStore.set(rec.id, rec);
        byId.set(rec.id, rec);
      }
    }
  }

  return Array.from(byId.values()).sort(
    (a, b) => (a.createdAt || 0) - (b.createdAt || 0)
  );
}

export async function deleteSpaceFile(id: string): Promise<void> {
  spaceFilesMemoryStore.delete(id);

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SPACE_FILES_STORE, 'readwrite');
      tx.objectStore(SPACE_FILES_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteAllSpaceFiles(spaceId: string): Promise<void> {
  for (const [id, rec] of spaceFilesMemoryStore.entries()) {
    if (rec.spaceId === spaceId) {
      spaceFilesMemoryStore.delete(id);
    }
  }

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(SPACE_FILES_STORE, 'readwrite');
      const store = tx.objectStore(SPACE_FILES_STORE);
      const index = store.index(SPACE_INDEX);
      const req = index.getAllKeys(spaceId);
      req.onsuccess = () => {
        const keys = (req.result || []) as string[];
        for (const key of keys) {
          spaceFilesMemoryStore.delete(String(key));
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function clearMemoryMediaCache(): void {
  for (const id of objectUrlCache.keys()) {
    revokeCachedUrl(id);
  }
  memoryStore.clear();
  spaceFilesMemoryStore.clear();
}
